import { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ClipboardPaste,
  Copy,
  Download,
  FlipHorizontal2,
  FolderArchive,
  ImagePlus,
  Layers,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackdropStyle,
  ExportSettings,
  FactionTeam,
  RwsNotchMode,
  TokenItem,
  TokenKind,
  TriangleMode,
} from './types';
import {
  computeSmartFraming,
  detectSolidBorderBg,
  extractUnitName,
  loadImageFromUrl,
  removeEdgeBackground,
} from './lib/imageAuto';
import { renderTokenToBlob } from './lib/tokenRenderer';
import { TokenCanvas } from './components/TokenCanvas';
import { PrintModal } from './components/PrintModal';

function makeId(): string {
  return `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeFileSlug(name: string, fallback: string): string {
  const cleaned = name
    .replace(/\n/g, '_')
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/\s+/g, '_')
    .trim();
  return cleaned || fallback;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function createTokenFromImage(
  img: HTMLImageElement,
  originalSrc: string,
  sourceName: string,
  defaultTeam: FactionTeam,
  tokenKind: TokenKind,
  overrideName?: string,
): Promise<TokenItem> {
  const solidCheck = detectSolidBorderBg(img);
  const defaultTol = 32;
  const processedCanvas = solidCheck.recommended
    ? removeEdgeBackground(img, defaultTol)
    : null;
  const activeSource = processedCanvas ?? img;
  const cropMode = tokenKind === 'rws' ? 'fit' : 'bust';
  const framing = computeSmartFraming(activeSource, cropMode);

  return {
    id: makeId(),
    tokenKind,
    sourceName,
    originalSrc,
    image: img,
    processedCanvas,
    processedTolerance: defaultTol,
    name: overrideName ?? extractUnitName(sourceName),
    showName: tokenKind === 'timeline',
    fontScale: 1,
    team: defaultTeam,
    triangleMode: 'auto',
    rwsNotchMode: 'auto',
    offsetX: framing.offsetX,
    offsetY: framing.offsetY,
    scale: framing.scale,
    flipX: false,
    removeBg: solidCheck.recommended,
    bgTolerance: defaultTol,
    detectedSolidBg: solidCheck.recommended,
    vignette: tokenKind === 'timeline' ? 72 : 0,
    backdropStyle: tokenKind === 'rws' ? 'rws-gray' : 'team',
    cropMode,
  };
}

export default function App() {
  const [items, setItems] = useState<TokenItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [defaultTokenKind, setDefaultTokenKind] = useState<TokenKind>('timeline');
  const [previewMode, setPreviewMode] = useState<'single' | 'dual'>('dual');
  const [stageBg, setStageBg] = useState<'grid' | 'light' | 'dark'>('grid');
  const [exportSettings, setExportSettings] = useState<ExportSettings>({
    size: 1024,
    includeShadow: false,
    bothTeams: false,
  });
  const [dragActive, setDragActive] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(640);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const nextTeamRef = useRef<FactionTeam>('blue');
  const defaultKindRef = useRef<TokenKind>('timeline');

  useEffect(() => {
    defaultKindRef.current = defaultTokenKind;
  }, [defaultTokenKind]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Preload 3 crisp examples: Blue Timeline, Red Timeline, and RWS Funnel so users can inspect both borders immediately
  useEffect(() => {
    let cancelled = false;
    async function loadInitialSamples() {
      try {
        const [blueImg, redImg, funnelImg] = await Promise.all([
          loadImageFromUrl('./samples/sample-blue.jpg'),
          loadImageFromUrl('./samples/sample-red.jpg'),
          loadImageFromUrl('./samples/sample-funnel.svg'),
        ]);
        if (cancelled) return;

        const blueItem = await createTokenFromImage(
          blueImg,
          './samples/sample-blue.jpg',
          'GUNDAM.jpg',
          'blue',
          'timeline',
          'GUNDAM',
        );
        blueItem.scale = 1.15;
        blueItem.offsetY = 0.08;

        const redItem = await createTokenFromImage(
          redImg,
          './samples/sample-red.jpg',
          'CHARS_ZAKU_II.jpg',
          'red',
          'timeline',
          "CHAR'S\nZAKU II",
        );
        redItem.scale = 1.16;
        redItem.offsetY = 0.08;

        const rwsItem = await createTokenFromImage(
          funnelImg,
          './samples/sample-funnel.svg',
          'RWS_FUNNEL.svg',
          'red',
          'rws',
          'RWS FUNNEL',
        );
        rwsItem.scale = 1.12;
        rwsItem.offsetX = 0;
        rwsItem.offsetY = 0.04;

        setItems([blueItem, redItem, rwsItem]);
        setSelectedId(blueItem.id);
      } catch {
        // Allow clean empty workspace if samples cannot be fetched
      }
    }
    loadInitialSamples();
    return () => {
      cancelled = true;
    };
  }, []);

  // Responsive canvas display size tracking
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setStageWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeItem = items.find((it) => it.id === selectedId) ?? items[0] ?? null;

  const updateItem = useCallback(
    (id: string, updater: (prev: TokenItem) => TokenItem) => {
      setItems((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
    },
    [],
  );

  const patchActive = useCallback(
    (patch: Partial<TokenItem>) => {
      if (!activeItem) return;
      updateItem(activeItem.id, (prev) => ({ ...prev, ...patch }));
    },
    [activeItem, updateItem],
  );

  // Switching an item's token kind also updates sensible defaults (backdrop, text visibility, vignette)
  const handleSwitchTokenKind = (nextKind: TokenKind) => {
    setDefaultTokenKind(nextKind);
    if (!activeItem) return;
    updateItem(activeItem.id, (prev) => {
      if (prev.tokenKind === nextKind) return prev;
      return {
        ...prev,
        tokenKind: nextKind,
        showName: nextKind === 'timeline',
        vignette: nextKind === 'timeline' ? 72 : 0,
        backdropStyle: nextKind === 'rws' ? 'rws-gray' : 'team',
      };
    });
  };

  const handleToggleRemoveBg = (enabled: boolean) => {
    if (!activeItem) return;
    updateItem(activeItem.id, (prev) => {
      let processedCanvas = prev.processedCanvas;
      if (enabled && (!processedCanvas || prev.processedTolerance !== prev.bgTolerance)) {
        processedCanvas = removeEdgeBackground(prev.image, prev.bgTolerance);
      }
      const nextSource = enabled && processedCanvas ? processedCanvas : prev.image;
      const framing = computeSmartFraming(nextSource, prev.cropMode);
      return {
        ...prev,
        removeBg: enabled,
        processedCanvas,
        processedTolerance: prev.bgTolerance,
        scale: framing.scale,
        offsetX: framing.offsetX,
        offsetY: framing.offsetY,
      };
    });
  };

  const handleToleranceChange = (tolerance: number) => {
    if (!activeItem) return;
    updateItem(activeItem.id, (prev) => {
      const processedCanvas = prev.removeBg
        ? removeEdgeBackground(prev.image, tolerance)
        : prev.processedCanvas;
      return {
        ...prev,
        bgTolerance: tolerance,
        processedCanvas,
        processedTolerance: prev.removeBg ? tolerance : prev.processedTolerance,
      };
    });
  };

  const handleAutoFrame = (mode: 'bust' | 'fit') => {
    if (!activeItem) return;
    updateItem(activeItem.id, (prev) => {
      const source = prev.removeBg && prev.processedCanvas ? prev.processedCanvas : prev.image;
      const framing = computeSmartFraming(source, mode);
      return {
        ...prev,
        cropMode: mode,
        scale: framing.scale,
        offsetX: framing.offsetX,
        offsetY: framing.offsetY,
      };
    });
  };

  // Ingest one or many image files automatically using the current active token kind
  const ingestFiles = useCallback(
    async (fileList: FileList | File[], replaceActiveId?: string) => {
      const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) {
        showToast('请放入 PNG、JPG、SVG 或 WebP 格式图片');
        return;
      }

      setBusyAction('ingest');
      try {
        const created: TokenItem[] = [];
        for (const file of imageFiles) {
          const url = URL.createObjectURL(file);
          try {
            const img = await loadImageFromUrl(url);
            const existing = replaceActiveId
              ? items.find((i) => i.id === replaceActiveId)
              : null;
            const kind: TokenKind = existing ? existing.tokenKind : defaultKindRef.current;
            const team: FactionTeam = existing ? existing.team : nextTeamRef.current;
            if (!replaceActiveId) {
              nextTeamRef.current = team === 'blue' ? 'red' : 'blue';
            }
            const token = await createTokenFromImage(img, url, file.name, team, kind);
            created.push(token);
          } catch {
            URL.revokeObjectURL(url);
          }
        }

        if (created.length === 0) {
          showToast('未能读取图片文件，请重试');
          return;
        }

        if (replaceActiveId && created.length === 1) {
          const replacement = created[0];
          setItems((prev) =>
            prev.map((it) => {
              if (it.id !== replaceActiveId) return it;
              if (it.originalSrc.startsWith('blob:')) URL.revokeObjectURL(it.originalSrc);
              return { ...replacement, id: it.id, team: it.team, tokenKind: it.tokenKind };
            }),
          );
          showToast(`已替换图片并自动构图${replacement.removeBg ? '（已自动去白底）' : ''}`);
        } else {
          setItems((prev) => [...prev, ...created]);
          setSelectedId(created[0].id);
          const autoBgCount = created.filter((c) => c.removeBg).length;
          const kindLabel = created[0].tokenKind === 'rws' ? '浮游炮' : 'Timeline';
          showToast(
            created.length === 1
              ? `已自动生成${kindLabel}指示物${autoBgCount > 0 ? '并去除白底' : ''}`
              : `已批量生成 ${created.length} 枚${kindLabel}指示物${autoBgCount > 0 ? `（${autoBgCount} 张自动去白底）` : ''}`,
          );
        }
      } finally {
        setBusyAction(null);
      }
    },
    [items, showToast],
  );

  // Global drag-and-drop + Ctrl+V clipboard paste support
  useEffect(() => {
    let dragCounter = 0;

    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        dragCounter++;
        setDragActive(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDragLeave = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        dragCounter = Math.max(0, dragCounter - 1);
        if (dragCounter === 0) setDragActive(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setDragActive(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        ingestFiles(e.dataTransfer.files);
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      const files: File[] = [];
      for (const ci of Array.from(clipItems)) {
        if (ci.type.startsWith('image/')) {
          const f = ci.getAsFile();
          if (f) {
            const ext = f.type.split('/')[1] || 'png';
            const prefix = defaultKindRef.current === 'rws' ? 'RWS_FUNNEL' : 'MOBILE_SUIT';
            files.push(new File([f], `${prefix}.${ext}`, { type: f.type }));
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        ingestFiles(files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, [ingestFiles]);

  const handleSelectItem = (item: TokenItem) => {
    setSelectedId(item.id);
    setDefaultTokenKind(item.tokenKind);
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.originalSrc.startsWith('blob:')) {
        URL.revokeObjectURL(target.originalSrc);
      }
      const remaining = prev.filter((i) => i.id !== id);
      if (selectedId === id) {
        setSelectedId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleDuplicateItem = (item: TokenItem) => {
    const copy: TokenItem = {
      ...item,
      id: makeId(),
      team: item.team === 'blue' ? 'red' : 'blue',
    };
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.id === item.id);
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setSelectedId(copy.id);
    showToast(`已复制为${copy.team === 'blue' ? '蓝方' : '红方'}版本`);
  };

  const handleExportCurrent = async (forceBothTeams = false) => {
    if (!activeItem) return;
    setBusyAction('export-single');
    try {
      const teams: FactionTeam[] =
        forceBothTeams || exportSettings.bothTeams ? ['blue', 'red'] : [activeItem.team];
      const slug = sanitizeFileSlug(
        activeItem.name,
        activeItem.tokenKind === 'rws' ? 'rws_funnel' : 'gundam_token',
      );
      const kindTag = activeItem.tokenKind;

      if (teams.length === 1) {
        const blob = await renderTokenToBlob(activeItem, {
          size: exportSettings.size,
          includeShadow: exportSettings.includeShadow,
          teamOverride: teams[0],
        });
        triggerDownload(blob, `${slug}_${kindTag}_${teams[0]}_${exportSettings.size}px.png`);
        showToast(`已导出 ${exportSettings.size}px 高清 PNG`);
      } else {
        for (const t of teams) {
          const blob = await renderTokenToBlob(activeItem, {
            size: exportSettings.size,
            includeShadow: exportSettings.includeShadow,
            teamOverride: t,
          });
          triggerDownload(blob, `${slug}_${kindTag}_${t}_${exportSettings.size}px.png`);
        }
        showToast(`已同时导出红蓝双色 ${exportSettings.size}px 高清 PNG`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportBatchZip = async (bothTeams: boolean) => {
    if (items.length === 0) return;
    setBusyAction('export-zip');
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const teams: FactionTeam[] = bothTeams ? ['blue', 'red'] : [item.team];
        const baseSlug = sanitizeFileSlug(
          item.name,
          item.tokenKind === 'rws' ? `rws_${i + 1}` : `unit_${i + 1}`,
        );

        for (const team of teams) {
          const blob = await renderTokenToBlob(item, {
            size: exportSettings.size,
            includeShadow: exportSettings.includeShadow,
            teamOverride: team,
          });
          const rawKey = `${baseSlug}_${item.tokenKind}_${team}`;
          const count = usedNames.get(rawKey) ?? 0;
          usedNames.set(rawKey, count + 1);
          const suffix = count > 0 ? `_${count + 1}` : '';
          zip.file(`${rawKey}${suffix}.png`, blob);
        }
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const totalFiles = bothTeams ? items.length * 2 : items.length;
      triggerDownload(
        zipBlob,
        `gundam-assemble-tokens-${exportSettings.size}px.zip`,
      );
      showToast(`已打包导出 ${totalFiles} 枚高清指示物 ZIP`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleBatchAssignTeam = (mode: 'blue' | 'red' | 'alternate') => {
    setItems((prev) =>
      prev.map((it, idx) => ({
        ...it,
        team:
          mode === 'alternate' ? (idx % 2 === 0 ? 'blue' : 'red') : mode,
      })),
    );
    showToast(
      mode === 'blue'
        ? '队列已全部切换为蓝方边框'
        : mode === 'red'
          ? '队列已全部切换为红方边框'
          : '队列已设为红蓝交替',
    );
  };

  // Compute responsive display canvas dimensions
  const singleCanvasSize = Math.max(240, Math.min(400, Math.floor(stageWidth - 56)));
  const dualCanvasSize = Math.max(
    144,
    Math.min(286, Math.floor((stageWidth - 88) / 2)),
  );

  const isActiveRws = activeItem?.tokenKind === 'rws';

  return (
    <div className="app-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files?.length) ingestFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files?.length && activeItem) {
            ingestFiles(e.target.files, activeItem.id);
          }
          e.target.value = '';
        }}
      />

      {/* Compact single-line header */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <span className="brand-half is-blue" />
            <span className="brand-half is-red" />
          </div>
          <h1 className="brand-title">高达汇战指示物生成器</h1>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} />
            <span>导入图片</span>
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={items.length === 0}
            onClick={() => setPrintOpen(true)}
          >
            <Printer size={16} />
            <span>30mm 拼版</span>
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={items.length === 0 || busyAction === 'export-zip'}
            onClick={() => handleExportBatchZip(exportSettings.bothTeams)}
          >
            <FolderArchive size={16} />
            <span>
              {busyAction === 'export-zip'
                ? '打包中...'
                : `导出 ZIP (${exportSettings.bothTeams ? items.length * 2 : items.length})`}
            </span>
          </button>
        </div>
      </header>

      {/* Main studio grid: Live Canvas Stage + Precision Inspector */}
      <main className="workspace">
        <section className="stage-column">
          <div className="stage-toolbar">
            <div className="stage-toolbar-left">
              <div className="segmented" role="group" aria-label="指示物边框类型">
                <button
                  type="button"
                  className={(activeItem?.tokenKind ?? defaultTokenKind) === 'timeline' ? 'is-active' : ''}
                  onClick={() => handleSwitchTokenKind('timeline')}
                >
                  Timeline 头像
                </button>
                <button
                  type="button"
                  className={(activeItem?.tokenKind ?? defaultTokenKind) === 'rws' ? 'is-active' : ''}
                  onClick={() => handleSwitchTokenKind('rws')}
                >
                  浮游炮 (RWS)
                </button>
              </div>

              <div className="segmented" role="group" aria-label="预览模式">
                <button
                  type="button"
                  className={previewMode === 'dual' ? 'is-active' : ''}
                  onClick={() => setPreviewMode('dual')}
                >
                  红蓝双色
                </button>
                <button
                  type="button"
                  className={previewMode === 'single' ? 'is-active' : ''}
                  onClick={() => setPreviewMode('single')}
                >
                  单枚大图
                </button>
              </div>
            </div>

            <div className="segmented" role="group" aria-label="画布底色">
              <button
                type="button"
                className={stageBg === 'grid' ? 'is-active' : ''}
                onClick={() => setStageBg('grid')}
              >
                透明格
              </button>
              <button
                type="button"
                className={stageBg === 'light' ? 'is-active' : ''}
                onClick={() => setStageBg('light')}
              >
                浅底
              </button>
              <button
                type="button"
                className={stageBg === 'dark' ? 'is-active' : ''}
                onClick={() => setStageBg('dark')}
              >
                深底
              </button>
            </div>
          </div>

          <div
            ref={stageRef}
            className={`stage-canvas-area bg-${stageBg}`}
          >
            {activeItem ? (
              previewMode === 'dual' ? (
                <div className="dual-stage">
                  {isActiveRws ? (
                    <>
                      <div
                        className={`dual-slot${activeItem.team === 'red' ? ' is-selected-team' : ''}`}
                        onClick={() => patchActive({ team: 'red' })}
                      >
                        <TokenCanvas
                          item={activeItem}
                          displaySize={dualCanvasSize}
                          renderSize={768}
                          includeShadow={true}
                          teamOverride="red"
                          interactive={true}
                          onPanZoom={patchActive}
                          ariaLabel="红方浮游炮指示物实时预览，可拖拽平移、滚轮缩放"
                        />
                        <span className="dual-caption is-red">红方浮游炮（左上切口）</span>
                      </div>

                      <div
                        className={`dual-slot${activeItem.team === 'blue' ? ' is-selected-team' : ''}`}
                        onClick={() => patchActive({ team: 'blue' })}
                      >
                        <TokenCanvas
                          item={activeItem}
                          displaySize={dualCanvasSize}
                          renderSize={768}
                          includeShadow={true}
                          teamOverride="blue"
                          interactive={true}
                          onPanZoom={patchActive}
                          ariaLabel="蓝方浮游炮指示物实时预览，可拖拽平移、滚轮缩放"
                        />
                        <span className="dual-caption is-blue">蓝方浮游炮（右下切口）</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        className={`dual-slot${activeItem.team === 'blue' ? ' is-selected-team' : ''}`}
                        onClick={() => patchActive({ team: 'blue' })}
                      >
                        <TokenCanvas
                          item={activeItem}
                          displaySize={dualCanvasSize}
                          renderSize={768}
                          includeShadow={true}
                          teamOverride="blue"
                          interactive={true}
                          onPanZoom={patchActive}
                          ariaLabel="蓝方高清指示物实时预览，可拖拽平移、滚轮缩放"
                        />
                        <span className="dual-caption is-blue">蓝方边框（右实心三角）</span>
                      </div>

                      <div
                        className={`dual-slot${activeItem.team === 'red' ? ' is-selected-team' : ''}`}
                        onClick={() => patchActive({ team: 'red' })}
                      >
                        <TokenCanvas
                          item={activeItem}
                          displaySize={dualCanvasSize}
                          renderSize={768}
                          includeShadow={true}
                          teamOverride="red"
                          interactive={true}
                          onPanZoom={patchActive}
                          ariaLabel="红方高清指示物实时预览，可拖拽平移、滚轮缩放"
                        />
                        <span className="dual-caption is-red">红方边框（左实心三角）</span>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="single-stage">
                  <TokenCanvas
                    item={activeItem}
                    displaySize={singleCanvasSize}
                    renderSize={960}
                    includeShadow={exportSettings.includeShadow}
                    interactive={true}
                    onPanZoom={patchActive}
                    ariaLabel="当前高清指示物预览，可拖拽平移、滚轮缩放"
                  />
                </div>
              )
            ) : (
              <button
                type="button"
                className="empty-dropzone"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={36} strokeWidth={1.6} />
                <strong>拖入图片、点击上传，或直接按 Ctrl + V 粘贴</strong>
                <span>支持 Timeline 头像与浮游炮（RWS）两种等径指示物批量生成</span>
              </button>
            )}

            {activeItem && (
              <p className="stage-footnote">
                直接拖拽调整构图，滚轮缩放；支持拖入多张图片或 Ctrl + V 粘贴，两种指示物保持统一 30mm 尺寸
              </p>
            )}
          </div>

          {/* Bottom Batch Queue Strip */}
          <div className="queue-section">
            <div className="queue-header">
              <div className="queue-title-group">
                <h2>批量队列</h2>
                <span className="queue-count tabular-nums">{items.length} 枚</span>
              </div>
              {items.length > 0 && (
                <div className="queue-batch-links">
                  <button
                    type="button"
                    className="text-action is-blue"
                    onClick={() => handleBatchAssignTeam('blue')}
                  >
                    全设蓝方
                  </button>
                  <button
                    type="button"
                    className="text-action is-red"
                    onClick={() => handleBatchAssignTeam('red')}
                  >
                    全设红方
                  </button>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => handleBatchAssignTeam('alternate')}
                  >
                    红蓝交替
                  </button>
                </div>
              )}
            </div>

            <div className="queue-strip">
              <button
                type="button"
                className="queue-add-tile"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={22} strokeWidth={1.7} />
                <span>添加图片</span>
              </button>

              {items.map((item) => {
                const isSelected = activeItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`queue-tile${isSelected ? ' is-selected' : ''}`}
                    onClick={() => handleSelectItem(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectItem(item);
                      }
                    }}
                  >
                    <TokenCanvas
                      item={item}
                      displaySize={72}
                      renderSize={192}
                      includeShadow={false}
                      ariaLabel={item.name || item.sourceName}
                    />
                    <span className="queue-tile-name">
                      {item.name.replace(/\n/g, ' ') || (item.tokenKind === 'rws' ? '浮游炮' : '未命名')}
                    </span>

                    <div
                      className="queue-tile-actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title="复制为另一阵营"
                        aria-label="复制为另一阵营"
                        onClick={() => handleDuplicateItem(item)}
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        title="删除"
                        aria-label="删除此指示物"
                        onClick={() => handleDeleteItem(item.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Control Inspector */}
        <aside className="inspector-column" aria-label="指示物参数调节">
          {activeItem ? (
            <>
              <div className="inspector-group">
                <div className="inspector-head">
                  <h2>边框类型与阵营</h2>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => replaceInputRef.current?.click()}
                  >
                    更换当前图片
                  </button>
                </div>

                <div className="segmented" role="group" aria-label="切换指示物边框">
                  <button
                    type="button"
                    className={activeItem.tokenKind === 'timeline' ? 'is-active' : ''}
                    onClick={() => handleSwitchTokenKind('timeline')}
                  >
                    Timeline 头像
                  </button>
                  <button
                    type="button"
                    className={activeItem.tokenKind === 'rws' ? 'is-active' : ''}
                    onClick={() => handleSwitchTokenKind('rws')}
                  >
                    浮游炮 (RWS)
                  </button>
                </div>

                <div className="team-toggle" role="radiogroup" aria-label="选择红蓝边框">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={activeItem.team === 'blue'}
                    className={`team-btn is-blue${activeItem.team === 'blue' ? ' is-active' : ''}`}
                    onClick={() => patchActive({ team: 'blue' })}
                  >
                    <span className="team-dot" />
                    蓝方边框
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={activeItem.team === 'red'}
                    className={`team-btn is-red${activeItem.team === 'red' ? ' is-active' : ''}`}
                    onClick={() => patchActive({ team: 'red' })}
                  >
                    <span className="team-dot" />
                    红方边框
                  </button>
                </div>

                {activeItem.tokenKind === 'timeline' ? (
                  <div className="control-block">
                    <label className="control-label">实心方向三角</label>
                    <div className="segmented">
                      {(
                        [
                          ['auto', '跟随阵营'],
                          ['right-solid', '右实心'],
                          ['left-solid', '左实心'],
                          ['all-hollow', '全空心'],
                        ] as Array<[TriangleMode, string]>
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          className={activeItem.triangleMode === mode ? 'is-active' : ''}
                          onClick={() => patchActive({ triangleMode: mode })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="control-block">
                    <label className="control-label">内切口方位</label>
                    <div className="segmented">
                      {(
                        [
                          ['auto', '跟随阵营'],
                          ['top-left', '左上切口'],
                          ['bottom-right', '右下切口'],
                        ] as Array<[RwsNotchMode, string]>
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          className={activeItem.rwsNotchMode === mode ? 'is-active' : ''}
                          onClick={() => patchActive({ rwsNotchMode: mode })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="inspector-group">
                <div className="inspector-head">
                  <h2>{isActiveRws ? '武器名称（可选）' : '机体名称'}</h2>
                  <label className="inline-toggle">
                    <input
                      type="checkbox"
                      checked={activeItem.showName}
                      onChange={(e) => patchActive({ showName: e.target.checked })}
                    />
                    <span>显示文字</span>
                  </label>
                </div>

                <textarea
                  rows={2}
                  className="name-input"
                  value={activeItem.name}
                  disabled={!activeItem.showName}
                  placeholder={
                    isActiveRws
                      ? '官方浮游炮默认无字，勾选“显示文字”可添加自定义名称'
                      : "输入机体名，回车支持双行（例如 CHAR'S 换行 ZAKU II）"
                  }
                  onChange={(e) => patchActive({ name: e.target.value })}
                />

                {activeItem.showName && (
                  <div className="control-block">
                    <label className="control-label">
                      字号微调
                      <span className="control-value tabular-nums">
                        {Math.round(activeItem.fontScale * 100)}%
                      </span>
                    </label>
                    <input
                      type="range"
                      min={0.7}
                      max={1.3}
                      step={0.02}
                      value={activeItem.fontScale}
                      onChange={(e) =>
                        patchActive({ fontScale: Number(e.target.value) })
                      }
                    />
                  </div>
                )}
              </div>

              <div className="inspector-group">
                <div className="inspector-head">
                  <h2>自动构图与抠底</h2>
                  <div className="inline-icon-actions">
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => patchActive({ flipX: !activeItem.flipX })}
                      title="水平镜像"
                    >
                      <FlipHorizontal2 size={14} />
                      <span>镜像</span>
                    </button>
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => handleAutoFrame(activeItem.cropMode)}
                      title="重新智能居中"
                    >
                      <RotateCcw size={14} />
                      <span>重算居中</span>
                    </button>
                  </div>
                </div>

                <div className="control-block">
                  <label className="control-label">自动取景模式</label>
                  <div className="segmented">
                    <button
                      type="button"
                      className={activeItem.cropMode === 'bust' ? 'is-active' : ''}
                      onClick={() => handleAutoFrame('bust')}
                    >
                      智能聚焦头胸
                    </button>
                    <button
                      type="button"
                      className={activeItem.cropMode === 'fit' ? 'is-active' : ''}
                      onClick={() => handleAutoFrame('fit')}
                    >
                      完整居中
                    </button>
                  </div>
                </div>

                <div className="control-block">
                  <label className="control-label">
                    图片缩放
                    <span className="control-value tabular-nums">
                      {Math.round(activeItem.scale * 100)}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0.45}
                    max={3.5}
                    step={0.01}
                    value={activeItem.scale}
                    onChange={(e) => patchActive({ scale: Number(e.target.value) })}
                  />
                </div>

                <div className="control-block">
                  <label className="switch-row">
                    <span className="switch-label-with-icon">
                      <Sparkles size={15} />
                      自动去边缘纯色底（适合白底设定图）
                    </span>
                    <input
                      type="checkbox"
                      checked={activeItem.removeBg}
                      onChange={(e) => handleToggleRemoveBg(e.target.checked)}
                    />
                  </label>

                  {activeItem.removeBg && (
                    <div className="sub-slider">
                      <label className="control-label">
                        去底容差
                        <span className="control-value tabular-nums">
                          {activeItem.bgTolerance}
                        </span>
                      </label>
                      <input
                        type="range"
                        min={8}
                        max={85}
                        step={1}
                        value={activeItem.bgTolerance}
                        onChange={(e) => handleToleranceChange(Number(e.target.value))}
                      />
                    </div>
                  )}
                </div>

                <div className="control-block">
                  <label className="control-label">内圈底色</label>
                  <div className="segmented">
                    {(
                      [
                        ['team', '阵营深色'],
                        ['rws-gray', '浮游炮金属灰'],
                        ['dark', '纯深黑'],
                      ] as Array<[BackdropStyle, string]>
                    ).map(([style, label]) => (
                      <button
                        key={style}
                        type="button"
                        className={activeItem.backdropStyle === style ? 'is-active' : ''}
                        onClick={() => patchActive({ backdropStyle: style })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="control-block">
                  <label className="control-label">
                    底部文字压暗
                    <span className="control-value tabular-nums">{activeItem.vignette}%</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={activeItem.vignette}
                    onChange={(e) => patchActive({ vignette: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="inspector-group">
                <h2>高清导出设置</h2>

                <div className="control-block">
                  <label className="control-label">PNG 输出尺寸</label>
                  <div className="segmented">
                    {([512, 1024, 2048] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className={exportSettings.size === sz ? 'is-active' : ''}
                        onClick={() =>
                          setExportSettings((s) => ({ ...s, size: sz }))
                        }
                      >
                        {sz}px
                      </button>
                    ))}
                  </div>
                </div>

                <div className="control-block">
                  <label className="switch-row">
                    <span>外圈带柔和展示投影</span>
                    <input
                      type="checkbox"
                      checked={exportSettings.includeShadow}
                      onChange={(e) =>
                        setExportSettings((s) => ({
                          ...s,
                          includeShadow: e.target.checked,
                        }))
                      }
                    />
                  </label>
                  <label className="switch-row">
                    <span>批量及导出时自动生成红蓝双色</span>
                    <input
                      type="checkbox"
                      checked={exportSettings.bothTeams}
                      onChange={(e) =>
                        setExportSettings((s) => ({
                          ...s,
                          bothTeams: e.target.checked,
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="export-actions">
                  <button
                    type="button"
                    className="btn-primary btn-block"
                    disabled={busyAction === 'export-single'}
                    onClick={() => handleExportCurrent(false)}
                  >
                    <Download size={16} />
                    <span>
                      {exportSettings.bothTeams
                        ? '导出当前红蓝双色 PNG'
                        : `导出当前${activeItem.team === 'blue' ? '蓝方' : '红方'} PNG`}
                    </span>
                  </button>

                  {!exportSettings.bothTeams && (
                    <button
                      type="button"
                      className="btn-secondary btn-block"
                      disabled={busyAction === 'export-single'}
                      onClick={() => handleExportCurrent(true)}
                    >
                      <Layers size={16} />
                      <span>一键同时导出红 + 蓝两张</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="inspector-empty">
              <ClipboardPaste size={28} strokeWidth={1.6} />
              <p>放入或粘贴任意机体或浮游炮图片后，即可在此微调红蓝边框、名称与高清导出尺寸。</p>
            </div>
          )}
        </aside>
      </main>

      {/* Global drag-and-drop overlay */}
      {dragActive && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-box">
            <Upload size={36} strokeWidth={1.7} />
            <strong>
              松开鼠标，自动生成高清
              {defaultTokenKind === 'rws' ? '浮游炮 (RWS)' : ' Timeline 头像'}指示物
            </strong>
            <span>支持一次拖入多张图片</span>
          </div>
        </div>
      )}

      {/* Toast feedback */}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <PrintModal
        open={printOpen}
        items={items}
        onClose={() => setPrintOpen(false)}
      />
    </div>
  );
}
