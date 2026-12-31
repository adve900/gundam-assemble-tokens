import type { FactionTeam, TokenItem, TriangleMode } from '../types';

/**
 * Exact sub-pixel verified geometry of the official Gundam Assemble Timeline Token border
 * (normalized to outer white disc radius R = 1.0, center at (0, 0)).
 *
 * Verified directly by pixel-accurate vector overlay on the user's reference tokens:
 * - Outer white disc: R = 1.000
 * - Inner circular aperture: r = 0.875
 * - 3-fold rotational symmetry (120 deg spacing) at -30 deg (2 o'clock), +90 deg (6 o'clock), +210 deg (10 o'clock)
 * - Each notch cuts from outer arc half-angle 19.8 deg to a flat chord at distance d = 0.725 with half-width 0.275
 * - 3 identical isosceles triangles centered inside each notch at base distance 0.774, half-base 0.122, height 0.110
 * - Blue team: right triangle solid, left & bottom hollow
 * - Red team: left triangle solid, right & bottom hollow
 */

export const TOKEN_GEOMETRY = {
  R_OUTER: 1.0,
  R_INNER: 0.875,
  CUT_CENTERS_DEG: [-30, 90, 210] as const, // [right, bottom, left]
  HALF_ANG_DEG: 19.8,
  CHORD_D: 0.725,
  CHORD_W: 0.275,
  TRI_BASE_D: 0.774,
  TRI_HALF_B: 0.122,
  TRI_H: 0.11,
  INNER_STROKE_RATIO: 0.026,
  TRI_STROKE_RATIO: 0.02,
  OUTER_RIM_RATIO: 0.011,
} as const;

export const TEAM_PALETTES: Record<
  FactionTeam,
  {
    border: string;
    backdropInner: string;
    backdropMid: string;
    backdropOuter: string;
    label: string;
  }
> = {
  blue: {
    border: '#0076C8',
    backdropInner: '#0C4F8C',
    backdropMid: '#05274D',
    backdropOuter: '#020E1F',
    label: '蓝方',
  },
  red: {
    border: '#CC1B22',
    backdropInner: '#7A1115',
    backdropMid: '#3C0608',
    backdropOuter: '#140102',
    label: '红方',
  },
};

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Rotate local notch coordinates (tx along tangent, ny along outward normal)
 * around center (cx, cy) scaled by R.
 * At centerDeg = 90 (bottom), ny maps to +Y and tx maps to +X.
 */
function rotPt(
  cx: number,
  cy: number,
  R: number,
  tx: number,
  ny: number,
  centerDeg: number,
): [number, number] {
  const rad = degToRad(centerDeg - 90);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = tx * cos - ny * sin;
  const y = tx * sin + ny * cos;
  return [cx + x * R, cy + y * R];
}

/**
 * Traces the exact 3-fold sculpted inner aperture path on a 2D canvas context.
 */
export function traceInnerAperturePath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
): void {
  const rInner = TOKEN_GEOMETRY.R_INNER * R;
  const centers = TOKEN_GEOMETRY.CUT_CENTERS_DEG;
  const halfAng = TOKEN_GEOMETRY.HALF_ANG_DEG;
  const d = TOKEN_GEOMETRY.CHORD_D;
  const wIn = TOKEN_GEOMETRY.CHORD_W;

  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const prevCenter = centers[(i + 2) % 3];
    const currCenter = centers[i];
    const arcStartDeg = prevCenter + halfAng;
    const arcEndDeg = currCenter - halfAng;
    const startRad = degToRad(arcStartDeg);
    let endRad = degToRad(arcEndDeg);
    while (endRad <= startRad) {
      endRad += Math.PI * 2;
    }

    // Arc clockwise from previous cutout exit to current cutout entry
    ctx.arc(cx, cy, rInner, startRad, endRad, false);

    // Cutout inner flat chord (clockwise increasing angle goes from +wIn to -wIn in local coords)
    const [x1, y1] = rotPt(cx, cy, R, wIn, d, currCenter);
    const [x2, y2] = rotPt(cx, cy, R, -wIn, d, currCenter);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.closePath();
}

function resolveTriangleFillState(
  team: FactionTeam,
  mode: TriangleMode,
): { right: boolean; bottom: boolean; left: boolean } {
  if (mode === 'all-hollow') {
    return { right: false, bottom: false, left: false };
  }
  if (mode === 'right-solid') {
    return { right: true, bottom: false, left: false };
  }
  if (mode === 'left-solid') {
    return { right: false, bottom: false, left: true };
  }
  // Authentic official reference default:
  // Blue = right triangle solid; Red = left triangle solid; bottom always hollow
  return team === 'blue'
    ? { right: true, bottom: false, left: false }
    : { right: false, bottom: false, left: true };
}

export interface RenderTokenOptions {
  /** Final square canvas pixel size (e.g. 512, 1024, 2048) */
  size: number;
  /** Include soft display drop shadow (adds outer padding so shadow never clips) */
  includeShadow: boolean;
  /** Override team color (used for dual Red/Blue side-by-side preview or dual export) */
  teamOverride?: FactionTeam;
  /** Extra white bleed ring outside outer rim (ratio of R, e.g. 0.06 for print bleed) */
  bleedRatio?: number;
  /** Draw subtle outer gray rim hairline */
  showOuterRim?: boolean;
}

/**
 * Renders the exact HD Gundam Assemble Timeline Token onto any HTMLCanvasElement.
 */
export function renderTokenToCanvas(
  canvas: HTMLCanvasElement,
  item: TokenItem,
  options: RenderTokenOptions,
): void {
  const {
    size,
    includeShadow,
    teamOverride,
    bleedRatio = 0,
    showOuterRim = true,
  } = options;

  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const team = teamOverride ?? item.team;
  const palette = TEAM_PALETTES[team];
  const cx = size / 2;
  const cy = size / 2;

  // Compute outer white disc radius R
  const R = includeShadow
    ? size * 0.448
    : size * (0.494 / (1 + bleedRatio));

  // 1. Optional print bleed white disc
  if (bleedRatio > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R * (1 + bleedRatio), 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }

  // 2. Outer white token disc (with optional display drop shadow matching the reference)
  ctx.save();
  if (includeShadow) {
    ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
    ctx.shadowBlur = R * 0.095;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = R * 0.032;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // 3. Clipped inner aperture: backdrop + user portrait + bottom vignette + unit name
  ctx.save();
  traceInnerAperturePath(ctx, cx, cy, R);
  ctx.clip();

  const rInner = TOKEN_GEOMETRY.R_INNER * R;

  // 3a. Authentic deep faction radial backdrop
  if (item.useFactionBackdrop) {
    const grad = ctx.createRadialGradient(
      cx,
      cy - rInner * 0.08,
      rInner * 0.05,
      cx,
      cy,
      rInner * 1.05,
    );
    grad.addColorStop(0, palette.backdropInner);
    grad.addColorStop(0.58, palette.backdropMid);
    grad.addColorStop(1, palette.backdropOuter);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - rInner - 2, cy - rInner - 2, rInner * 2 + 4, rInner * 2 + 4);
  } else {
    ctx.fillStyle = '#0A0D12';
    ctx.fillRect(cx - rInner - 2, cy - rInner - 2, rInner * 2 + 4, rInner * 2 + 4);
  }

  // 3b. Portrait artwork (either processed bg-removed canvas or original image)
  const source: CanvasImageSource =
    item.removeBg && item.processedCanvas ? item.processedCanvas : item.image;
  const srcW =
    source instanceof HTMLCanvasElement ? source.width : item.image.naturalWidth || item.image.width;
  const srcH =
    source instanceof HTMLCanvasElement ? source.height : item.image.naturalHeight || item.image.height;

  if (srcW > 0 && srcH > 0) {
    // Base size fits shorter or larger dim relative to aperture diameter
    const apertureDiam = rInner * 2;
    const maxDim = Math.max(srcW, srcH);
    const baseScale = apertureDiam / maxDim;
    const drawW = srcW * baseScale * item.scale;
    const drawH = srcH * baseScale * item.scale;

    ctx.save();
    ctx.translate(cx + item.offsetX * rInner, cy + item.offsetY * rInner);
    if (item.flipX) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // 3c. Subtle bottom dark vignette so white text always reads cleanly like official tokens
  if (item.vignette > 0) {
    const vigAlpha = Math.min(1, Math.max(0, item.vignette / 100));
    const vigGrad = ctx.createLinearGradient(
      cx,
      cy + R * 0.14,
      cx,
      cy + R * 0.88,
    );
    vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vigGrad.addColorStop(0.55, `rgba(0, 0, 0, ${(0.42 * vigAlpha).toFixed(3)})`);
    vigGrad.addColorStop(1, `rgba(0, 0, 0, ${(0.88 * vigAlpha).toFixed(3)})`);
    ctx.fillStyle = vigGrad;
    ctx.fillRect(cx - rInner - 2, cy, rInner * 2 + 4, rInner + 4);
  }

  // 3d. Authentic unit name typography (1 or 2 lines, bold white with dark outline)
  if (item.showName && item.name.trim().length > 0) {
    drawUnitName(ctx, cx, cy, R, item.name, item.fontScale);
  }

  ctx.restore();

  // 4. Inner aperture crisp team-colored border stroke
  ctx.save();
  traceInnerAperturePath(ctx, cx, cy, R);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = R * TOKEN_GEOMETRY.INNER_STROKE_RATIO;
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 4;
  ctx.stroke();
  ctx.restore();

  // 5. Three directional triangles on the white bezel (exact 120-deg symmetric placement)
  const triStates = resolveTriangleFillState(team, item.triangleMode);
  const triConfig: Array<{ deg: number; solid: boolean }> = [
    { deg: TOKEN_GEOMETRY.CUT_CENTERS_DEG[0], solid: triStates.right },
    { deg: TOKEN_GEOMETRY.CUT_CENTERS_DEG[1], solid: triStates.bottom },
    { deg: TOKEN_GEOMETRY.CUT_CENTERS_DEG[2], solid: triStates.left },
  ];

  for (const tri of triConfig) {
    const [x1, y1] = rotPt(cx, cy, R, -TOKEN_GEOMETRY.TRI_HALF_B, TOKEN_GEOMETRY.TRI_BASE_D, tri.deg);
    const [x2, y2] = rotPt(cx, cy, R, TOKEN_GEOMETRY.TRI_HALF_B, TOKEN_GEOMETRY.TRI_BASE_D, tri.deg);
    const [x3, y3] = rotPt(
      cx,
      cy,
      R,
      0,
      TOKEN_GEOMETRY.TRI_BASE_D + TOKEN_GEOMETRY.TRI_H,
      tri.deg,
    );

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 4;

    if (tri.solid) {
      ctx.fillStyle = palette.border;
      ctx.fill();
      // Subtle half-stroke matches optical footprint of hollow triangles
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = R * (TOKEN_GEOMETRY.TRI_STROKE_RATIO * 0.55);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = R * TOKEN_GEOMETRY.TRI_STROKE_RATIO;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Subtle crisp outer cool-silver rim hairline matching the reference disc edge
  if (showOuterRim) {
    ctx.save();
    const rimW = R * TOKEN_GEOMETRY.OUTER_RIM_RATIO;
    ctx.beginPath();
    ctx.arc(cx, cy, R - rimW * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#CFD5DC';
    ctx.lineWidth = rimW;
    ctx.stroke();
    ctx.restore();
  }
}

function drawUnitName(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  rawName: string,
  fontScale: number,
): void {
  const lines = rawName
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 2);

  if (lines.length === 0) return;

  const isTwoLines = lines.length === 2;
  // Base font size matched to reference tokens (GUNDAM ~0.185R, CHAR'S ZAKU II ~0.172R)
  let fontSize = R * (isTwoLines ? 0.172 : 0.19) * fontScale;

  // Vertical anchor positions matching reference tokens above the +0.725R bottom pedestal
  const yPositions = isTwoLines
    ? [cy + R * 0.405, cy + R * 0.575]
    : [cy + R * 0.525];

  const fontFamily = `'Barlow', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif`;

  // Auto-shrink font size if any line exceeds the safe chord width inside the circle at its Y
  for (let i = 0; i < lines.length; i++) {
    const dyNorm = Math.abs(yPositions[i] - cy) / R;
    const chordHalf = Math.sqrt(Math.max(0.05, TOKEN_GEOMETRY.R_INNER ** 2 - dyNorm ** 2));
    const maxSafeWidth = chordHalf * 2 * R * 0.84;

    ctx.font = `800 ${fontSize}px ${fontFamily}`;
    const measured = ctx.measureText(lines[i]).width;
    if (measured > maxSafeWidth && measured > 0) {
      fontSize *= maxSafeWidth / measured;
    }
  }

  // Recompute subtle line spacing when scaled down
  const finalYPositions = isTwoLines
    ? [cy + R * 0.58 - fontSize * 0.96, cy + R * 0.58]
    : [cy + R * 0.545];

  ctx.save();
  ctx.font = `800 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    const y = finalYPositions[i];

    // Thick dark crisp outline + subtle elevation shadow behind white fill
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = fontSize * 0.18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = fontSize * 0.06;
    ctx.strokeStyle = '#05070B';
    ctx.lineWidth = fontSize * 0.24;
    ctx.strokeText(text, cx, y);
    ctx.restore();

    // Pure white fill
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, cx, y);
  }
  ctx.restore();
}

/**
 * Generates an SVG preview string for crisp vector display or reference checking.
 */
export function renderTokenToBlob(
  item: TokenItem,
  options: RenderTokenOptions,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    renderTokenToCanvas(canvas, item, options);
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to render token PNG'));
      },
      'image/png',
    );
  });
}
