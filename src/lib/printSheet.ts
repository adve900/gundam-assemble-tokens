import type { FactionTeam, PrintSheetSettings, TokenItem } from '../types';
import { renderTokenToCanvas } from './tokenRenderer';

const PAPER_SIZES_MM: Record<'a4' | 'letter', { width: number; height: number; label: string }> = {
  a4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
  letter: { width: 215.9, height: 279.4, label: 'Letter (215.9 × 279.4 mm)' },
};

export interface PrintSheetResult {
  pages: HTMLCanvasElement[];
  tokensPerPage: number;
  cols: number;
  rows: number;
  totalTokens: number;
  paperLabel: string;
}

/**
 * Generates exact 300 DPI printable sheet(s) for tabletop 30mm / 30.5mm Gundam Assemble tokens.
 * 1 inch = 25.4 mm -> px = mm * (300 / 25.4).
 */
export function buildPrintSheets(
  items: TokenItem[],
  settings: PrintSheetSettings,
  dpi = 300,
): PrintSheetResult {
  const paper = PAPER_SIZES_MM[settings.paper];
  const mmToPx = (mm: number) => (mm * dpi) / 25.4;

  const pageW = Math.round(mmToPx(paper.width));
  const pageH = Math.round(mmToPx(paper.height));
  const marginMm = 12;

  const fullDiameterMm = settings.diameterMm + settings.bleedMm * 2;
  const pitchMm = fullDiameterMm + settings.gapMm;

  const usableW = paper.width - marginMm * 2;
  const usableH = paper.height - marginMm * 2 - 8; // 8mm footer info line

  const cols = Math.max(1, Math.floor((usableW + settings.gapMm) / pitchMm));
  const rows = Math.max(1, Math.floor((usableH + settings.gapMm) / pitchMm));
  const tokensPerPage = cols * rows;

  // Build flat list of print jobs (item + team) honoring per-token copy counts
  const jobs: Array<{ item: TokenItem; team: FactionTeam }> = [];
  for (const item of items) {
    const rawCount = settings.copiesById[item.id];
    const copies = Math.max(
      0,
      Math.min(99, Number.isFinite(rawCount) ? Math.floor(rawCount) : settings.copiesPerItem),
    );
    if (copies <= 0) continue;
    const teams: FactionTeam[] = settings.bothTeams ? ['blue', 'red'] : [item.team];
    for (const team of teams) {
      for (let c = 0; c < copies; c++) {
        jobs.push({ item, team });
      }
    }
  }

  const totalPages = Math.max(1, Math.ceil(jobs.length / tokensPerPage));
  const pages: HTMLCanvasElement[] = [];

  const tokenPx = Math.round(mmToPx(fullDiameterMm));
  const cutRadiusPx = mmToPx(settings.diameterMm / 2);
  const bleedRatio = settings.bleedMm / (settings.diameterMm / 2);

  // Cache rendered token canvases per (item.id + team) so duplicates are instant
  const tokenCache = new Map<string, HTMLCanvasElement>();
  const getTokenCanvas = (item: TokenItem, team: FactionTeam) => {
    const key = `${item.id}_${team}`;
    const existing = tokenCache.get(key);
    if (existing) return existing;
    const c = document.createElement('canvas');
    renderTokenToCanvas(c, item, {
      size: Math.max(tokenPx, 420),
      includeShadow: false,
      teamOverride: team,
      bleedRatio,
      showOuterRim: true,
    });
    tokenCache.set(key, c);
    return c;
  };

  // Center grid symmetrically on the page
  const gridTotalW = cols * fullDiameterMm + (cols - 1) * settings.gapMm;
  const startXmm = (paper.width - gridTotalW) / 2;
  const startYmm = marginMm;

  for (let p = 0; p < totalPages; p++) {
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = pageW;
    pageCanvas.height = pageH;
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) continue;

    // Pure white printable background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);

    const slice = jobs.slice(p * tokensPerPage, (p + 1) * tokensPerPage);
    for (let idx = 0; idx < slice.length; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cxPx = mmToPx(startXmm + col * pitchMm + fullDiameterMm / 2);
      const cyPx = mmToPx(startYmm + row * pitchMm + fullDiameterMm / 2);

      const { item, team } = slice[idx];
      const tokCanvas = getTokenCanvas(item, team);

      ctx.drawImage(
        tokCanvas,
        cxPx - tokenPx / 2,
        cyPx - tokenPx / 2,
        tokenPx,
        tokenPx,
      );

      // Optional crisp tabletop punch / cut guide ticks
      if (settings.includeCutMarks) {
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
        ctx.lineWidth = Math.max(1, dpi / 300);

        // Subtle dashed cut circle right at exact target diameter
        ctx.setLineDash([mmToPx(1.2), mmToPx(1.2)]);
        ctx.beginPath();
        ctx.arc(cxPx, cyPx, cutRadiusPx, 0, Math.PI * 2);
        ctx.stroke();

        // 4 short outer crosshair ticks at 12, 3, 6, 9 o'clock
        ctx.setLineDash([]);
        const tickStart = cutRadiusPx + mmToPx(settings.bleedMm + 0.6);
        const tickEnd = tickStart + mmToPx(1.8);
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          ctx.beginPath();
          ctx.moveTo(cxPx + dx * tickStart, cyPx + dy * tickStart);
          ctx.lineTo(cxPx + dx * tickEnd, cyPx + dy * tickEnd);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Minimal footer scale calibration line (includes a true 30mm verification ruler!)
    const footerY = pageH - mmToPx(7);
    ctx.save();
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${Math.round(mmToPx(2.8))}px 'Noto Sans SC', sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `高达汇战指示物（Timeline / 浮游炮等径） |  直径 ${settings.diameterMm} mm  |  300 DPI 实际尺寸打印 (请勾选 100% 原始比例)  |  第 ${p + 1} / ${totalPages} 页`,
      mmToPx(marginMm),
      footerY,
    );

    // 30 mm physical calibration scale bar on bottom right
    const barLen = mmToPx(30);
    const barX2 = pageW - mmToPx(marginMm);
    const barX1 = barX2 - barLen;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1.5, dpi / 200);
    ctx.beginPath();
    ctx.moveTo(barX1, footerY);
    ctx.lineTo(barX2, footerY);
    ctx.moveTo(barX1, footerY - mmToPx(1.4));
    ctx.lineTo(barX1, footerY + mmToPx(1.4));
    ctx.moveTo(barX2, footerY - mmToPx(1.4));
    ctx.lineTo(barX2, footerY + mmToPx(1.4));
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillText('30mm 校准尺', barX1 - mmToPx(2), footerY);
    ctx.restore();

    pages.push(pageCanvas);
  }

  return {
    pages,
    tokensPerPage,
    cols,
    rows,
    totalTokens: jobs.length,
    paperLabel: paper.label,
  };
}
