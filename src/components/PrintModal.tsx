import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Minus, Plus, Printer, X } from 'lucide-react';
import type { PrintSheetSettings, TokenItem } from '../types';
import { buildPrintSheets } from '../lib/printSheet';
import { TokenCanvas } from './TokenCanvas';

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
    copiesById: {},
    includeCutMarks: true,
    bothTeams: false,
    bleedMm: 0.5,
  });
  const [pageIdx, setPageIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  // Sync new queue items into copiesById while preserving existing per-item counts
  useEffect(() => {
    setSettings((prev) => {
      let changed = false;
      const nextMap: Record<string, number> = { ...prev.copiesById };
      const validIds = new Set(items.map((it) => it.id));

      for (const it of items) {
        if (nextMap[it.id] === undefined) {
          nextMap[it.id] = prev.copiesPerItem;
          changed = true;
        }
      }
      for (const key of Object.keys(nextMap)) {
        if (!validIds.has(key)) {
          delete nextMap[key];
          changed = true;
        }
      }
      return changed ? { ...prev, copiesById: nextMap } : prev;
    });
  }, [items]);

  const getItemCopies = (id: string) =>
    settings.copiesById[id] !== undefined ? settings.copiesById[id] : settings.copiesPerItem;

  const setItemCopies = (id: string, value: number) => {
    const clamped = Math.max(0, Math.min(99, Math.floor(Number.isFinite(value) ? value : 0)));
    setSettings((prev) => ({
      ...prev,
      copiesById: {
        ...prev.copiesById,
        [id]: clamped,
      },
    }));
  };

  const setAllCopies = (count: number) => {
    const nextMap: Record<string, number> = {};
    for (const it of items) {
      nextMap[it.id] = count;
    }
    setSettings((prev) => ({
      ...prev,
      copiesPerItem: count,
      copiesById: nextMap,
    }));
  };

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

  const totalTokens = previewResult?.totalTokens ?? 0;

  const handleDownload300Dpi = async () => {
    if (totalTokens === 0) return;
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
        a.download = `gundam-assemble-${settings.paper}-${settings.diameterMm}mm-300dpi${pageSuffix}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } finally {
      setExporting(false);
    }
  };

  const handleDirectPrint = () => {
    if (totalTokens === 0) return;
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
  <title>高达汇战指示物打印拼版</title>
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

  const allSameCount =
    items.length > 0 &&
    items.every((it) => getItemCopies(it.id) === getItemCopies(items[0].id))
      ? getItemCopies(items[0].id)
      : null;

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
              <div className="print-copies-header">
                <label className="control-label">各指示物打印数量</label>
                <div className="print-quick-set" aria-label="批量统一份数">
                  {[1, 2, 4, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`text-action tabular-nums${allSameCount === n ? ' is-blue' : ''}`}
                      onClick={() => setAllCopies(n)}
                    >
                      全×{n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="print-item-list">
                {items.map((item) => {
                  const count = getItemCopies(item.id);
                  const displayName =
                    item.name.replace(/\n/g, ' ').trim() ||
                    (item.tokenKind === 'rws' ? '浮游炮指示物' : '未命名机体');
                  const metaText = `${item.team === 'blue' ? '蓝方' : '红方'} · ${
                    item.tokenKind === 'rws' ? '浮游炮' : '头像'
                  }`;
                  return (
                    <div
                      key={item.id}
                      className={`print-item-row${count === 0 ? ' is-muted' : ''}`}
                    >
                      <TokenCanvas
                        item={item}
                        displaySize={34}
                        renderSize={96}
                        includeShadow={false}
                        ariaLabel={displayName}
                      />
                      <div className="print-item-info">
                        <span className="print-item-name" title={displayName}>
                          {displayName}
                        </span>
                        <span className="print-item-meta">{metaText}</span>
                      </div>
                      <div className="qty-stepper" role="group" aria-label={`${displayName} 打印份数`}>
                        <button
                          type="button"
                          className="qty-btn"
                          disabled={count <= 0}
                          aria-label={`减少 ${displayName} 打印份数`}
                          onClick={() => setItemCopies(item.id, count - 1)}
                        >
                          <Minus size={13} />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          className="qty-input tabular-nums"
                          aria-label={`${displayName} 份数`}
                          value={count}
                          onChange={(e) =>
                            setItemCopies(
                              item.id,
                              e.target.value === '' ? 0 : Number(e.target.value),
                            )
                          }
                        />
                        <button
                          type="button"
                          className="qty-btn"
                          disabled={count >= 99}
                          aria-label={`增加 ${displayName} 打印份数`}
                          onClick={() => setItemCopies(item.id, count + 1)}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="control-hint">
                可单独设置每枚指示物的印数（设为 0 可跳过）；浮游炮通常可设为 4 到 6 枚。
              </p>
            </div>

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
                <span className="control-value tabular-nums">{settings.diameterMm} mm</span>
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
              <label className="control-label">
                裁切出血边
                <span className="control-value tabular-nums">{settings.bleedMm} mm</span>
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
                <span>同时排版红蓝双阵营（各按设定份数）</span>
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
                    {totalTokens} 枚 / {previewResult.pages.length} 页
                  </strong>
                </div>
              </div>
            )}

            <div className="print-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={exporting || totalTokens === 0}
                onClick={handleDownload300Dpi}
              >
                <Download size={16} />
                {exporting ? '正在生成 300 DPI...' : '下载 300 DPI 拼版图'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={exporting || totalTokens === 0}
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
            {totalTokens === 0 ? (
              <div className="print-empty-state">
                当前所有指示物打印份数均为 0，请在左侧调整至少一枚的打印数量。
              </div>
            ) : (
              <div ref={previewContainerRef} className="print-sheet-frame" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
