import type { FactionTeam, RwsNotchMode, TokenItem, TriangleMode } from '../types';

/**
 * Exact sub-pixel verified geometry of BOTH official Gundam Assemble token borders
 * (normalized to outer white disc radius R = 1.0, center at (0, 0), guaranteeing
 * 100% identical physical diameter across Timeline and RWS Funnel tokens).
 *
 * 1. Timeline Token (3-fold rotational symmetry):
 *    - Outer white disc: R = 1.000
 *    - Inner circular aperture: r = 0.875
 *    - 3 symmetric cutouts at -30 deg (2 o'clock), +90 deg (6 o'clock), +210 deg (10 o'clock)
 *    - Half-angle 19.8 deg, chord distance 0.725, chord half-width 0.275
 *    - 3 triangles at base distance 0.774, half-base 0.122, height 0.110
 *    - Blue: right solid; Red: left solid
 *
 * 2. Remote Weapon System / Funnel Token (RWS):
 *    - Outer white disc: R = 1.000 (exact same size as Timeline Token!)
 *    - Outer white margin: 0.924 .. 1.000
 *    - Thick metallic conic-gradient colored ring: 0.782 .. 0.924
 *    - Single asymmetric inner chord tab: chord distance 0.650, half-angle 28.5 deg, radial step walls
 *    - Red RWS: tab centered at 210 deg (upper-left) with warm coral highlight at ~130 deg & dark ruby fold at ~210 deg
 *    - Blue RWS: tab centered at 30 deg (lower-right, 180 deg symmetry) with sky-blue highlight at ~312 deg & dark navy fold at ~32 deg
 *    - Crisp luminous inner rim bevel along the inner aperture path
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

export const RWS_GEOMETRY = {
  R_OUTER: 1.0,
  R_RING_OUTER: 0.924,
  R_RING_INNER: 0.782,
  CHORD_D: 0.65,
  HALF_ANG_DEG: 28.5,
  INNER_BEVEL_RATIO: 0.017,
  INNER_GLINT_RATIO: 0.007,
  OUTER_RIM_RATIO: 0.009,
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
 * Traces the exact 3-fold sculpted Timeline inner aperture path.
 */
export function traceTimelineAperturePath(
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

    ctx.arc(cx, cy, rInner, startRad, endRad, false);

    const [x1, y1] = rotPt(cx, cy, R, wIn, d, currCenter);
    const [x2, y2] = rotPt(cx, cy, R, -wIn, d, currCenter);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.closePath();
}

/**
 * Traces the exact RWS Funnel inner aperture path (circle with single beveled chord tab).
 * Does NOT call beginPath() if subPathOnly is true so it can be combined into an evenodd ring!
 */
export function traceRwsAperturePath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  notchCenterDeg: number,
  subPathOnly = false,
): void {
  const rIn = RWS_GEOMETRY.R_RING_INNER * R;
  const halfAng = RWS_GEOMETRY.HALF_ANG_DEG;
  const chordEndR = (RWS_GEOMETRY.CHORD_D * R) / Math.cos(degToRad(halfAng));

  const startRad = degToRad(notchCenterDeg + halfAng);
  const endRad = degToRad(notchCenterDeg - halfAng + 360);

  const rad1 = degToRad(notchCenterDeg - halfAng);
  const rad2 = degToRad(notchCenterDeg + halfAng);
  const x1 = cx + chordEndR * Math.cos(rad1);
  const y1 = cy + chordEndR * Math.sin(rad1);
  const x2 = cx + chordEndR * Math.cos(rad2);
  const y2 = cy + chordEndR * Math.sin(rad2);

  if (!subPathOnly) {
    ctx.beginPath();
  } else {
    ctx.moveTo(cx + rIn * Math.cos(startRad), cy + rIn * Math.sin(startRad));
  }
  ctx.arc(cx, cy, rIn, startRad, endRad, false);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.closePath();
}

function resolveRwsNotchCenterDeg(team: FactionTeam, mode: RwsNotchMode): number {
  if (mode === 'top-left') return 210;
  if (mode === 'bottom-right') return 30;
  // Authentic official RWS reference default: Red = upper-left (210 deg), Blue = lower-right (30 deg)
  return team === 'red' ? 210 : 30;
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
  return team === 'blue'
    ? { right: true, bottom: false, left: false }
    : { right: false, bottom: false, left: true };
}

function createRwsMetallicGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  team: FactionTeam,
): CanvasGradient {
  // Use native conic gradient when available for exact 360-deg reference specular sweep
  if (typeof ctx.createConicGradient === 'function') {
    const conic = ctx.createConicGradient(0, cx, cy);
    if (team === 'red') {
      // Exact stops sampled from official Red RWS ring (0 deg = 3 o'clock, clockwise)
      conic.addColorStop(0.0, '#E10318');
      conic.addColorStop(0.055, '#C40610');
      conic.addColorStop(0.11, '#8A0605'); // lower-right deep metallic ruby sheen
      conic.addColorStop(0.165, '#BF050A');
      conic.addColorStop(0.21, '#E61316');
      conic.addColorStop(0.285, '#EE6B3B');
      conic.addColorStop(0.36, '#F48C5C'); // lower-left bright warm coral specular highlight
      conic.addColorStop(0.435, '#EE6637');
      conic.addColorStop(0.5, '#E20E14');
      conic.addColorStop(0.583, '#7C0004'); // upper-left chord tab deep crimson shadow
      conic.addColorStop(0.665, '#E40216');
      conic.addColorStop(0.84, '#E7041A');
      conic.addColorStop(1.0, '#E10318');
    } else {
      // Exact stops sampled from official Blue RWS ring (180-deg lighting counterpart)
      conic.addColorStop(0.0, '#046BB8');
      conic.addColorStop(0.088, '#013B6B'); // lower-right chord tab deep navy shadow
      conic.addColorStop(0.168, '#027BC5');
      conic.addColorStop(0.37, '#0280CE');
      conic.addColorStop(0.535, '#0272B9');
      conic.addColorStop(0.61, '#013F74'); // upper-left deep metallic navy sheen
      conic.addColorStop(0.695, '#006AB8');
      conic.addColorStop(0.79, '#349ADA');
      conic.addColorStop(0.865, '#6FB2E5'); // upper-right bright ice-blue specular highlight
      conic.addColorStop(0.935, '#228DD2');
      conic.addColorStop(1.0, '#046BB8');
    }
    return conic;
  }

  // Fallback linear gradient for legacy engines without createConicGradient
  const lin = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  if (team === 'red') {
    lin.addColorStop(0, '#8A0005');
    lin.addColorStop(0.5, '#E6091B');
    lin.addColorStop(1, '#F28655');
  } else {
    lin.addColorStop(0, '#6FB2E5');
    lin.addColorStop(0.5, '#007CC6');
    lin.addColorStop(1, '#013B6B');
  }
  return lin;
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
 * Renders either the HD Gundam Assemble Timeline Token or RWS Funnel Token
 * onto any HTMLCanvasElement at identical outer physical dimensions.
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
  const isRws = item.tokenKind === 'rws';
  const cx = size / 2;
  const cy = size / 2;

  // Compute outer white disc radius R (IDENTICAL across Timeline and RWS tokens!)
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

  // 2. Outer white token disc (with optional display drop shadow)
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

  const notchCenterDeg = resolveRwsNotchCenterDeg(team, item.rwsNotchMode);
  const rInner = (isRws ? RWS_GEOMETRY.R_RING_INNER : TOKEN_GEOMETRY.R_INNER) * R;

  // 3. Clipped inner aperture: backdrop + user image + optional vignette + optional unit name
  ctx.save();
  if (isRws) {
    traceRwsAperturePath(ctx, cx, cy, R, notchCenterDeg, false);
  } else {
    traceTimelineAperturePath(ctx, cx, cy, R);
  }
  ctx.clip();

  // 3a. Inner backdrop
  if (item.backdropStyle === 'rws-gray') {
    const grad = ctx.createRadialGradient(cx, cy, rInner * 0.06, cx, cy, rInner * 1.05);
    grad.addColorStop(0, '#9DA4AC');
    grad.addColorStop(0.58, '#838B94');
    grad.addColorStop(1, '#5D6670');
    ctx.fillStyle = grad;
  } else if (item.backdropStyle === 'team') {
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
  } else {
    ctx.fillStyle = '#11161F';
  }
  ctx.fillRect(cx - rInner - 4, cy - rInner - 4, rInner * 2 + 8, rInner * 2 + 8);

  // 3b. Portrait / funnel artwork
  const source: CanvasImageSource =
    item.removeBg && item.processedCanvas ? item.processedCanvas : item.image;
  const srcW =
    source instanceof HTMLCanvasElement
      ? source.width
      : item.image.naturalWidth || item.image.width;
  const srcH =
    source instanceof HTMLCanvasElement
      ? source.height
      : item.image.naturalHeight || item.image.height;

  if (srcW > 0 && srcH > 0) {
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

  // 3c. Optional bottom dark vignette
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

  // 3d. Unit / Weapon name typography (default ON for Timeline, optional for RWS)
  if (item.showName && item.name.trim().length > 0) {
    drawUnitName(ctx, cx, cy, R, rInner, item.name, item.fontScale, isRws);
  }

  ctx.restore();

  // 4. Frame overlay specific to token kind
  if (isRws) {
    renderRwsFrame(ctx, cx, cy, R, team, notchCenterDeg);
  } else {
    renderTimelineFrame(ctx, cx, cy, R, team, item.triangleMode);
  }

  // 5. Subtle crisp outer cool-silver rim hairline
  if (showOuterRim) {
    ctx.save();
    const rimRatio = isRws ? RWS_GEOMETRY.OUTER_RIM_RATIO : TOKEN_GEOMETRY.OUTER_RIM_RATIO;
    const rimW = R * rimRatio;
    ctx.beginPath();
    ctx.arc(cx, cy, R - rimW * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = isRws ? '#C6CCD4' : '#CFD5DC';
    ctx.lineWidth = rimW;
    ctx.stroke();
    ctx.restore();
  }
}

function renderTimelineFrame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  team: FactionTeam,
  triangleMode: TriangleMode,
): void {
  const palette = TEAM_PALETTES[team];

  // Inner aperture crisp team-colored border stroke
  ctx.save();
  traceTimelineAperturePath(ctx, cx, cy, R);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = R * TOKEN_GEOMETRY.INNER_STROKE_RATIO;
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 4;
  ctx.stroke();
  ctx.restore();

  // Three directional triangles on the white bezel (exact 120-deg symmetric placement)
  const triStates = resolveTriangleFillState(team, triangleMode);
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
}

function renderRwsFrame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  team: FactionTeam,
  notchCenterDeg: number,
): void {
  const rRingOuter = RWS_GEOMETRY.R_RING_OUTER * R;

  // 1. Thick metallic conic-gradient colored ring (outer circle minus inner beveled aperture via evenodd)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rRingOuter, 0, Math.PI * 2, false);
  traceRwsAperturePath(ctx, cx, cy, R, notchCenterDeg, true);
  ctx.fillStyle = createRwsMetallicGradient(ctx, cx, cy, R, team);
  ctx.fill('evenodd');
  ctx.restore();

  // 2. Luminous pastel-tinted metallic inner bevel rim along the inner sculpted edge
  ctx.save();
  traceRwsAperturePath(ctx, cx, cy, R, notchCenterDeg, false);
  ctx.strokeStyle =
    team === 'red' ? 'rgba(255, 214, 200, 0.88)' : 'rgba(210, 236, 255, 0.88)';
  ctx.lineWidth = R * RWS_GEOMETRY.INNER_BEVEL_RATIO;
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 4;
  ctx.stroke();

  // Fine bright inner white crisp edge glint
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = R * RWS_GEOMETRY.INNER_GLINT_RATIO;
  ctx.stroke();
  ctx.restore();
}

function drawUnitName(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  rInner: number,
  rawName: string,
  fontScale: number,
  isRws: boolean,
): void {
  const lines = rawName
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 2);

  if (lines.length === 0) return;

  const isTwoLines = lines.length === 2;
  const scaleFactor = isRws ? 0.88 : 1.0;
  let fontSize = R * (isTwoLines ? 0.172 : 0.19) * fontScale * scaleFactor;

  const yBottomAnchor = isRws ? cy + R * 0.52 : cy + R * 0.58;
  const yPositions = isTwoLines
    ? [yBottomAnchor - fontSize * 0.96, yBottomAnchor]
    : [isRws ? cy + R * 0.50 : cy + R * 0.545];

  const fontFamily = `'Barlow', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  const rInnerNorm = rInner / R;

  for (let i = 0; i < lines.length; i++) {
    const dyNorm = Math.abs(yPositions[i] - cy) / R;
    const chordHalf = Math.sqrt(Math.max(0.05, rInnerNorm ** 2 - dyNorm ** 2));
    const maxSafeWidth = chordHalf * 2 * R * 0.82;

    ctx.font = `800 ${fontSize}px ${fontFamily}`;
    const measured = ctx.measureText(lines[i]).width;
    if (measured > maxSafeWidth && measured > 0) {
      fontSize *= maxSafeWidth / measured;
    }
  }

  const finalYPositions = isTwoLines
    ? [yBottomAnchor - fontSize * 0.96, yBottomAnchor]
    : [isRws ? cy + R * 0.50 : cy + R * 0.545];

  ctx.save();
  ctx.font = `800 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    const y = finalYPositions[i];

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = fontSize * 0.18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = fontSize * 0.06;
    ctx.strokeStyle = '#05070B';
    ctx.lineWidth = fontSize * 0.24;
    ctx.strokeText(text, cx, y);
    ctx.restore();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, cx, y);
  }
  ctx.restore();
}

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
