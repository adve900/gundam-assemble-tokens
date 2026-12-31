import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { PrintSheetSettings, TokenItem } from '../types';
import { buildPrintSheets } from '../lib/printSheet';

interface PrintModalProps {
  open: boolean;
  items: TokenItem[];
  onClose: () => void;
}

export const PrintModal: React.FC<PrintModalProps> = ({ open, items, onClose }) => {
  const [settings, setSettings] = useState<PrintSheetSettings>({
    paper: 'a4',
    diameterMm: 30,
    gapMm: 4,
    copiesPerItem: 1,
    includeCutMarks: true,
    bothTeams: false,
    bleedMm: 0.5,
  });
  const [pageIdx, setPageIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  // Build lightweight 150 DPI preview synchronously so controls stay silky smooth
  const previewResult = useMemo(() => {
    if (!open || items.length === 0) return null;
    return buildPrintSheets(items, settings, 150);
  }, [open, items, settings]);

  useEffect(() => {
    if (previewResult && pageIdx >= previewResult.pages.length) {
      setPageIdx(0);
    }
  }, [previewResult, pageIdx]);

  // Mount preview canvas into container
  useEffect(() => {
    const container = previewContainerRef.current;
    if (!container || !previewResult) return;
    container.innerHTML = '';
    const canvas = previewResult.pages[pageIdx];
    if (canvas) {
      canvas.className = 'print-sheet-preview-canvas';
      container.appendChild(canvas);
    }
  }, [previewResult, pageIdx]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleDownload300Dpi = async () => {
    setExporting(true);
    try {
      const hiRes = buildPrintSheets(items, settings, 300);
      for (let i = 0; i < hiRes.pages.length; i++) {
        const canvas = hiRes.pages[i];
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png'),
        );
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const pageSuffix = hiRes.pages.length > 1 ? `_p${i + 1}` : '';
        a.download = `gundam-assemble-timeline-${settings.paper}-${settings.diameterMm}mm-300dpi${pageSuffix}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } finally {
      setExporting(false);
    }
  };

  const handleDirectPrint = () => {
    setExporting(true);
    try {
      const hiRes = buildPrintSheets(items, settings, 300);
      const dataUrls = hiRes.pages.map((c) => c.toDataURL('image/png'));
      const win = window.open('', '_blank');
      if (!win) {
        alert('浏览器拦截了打印窗口，请允许弹窗或直接下载 300 DPI 图片打印。');
        return;
      }
      const paperCss = settings.paper === 'a4' ? '210mm 297mm' : '215.9mm 279.4mm';
      win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>高达汇战 Timeline 指示物打印拼版</title>
  <style>
    @page { size: ${paperCss}; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #fff; }
    .sheet { width: ${settings.paper === 'a4' ? '210mm' : '215.9mm'}; height: ${settings.paper === 'a4' ? '297mm' : '279.4mm'}; page-break-after: always; display: block; }
    .sheet:last-child { page-break-after: auto; }
    img { width: 100%; height: 100%; display: block; }
  </style>
</head>
<body>
  ${dataUrls.map((src) => `<div class="sheet"><img src="${src}" /></div>`).join('')}
  <script>
    window.onload = () => { setTimeout(() => { window.print(); }, 250); };
  </script>
</body>
</html>`);
      win.document.close();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="print-modal-title">300 DPI 实尺寸打印拼版</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭打印拼版窗口"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="print-sidebar">
            <div className="control-block">
              <label className="control-label">纸张规格</label>
              <div className="segmented">
                <button
                  type="button"
                  className={settings.paper === 'a4' ? 'is-active' : ''}
                  onClick={() => setSettings((s) => ({ ...s, paper: 'a4' }))}
                >
                  A4
                </button>
                <button
                  type="button"
                  className={settings.paper === 'letter' ? 'is-active' : ''}
                  onClick={() => setSettings((s) => ({ ...s, paper: 'letter' }))}
                >
                  Letter
                </button>
              </div>
            </div>

            <div className="control-block">
              <label className="control-label">
                指示物直径
                <span className="control-value">{settings.diameterMm} mm</span>
              </label>
              <div className="segmented">
                {[25, 30, 30.5, 32].map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    className={settings.diameterMm === mm ? 'is-active' : ''}
                    onClick={() => setSettings((s) => ({ ...s, diameterMm: mm }))}
                  >
                    {mm}
                  </button>
                ))}
              </div>
              <p className="control-hint">
                高达汇战官方标准及常见 30mm 保护壳推荐 30 mm 或 30.5 mm。
              </p>
            </div>

            <div className="control-block">
              <label className="control-label">每台机体份数</label>
              <div className="segmented">
                {[1, 2, 4].map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={settings.copiesPerItem === c ? 'is-active' : ''}
                    onClick={() => setSettings((s) => ({ ...s, copiesPerItem: c }))}
                  >
                    ×{c}
                  </button>
                ))}
              </div>
            </div>

            <div className="control-block">
              <label className="control-label">
                裁切出血边
                <span className="control-value">{settings.bleedMm} mm</span>
              </label>
              <input
                type="range"
                min={0}
                max={2}
                step={0.5}
                value={settings.bleedMm}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, bleedMm: Number(e.target.value) }))
                }
              />
            </div>

            <div className="control-block">
              <label className="switch-row">
                <span>同时排版红蓝双阵营</span>
                <input
                  type="checkbox"
                  checked={settings.bothTeams}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, bothTeams: e.target.checked }))
                  }
                />
              </label>
              <label className="switch-row">
                <span>显示圆形裁切线与十字定位</span>
                <input
                  type="checkbox"
                  checked={settings.includeCutMarks}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, includeCutMarks: e.target.checked }))
                  }
                />
              </label>
            </div>

            {previewResult && (
              <div className="print-summary">
                <div>
                  <span>排版阵列</span>
                  <strong>
                    {previewResult.cols} × {previewResult.rows}（每页 {previewResult.tokensPerPage} 枚）
                  </strong>
                </div>
                <div>
                  <span>本次总计</span>
                  <strong>
                    {previewResult.totalTokens} 枚 / {previewResult.pages.length} 页
                  </strong>
                </div>
              </div>
            )}

            <div className="print-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={exporting || items.length === 0}
                onClick={handleDownload300Dpi}
              >
                <Download size={16} />
                {exporting ? '正在生成 300 DPI...' : '下载 300 DPI 拼版图'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={exporting || items.length === 0}
                onClick={handleDirectPrint}
              >
                <Printer size={16} />
                直接打印 / 另存 PDF
              </button>
            </div>
          </div>

          <div className="print-preview-area">
            {previewResult && previewResult.pages.length > 1 && (
              <div className="print-pager">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={pageIdx === 0}
                  onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                >
                  上一页
                </button>
                <span className="tabular-nums">
                  第 {pageIdx + 1} / {previewResult.pages.length} 页
                </span>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={pageIdx >= previewResult.pages.length - 1}
                  onClick={() =>
                    setPageIdx((p) => Math.min(previewResult.pages.length - 1, p + 1))
                  }
                >
                  下一页
                </button>
              </div>
            )}
            <div ref={previewContainerRef} className="print-sheet-frame" />
          </div>
        </div>
      </div>
    </div>
  );
};
