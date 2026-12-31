/**
 * Client-side automated image intelligence:
 * 1. Auto-extract clean unit names from filenames (with smart 2-line wrapping)
 * 2. Auto-detect uniform opaque border backgrounds (e.g. Bandai white-bg Gunpla photos)
 * 3. Fast edge-connected BFS flood-fill background removal with soft 1px edge feathering
 *    (never eats into interior white Gundam armor!)
 * 4. Smart subject bounding-box framing (auto head-and-shoulders bust crop for tall renders)
 */

const NOISE_TOKENS = new Set([
  'transparent',
  'nobg',
  'cutout',
  'render',
  'preview',
  'hd',
  '4k',
  'final',
  'copy',
  'image',
  'img',
  'photo',
  'token',
  'avatar',
]);

export function extractUnitName(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '').trim();
  if (!withoutExt) return 'UNIT';

  // Keep hyphens inside model codes like RX-78-2 or MS-06S, turn underscores & standalone dashes into spaces
  const cleaned = withoutExt
    .replace(/_/g, ' ')
    .replace(/\s+-\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned.split(' ').filter((w) => {
    const low = w.toLowerCase();
    return w.length > 0 && !NOISE_TOKENS.has(low);
  });

  if (words.length === 0) return 'UNIT';

  // Uppercase Latin words while preserving Chinese/Japanese characters
  const formatted = words.map((w) =>
    /[a-zA-Z]/.test(w) ? w.toUpperCase() : w,
  );
  const single = formatted.join(' ');

  // Smartly split into 2 balanced lines if long and multi-word (like CHAR'S \n ZAKU II)
  if (single.length >= 11 && formatted.length >= 2) {
    let bestSplit = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < formatted.length; i++) {
      const leftLen = formatted.slice(0, i).join(' ').length;
      const rightLen = formatted.slice(i).join(' ').length;
      const diff = Math.abs(leftLen - rightLen);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
    return `${formatted.slice(0, bestSplit).join(' ')}\n${formatted.slice(bestSplit).join(' ')}`;
  }

  return single;
}

export interface SolidBgDetection {
  hasAlpha: boolean;
  recommended: boolean;
  bgColor: [number, number, number];
}

/**
 * Inspects image alpha and edge pixel uniformity to decide if automatic
 * solid-background removal should be recommended/activated.
 */
export function detectSolidBorderBg(img: HTMLImageElement): SolidBgDetection {
  const maxSample = 140;
  const ratio = Math.min(1, maxSample / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(16, Math.round((img.naturalWidth || 100) * ratio));
  const h = Math.max(16, Math.round((img.naturalHeight || 100) * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { hasAlpha: false, recommended: false, bgColor: [255, 255, 255] };
  }
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  // Check if image already has meaningful transparency
  let transparentCount = 0;
  const totalPixels = w * h;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 220) transparentCount++;
  }
  if (transparentCount / totalPixels > 0.06) {
    return { hasAlpha: true, recommended: false, bgColor: [255, 255, 255] };
  }

  // Sample border pixels (top, bottom, left, right edges)
  const borderSamples: Array<[number, number, number]> = [];
  for (let x = 0; x < w; x++) {
    const topIdx = x * 4;
    const botIdx = ((h - 1) * w + x) * 4;
    borderSamples.push([data[topIdx], data[topIdx + 1], data[topIdx + 2]]);
    borderSamples.push([data[botIdx], data[botIdx + 1], data[botIdx + 2]]);
  }
  for (let y = 1; y < h - 1; y++) {
    const leftIdx = y * w * 4;
    const rightIdx = (y * w + (w - 1)) * 4;
    borderSamples.push([data[leftIdx], data[leftIdx + 1], data[leftIdx + 2]]);
    borderSamples.push([data[rightIdx], data[rightIdx + 1], data[rightIdx + 2]]);
  }

  // Use the top-left & top-right corners average as reference (most renders have uniform upper sky/bg)
  const cTL = [data[0], data[1], data[2]];
  const cTRIdx = (w - 1) * 4;
  const cTR = [data[cTRIdx], data[cTRIdx + 1], data[cTRIdx + 2]];
  const ref: [number, number, number] = [
    Math.round((cTL[0] + cTR[0]) / 2),
    Math.round((cTL[1] + cTR[1]) / 2),
    Math.round((cTL[2] + cTR[2]) / 2),
  ];

  // Count how many border pixels match ref color closely
  let matchingBorder = 0;
  for (const s of borderSamples) {
    const dist = Math.hypot(s[0] - ref[0], s[1] - ref[1], s[2] - ref[2]);
    if (dist < 32) matchingBorder++;
  }
  const borderUniformity = matchingBorder / borderSamples.length;

  // Recommend auto-removal especially for white / near-white studio backgrounds (e.g. Bandai renders)
  const brightness = (ref[0] + ref[1] + ref[2]) / 3;
  const isLightUniform = brightness > 228 && borderUniformity > 0.62;

  return {
    hasAlpha: false,
    recommended: isLightUniform,
    bgColor: ref,
  };
}

/**
 * Removes uniform edge-connected background using fast BFS flood-fill starting ONLY from
 * the image boundary, followed by soft anti-aliased edge feathering.
 * Preserves interior white armor/highlights untouched.
 */
export function removeEdgeBackground(
  img: HTMLImageElement,
  tolerance = 32,
): HTMLCanvasElement {
  const MAX_DIM = 1280;
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const scale = Math.min(1, MAX_DIM / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Estimate dominant corner background color (median-like from 4 corners, favoring top corners)
  const corners = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4,
  ];
  let seedR = 255;
  let seedG = 255;
  let seedB = 255;

  // Pick the corner pair with closest match (handles bottom gradient shadows gracefully)
  let bestPairDist = Infinity;
  for (let i = 0; i < corners.length; i++) {
    for (let j = i + 1; j < corners.length; j++) {
      const a = corners[i];
      const b = corners[j];
      const d = Math.hypot(
        data[a] - data[b],
        data[a + 1] - data[b + 1],
        data[a + 2] - data[b + 2],
      );
      if (d < bestPairDist) {
        bestPairDist = d;
        seedR = Math.round((data[a] + data[b]) / 2);
        seedG = Math.round((data[a + 1] + data[b + 1]) / 2);
        seedB = Math.round((data[a + 2] + data[b + 2]) / 2);
      }
    }
  }

  const total = w * h;
  const visited = new Uint8Array(total);
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  // Squared threshold in RGB space (tolerance * 2.1 feels intuitive on 5..90 slider)
  const tolDist = tolerance * 2.1;
  const tolSq = tolDist * tolDist;

  const trySeed = (idx: number) => {
    if (visited[idx]) return;
    const p = idx * 4;
    if (data[p + 3] < 16) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[qTail++] = idx;
      return;
    }
    const dr = data[p] - seedR;
    const dg = data[p + 1] - seedG;
    const db = data[p + 2] - seedB;
    if (dr * dr + dg * dg + db * db <= tolSq * 1.15) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  // Seed all 4 outer edges
  for (let x = 0; x < w; x++) {
    trySeed(x);
    trySeed((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    trySeed(y * w);
    trySeed(y * w + (w - 1));
  }

  // BFS flood-fill (4-connected)
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % w;
    const y = (idx - x) / w;

    const neighbors: number[] = [];
    if (x > 0) neighbors.push(idx - 1);
    if (x < w - 1) neighbors.push(idx + 1);
    if (y > 0) neighbors.push(idx - w);
    if (y < h - 1) neighbors.push(idx + w);

    for (let k = 0; k < neighbors.length; k++) {
      const nIdx = neighbors[k];
      if (visited[nIdx]) continue;
      const p = nIdx * 4;
      if (data[p + 3] < 16) {
        visited[nIdx] = 1;
        isBg[nIdx] = 1;
        queue[qTail++] = nIdx;
        continue;
      }
      const dr = data[p] - seedR;
      const dg = data[p + 1] - seedG;
      const db = data[p + 2] - seedB;
      if (dr * dr + dg * dg + db * db <= tolSq) {
        visited[nIdx] = 1;
        isBg[nIdx] = 1;
        queue[qTail++] = nIdx;
      }
    }
  }

  // Apply transparent alpha to removed background and 1-2px feather to fringe pixels
  const softTolSq = (tolDist * 1.55) ** 2;
  for (let idx = 0; idx < total; idx++) {
    const p = idx * 4;
    if (isBg[idx]) {
      data[p + 3] = 0;
    } else {
      // Check if adjacent to a removed background pixel for clean anti-aliased de-fringing
      const x = idx % w;
      const y = (idx - x) / w;
      const touchesBg =
        (x > 0 && isBg[idx - 1]) ||
        (x < w - 1 && isBg[idx + 1]) ||
        (y > 0 && isBg[idx - w]) ||
        (y < h - 1 && isBg[idx + w]);

      if (touchesBg) {
        const dr = data[p] - seedR;
        const dg = data[p + 1] - seedG;
        const db = data[p + 2] - seedB;
        const dSq = dr * dr + dg * dg + db * db;
        if (dSq < softTolSq) {
          const factor = Math.max(0, Math.min(1, (Math.sqrt(dSq) - tolDist * 0.75) / (tolDist * 0.8)));
          data[p + 3] = Math.round(data[p + 3] * factor);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export interface SmartFraming {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Computes optimal framing (scale + offsetX + offsetY) so the mecha's head & bust
 * sit cleanly inside the sculpted token aperture above the bottom unit name.
 */
export function computeSmartFraming(
  source: HTMLImageElement | HTMLCanvasElement,
  mode: 'bust' | 'fit' = 'bust',
): SmartFraming {
  const srcW =
    source instanceof HTMLCanvasElement ? source.width : source.naturalWidth || source.width;
  const srcH =
    source instanceof HTMLCanvasElement ? source.height : source.naturalHeight || source.height;

  if (srcW <= 0 || srcH <= 0) {
    return { scale: 1.08, offsetX: 0, offsetY: 0 };
  }

  const maxSample = 140;
  const ratio = Math.min(1, maxSample / Math.max(srcW, srcH));
  const w = Math.max(16, Math.round(srcW * ratio));
  const h = Math.max(16, Math.round(srcH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { scale: 1.08, offsetX: 0, offsetY: 0 };

  ctx.drawImage(source, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  // Find opaque subject bounds
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let opaqueCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > 36) {
        opaqueCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const total = w * h;
  const hasTransparency = opaqueCount / total < 0.94 && opaqueCount > 20;

  if (!hasTransparency) {
    // Full rectangular photo/art: cover the aperture circle cleanly
    const aspect = srcW / srcH;
    if (aspect >= 1) {
      // Landscape: fit height to cover aperture
      const coverScale = (srcW / srcH) * 1.04;
      return { scale: Math.min(2.6, Math.max(1.04, coverScale)), offsetX: 0, offsetY: 0.04 };
    } else {
      // Portrait / tall poster: cover width and bias upward toward the head/bust
      const coverScale = (srcH / srcW) * 1.04;
      const clampedScale = Math.min(2.5, Math.max(1.04, coverScale));
      const headBiasY = mode === 'bust' ? Math.min(0.45, (clampedScale - 1) * 0.42) : 0;
      return { scale: clampedScale, offsetX: 0, offsetY: headBiasY };
    }
  }

  // Cutout / transparent subject! Measure normalized subject box inside source image
  const boxW = Math.max(1, maxX - minX + 1) / w;
  const boxH = Math.max(1, maxY - minY + 1) / h;
  const boxCenterX = (minX + maxX) / 2 / w; // 0..1
  const boxTopY = minY / h; // 0..1
  const boxCenterY = (minY + maxY) / 2 / h; // 0..1

  // Remember renderer draws source with max(srcW, srcH) mapped to apertureDiam (2 * rInner) at scale = 1
  const maxDim = Math.max(srcW, srcH);
  const imgNormW = srcW / maxDim; // <= 1
  const imgNormH = srcH / maxDim; // <= 1

  const subjNormW = boxW * imgNormW;
  const subjNormH = boxH * imgNormH;
  const subjAspect = subjNormW / Math.max(0.01, subjNormH);

  let targetScale: number;
  let targetAnchorY: number; // normalized 0..1 within image

  if (mode === 'bust' && subjAspect < 0.78) {
    // Tall standing full-body mecha! Zoom in smoothly onto upper bust / head-and-shoulders
    const bustHeightNorm = subjNormH * 0.5;
    targetScale = 0.94 / Math.max(0.18, Math.max(subjNormW * 0.85, bustHeightNorm));
    // Anchor slightly below the top of the head so V-fin clears top arc nicely
    targetAnchorY = boxTopY + boxH * 0.27;
  } else {
    // Bust / square / wide cutout: frame entire subject snugly inside aperture
    const maxExtent = Math.max(subjNormW, subjNormH);
    targetScale = 0.96 / Math.max(0.15, maxExtent);
    targetAnchorY = boxCenterY;
  }

  targetScale = Math.min(3.5, Math.max(0.65, targetScale));

  // Convert desired anchor point (boxCenterX, targetAnchorY) to offsetX, offsetY in rInner units
  // At offset = 0, image center (0.5, 0.5) sits at (0, 0).
  // Image spans width = 2 * imgNormW * scale (in rInner units).
  const offsetX = -(boxCenterX - 0.5) * 2 * imgNormW * targetScale;
  // Slightly lift head slightly upward (-0.03) to give breathing room to bottom unit label
  const offsetY = -(targetAnchorY - 0.5) * 2 * imgNormH * targetScale - 0.02;

  return {
    scale: Number(targetScale.toFixed(2)),
    offsetX: Number(Math.max(-1.6, Math.min(1.6, offsetX)).toFixed(3)),
    offsetY: Number(Math.max(-1.6, Math.min(1.6, offsetY)).toFixed(3)),
  };
}

export function loadImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`无法加载图片: ${src}`));
    img.src = src;
  });
}
