import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDown, ArrowUp, ArrowUpRight,
  Bold, BookMarked, ChevronLeft, ChevronRight, Circle, Clipboard, Columns2,
  Copy, Download, FileText, Hand, Highlighter, Image as ImageIcon, Italic, Link2,
  Lock, Maximize2, MessageSquare, Minimize2, Minus, MousePointer2, Move, PanelLeftClose,
  PanelLeftOpen, PenTool, Plus, Printer, Redo2, Save, ScanText, Scissors,
  ScrollText, Search, Shield, Signature, SlidersHorizontal, Sparkles, Square, Stamp,
  StickyNote, Strikethrough, Trash2, Type, Underline, Undo2, Wrench, X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useI18n } from '../../i18n/I18nContext';
import { api, ApiError, fileUrl, uploadPdf } from '../../services/api';
import { toolsApi } from '../../services/toolsApi';
import { fileSize } from '../../services/format';
import { ErrorNotice } from '../../components/ErrorNotice';
import { PageCanvas } from '../pdf-viewer/PageCanvas';
import { fitScale, formatPdfLoadError, loadPdf, loadPdfFromData, pageDimensions } from '../pdf-viewer/pdf';
import { usePinchZoom } from '../pdf-viewer/usePinchZoom';
import {
  cleanPdfFontName,
  hasKhmerText,
  preloadAllKhmerFonts,
  resolveEditorFontFamily,
} from '../../services/fontResolver';
import {
  detectLegacyKhmerArtifacts,
  repairLegacyKhmerArtifacts,
} from '../../services/khmerNormalizer';
import { triggerDownload } from '../organize/pdfOrganize';
import { exportEditedPdf } from './editorExport';
import {
  alignEditorObjects,
  buildEditableTextBlocks,
  commitHistory,
  createHistory,
  duplicateEditorObjects,
  redoHistory,
  reorderZIndex,
  undoHistory,
  type AlignOption,
  type EditorObject,
  type EditorObjectKind,
  type FontFamilyOption,
  type NativeImageEdit,
  type NativeImageItem,
  type NativeTextEdit,
  type NativeTextRun,
  type NativeTextSpan,
  type ObjectAlignAction,
} from './editorModel';
import { SignaturePadModal } from './SignaturePadModal';
import { DirectPageTextEditor } from './DirectPageTextEditor';

type ToolMode = 'select' | 'hand' | 'edit-text' | 'text' | 'rect' | 'circle' | 'line' | 'arrow' | 'ink' | 'highlight' | 'underline' | 'strikeout' | 'note' | 'stamp';
type ResizeHandle = 'nw' | 'ne' | 'se' | 'sw';
type EditorSidebarTab = 'tools' | 'pages' | 'outline' | 'search' | 'comments';
type EditorViewMode = 'continuous' | 'single' | 'two-page';

interface OutlineItem {
  title: string;
  pageNumber: number | null;
  items: OutlineItem[];
}

const PRESET_COLORS = [
  { label: 'Charcoal Ink', value: '#24262B' },
  { label: 'Cobalt Blue', value: '#294FD0' },
  { label: 'Crimson', value: '#C93D45' },
  { label: 'Amber', value: '#C07C32' },
  { label: 'Forest Teal', value: '#26816C' },
  { label: 'Pure White', value: '#ffffff' },
];

export default function PdfEditor() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const navigate = useNavigate();
  const fileQuery = useQuery({ queryKey: ['file', id], queryFn: () => api.file(id) });
  const sessionFilesQuery = useQuery({ queryKey: ['files'], queryFn: api.files });
  const queryClient = useQueryClient();

  const editorRootRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [previewPdf, setPreviewPdf] = useState<PDFDocumentProxy | null>(null);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [isPreviewSyncing, setIsPreviewSyncing] = useState(false);
  const [sourceBytes, setSourceBytes] = useState<Uint8Array | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState<number | 'width' | 'page'>('width');
  const [viewMode, setViewMode] = useState<EditorViewMode>('continuous');
  const [viewport, setViewport] = useState({ width: 820, height: 760 });
  const [tool, setTool] = useState<ToolMode>('select');
  const [history, setHistory] = useState(() => createHistory([]));
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [clipboard, setClipboard] = useState<EditorObject[]>([]);
  const [showSigModal, setShowSigModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Desktop-class shell state (Sidebar tabs, resizable width, outline, search, mobile properties sheet, fullscreen)
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth > 900 : true));
  const closeSidebarOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) setSidebarOpen(false);
  };
  const [sidebarTab, setSidebarTab] = useState<EditorSidebarTab>('tools');
  const [sidebarWidth, setSidebarWidth] = useState(240);
  const [resizingSidebar, setResizingSidebar] = useState(false);
  const [mobilePropsOpen, setMobilePropsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [docMatches, setDocMatches] = useState<number[]>([]);
  const [docSearchMsg, setDocSearchMsg] = useState('');

  // Alignment snap guides & Context menu
  const [snapGuide, setSnapGuide] = useState<{ x?: number; y?: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; pageIndex: number } | null>(null);
  const [panState, setPanState] = useState<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const docSearchInputRef = useRef<HTMLInputElement>(null);

  // Native PDF stream inspection
  const [nativeRuns, setNativeRuns] = useState<{ op_index: number; text: string; font: string | null; font_size: number; editable: boolean; reason: string | null }[]>([]);
  const [nativeImages, setNativeImages] = useState<{ op_index: number; name: string; width: number; height: number }[]>([]);
  const [nativeLoading, setNativeLoading] = useState(false);
  const [editingRun, setEditingRun] = useState<{ op_index: number; text: string } | null>(null);

  // Real Existing-Text Editing State (interactive on-canvas selection & true replacement)
  const [nativeSpansByPage, setNativeSpansByPage] = useState<Record<number, NativeTextSpan[]>>({});
  const [loadingSpansPages, setLoadingSpansPages] = useState<Record<number, boolean>>({});
  const [selectedSpan, setSelectedSpan] = useState<NativeTextSpan | null>(null);
  const [hoveredSpanId, setHoveredSpanId] = useState<string | null>(null);
  const [editingSpanId, setEditingSpanId] = useState<string | null>(null);
  const [editingObjId, setEditingObjId] = useState<string | null>(null);
  const editingObjSelectAllRef = useRef(false);
  const editingObjSnapshotRef = useRef<EditorObject[] | null>(null);
  const wasSelBeforeDownRef = useRef<string | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const [editClickPoint, setEditClickPoint] = useState<{ clientX: number; clientY: number } | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingFont, setEditingFont] = useState('');
  const [editingFontSize, setEditingFontSize] = useState<number>(12);
  const [editingColor, setEditingColor] = useState('#1c302e');
  const [editingBold, setEditingBold] = useState(false);
  const [editingItalic, setEditingItalic] = useState(false);
  const [editingUnderline, setEditingUnderline] = useState(false);
  const [editingStrike, setEditingStrike] = useState(false);
  const [editingLinkUrl, setEditingLinkUrl] = useState('');
  const [showSpanLinkInput, setShowSpanLinkInput] = useState(false);
  const [showObjLinkInput, setShowObjLinkInput] = useState(false);
  const [editingAlign, setEditingAlign] = useState<AlignOption>('left');
  const [editingLineHeight, setEditingLineHeight] = useState<number>(1.28);
  const [editingBoxWidth, setEditingBoxWidth] = useState<number | undefined>(undefined);
  const [, setEditorMode] = useState<'edit' | 'annotate' | 'organize' | 'forms'>('edit');
  const [nativeEdits, setNativeEdits] = useState<Record<string, NativeTextEdit>>({});
  const [nativeEditsPast, setNativeEditsPast] = useState<Record<string, NativeTextEdit>[]>([]);
  const [nativeEditsFuture, setNativeEditsFuture] = useState<Record<string, NativeTextEdit>[]>([]);
  const [nativeImagesByPage, setNativeImagesByPage] = useState<Record<number, NativeImageItem[]>>({});
  const [nativeImageEdits, setNativeImageEdits] = useState<Record<string, NativeImageEdit>>({});
  const [selectedNativeImg, setSelectedNativeImg] = useState<NativeImageItem | null>(null);
  const [hoveredNativeImgId, setHoveredNativeImgId] = useState<string | null>(null);
  const [imgDragState, setImgDragState] = useState<{
    kind: 'move' | 'resize';
    img: NativeImageItem;
    startClientX: number;
    startClientY: number;
    origBbox: [number, number, number, number];
    currentBbox: [number, number, number, number];
  } | null>(null);
  const imgDragRef = useRef<typeof imgDragState>(null);
  imgDragRef.current = imgDragState;
  const replaceNativeImgInputRef = useRef<HTMLInputElement>(null);
  const replacementInputRef = useRef<HTMLTextAreaElement>(null);

  // Drag / Ink state with 4-corner handle support
  const [dragState, setDragState] = useState<{
    kind: 'move' | 'resize' | 'draw-ink';
    handle?: ResizeHandle;
    objId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const pagesStackRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef<number>(1);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const serverFileMissingRef = useRef(false);

  const data = fileQuery.data;

  const buildSourcePdfFile = useCallback(() => {
    if (!sourceBytes) return null;
    return new File(
      [sourceBytes.buffer.slice(sourceBytes.byteOffset, sourceBytes.byteOffset + sourceBytes.byteLength) as ArrayBuffer],
      data?.filename || 'doc.pdf',
      { type: 'application/pdf' },
    );
  }, [sourceBytes, data?.filename]);

  const withWorkspaceSourceFallback = useCallback(
    async <T,>(run: (source: { file?: File; fileId?: string }) => Promise<T>): Promise<T> => {
      if (data?.id && !serverFileMissingRef.current) {
        try {
          return await run({ fileId: data.id });
        } catch (err) {
          const canFallback =
            err instanceof ApiError &&
            (err.code === 'file_not_found' || err.code === 'session_required' || err.code === 'invalid_request');
          if (!canFallback || !sourceBytes) throw err;
          serverFileMissingRef.current = true;
        }
      }
      const fallbackFile = buildSourcePdfFile();
      if (!fallbackFile) {
        throw new Error('Source PDF is still loading.');
      }
      return run({ file: fallbackFile });
    },
    [data?.id, sourceBytes, buildSourcePdfFile],
  );
  const objects = history.present;
  const selectedObjects = objects.filter(o => selectedIds.has(o.id));
  const primarySelected = selectedObjects.length === 1 ? selectedObjects[0] : null;

  // Eagerly preload all Khmer OpenType fonts to prevent any rendering jitter
  useEffect(() => {
    void preloadAllKhmerFonts();
    return () => {
      setPreviewPdf(prev => {
        void prev?.cleanup().catch(() => undefined);
        return null;
      });
    };
  }, []);

  // Drag-move / corner-resize embedded native PDF images smoothly, committing on pointerup
  const isImgDragging = Boolean(imgDragState);
  useEffect(() => {
    if (!isImgDragging) return;
    const onMove = (e: PointerEvent) => {
      const cur = imgDragRef.current;
      if (!cur) return;
      const curScale = scaleRef.current || 1;
      const dx = (e.clientX - cur.startClientX) / curScale;
      const dy = (e.clientY - cur.startClientY) / curScale;
      const [x0, y0, x1, y1] = cur.origBbox;
      let nextBbox: [number, number, number, number];
      if (cur.kind === 'move') {
        nextBbox = [x0 + dx, y0 + dy, x1 + dx, y1 + dy];
      } else {
        const origW = Math.max(16, x1 - x0);
        const origH = Math.max(16, y1 - y0);
        const nextW = Math.max(16, origW + dx);
        const nextH = e.shiftKey
          ? Math.max(16, origH + dy)
          : Math.max(16, nextW * (origH / origW));
        nextBbox = [x0, y0, x0 + nextW, y0 + nextH];
      }
      setImgDragState(prev => (prev ? { ...prev, currentBbox: nextBbox } : null));
    };
    const onUp = () => {
      const latest = imgDragRef.current;
      if (latest) {
        const [ox0, oy0, ox1, oy1] = latest.origBbox;
        const [nx0, ny0, nx1, ny1] = latest.currentBbox;
        const changed =
          Math.abs(nx0 - ox0) > 0.5 ||
          Math.abs(ny0 - oy0) > 0.5 ||
          Math.abs(nx1 - ox1) > 0.5 ||
          Math.abs(ny1 - oy1) > 0.5;
        if (changed) {
          setNativeImageEdits(prev => {
            const existing = prev[latest.img.id];
            return {
              ...prev,
              [latest.img.id]: {
                kind: 'image',
                id: latest.img.id,
                xref: latest.img.xref,
                page: latest.img.page,
                bbox: latest.img.bbox,
                action: existing?.action === 'replace' ? 'replace' : 'transform',
                image_data_url: existing?.image_data_url,
                target_bbox: latest.currentBbox,
              },
            };
          });
        }
      }
      setImgDragState(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isImgDragging]);

  function handleReplaceNativeImage(file: File) {
    if (!selectedNativeImg) return;
    const targetImg = selectedNativeImg;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      setNativeImageEdits(prev => {
        const existing = prev[targetImg.id];
        return {
          ...prev,
          [targetImg.id]: {
            kind: 'image',
            id: targetImg.id,
            xref: targetImg.xref,
            page: targetImg.page,
            bbox: targetImg.bbox,
            action: 'replace',
            target_bbox: existing?.target_bbox || targetImg.bbox,
            image_data_url: dataUrl,
          },
        };
      });
    };
    reader.readAsDataURL(file);
  }

  // Live Authoritative PDF Preview for Native Existing-Text & Embedded-Image Edits
  useEffect(() => {
    const editsList: object[] = [
      ...Object.values(nativeEdits),
      ...Object.values(nativeImageEdits),
    ];
    if (editsList.length === 0) {
      setPreviewPdf(prev => {
        void prev?.cleanup().catch(() => undefined);
        return null;
      });
      setPreviewBytes(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (!data || (!data.id && !sourceBytes)) return;
      setIsPreviewSyncing(true);
      try {
        const res = await withWorkspaceSourceFallback(source =>
          toolsApi.nativeApplyEdits(source, editsList, controller.signal, true),
        );
        const arrayBuf = await res.blob.arrayBuffer();
        if (controller.signal.aborted) return;

        // Clone ArrayBuffer for PDF.js worker so pdfBytes remains valid
        const pdfBytes = new Uint8Array(arrayBuf);
        const task = loadPdfFromData(arrayBuf.slice(0));
        const newProxy = await task.promise;
        if (controller.signal.aborted) {
          void newProxy.cleanup().catch(() => undefined);
          return;
        }

        setPreviewPdf(prev => {
          if (prev && prev !== newProxy) {
            void prev.cleanup().catch(() => undefined);
          }
          return newProxy;
        });
        setPreviewBytes(pdfBytes);
      } catch (err) {
        if (!controller.signal.aborted) {
          console.warn('Failed to update live preview PDF:', err);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsPreviewSyncing(false);
        }
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [nativeEdits, nativeImageEdits, sourceBytes, data, withWorkspaceSourceFallback]);

  const validId = data?.id;

  useEffect(() => {
    if (!validId) return;
    serverFileMissingRef.current = false;
    let disposed = false;
    setPdf(null);
    setPreviewPdf(prev => {
      void prev?.cleanup().catch(() => undefined);
      return null;
    });
    setPreviewBytes(null);
    setLoadError(null);

    const task = loadPdf(fileUrl(validId));
    void task.promise
      .then(async value => {
        if (disposed) return;
        setPdf(value);
        // Retrieve embedded document outline / bookmarks
        try {
          const rawOutline = await value.getOutline();
          if (!disposed && rawOutline?.length) {
            const resolveItems = async (list: typeof rawOutline): Promise<OutlineItem[]> => {
              const out: OutlineItem[] = [];
              for (const item of list) {
                let pageNumber: number | null = null;
                try {
                  const dest = typeof item.dest === 'string' ? await value.getDestination(item.dest) : item.dest;
                  if (Array.isArray(dest) && dest[0]) {
                    const idx = await value.getPageIndex(dest[0] as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
                    pageNumber = idx + 1;
                  }
                } catch {
                  pageNumber = null;
                }
                out.push({
                  title: item.title || 'Untitled section',
                  pageNumber,
                  items: item.items?.length ? await resolveItems(item.items) : [],
                });
              }
              return out;
            };
            const resolved = await resolveItems(rawOutline);
            if (!disposed) setOutline(resolved);
          } else if (!disposed) {
            setOutline([]);
          }
        } catch {
          if (!disposed) setOutline([]);
        }
        // Also retrieve raw source bytes directly from PDF.js proxy for export reliability
        void value.getData().then(bytes => {
          if (!disposed) setSourceBytes(bytes);
        }).catch(() => undefined);
      })
      .catch(err => {
        if (!disposed) {
          setLoadError(formatPdfLoadError(err));
        }
      });

    void fetch(fileUrl(validId), { credentials: 'same-origin' })
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then(buf => {
        if (!disposed) setSourceBytes(new Uint8Array(buf));
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      void task.destroy().catch(() => undefined);
    };
  }, [validId, loadAttempt]);

  useEffect(() => {
    if (!scrollRef.current) return;
    const obs = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (rect) setViewport({ width: rect.width, height: rect.height });
    });
    obs.observe(scrollRef.current);
    return () => obs.disconnect();
  }, [pdf]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const base = scaleRef.current || 1;
      const factor = Math.exp(-e.deltaY * 0.0025);
      const next = Math.max(0.2, Math.min(3.5, Number((base * factor).toFixed(3))));
      setZoom(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pdf]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(window.document.fullscreenElement));
    window.document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => window.document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!resizingSidebar) return;
    const onMove = (e: PointerEvent) => {
      setSidebarWidth(Math.max(180, Math.min(360, e.clientX)));
    };
    const onUp = () => setResizingSidebar(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizingSidebar]);

  useEffect(() => {
    let cancelled = false;
    setDocMatches([]);
    setDocSearchMsg('');
    const q = docSearch.trim().toLocaleLowerCase();
    if (!pdf || !q) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        const found: number[] = [];
        try {
          for (let i = 1; i <= pdf.numPages; i++) {
            if (cancelled) return;
            setDocSearchMsg(`Searching ${i}/${pdf.numPages}…`);
            const txt = (await (await pdf.getPage(i)).getTextContent()).items
              .map(it => ('str' in it ? it.str : ''))
              .join(' ');
            if (txt.toLocaleLowerCase().includes(q)) found.push(i);
          }
          if (!cancelled) {
            setDocMatches(found);
            setDocSearchMsg(found.length ? `${found.length} ${found.length === 1 ? 'page' : 'pages'} matched` : 'No matches found.');
          }
        } catch {
          if (!cancelled) setDocSearchMsg('Search failed.');
        }
      })();
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pdf, docSearch]);

  const goToPage = useCallback((targetPage: number) => {
    if (!data) return;
    const clamped = Math.max(1, Math.min(data.page_count, Math.round(targetPage)));
    setPage(clamped);
    if (viewMode === 'continuous') {
      scrollRef.current?.querySelector(`[data-page="${clamped}"]`)?.scrollIntoView({ block: 'start' });
    } else if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [data, viewMode]);

  async function toggleFullscreen() {
    try {
      if (window.document.fullscreenElement) {
        await window.document.exitFullscreen();
      } else if (editorRootRef.current?.requestFullscreen) {
        await editorRootRef.current.requestFullscreen();
      }
    } catch {
      // ignore
    }
  }

  const currentInfo = data?.pages[page - 1] ?? data?.pages[0];
  const dims = currentInfo ? pageDimensions(currentInfo.width, currentInfo.height, 0) : { width: 612, height: 792 };
  const effectiveViewportW = viewMode === 'two-page' ? Math.max(300, (viewport.width - 36) / 2) : viewport.width;
  const scale = typeof zoom === 'number' ? zoom : fitScale(dims.width, dims.height, effectiveViewportW, viewport.height, zoom);
  scaleRef.current = scale;

  usePinchZoom(scrollRef, pagesStackRef, scale, setZoom, {
    minScale: 0.2,
    maxScale: 3.5,
    enabled: Boolean(pdf),
  });

  function pushObjects(next: EditorObject[]) {
    setHistory(h => commitHistory(h, next));
  }

  function updateSelected(patch: Partial<EditorObject>) {
    if (!selectedIds.size) return;
    pushObjects(objects.map(o => selectedIds.has(o.id) ? { ...o, ...patch } : o));
  }

  function deleteSelected() {
    if (!selectedIds.size) return;
    pushObjects(objects.filter(o => !selectedIds.has(o.id)));
    setSelectedIds(new Set());
  }

  function copySelected() {
    if (!selectedIds.size) return;
    setClipboard(objects.filter(o => selectedIds.has(o.id)).map(o => ({ ...o })));
    setStatusMsg(`Copied ${selectedIds.size} ${selectedIds.size === 1 ? 'object' : 'objects'}.`);
  }

  function cutSelected() {
    if (!selectedIds.size) return;
    setClipboard(objects.filter(o => selectedIds.has(o.id)).map(o => ({ ...o })));
    deleteSelected();
  }

  function pasteClipboard() {
    if (!clipboard.length) return;
    const pasted = clipboard.map(o => ({
      ...o,
      id: `obj-${crypto.randomUUID()}`,
      pageIndex: page - 1,
      x: o.x + 16,
      y: o.y + 16,
    }));
    pushObjects([...objects, ...pasted]);
    setSelectedIds(new Set(pasted.map(p => p.id)));
    setClipboard(pasted);
  }

  // Keyboard shortcut listener
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (isField) return;

      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (editingSpanId) {
          setEditingSpanId(null);
          return;
        }
        if (editingObjId) {
          setEditingObjId(null);
          return;
        }
        setSelectedIds(new Set());
        setSelectedSpan(null);
        setTool('select');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSidebarOpen(true);
        setSidebarTab('search');
        requestAnimationFrame(() => docSearchInputRef.current?.focus());
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom(Math.min(3.5, scale + 0.15));
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setZoom(Math.max(0.2, scale - 0.15));
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        setZoom(1);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedIds.size > 0) {
        e.preventDefault();
        copySelected();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && selectedIds.size > 0) {
        e.preventDefault();
        cutSelected();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboard.length > 0) {
        e.preventDefault();
        pasteClipboard();
        return;
      }

      if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setTool('select');
        return;
      }

      if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setTool('hand');
        return;
      }

      if (e.key === 'Enter' && selectedSpan && !editingSpanId) {
        e.preventDefault();
        setEditingSpanId(selectedSpan.id);
        return;
      }
      if (e.key === 'Enter' && primarySelected?.kind === 'text' && !editingObjId) {
        e.preventDefault();
        editingObjSelectAllRef.current = false;
        editingObjSnapshotRef.current = objects;
        setEditingObjId(primarySelected.id);
        return;
      }

      if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setTool('edit-text');
        setSelectedIds(new Set());
        if (sourceBytes) void loadSpansForPage(page);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size > 0) {
        e.preventDefault();
        deleteSelected();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (tool === 'edit-text' && nativeEditsFuture.length > 0) {
            const nextState = nativeEditsFuture[nativeEditsFuture.length - 1];
            setNativeEditsPast(prev => [...prev, nativeEdits]);
            setNativeEditsFuture(prev => prev.slice(0, -1));
            setNativeEdits(nextState);
            return;
          }
          setHistory(redoHistory);
        } else {
          if (tool === 'edit-text' && nativeEditsPast.length > 0) {
            const prevState = nativeEditsPast[nativeEditsPast.length - 1];
            setNativeEditsFuture(prev => [...prev, nativeEdits]);
            setNativeEditsPast(prev => prev.slice(0, -1));
            setNativeEdits(prevState);
            return;
          }
          setHistory(undoHistory);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (tool === 'edit-text' && nativeEditsFuture.length > 0) {
          const nextState = nativeEditsFuture[nativeEditsFuture.length - 1];
          setNativeEditsPast(prev => [...prev, nativeEdits]);
          setNativeEditsFuture(prev => prev.slice(0, -1));
          setNativeEdits(nextState);
          return;
        }
        setHistory(redoHistory);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedIds.size > 0) {
          const d = duplicateEditorObjects(objects, selectedIds);
          pushObjects(d.next);
          setSelectedIds(new Set(d.newIds));
        }
        return;
      }

      if (selectedIds.size > 0 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const delta = e.shiftKey ? 10 : 1;
        let dx = 0;
        let dy = 0;
        if (e.key === 'ArrowLeft') dx = -delta;
        if (e.key === 'ArrowRight') dx = delta;
        if (e.key === 'ArrowUp') dy = -delta;
        if (e.key === 'ArrowDown') dy = delta;
        pushObjects(objects.map(o => selectedIds.has(o.id) ? { ...o, x: Math.max(0, o.x + dx), y: Math.max(0, o.y + dy) } : o));
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIds, objects, clipboard, contextMenu, editingSpanId, editingObjId, primarySelected, selectedSpan, tool, nativeEdits, nativeEditsPast, nativeEditsFuture, page, sourceBytes]);

  function addObjectOnPage(pageIndex: number, ptX: number, ptY: number, kind: EditorObjectKind, extra: Partial<EditorObject> = {}) {
    const defaults: Record<EditorObjectKind, Partial<EditorObject>> = {
      text: { width: 190, height: 32, text: 'Type text...', fontFamily: 'Helvetica', fontSize: 14, align: 'left', lineHeight: 1.25, color: '#1c302e' },
      image: { width: 160, height: 120, color: '#1c302e' },
      signature: { width: 170, height: 60, color: '#10302d' },
      rect: { width: 130, height: 80, color: '#23665a', fillColor: 'transparent', strokeWidth: 2 },
      circle: { width: 100, height: 100, color: '#23665a', fillColor: 'transparent', strokeWidth: 2 },
      line: { width: 140, height: 2, color: '#1c302e', strokeWidth: 2 },
      arrow: { width: 140, height: 24, color: '#23665a', strokeWidth: 2.5 },
      ink: { width: 1, height: 1, color: '#163f3b', strokeWidth: 2.5, points: [{ x: ptX, y: ptY }] },
      highlight: { width: 170, height: 18, color: '#f5c542', opacity: 0.45, text: 'Highlight' },
      underline: { width: 170, height: 16, color: '#23665a', opacity: 1, text: 'Underline' },
      strikeout: { width: 170, height: 16, color: '#b43c2d', opacity: 1, text: 'Strikeout' },
      note: { width: 24, height: 24, color: '#f5c542', text: 'Review note' },
      stamp: { width: 130, height: 36, color: '#23665a', stampLabel: 'APPROVED' },
    };
    const obj: EditorObject = {
      id: `obj-${crypto.randomUUID()}`,
      kind,
      pageIndex,
      x: Math.max(0, ptX),
      y: Math.max(0, ptY),
      width: 120,
      height: 40,
      rotation: 0,
      opacity: 1,
      color: '#1c302e',
      ...defaults[kind],
      ...extra,
    };
    pushObjects([...objects, obj]);
    setSelectedIds(new Set([obj.id]));
    if (kind === 'text') {
      editingObjSelectAllRef.current = true;
      editingObjSnapshotRef.current = objects;
      setEditingObjId(obj.id);
    }
    if (kind !== 'ink') setTool('select');
    return obj;
  }

  function handleCanvasClick(pageIndex: number, e: React.MouseEvent<HTMLDivElement>) {
    setContextMenu(null);
    if (tool === 'select' || tool === 'edit-text' || tool === 'hand') {
      if (e.target === e.currentTarget && tool !== 'hand') {
        setSelectedIds(new Set());
        setSelectedSpan(null);
      }
      return;
    }
    if (tool === 'ink') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ptX = (e.clientX - rect.left) / scale;
    const ptY = (e.clientY - rect.top) / scale;
    addObjectOnPage(pageIndex, ptX, ptY, tool);
  }

  function handleCanvasPointerDown(pageIndex: number, e: React.PointerEvent<HTMLDivElement>) {
    if (tool === 'hand' && scrollRef.current) {
      setPanState({
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: scrollRef.current.scrollLeft,
        scrollTop: scrollRef.current.scrollTop,
      });
      return;
    }
    if (tool !== 'ink') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ptX = (e.clientX - rect.left) / scale;
    const ptY = (e.clientY - rect.top) / scale;
    const created = addObjectOnPage(pageIndex, ptX, ptY, 'ink');
    setDragState({
      kind: 'draw-ink',
      objId: created.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ptX,
      origY: ptY,
      origW: 0,
      origH: 0,
    });
  }

  function handleCanvasPointerMove(pageIndex: number, e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState) return;
    if (dragState.kind === 'draw-ink') {
      const rect = e.currentTarget.getBoundingClientRect();
      const ptX = (e.clientX - rect.left) / scale;
      const ptY = (e.clientY - rect.top) / scale;
      setHistory(h => ({
        ...h,
        present: h.present.map(o => o.id === dragState.objId
          ? { ...o, points: [...(o.points || []), { x: ptX, y: ptY }] }
          : o),
      }));
      return;
    }
    const dx = (e.clientX - dragState.startClientX) / scale;
    const dy = (e.clientY - dragState.startClientY) / scale;

    if (dragState.kind === 'move') {
      const pageMeta = data?.pages[pageIndex];
      const pw = pageMeta?.width ?? 612;
      const ph = pageMeta?.height ?? 792;
      let nextX = Math.max(0, dragState.origX + dx);
      let nextY = Math.max(0, dragState.origY + dy);
      let guideX: number | undefined;
      let guideY: number | undefined;
      const centerObjX = nextX + dragState.origW / 2;
      const centerObjY = nextY + dragState.origH / 2;
      if (Math.abs(centerObjX - pw / 2) < 6) {
        nextX = pw / 2 - dragState.origW / 2;
        guideX = pw / 2;
      } else if (Math.abs(nextX - 36) < 5) {
        nextX = 36;
        guideX = 36;
      } else if (Math.abs(nextX + dragState.origW - (pw - 36)) < 5) {
        nextX = pw - 36 - dragState.origW;
        guideX = pw - 36;
      }
      if (Math.abs(centerObjY - ph / 2) < 6) {
        nextY = ph / 2 - dragState.origH / 2;
        guideY = ph / 2;
      }
      setSnapGuide(guideX !== undefined || guideY !== undefined ? { x: guideX, y: guideY } : null);
      setHistory(h => ({
        ...h,
        present: h.present.map(o => {
          if (o.id !== dragState.objId || o.pageIndex !== pageIndex) return o;
          return { ...o, x: nextX, y: nextY };
        }),
      }));
      return;
    }

    if (dragState.kind === 'resize') {
      const handle = dragState.handle || 'se';
      let nextX = dragState.origX;
      let nextY = dragState.origY;
      let nextW = dragState.origW;
      let nextH = dragState.origH;

      if (handle === 'se') {
        nextW = Math.max(16, dragState.origW + dx);
        nextH = Math.max(12, dragState.origH + dy);
      } else if (handle === 'sw') {
        const rawW = dragState.origW - dx;
        if (rawW >= 16) {
          nextX = dragState.origX + dx;
          nextW = rawW;
        }
        nextH = Math.max(12, dragState.origH + dy);
      } else if (handle === 'ne') {
        nextW = Math.max(16, dragState.origW + dx);
        const rawH = dragState.origH - dy;
        if (rawH >= 12) {
          nextY = dragState.origY + dy;
          nextH = rawH;
        }
      } else if (handle === 'nw') {
        const rawW = dragState.origW - dx;
        if (rawW >= 16) {
          nextX = dragState.origX + dx;
          nextW = rawW;
        }
        const rawH = dragState.origH - dy;
        if (rawH >= 12) {
          nextY = dragState.origY + dy;
          nextH = rawH;
        }
      }

      setHistory(h => ({
        ...h,
        present: h.present.map(o => (o.id === dragState.objId && o.pageIndex === pageIndex
          ? { ...o, x: nextX, y: nextY, width: nextW, height: nextH }
          : o)),
      }));
    }
  }

  function handleImageUpload(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        addObjectOnPage(page - 1, 72, 100, 'image', { imageDataUrl: reader.result, lockAspectRatio: true });
      }
    };
    reader.readAsDataURL(file);
  }

  function handleReplaceSelectedImage(file: File | undefined) {
    if (!file || !primarySelected) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSelected({ imageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  }

  async function loadSpansForPage(pageNum: number) {
    if (nativeSpansByPage[pageNum] || loadingSpansPages[pageNum] || (!data?.id && !sourceBytes)) return;
    setLoadingSpansPages(prev => ({ ...prev, [pageNum]: true }));
    try {
      const res = await withWorkspaceSourceFallback(source =>
        toolsApi.nativeTextSpans(source, pageNum),
      );
      const cleanedSpans = (res.spans || []).map(s => ({
        ...s,
        text: repairLegacyKhmerArtifacts(s.text),
      }));
      setNativeSpansByPage(prev => ({ ...prev, [pageNum]: cleanedSpans }));
      setNativeImagesByPage(prev => ({ ...prev, [pageNum]: res.images || [] }));
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not extract page text spans.');
    } finally {
      setLoadingSpansPages(prev => ({ ...prev, [pageNum]: false }));
    }
  }

  useEffect(() => {
    if (tool === 'edit-text' && (data?.id || sourceBytes) && data?.pages) {
      data.pages.forEach(p => {
        void loadSpansForPage(p.index + 1);
      });
    }
  }, [tool, data?.id, !!sourceBytes, data?.pages]);

  function pushNativeEdits(updater: (prev: Record<string, NativeTextEdit>) => Record<string, NativeTextEdit>) {
    setNativeEditsPast(prev => [...prev.slice(-49), nativeEdits]);
    setNativeEditsFuture([]);
    setNativeEdits(updater);
  }

  function commitSpanEdit(
    span: NativeTextSpan,
    newText: string,
    extra?: {
      font_name?: string;
      font_size?: number;
      color?: string;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      strikethrough?: boolean;
      link_url?: string;
      line_height?: number;
      align?: AlignOption;
      box_width?: number;
      target_origin?: [number, number];
      runs?: NativeTextRun[];
      orig_underline?: boolean;
      orig_link_url?: string;
    },
  ) {
    setEditingSpanId(null);
    const cleanedNewText = repairLegacyKhmerArtifacts(newText);
    const resolvedDefaultFont = resolveEditorFontFamily(span.font, cleanedNewText);
    const rawFont = extra?.font_name || editingFont || span.font;
    const fontName = cleanPdfFontName(rawFont) || resolvedDefaultFont;
    const fontSize = extra?.font_size ?? editingFontSize ?? span.font_size;
    const color = extra?.color || editingColor || span.color;
    const bold = extra?.bold ?? editingBold;
    const italic = extra?.italic ?? editingItalic;
    const underline = extra?.underline ?? editingUnderline;
    const strikethrough = extra?.strikethrough ?? editingStrike;
    const link_url = extra?.link_url ?? editingLinkUrl;
    const line_height = extra?.line_height ?? editingLineHeight;
    const align = extra?.align ?? editingAlign;
    const box_width = extra?.box_width ?? editingBoxWidth;
    const target_origin = extra?.target_origin ?? nativeEdits[span.id]?.target_origin;
    const runs = extra?.runs ?? nativeEdits[span.id]?.runs;

    let nextFlags = span.flags & ~(16 | 2);
    if (bold) nextFlags |= 16;
    if (italic) nextFlags |= 2;

    const origBold = Boolean(span.flags & 16);
    const origItalic = Boolean(span.flags & 2);
    const origUnderline = extra?.orig_underline ?? false;
    const origLink = (extra?.orig_link_url ?? span.link_url ?? '').trim();
    const moved = Boolean(
      target_origin &&
      (Math.abs(target_origin[0] - span.origin[0]) > 1 || Math.abs(target_origin[1] - span.origin[1]) > 1),
    );

    if (
      cleanedNewText === span.text &&
      fontName === cleanPdfFontName(span.font) &&
      fontSize === span.font_size &&
      color === span.color &&
      bold === origBold &&
      italic === origItalic &&
      underline === origUnderline &&
      !strikethrough &&
      link_url.trim() === origLink &&
      !moved
    ) {
      if (nativeEdits[span.id]) {
        pushNativeEdits(prev => {
          const next = { ...prev };
          delete next[span.id];
          return next;
        });
      }
      return;
    }

    const edit: NativeTextEdit = {
      spanId: span.id,
      page: span.page,
      bbox: span.bbox,
      origin: span.origin,
      target_origin: moved ? target_origin : undefined,
      original_text: span.text,
      new_text: cleanedNewText,
      font_name: fontName,
      font_size: fontSize,
      color,
      flags: nextFlags,
      underline,
      strikethrough,
      link_url: link_url.trim() || undefined,
      line_height,
      align,
      box_width,
      runs,
    };
    pushNativeEdits(prev => ({ ...prev, [span.id]: edit }));
    setStatusMsg(`Updated paragraph on page ${span.page}.`);
  }

  function revertSpanEdit(spanId: string) {
    setEditingSpanId(null);
    if (!nativeEdits[spanId]) return;
    pushNativeEdits(prev => {
      const next = { ...prev };
      delete next[spanId];
      return next;
    });
    const span = Object.values(nativeSpansByPage).flat().find(s => s.id === spanId);
    if (span) {
      setEditingText(span.text);
      setEditingFont(span.font);
      setEditingFontSize(span.font_size);
      setEditingColor(span.color);
    }
    setStatusMsg('Reverted text edit to original PDF text.');
  }

  async function runExport(saveCopy: boolean) {
    if (!sourceBytes || !data) return;
    setBusy(true); setErrorMsg(null); setStatusMsg(null);
    try {
      let currentBytes = sourceBytes;
      const editsList: object[] = [
        ...Object.values(nativeEdits),
        ...Object.values(nativeImageEdits),
      ];
      if (editsList.length > 0) {
        if (previewBytes) {
          currentBytes = previewBytes;
        } else {
          setStatusMsg(`Applying ${editsList.length} genuine native edits to PDF...`);
          const res = await withWorkspaceSourceFallback(source =>
            toolsApi.nativeApplyEdits(source, editsList),
          );
          currentBytes = new Uint8Array(await res.blob.arrayBuffer());
        }
      }

      const outBytes = await exportEditedPdf(currentBytes, objects);
      const outName = data.filename.replace(/\.pdf$/i, '') + '-edited.pdf';
      if (saveCopy) {
        const f = new File([outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength) as ArrayBuffer], outName, { type: 'application/pdf' });
        const saved = await uploadPdf(f, () => undefined, new AbortController().signal);
        await queryClient.invalidateQueries({ queryKey: ['files'] });
        setStatusMsg(`Saved edited copy "${saved.filename}" (${fileSize(saved.size_bytes)}) to workspace.`);
      } else {
        triggerDownload(outBytes, outName);
        const editCountMsg = editsList.length > 0 ? ` (${editsList.length} native text edits)` : '';
        setStatusMsg(`Exported "${outName}" (${fileSize(outBytes.byteLength)})${editCountMsg}.`);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  }

  async function inspectNativePage() {
    if (!sourceBytes) return;
    setNativeLoading(true); setErrorMsg(null);
    try {
      const f = new File([sourceBytes.buffer.slice(sourceBytes.byteOffset, sourceBytes.byteOffset + sourceBytes.byteLength) as ArrayBuffer], data?.filename || 'doc.pdf', { type: 'application/pdf' });
      const res = await toolsApi.nativeInspect({ file: f }, page);
      setNativeRuns(res.text_runs);
      setNativeImages(res.images);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not inspect native content stream.');
    } finally {
      setNativeLoading(false);
    }
  }

  async function applyNativeTextReplace() {
    if (!sourceBytes || !editingRun) return;
    setNativeLoading(true); setErrorMsg(null); setStatusMsg(null);
    try {
      const f = new File([sourceBytes.buffer.slice(sourceBytes.byteOffset, sourceBytes.byteOffset + sourceBytes.byteLength) as ArrayBuffer], data?.filename || 'doc.pdf', { type: 'application/pdf' });
      const res = await toolsApi.nativeReplaceText({ file: f }, page, editingRun.op_index, editingRun.text);
      const nextBytes = new Uint8Array(await res.blob.arrayBuffer());
      setSourceBytes(nextBytes);
      const reloaded = await loadPdf(URL.createObjectURL(res.blob)).promise;
      setPdf(reloaded);
      setEditingRun(null);
      setStatusMsg('Updated underlying PDF text stream directly (old text removed). Export to download.');
      await inspectNativePage();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Native text edit failed.');
    } finally {
      setNativeLoading(false);
    }
  }

  async function applyNativeImageDelete(opIndex: number) {
    if (!sourceBytes) return;
    setNativeLoading(true); setErrorMsg(null);
    try {
      const f = new File([sourceBytes.buffer.slice(sourceBytes.byteOffset, sourceBytes.byteOffset + sourceBytes.byteLength) as ArrayBuffer], data?.filename || 'doc.pdf', { type: 'application/pdf' });
      const res = await toolsApi.nativeDeleteImage({ file: f }, page, opIndex);
      const nextBytes = new Uint8Array(await res.blob.arrayBuffer());
      setSourceBytes(nextBytes);
      const reloaded = await loadPdf(URL.createObjectURL(res.blob)).promise;
      setPdf(reloaded);
      setStatusMsg('Removed embedded image XObject from PDF stream.');
      await inspectNativePage();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Image removal failed.');
    } finally {
      setNativeLoading(false);
    }
  }

  function handleAlign(action: ObjectAlignAction) {
    pushObjects(alignEditorObjects(objects, selectedIds, action, dims.width, dims.height));
  }

  const displayedPages = data
    ? viewMode === 'continuous'
      ? data.pages
      : viewMode === 'single'
      ? data.pages.filter(p => p.index + 1 === page)
      : data.pages.filter(p => p.index + 1 === page || p.index + 1 === page + 1)
    : [];

  const sessionTabs = sessionFilesQuery.data?.files.slice(0, 6) ?? [];

  function renderOutlineTree(nodes: OutlineItem[], depth = 0) {
    return (
      <ul className="outline-tree" style={{ paddingLeft: depth ? 12 : 0 }}>
        {nodes.map((node, i) => (
          <li key={`${depth}-${i}-${node.title}`}>
            <button
              type="button"
              className="outline-item-btn"
              disabled={!node.pageNumber}
              onClick={() => node.pageNumber && goToPage(node.pageNumber)}
            >
              <span className="outline-item-title">{node.title}</span>
              {node.pageNumber && <span className="outline-item-page">{node.pageNumber}</span>}
            </button>
            {node.items.length > 0 && renderOutlineTree(node.items, depth + 1)}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div
      ref={editorRootRef}
      className="editor-workspace"
      onPointerUp={() => {
        setDragState(null);
        setSnapGuide(null);
        setPanState(null);
      }}
      onClick={() => {
        if (contextMenu) setContextMenu(null);
      }}
    >
      <header className="editor-top-header">
        <div className="editor-top-left">
          <Link to="/" className="editor-home-btn" title={t('editor.home')} aria-label={t('editor.home')}>
            <img src="/docera-icon.png" alt="" width={20} height={20} className="brand-logo-icon" aria-hidden="true" />
            <span className="editor-home-label">Docera</span>
          </Link>
          <div className="editor-doc-tabs" role="tablist" aria-label="Open documents">
            {sessionTabs.length > 0 ? sessionTabs.map(doc => (
              <button
                key={doc.id}
                type="button"
                role="tab"
                aria-selected={doc.id === id}
                className={`editor-doc-tab ${doc.id === id ? 'active' : ''}`}
                title={doc.filename}
                onClick={() => {
                  if (doc.id !== id) navigate(`/documents/${doc.id}/edit`);
                }}
              >
                <FileText size={13} aria-hidden="true" />
                <span>{doc.filename}</span>
              </button>
            )) : (
              <div className="editor-doc-tab active">
                <FileText size={13} aria-hidden="true" />
                <span>{data ? data.filename : (fileQuery.isError ? 'Document not found' : 'PDF Editor')}</span>
              </div>
            )}
          </div>
          {Object.keys(nativeEdits).length > 0 && (
            <span className={`live-preview-pill ${isPreviewSyncing ? 'syncing' : ''}`}>
              {isPreviewSyncing ? 'Syncing…' : `${Object.keys(nativeEdits).length} live`}
            </span>
          )}
        </div>

        {data && (
          <div className="editor-top-actions">
            <button
              type="button"
              className="icon-button"
              title="Undo (Ctrl+Z)"
              aria-label={t('editor.undo')}
              disabled={!history.past.length}
              onClick={() => setHistory(undoHistory)}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              title="Redo (Ctrl+Y)"
              aria-label={t('editor.redo')}
              disabled={!history.future.length}
              onClick={() => setHistory(redoHistory)}
            >
              <Redo2 size={15} />
            </button>
            <button
              type="button"
              className="icon-button hide-sm"
              title="Search (Ctrl+F)"
              aria-label={t('editor.searchTab')}
              onClick={() => {
                setSidebarOpen(true);
                setSidebarTab('search');
                requestAnimationFrame(() => docSearchInputRef.current?.focus());
              }}
            >
              <Search size={15} />
            </button>
            <button
              type="button"
              className="icon-button hide-sm"
              title={t('editor.print')}
              aria-label={t('editor.print')}
              onClick={() => window.print()}
            >
              <Printer size={15} />
            </button>
            <button className="button secondary small" disabled={busy || !sourceBytes} onClick={() => void runExport(true)}>
              <Save size={14} /> <span className="hide-sm">{t('editor.saveCopy')}</span>
            </button>
            <button className="button primary small" disabled={busy || !sourceBytes} onClick={() => void runExport(false)}>
              <Download size={14} /> <span>{t('editor.exportPdf')}</span>
            </button>
          </div>
        )}
      </header>

      {fileQuery.error && (
        <div className="viewer-error">
          <ErrorNotice error={fileQuery.error} onRetry={() => void fileQuery.refetch()} />
          <Link to="/" className="text-link">Return to workspace</Link>
        </div>
      )}
      {!fileQuery.error && loadError && (
        <div className="viewer-error">
          <ErrorNotice error={loadError} onRetry={() => setLoadAttempt(v => v + 1)} />
          <Link to="/" className="text-link">Return to workspace</Link>
        </div>
      )}

      {data && pdf && (
        <>
          <div className="editor-toolbar" role="toolbar" aria-label="Editor tools">
            <button
              type="button"
              className="icon-button"
              title="Toggle sidebar"
              aria-label="Toggle sidebar"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(v => !v)}
            >
              {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
            </button>

            <div className="toolbar-divider" />

            <div className="toolbar-segment">
              <button
                className={`toolbar-chip-btn ${tool === 'select' ? 'tool-active' : ''}`}
                title="Select & transform (V / Esc)"
                aria-label={t('editor.select')}
                onClick={() => { setTool('select'); setSelectedSpan(null); }}
              >
                <MousePointer2 size={15} />
                <span>{t('editor.select')}</span>
              </button>
              <button
                className={`toolbar-chip-btn ${tool === 'hand' ? 'tool-active' : ''}`}
                title="Pan document (H)"
                aria-label={t('editor.hand')}
                onClick={() => { setTool('hand'); setSelectedSpan(null); }}
              >
                <Hand size={15} />
                <span>{t('editor.hand')}</span>
              </button>
            </div>

            <div className="toolbar-divider" />

            <div className="toolbar-segment">
              <button
                className={`toolbar-chip-btn ${tool === 'edit-text' ? 'tool-active' : ''}`}
                title="Edit Existing PDF Text (E)"
                aria-label={t('editor.editText')}
                onClick={() => {
                  setEditorMode('edit');
                  setTool('edit-text');
                  setSelectedIds(new Set());
                  if (sourceBytes) void loadSpansForPage(page);
                }}
              >
                <PenTool size={15} />
                <span>{t('editor.editText')}</span>
              </button>
              <button
                className={`toolbar-chip-btn ${tool === 'text' ? 'tool-active' : ''}`}
                title="Insert text box (T)"
                aria-label={t('editor.addText')}
                onClick={() => { setTool('text'); setSelectedSpan(null); }}
              >
                <Type size={15} />
                <span>{t('editor.addText')}</span>
              </button>
              <button
                className="toolbar-chip-btn"
                title="Insert image"
                aria-label={t('editor.addImage')}
                onClick={() => imageInputRef.current?.click()}
              >
                <ImageIcon size={15} />
                <span>{t('editor.addImage')}</span>
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="visually-hidden"
                onChange={e => { handleImageUpload(e.target.files?.[0]); e.target.value = ''; }}
              />
              <input
                ref={replaceImageInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="visually-hidden"
                onChange={e => { handleReplaceSelectedImage(e.target.files?.[0]); e.target.value = ''; }}
              />
            </div>

            <div className="toolbar-divider" />

            <div className="toolbar-segment">
              <button
                className={`icon-button ${tool === 'rect' ? 'tool-active' : ''}`}
                title="Rectangle shape"
                aria-label="Rectangle"
                onClick={() => setTool('rect')}
              >
                <Square size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'circle' ? 'tool-active' : ''}`}
                title="Ellipse shape"
                aria-label="Ellipse"
                onClick={() => setTool('circle')}
              >
                <Circle size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'line' ? 'tool-active' : ''}`}
                title="Line shape"
                aria-label="Line"
                onClick={() => setTool('line')}
              >
                <Minus size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'arrow' ? 'tool-active' : ''}`}
                title="Arrow pointer"
                aria-label="Arrow"
                onClick={() => setTool('arrow')}
              >
                <ArrowUpRight size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'ink' ? 'tool-active' : ''}`}
                title="Freehand drawing pen"
                aria-label="Freehand draw"
                onClick={() => setTool('ink')}
              >
                <PenTool size={15} />
              </button>
            </div>

            <div className="toolbar-divider" />

            <div className="toolbar-segment">
              <button
                className={`icon-button ${tool === 'highlight' ? 'tool-active' : ''}`}
                title="Highlight annotation (/Annots)"
                aria-label="Highlight"
                onClick={() => { setEditorMode('annotate'); setTool('highlight'); }}
              >
                <Highlighter size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'underline' ? 'tool-active' : ''}`}
                title="Underline annotation"
                aria-label="Underline"
                onClick={() => { setEditorMode('annotate'); setTool('underline'); }}
              >
                <Underline size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'strikeout' ? 'tool-active' : ''}`}
                title="Strikeout annotation"
                aria-label="Strikeout"
                onClick={() => { setEditorMode('annotate'); setTool('strikeout'); }}
              >
                <Strikethrough size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'note' ? 'tool-active' : ''}`}
                title="Sticky note comment"
                aria-label="Sticky note"
                onClick={() => { setEditorMode('annotate'); setTool('note'); }}
              >
                <StickyNote size={15} />
              </button>
              <button
                className={`icon-button ${tool === 'stamp' ? 'tool-active' : ''}`}
                title="Stamp approval annotation"
                aria-label="Stamp"
                onClick={() => { setEditorMode('annotate'); setTool('stamp'); }}
              >
                <Stamp size={15} />
              </button>
              <button
                className="toolbar-chip-btn"
                title="Draw, type, or upload visual signature"
                aria-label={t('editor.sign')}
                onClick={() => setShowSigModal(true)}
              >
                <Signature size={15} />
                <span>{t('editor.sign')}</span>
              </button>
            </div>

            <div className="toolbar-divider" />

            <div className="toolbar-segment">
              <Link to={`/tools/organize?mode=pages&file_id=${data.id}`} className="toolbar-chip-link" title={t('editor.organize')}>
                <Scissors size={14} />
                <span>{t('editor.organize')}</span>
              </Link>
              <Link to={`/tools/security?file_id=${data.id}`} className="toolbar-chip-link" title={t('editor.protect')}>
                <Shield size={14} />
                <span>{t('editor.protect')}</span>
              </Link>
              <Link to={`/tools/ocr?file_id=${data.id}`} className="toolbar-chip-link" title={t('editor.ocr')}>
                <ScanText size={14} />
                <span>{t('editor.ocr')}</span>
              </Link>
            </div>

            {tool !== 'select' && tool !== 'hand' && (
              <span className="tool-hint-badge">
                {tool === 'edit-text' ? 'Click any text on page' : `Click page to place ${tool}`}
              </span>
            )}
          </div>

          {/* Contextual Text Formatting Toolbar for In-Document Text Editing */}
          {tool === 'edit-text' && selectedSpan && (
            <div className="contextual-text-toolbar" role="toolbar" aria-label="Text Formatting Toolbar">
              <div className="toolbar-segment" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>FONT</span>
                <select
                  className="contextual-font-select"
                  aria-label="Text font family"
                  value={editingFont || selectedSpan.font}
                  onChange={e => {
                    const nextFont = e.target.value;
                    setEditingFont(nextFont);
                    if (nativeEdits[selectedSpan.id]) {
                      commitSpanEdit(selectedSpan, editingText, { font_name: nextFont, font_size: editingFontSize, color: editingColor });
                    }
                  }}
                >
                  <option value={cleanPdfFontName(selectedSpan.font) || 'KhmerOSBattambang'}>
                    {cleanPdfFontName(selectedSpan.font) || 'Detected Font'} (Original)
                  </option>
                  <optgroup label="Khmer Official & Standard Fonts">
                    <option value="KhmerOSBattambang">Khmer OS Battambang (Standard Body)</option>
                    <option value="KhmerOSMuol">Khmer OS Muol (Headings)</option>
                    <option value="KhmerOSContent">Khmer OS Content</option>
                    <option value="KhmerOSSiemreap">Khmer OS Siemreap</option>
                    <option value="KhmerOSBokor">Khmer OS Bokor</option>
                    <option value="KhmerOSFasthand">Khmer OS Fasthand</option>
                    <option value="KhmerOSFreehand">Khmer OS Freehand</option>
                    <option value="KhmerOSMetalChrieng">Khmer OS Metal Chrieng</option>
                    <option value="Noto Sans Khmer">Noto Sans Khmer</option>
                    <option value="Noto Serif Khmer">Noto Serif Khmer</option>
                  </optgroup>
                  <optgroup label="Standard Latin Fonts">
                    <option value="Arial">Arial</option>
                    <option value="Helvetica">Helvetica</option>
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Courier New">Courier New</option>
                  </optgroup>
                </select>
              </div>

              <div className="toolbar-divider" />

              <div className="toolbar-segment" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>SIZE</span>
                <button
                  type="button"
                  className="icon-button small"
                  aria-label="Decrease font size"
                  onClick={() => {
                    const nextSize = Math.max(6, Math.round((editingFontSize || selectedSpan.font_size) - 1));
                    setEditingFontSize(nextSize);
                    if (nativeEdits[selectedSpan.id]) {
                      commitSpanEdit(selectedSpan, editingText, { font_name: editingFont, font_size: nextSize, color: editingColor });
                    }
                  }}
                >
                  <Minus size={12} />
                </button>
                <input
                  type="number"
                  aria-label="Font size"
                  className="contextual-size-input"
                  value={Math.round(editingFontSize || selectedSpan.font_size)}
                  min={6}
                  max={144}
                  onChange={e => {
                    const nextSize = parseFloat(e.target.value) || 12;
                    setEditingFontSize(nextSize);
                    if (nativeEdits[selectedSpan.id]) {
                      commitSpanEdit(selectedSpan, editingText, { font_name: editingFont, font_size: nextSize, color: editingColor });
                    }
                  }}
                />
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>pt</span>
                <button
                  type="button"
                  className="icon-button small"
                  aria-label="Increase font size"
                  onClick={() => {
                    const nextSize = Math.round((editingFontSize || selectedSpan.font_size) + 1);
                    setEditingFontSize(nextSize);
                    if (nativeEdits[selectedSpan.id]) {
                      commitSpanEdit(selectedSpan, editingText, { font_name: editingFont, font_size: nextSize, color: editingColor });
                    }
                  }}
                >
                  <Plus size={12} />
                </button>
              </div>

              <div className="toolbar-divider" />

              <div className="toolbar-segment" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>COLOR</span>
                {['#000000', '#1c302e', '#23665a', '#1d70b8', '#d4351c', '#ffffff'].map(c => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Select text color ${c}`}
                    className={`contextual-color-swatch ${editingColor === c ? 'active' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => {
                      setEditingColor(c);
                      if (nativeEdits[selectedSpan.id]) {
                        commitSpanEdit(selectedSpan, editingText, { font_name: editingFont, font_size: editingFontSize, color: c });
                      }
                    }}
                  />
                ))}
              </div>

              <div className="toolbar-divider" />

              <div className="toolbar-segment" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <button
                  type="button"
                  className={`icon-button small ${editingAlign === 'left' ? 'tool-active' : ''}`}
                  title="Align left"
                  aria-label="Align left"
                  onClick={() => setEditingAlign('left')}
                >
                  <AlignLeft size={14} />
                </button>
                <button
                  type="button"
                  className={`icon-button small ${editingAlign === 'center' ? 'tool-active' : ''}`}
                  title="Align center"
                  aria-label="Align center"
                  onClick={() => setEditingAlign('center')}
                >
                  <AlignCenter size={14} />
                </button>
                <button
                  type="button"
                  className={`icon-button small ${editingAlign === 'right' ? 'tool-active' : ''}`}
                  title="Align right"
                  aria-label="Align right"
                  onClick={() => setEditingAlign('right')}
                >
                  <AlignRight size={14} />
                </button>
              </div>

              {detectLegacyKhmerArtifacts(editingText) && (
                <>
                  <div className="toolbar-divider" />
                  <button
                    type="button"
                    className="clean-khmer-pill"
                    title="Repair legacy visual Limon keyboard artifacts to standard Unicode"
                    onClick={() => {
                      const repaired = repairLegacyKhmerArtifacts(editingText);
                      setEditingText(repaired);
                      commitSpanEdit(selectedSpan, repaired, { font_name: editingFont, font_size: editingFontSize, color: editingColor });
                      setStatusMsg(`Repaired legacy Khmer Unicode: "${editingText}" -> "${repaired}"`);
                    }}
                  >
                    <Sparkles size={12} /> Clean Khmer
                  </button>
                </>
              )}

              <div className="toolbar-divider" />

              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="button secondary small"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  title="Edit directly on page (or double-click text)"
                  onClick={() => setEditingSpanId(selectedSpan.id)}
                >
                  <PenTool size={11} /> Edit on Page
                </button>
                {nativeEdits[selectedSpan.id] && (
                  <button
                    type="button"
                    className="button secondary small"
                    style={{ padding: '2px 8px', fontSize: 11, color: 'var(--red, #d4351c)' }}
                    title="Revert to original PDF text"
                    onClick={() => revertSpanEdit(selectedSpan.id)}
                  >
                    Revert
                  </button>
                )}
              </div>
            </div>
          )}

          {(errorMsg || statusMsg) && (
            <div className="editor-status-bar">
              {errorMsg && (
                <div className="error-notice" role="alert">
                  <p>{errorMsg}</p>
                  <button type="button" className="icon-button small" onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
                    <X size={14} />
                  </button>
                </div>
              )}
              {statusMsg && (
                <div className="upload-result done" role="status">
                  <p style={{ margin: 0 }}>{statusMsg}</p>
                  <button type="button" className="icon-button small" onClick={() => setStatusMsg(null)} aria-label="Dismiss message">
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          {(sidebarOpen || mobilePropsOpen) && (
            <div
              className="editor-mobile-backdrop"
              aria-hidden="true"
              onClick={() => {
                setSidebarOpen(false);
                setMobilePropsOpen(false);
              }}
            />
          )}
          <div
            className="editor-body"
            style={{
              gridTemplateColumns: sidebarOpen
                ? `${sidebarWidth}px minmax(0, 1fr) var(--properties-width)`
                : 'minmax(0, 1fr) var(--properties-width)',
            }}
          >
            {/* Left Sidebar: Collapsible & Resizable Tool/Navigation Panel */}
            <aside
              className={`editor-sidebar ${sidebarOpen ? 'is-open' : 'is-collapsed'}`}
              aria-label="Editor navigation and tools"
              hidden={!sidebarOpen}
            >
              <div className="editor-sidebar-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={sidebarTab === 'tools'} className={`sidebar-mini-tab ${sidebarTab === 'tools' ? 'active' : ''}`} onClick={() => setSidebarTab('tools')} title={t('editor.toolsTab')}>
                  <Wrench size={14} />
                </button>
                <button type="button" role="tab" aria-selected={sidebarTab === 'pages'} className={`sidebar-mini-tab ${sidebarTab === 'pages' ? 'active' : ''}`} onClick={() => setSidebarTab('pages')} title={t('editor.pagesTab')}>
                  <FileText size={14} />
                </button>
                <button type="button" role="tab" aria-selected={sidebarTab === 'outline'} className={`sidebar-mini-tab ${sidebarTab === 'outline' ? 'active' : ''}`} onClick={() => setSidebarTab('outline')} title={t('editor.outlineTab')}>
                  <BookMarked size={14} />
                </button>
                <button type="button" role="tab" aria-selected={sidebarTab === 'search'} className={`sidebar-mini-tab ${sidebarTab === 'search' ? 'active' : ''}`} onClick={() => setSidebarTab('search')} title={t('editor.searchTab')}>
                  <Search size={14} />
                </button>
                <button type="button" role="tab" aria-selected={sidebarTab === 'comments'} className={`sidebar-mini-tab ${sidebarTab === 'comments' ? 'active' : ''}`} onClick={() => setSidebarTab('comments')} title={t('editor.commentsTab')}>
                  <MessageSquare size={14} />
                </button>
              </div>

              {sidebarTab === 'tools' && (
                <div className="editor-tool-panel-list">
                  <div className="editor-panel-section-title">{t('editor.toolsTab')}</div>
                  <button type="button" className={`editor-panel-item ${tool === 'edit-text' ? 'active' : ''}`} onClick={() => { setTool('edit-text'); setSelectedIds(new Set()); if (sourceBytes) void loadSpansForPage(page); closeSidebarOnMobile(); }}>
                    <PenTool size={15} /> <span>{t('editor.editText')}</span>
                  </button>
                  <button type="button" className={`editor-panel-item ${tool === 'text' ? 'active' : ''}`} onClick={() => { setTool('text'); setSelectedSpan(null); closeSidebarOnMobile(); }}>
                    <Type size={15} /> <span>{t('editor.addText')}</span>
                  </button>
                  <button type="button" className="editor-panel-item" onClick={() => { imageInputRef.current?.click(); closeSidebarOnMobile(); }}>
                    <ImageIcon size={15} /> <span>{t('editor.addImage')}</span>
                  </button>
                  <button type="button" className="editor-panel-item" onClick={() => { setShowSigModal(true); closeSidebarOnMobile(); }}>
                    <Signature size={15} /> <span>{t('editor.sign')}</span>
                  </button>
                  <button type="button" className={`editor-panel-item ${tool === 'highlight' ? 'active' : ''}`} onClick={() => { setTool('highlight'); closeSidebarOnMobile(); }}>
                    <Highlighter size={15} /> <span>Highlight</span>
                  </button>
                  <button type="button" className={`editor-panel-item ${tool === 'note' ? 'active' : ''}`} onClick={() => { setTool('note'); closeSidebarOnMobile(); }}>
                    <StickyNote size={15} /> <span>Sticky Note</span>
                  </button>
                  <button type="button" className={`editor-panel-item ${tool === 'stamp' ? 'active' : ''}`} onClick={() => { setTool('stamp'); closeSidebarOnMobile(); }}>
                    <Stamp size={15} /> <span>Stamp</span>
                  </button>
                  <div className="editor-panel-divider" />
                  <Link to={`/tools/organize?mode=pages&file_id=${data.id}`} className="editor-panel-item">
                    <Scissors size={15} /> <span>{t('editor.organize')}</span>
                  </Link>
                  <Link to={`/tools/convert?file_id=${data.id}`} className="editor-panel-item">
                    <FileText size={15} /> <span>{t('editor.convert')}</span>
                  </Link>
                  <Link to={`/tools/security?file_id=${data.id}`} className="editor-panel-item">
                    <Lock size={15} /> <span>{t('editor.protect')}</span>
                  </Link>
                </div>
              )}

              {sidebarTab === 'pages' && (
                <>
                  <div className="panel-header">
                    <h3 className="pages-label">{t('editor.pagesTab')} <span>{data.page_count}</span></h3>
                  </div>
                  <ol className="thumbnail-list">
                    {data.pages.map(info => (
                      <li key={info.index}>
                        <button
                          type="button"
                          className={`thumbnail-button ${page === info.index + 1 ? 'selected' : ''}`}
                          onClick={() => goToPage(info.index + 1)}
                        >
                          <PageCanvas pdf={previewPdf || pdf} info={info} scale={110 / Math.max(info.width, info.height)} rotation={0} thumbnail />
                          <span className="thumbnail-page-number">{info.index + 1}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </>
              )}

              {sidebarTab === 'outline' && (
                <div className="sidebar-outline-pane">
                  {outline.length ? renderOutlineTree(outline) : <p className="sidebar-empty-hint">{t('editor.noOutline')}</p>}
                </div>
              )}

              {sidebarTab === 'search' && (
                <div className="sidebar-search-pane">
                  <label className="document-search">
                    <Search size={14} aria-hidden="true" />
                    <input
                      ref={docSearchInputRef}
                      type="search"
                      value={docSearch}
                      onChange={e => setDocSearch(e.target.value)}
                      placeholder={t('editor.searchPlaceholder')}
                      aria-label={t('editor.searchPlaceholder')}
                    />
                  </label>
                  {docSearch && (
                    <div className="search-results">
                      <p role="status">{docSearchMsg}</p>
                      {docMatches.length > 0 && (
                        <ul>
                          {docMatches.map(pNum => (
                            <li key={pNum}>
                              <button type="button" onClick={() => goToPage(pNum)}>
                                Page {pNum} <ChevronRight size={13} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}

              {sidebarTab === 'comments' && (
                <div className="sidebar-comments-pane">
                  {objects.filter(o => o.kind === 'note' || o.kind === 'highlight' || o.kind === 'underline' || o.kind === 'strikeout' || o.kind === 'stamp').length === 0 ? (
                    <p className="sidebar-empty-hint">{t('editor.noComments')}</p>
                  ) : (
                    <ul className="comments-list">
                      {objects
                        .filter(o => o.kind === 'note' || o.kind === 'highlight' || o.kind === 'underline' || o.kind === 'strikeout' || o.kind === 'stamp')
                        .map(c => (
                          <li key={c.id}>
                            <button
                              type="button"
                              className={`comment-list-btn ${selectedIds.has(c.id) ? 'active' : ''}`}
                              onClick={() => {
                                goToPage(c.pageIndex + 1);
                                setSelectedIds(new Set([c.id]));
                                setTool('select');
                              }}
                            >
                              <span className="comment-kind-tag">{c.kind} · p.{c.pageIndex + 1}</span>
                              <span className="comment-preview">{c.text || c.stampLabel || 'Annotation'}</span>
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              )}

              <div
                className="sidebar-resizer-handle"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize sidebar"
                onPointerDown={e => {
                  e.preventDefault();
                  setResizingSidebar(true);
                }}
              />
            </aside>

            {/* Center Canvas: Pages Stack */}
            <div
              ref={scrollRef}
              className={`document-scroll ${tool === 'hand' ? 'hand-cursor' : ''}`}
              aria-label="Editor canvas viewport"
              onPointerMove={e => {
                if (panState && scrollRef.current) {
                  scrollRef.current.scrollLeft = panState.scrollLeft - (e.clientX - panState.startX);
                  scrollRef.current.scrollTop = panState.scrollTop - (e.clientY - panState.startY);
                }
              }}
            >
              <div ref={pagesStackRef} className={`pages-stack ${viewMode === 'two-page' ? 'two-page-spread' : ''}`}>
                {displayedPages.map(info => {
                  const pageObjs = objects.filter(o => o.pageIndex === info.index);
                  return (
                    <div
                      key={info.index}
                      className="editor-page-wrapper"
                      data-page={info.index + 1}
                      style={{ position: 'relative' }}
                      onContextMenu={e => {
                        e.preventDefault();
                        setContextMenu({ x: e.clientX, y: e.clientY, pageIndex: info.index });
                      }}
                    >
                      <PageCanvas pdf={previewPdf || pdf} info={info} scale={scale} rotation={0} search={docSearch} onActive={idx => setPage(idx + 1)} />
                      <div
                        className={`editor-overlay ${tool !== 'select' && tool !== 'edit-text' && tool !== 'hand' ? 'placing' : ''}`}
                        onClick={e => handleCanvasClick(info.index, e)}
                        onPointerDown={e => handleCanvasPointerDown(info.index, e)}
                        onPointerMove={e => handleCanvasPointerMove(info.index, e)}
                      >
                        {/* Alignment Snap Guides */}
                        {snapGuide?.x !== undefined && (
                          <div className="snap-guide-v" style={{ left: snapGuide.x * scale }} aria-hidden="true" />
                        )}
                        {snapGuide?.y !== undefined && (
                          <div className="snap-guide-h" style={{ top: snapGuide.y * scale }} aria-hidden="true" />
                        )}
                        {/* Unified Adobe Acrobat / iLovePDF Paragraph Block Editing */}
                        {tool === 'edit-text' && buildEditableTextBlocks(nativeSpansByPage[info.index + 1] || []).map(block => {
                          const span = block.span;
                          const edit = nativeEdits[span.id];
                          const isHovered = hoveredSpanId === span.id;
                          const isSelected = selectedSpan?.id === span.id;
                          const isEditing = editingSpanId === span.id;
                          const displayText = repairLegacyKhmerArtifacts(edit ? edit.new_text : span.text);
                          const rawFont = edit?.font_name || span.font;
                          const resolvedFont = resolveEditorFontFamily(rawFont, displayText);

                          const openParagraphForEdit = (clickPt?: { clientX: number; clientY: number }) => {
                            setSelectedNativeImg(null);
                            setSelectedSpan(span);
                            setEditClickPoint(clickPt || null);
                            const initial = edit ? edit.new_text : repairLegacyKhmerArtifacts(span.text);
                            setEditingText(initial);
                            setEditingFont(edit?.font_name || cleanPdfFontName(span.font) || resolvedFont);
                            setEditingFontSize(edit?.font_size || span.font_size);
                            setEditingColor(edit?.color || span.color);
                            const activeFlags = edit?.flags ?? span.flags;
                            setEditingBold(Boolean(activeFlags & 16));
                            setEditingItalic(Boolean(activeFlags & 2));
                            setEditingUnderline(Boolean(edit?.underline ?? (block.runs.length === 1 && block.runs[0]?.underline)));
                            setEditingStrike(Boolean(edit?.strikethrough));
                            const detectedLink = edit?.link_url || span.link_url || block.runs.find(r => r.link_url)?.link_url || '';
                            setEditingLinkUrl(detectedLink);
                            setShowSpanLinkInput(Boolean(detectedLink));
                            setEditingAlign(edit?.align || block.detectedAlign);
                            setEditingLineHeight(edit?.line_height || block.lineHeightRatio);
                            setEditingBoxWidth(edit?.box_width);
                            setEditingSpanId(span.id);
                          };

                          if (isEditing) {
                            return (
                              <DirectPageTextEditor
                                key={block.id}
                                span={span}
                                scale={scale}
                                initialText={repairLegacyKhmerArtifacts(displayText)}
                                fontFamily={resolvedFont}
                                rawFontName={rawFont}
                                initialRuns={edit?.runs || block.runs}
                                fontSize={editingFontSize || span.font_size}
                                color={editingColor || span.color}
                                bold={editingBold}
                                italic={editingItalic}
                                underline={editingUnderline}
                                strikethrough={editingStrike}
                                textAlign={editingAlign}
                                lineHeightRatio={editingLineHeight}
                                initialBoxWidthPt={editingBoxWidth}
                                initialTargetOrigin={edit?.target_origin}
                                initialClickPoint={editClickPoint}
                                pageWidth={info.width}
                                onCommit={(newText, finalWidthPt, targetOrigin, committedRuns) => {
                                  setEditingSpanId(null);
                                  setEditingBoxWidth(finalWidthPt);
                                  commitSpanEdit(span, newText, {
                                    font_name: editingFont,
                                    font_size: editingFontSize,
                                    color: editingColor,
                                    bold: editingBold,
                                    italic: editingItalic,
                                    underline: editingUnderline,
                                    strikethrough: editingStrike,
                                    link_url: editingLinkUrl,
                                    line_height: editingLineHeight,
                                    align: editingAlign,
                                    box_width: finalWidthPt,
                                    target_origin: targetOrigin,
                                    runs: committedRuns,
                                    orig_underline: Boolean(block.runs.length === 1 && block.runs[0]?.underline),
                                    orig_link_url: span.link_url || block.runs.find(r => r.link_url)?.link_url || '',
                                  });
                                }}
                                onCancel={() => {
                                  setEditingSpanId(null);
                                  setEditingText(edit ? edit.new_text : span.text);
                                }}
                                onChange={newText => setEditingText(newText)}
                              />
                            );
                          }

                          const dxPt = edit?.target_origin ? edit.target_origin[0] - span.origin[0] : 0;
                          const dyPt = edit?.target_origin ? edit.target_origin[1] - span.origin[1] : 0;
                          const boxLeftPt = block.bbox[0] + dxPt;
                          const boxTopPt = block.bbox[1] + dyPt;
                          const activeWidthPt = edit?.box_width ?? (block.bbox[2] - block.bbox[0]);
                          const activeFontSize = edit?.font_size || span.font_size;
                          const activeLineHeight = edit?.line_height || block.lineHeightRatio;
                          const lineCountEstimate = edit
                            ? Math.max(block.lineCount, displayText.split('\n').length)
                            : block.lineCount;
                          const blockHeightPt = Math.max(
                            block.bbox[3] - block.bbox[1],
                            lineCountEstimate * activeFontSize * activeLineHeight,
                          );

                          return (
                            <div
                              key={block.id}
                              className={`editable-paragraph-target ${isSelected ? 'selected' : ''} ${isHovered ? 'hovered' : ''} ${edit ? 'edited' : ''}`}
                              style={{
                                left: Math.max(0, boxLeftPt * scale - 2),
                                top: Math.max(0, boxTopPt * scale - 2),
                                width: Math.max(24, activeWidthPt * scale + 4),
                                height: Math.max(18, blockHeightPt * scale + 4),
                              }}
                              tabIndex={0}
                              role="button"
                              aria-label={`Editable paragraph: ${displayText}`}
                              title="Click to edit paragraph"
                              onPointerEnter={() => setHoveredSpanId(span.id)}
                              onPointerLeave={() => setHoveredSpanId(null)}
                              onClick={e => {
                                e.stopPropagation();
                                openParagraphForEdit({ clientX: e.clientX, clientY: e.clientY });
                              }}
                              onDoubleClick={e => {
                                e.stopPropagation();
                                openParagraphForEdit({ clientX: e.clientX, clientY: e.clientY });
                              }}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openParagraphForEdit();
                                }
                              }}
                            />
                          );
                        })}
                        {/* Embedded PDF Images (click, drag-move, corner-resize, replace, or delete in Edit PDF mode) */}
                        {tool === 'edit-text' && (nativeImagesByPage[info.index + 1] || [])
                          .filter(img => nativeImageEdits[img.id]?.action !== 'delete')
                          .map(img => {
                            const imgEdit = nativeImageEdits[img.id];
                            const isDraggingThis = imgDragState?.img.id === img.id;
                            const activeBbox = isDraggingThis
                              ? imgDragState.currentBbox
                              : (imgEdit?.target_bbox || img.bbox);
                            const isSel = selectedNativeImg?.id === img.id;
                            const isHov = hoveredNativeImgId === img.id;
                            const wPt = Math.max(16, activeBbox[2] - activeBbox[0]);
                            const hPt = Math.max(16, activeBbox[3] - activeBbox[1]);
                            return (
                              <div
                                key={img.id}
                                className={`editable-image-target ${isSel ? 'selected' : ''} ${isHov ? 'hovered' : ''} ${imgEdit ? 'edited' : ''}`}
                                style={{
                                  left: activeBbox[0] * scale,
                                  top: activeBbox[1] * scale,
                                  width: wPt * scale,
                                  height: hPt * scale,
                                }}
                                role="button"
                                tabIndex={0}
                                aria-label={`Embedded image ${Math.round(wPt)} by ${Math.round(hPt)} points`}
                                title="Drag to move or resize embedded image"
                                onPointerEnter={() => setHoveredNativeImgId(img.id)}
                                onPointerLeave={() => setHoveredNativeImgId(null)}
                                onPointerDown={e => {
                                  e.stopPropagation();
                                  setSelectedSpan(null);
                                  setEditingSpanId(null);
                                  setSelectedNativeImg(img);
                                  setImgDragState({
                                    kind: 'move',
                                    img,
                                    startClientX: e.clientX,
                                    startClientY: e.clientY,
                                    origBbox: activeBbox,
                                    currentBbox: activeBbox,
                                  });
                                }}
                              >
                                {isSel && (
                                  <div
                                    className="img-resize-handle"
                                    title="Drag to resize (hold Shift for free aspect)"
                                    onPointerDown={e => {
                                      e.stopPropagation();
                                      setImgDragState({
                                        kind: 'resize',
                                        img,
                                        startClientX: e.clientX,
                                        startClientY: e.clientY,
                                        origBbox: activeBbox,
                                        currentBbox: activeBbox,
                                      });
                                    }}
                                  />
                                )}
                              </div>
                            );
                          })}
                        {pageObjs.map(obj => {
                          const isSel = selectedIds.has(obj.id);
                          const style: React.CSSProperties = {
                            left: obj.x * scale,
                            top: obj.y * scale,
                            width: obj.width * scale,
                            height: obj.height * scale,
                            opacity: obj.opacity,
                            transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
                          };
                          return (
                            <div
                              key={obj.id}
                              className={`editor-item ${isSel ? 'selected' : ''}`}
                              style={style}
                              onClick={e => {
                                e.stopPropagation();
                                if (editingObjId === obj.id) return;
                                const downPos = pointerDownPosRef.current;
                                const movedPx = downPos
                                  ? Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y)
                                  : 0;
                                if (
                                  obj.kind === 'text' &&
                                  !e.shiftKey &&
                                  movedPx < 4 &&
                                  wasSelBeforeDownRef.current === obj.id
                                ) {
                                  editingObjSelectAllRef.current = false;
                                  editingObjSnapshotRef.current = objects;
                                  setEditingObjId(obj.id);
                                  return;
                                }
                                setSelectedIds(prev => {
                                  if (e.shiftKey) {
                                    const next = new Set(prev);
                                    if (next.has(obj.id)) next.delete(obj.id);
                                    else next.add(obj.id);
                                    return next;
                                  }
                                  return new Set([obj.id]);
                                });
                              }}
                              onDoubleClick={e => {
                                if (obj.kind !== 'text') return;
                                e.stopPropagation();
                                setSelectedIds(new Set([obj.id]));
                                editingObjSelectAllRef.current = false;
                                editingObjSnapshotRef.current = objects;
                                setEditingObjId(obj.id);
                              }}
                              onPointerDown={e => {
                                if (tool !== 'select') return;
                                if (editingObjId === obj.id) {
                                  e.stopPropagation();
                                  return;
                                }
                                e.stopPropagation();
                                wasSelBeforeDownRef.current = selectedIds.size === 1 && selectedIds.has(obj.id) ? obj.id : null;
                                pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
                                setSelectedIds(new Set([obj.id]));
                                setDragState({
                                  kind: 'move',
                                  objId: obj.id,
                                  startClientX: e.clientX,
                                  startClientY: e.clientY,
                                  origX: obj.x,
                                  origY: obj.y,
                                  origW: obj.width,
                                  origH: obj.height,
                                });
                              }}
                            >
                              {obj.kind === 'text' && editingObjId === obj.id ? (
                                <textarea
                                  autoFocus
                                  aria-label="Edit text box"
                                  className="inline-added-text-editor"
                                  value={obj.text || ''}
                                  placeholder="Type text..."
                                  ref={el => {
                                    if (el && editingObjSelectAllRef.current) {
                                      editingObjSelectAllRef.current = false;
                                      requestAnimationFrame(() => {
                                        el.focus();
                                        el.select();
                                      });
                                    }
                                  }}
                                  style={{
                                    width: '100%',
                                    height: '100%',
                                    color: obj.color,
                                    fontSize: `${(obj.fontSize || 14) * scale}px`,
                                    fontFamily: obj.fontFamily === 'TimesRoman'
                                      ? "'Times New Roman', Times, serif"
                                      : obj.fontFamily === 'Courier'
                                      ? "'Courier New', Courier, monospace"
                                      : "'DM Sans Variable', 'Inter', Helvetica, Arial, sans-serif",
                                    fontWeight: obj.bold ? 700 : 400,
                                    fontStyle: obj.italic ? 'italic' : 'normal',
                                    textDecoration: [obj.underline ? 'underline' : '', obj.strikethrough ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
                                    letterSpacing: obj.letterSpacing ? `${obj.letterSpacing * scale}px` : undefined,
                                    textAlign: obj.align || 'left',
                                    lineHeight: obj.lineHeight || 1.25,
                                    background: 'transparent',
                                    border: 'none',
                                    outline: 'none',
                                    resize: 'none',
                                    margin: 0,
                                    padding: 0,
                                    overflow: 'hidden',
                                    boxSizing: 'border-box',
                                    whiteSpace: 'pre-wrap',
                                  }}
                                  onClick={e => e.stopPropagation()}
                                  onPointerDown={e => e.stopPropagation()}
                                  onKeyDown={e => {
                                    e.stopPropagation();
                                    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                                      e.preventDefault();
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  onChange={e => {
                                    const nextVal = e.target.value;
                                    const neededH = Math.max(obj.height, Math.ceil((e.target.scrollHeight + 2) / scale));
                                    setHistory(h => ({
                                      ...h,
                                      present: h.present.map(o =>
                                        o.id === obj.id ? { ...o, text: nextVal, height: neededH } : o,
                                      ),
                                    }));
                                  }}
                                  onBlur={() => {
                                    const snap = editingObjSnapshotRef.current;
                                    editingObjSnapshotRef.current = null;
                                    setEditingObjId(null);
                                    if (snap) {
                                      setHistory(h => {
                                        const before = snap.find(o => o.id === obj.id);
                                        const after = h.present.find(o => o.id === obj.id);
                                        if (before && after && before.text !== after.text) {
                                          return {
                                            ...h,
                                            past: [...h.past.slice(-49), snap],
                                            future: [],
                                          };
                                        }
                                        return h;
                                      });
                                    }
                                  }}
                                />
                              ) : obj.kind === 'text' ? (
                                <div
                                  style={{
                                    width: '100%',
                                    height: '100%',
                                    color: obj.color,
                                    fontSize: (obj.fontSize || 14) * scale,
                                    fontFamily: obj.fontFamily === 'TimesRoman'
                                      ? "'Times New Roman', Times, serif"
                                      : obj.fontFamily === 'Courier'
                                      ? "'Courier New', Courier, monospace"
                                      : "'DM Sans Variable', 'Inter', Helvetica, Arial, sans-serif",
                                    fontWeight: obj.bold ? 700 : 400,
                                    fontStyle: obj.italic ? 'italic' : 'normal',
                                    textDecoration: [obj.underline ? 'underline' : '', obj.strikethrough ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
                                    letterSpacing: obj.letterSpacing ? `${obj.letterSpacing * scale}px` : undefined,
                                    textAlign: obj.align,
                                    lineHeight: obj.lineHeight || 1.25,
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                  }}
                                >
                                  {obj.text || 'Double-click to type'}
                                </div>
                              ) : null}
                              {(obj.kind === 'image' || obj.kind === 'signature') && obj.imageDataUrl && (
                                <img src={obj.imageDataUrl} alt={obj.kind} style={{ width: '100%', height: '100%', objectFit: obj.lockAspectRatio !== false ? 'contain' : 'fill', pointerEvents: 'none' }} />
                              )}
                              {obj.kind === 'rect' && (
                                <div style={{ width: '100%', height: '100%', border: `${(obj.strokeWidth || 2) * scale}px solid ${obj.color}`, background: obj.fillColor === 'transparent' ? 'transparent' : obj.fillColor }} />
                              )}
                              {obj.kind === 'circle' && (
                                <div style={{ width: '100%', height: '100%', borderRadius: '50%', border: `${(obj.strokeWidth || 2) * scale}px solid ${obj.color}`, background: obj.fillColor === 'transparent' ? 'transparent' : obj.fillColor }} />
                              )}
                              {(obj.kind === 'line' || obj.kind === 'arrow') && (
                                <svg width="100%" height="100%" viewBox="0 0 100 20" preserveAspectRatio="none">
                                  <line x1="0" y1="10" x2={obj.kind === 'arrow' ? '92' : '100'} y2="10" stroke={obj.color} strokeWidth="3" />
                                  {obj.kind === 'arrow' && <polygon points="100,10 86,2 86,18" fill={obj.color} />}
                                </svg>
                              )}
                              {obj.kind === 'highlight' && <div style={{ width: '100%', height: '100%', background: obj.color, opacity: 0.45 }} />}
                              {obj.kind === 'underline' && <div style={{ width: '100%', height: '100%', borderBottom: `2px solid ${obj.color}` }} />}
                              {obj.kind === 'strikeout' && <div style={{ width: '100%', height: '50%', borderBottom: `2px solid ${obj.color}` }} />}
                              {obj.kind === 'note' && (
                                <div title={obj.text} style={{ width: '100%', height: '100%', background: obj.color, border: '1px solid var(--border-strong)', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#24262B' }}>
                                  <StickyNote size={13} aria-hidden="true" />
                                </div>
                              )}
                              {obj.kind === 'stamp' && <div style={{ width: '100%', height: '100%', border: `2px solid ${obj.color}`, color: obj.color, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 * scale }}>{obj.stampLabel || 'APPROVED'}</div>}

                              {/* Floating Contextual Quick Bar */}
                              {isSel && primarySelected?.id === obj.id && (
                                <div className="floating-object-bar" onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
                                  <button type="button" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={() => { const d = duplicateEditorObjects(objects, selectedIds); pushObjects(d.next); setSelectedIds(new Set(d.newIds)); }}><Copy size={12} /></button>
                                  <button type="button" title="Copy (Ctrl+C)" aria-label="Copy" onClick={copySelected}><Clipboard size={12} /></button>
                                  <button type="button" title="Bring Forward" aria-label="Bring Forward" onClick={() => pushObjects(reorderZIndex(objects, selectedIds, 'bringForward'))}><ArrowUp size={12} /></button>
                                  <button type="button" title="Delete (Del)" aria-label="Delete" onClick={deleteSelected}><Trash2 size={12} /></button>
                                </div>
                              )}

                              {/* 4-corner interactive resize handles */}
                              {isSel && obj.kind !== 'ink' && (
                                <>
                                  <div
                                    className="resize-handle handle-se"
                                    title="Resize"
                                    onPointerDown={e => {
                                      e.stopPropagation();
                                      setDragState({
                                        kind: 'resize',
                                        handle: 'se',
                                        objId: obj.id,
                                        startClientX: e.clientX,
                                        startClientY: e.clientY,
                                        origX: obj.x,
                                        origY: obj.y,
                                        origW: obj.width,
                                        origH: obj.height,
                                      });
                                    }}
                                  />
                                  <div
                                    className="resize-handle handle-sw"
                                    title="Resize"
                                    onPointerDown={e => {
                                      e.stopPropagation();
                                      setDragState({
                                        kind: 'resize',
                                        handle: 'sw',
                                        objId: obj.id,
                                        startClientX: e.clientX,
                                        startClientY: e.clientY,
                                        origX: obj.x,
                                        origY: obj.y,
                                        origW: obj.width,
                                        origH: obj.height,
                                      });
                                    }}
                                  />
                                  <div
                                    className="resize-handle handle-ne"
                                    title="Resize"
                                    onPointerDown={e => {
                                      e.stopPropagation();
                                      setDragState({
                                        kind: 'resize',
                                        handle: 'ne',
                                        objId: obj.id,
                                        startClientX: e.clientX,
                                        startClientY: e.clientY,
                                        origX: obj.x,
                                        origY: obj.y,
                                        origW: obj.width,
                                        origH: obj.height,
                                      });
                                    }}
                                  />
                                  <div
                                    className="resize-handle handle-nw"
                                    title="Resize"
                                    onPointerDown={e => {
                                      e.stopPropagation();
                                      setDragState({
                                        kind: 'resize',
                                        handle: 'nw',
                                        objId: obj.id,
                                        startClientX: e.clientX,
                                        startClientY: e.clientY,
                                        origX: obj.x,
                                        origY: obj.y,
                                        origW: obj.width,
                                        origH: obj.height,
                                      });
                                    }}
                                  />
                                </>
                              )}
                            </div>
                          );
                        })}

                        {/* Freehand Ink strokes */}
                        <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                          {pageObjs.filter(o => o.kind === 'ink' && o.points?.length).map(o => (
                            <polyline
                              key={o.id}
                              fill="none"
                              stroke={o.color}
                              strokeWidth={(o.strokeWidth || 2.5) * scale}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={o.points!.map(pt => `${pt.x * scale},${pt.y * scale}`).join(' ')}
                            />
                          ))}
                        </svg>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Rail: Contextual Properties Inspector (Desktop panel / Mobile bottom sheet) */}
            <aside className={`properties-panel ${mobilePropsOpen ? 'is-mobile-sheet-open' : ''}`} aria-label="Properties inspector">
              <div className="panel-header">
                <h3>{t('editor.properties')}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {tool === 'edit-text' && (
                    <span className="native-badge-pill"><PenTool size={11} /> Existing Text</span>
                  )}
                  {selectedObjects.length > 0 && tool !== 'edit-text' && (
                    <span className="badge available">{selectedObjects.length} selected</span>
                  )}
                  <button
                    type="button"
                    className="icon-button small mobile-props-close"
                    aria-label="Close properties"
                    onClick={() => setMobilePropsOpen(false)}
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              {/* Native Existing-Text Inspector */}
              {tool === 'edit-text' && selectedSpan && (
                <div className="prop-group">
                  <div className="panel-heading">
                    <h4 style={{ margin: 0, fontSize: 13 }}>Edit PDF Text (Page {selectedSpan.page})</h4>
                    {nativeEdits[selectedSpan.id] && (
                      <span className="badge available">Edited</span>
                    )}
                  </div>

                  <div className="prop-row" style={{ marginTop: 8 }}>
                    <span className="prop-label">Original text</span>
                    <div style={{ fontSize: 12, padding: '4px 6px', background: 'var(--bg-subtle)', borderRadius: 4, wordBreak: 'break-word', border: '1px solid var(--border)' }}>
                      {selectedSpan.text}
                    </div>
                  </div>

                  <div className="prop-row" style={{ marginTop: 8 }}>
                    <span className="prop-label">Replacement text</span>
                    <textarea
                      ref={replacementInputRef}
                      rows={3}
                      aria-label="Replacement text"
                      value={editingText}
                      onChange={e => setEditingText(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          commitSpanEdit(selectedSpan, editingText, { font_name: editingFont, font_size: editingFontSize, color: editingColor });
                        }
                      }}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        fontFamily: `'${resolveEditorFontFamily(editingFont, editingText)}', sans-serif`,
                        fontSize: 13,
                        lineHeight: 1.6,
                        padding: '6px 8px',
                        borderRadius: 4,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    {detectLegacyKhmerArtifacts(editingText) && (
                      <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="button quiet small"
                          style={{ color: 'var(--amber-text)', background: 'var(--amber-bg)', borderColor: 'var(--amber-border)' }}
                          title="Repairs Limon/ABC visual keyboard typing artifacts into clean standard Unicode Khmer."
                          onClick={() => setEditingText(repairLegacyKhmerArtifacts(editingText))}
                        >
                          <Sparkles size={12} /> Clean Legacy Khmer Unicode
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="text-styles-section">
                    <span className="text-styles-heading">Text Styles</span>
                    <div className="text-styles-font-row">
                      <select
                        aria-label="Font family"
                        value={editingFont}
                        onChange={e => {
                          const nextFont = e.target.value;
                          setEditingFont(nextFont);
                          if (nativeEdits[selectedSpan.id]) {
                            commitSpanEdit(selectedSpan, editingText, { font_name: nextFont });
                          }
                        }}
                      >
                        <option value={cleanPdfFontName(selectedSpan.font)}>{cleanPdfFontName(selectedSpan.font)} (Detected)</option>
                        <optgroup label="Khmer Fonts">
                          <option value="KhmerOSBattambang">KhmerOS Battambang</option>
                          <option value="KhmerOS">KhmerOS (Regular)</option>
                          <option value="KhmerOSMuol">KhmerOS Muol (Heading)</option>
                          <option value="KhmerOSMuolLight">KhmerOS Muol Light</option>
                          <option value="KhmerOSMuolPali">KhmerOS Muol Pali</option>
                          <option value="KhmerOSSiemreap">KhmerOS Siemreap</option>
                          <option value="KhmerOSBokor">KhmerOS Bokor</option>
                          <option value="KhmerOSContent">KhmerOS Content</option>
                          <option value="KhmerOSFasthand">KhmerOS Fasthand</option>
                          <option value="KhmerOSFreehand">KhmerOS Freehand</option>
                          <option value="KhmerOSMetalChrieng">KhmerOS Metal Chrieng</option>
                          <option value="KhmerOSSys">KhmerOS Sys</option>
                          <option value="Noto Sans Khmer">Noto Sans Khmer</option>
                          <option value="Noto Serif Khmer">Noto Serif Khmer</option>
                        </optgroup>
                        <optgroup label="Standard Latin Fonts">
                          <option value="helv">Helvetica / Arial</option>
                          <option value="times-roman">Times Roman</option>
                          <option value="courier">Courier</option>
                        </optgroup>
                      </select>
                      <select
                        aria-label="Font size"
                        value={String(Math.round(editingFontSize))}
                        onChange={e => {
                          const nextSize = Number(e.target.value) || 12;
                          setEditingFontSize(nextSize);
                          if (nativeEdits[selectedSpan.id]) {
                            commitSpanEdit(selectedSpan, editingText, { font_size: nextSize });
                          }
                        }}
                      >
                        {![8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72].includes(Math.round(editingFontSize)) && (
                          <option value={String(Math.round(editingFontSize))}>{Math.round(editingFontSize)}</option>
                        )}
                        {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72].map(sz => (
                          <option key={sz} value={String(sz)}>{sz}</option>
                        ))}
                      </select>
                    </div>

                    <div className="text-styles-icon-row">
                      <button
                        type="button"
                        className={`style-toggle-btn ${editingBold ? 'active' : ''}`}
                        title="Bold"
                        aria-label="Bold"
                        aria-pressed={editingBold}
                        onClick={() => {
                          const next = !editingBold;
                          setEditingBold(next);
                          if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { bold: next });
                        }}
                      >
                        <Bold size={15} />
                      </button>
                      <button
                        type="button"
                        className={`style-toggle-btn ${editingItalic ? 'active' : ''}`}
                        title="Italic"
                        aria-label="Italic"
                        aria-pressed={editingItalic}
                        onClick={() => {
                          const next = !editingItalic;
                          setEditingItalic(next);
                          if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { italic: next });
                        }}
                      >
                        <Italic size={15} />
                      </button>
                      <button
                        type="button"
                        className={`style-toggle-btn ${editingUnderline ? 'active' : ''}`}
                        title="Underline"
                        aria-label="Underline"
                        aria-pressed={editingUnderline}
                        onClick={() => {
                          const next = !editingUnderline;
                          setEditingUnderline(next);
                          if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { underline: next });
                        }}
                      >
                        <Underline size={15} />
                      </button>
                      <button
                        type="button"
                        className={`style-toggle-btn ${editingStrike ? 'active' : ''}`}
                        title="Strikethrough"
                        aria-label="Strikethrough"
                        aria-pressed={editingStrike}
                        onClick={() => {
                          const next = !editingStrike;
                          setEditingStrike(next);
                          if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { strikethrough: next });
                        }}
                      >
                        <Strikethrough size={15} />
                      </button>
                      <input
                        type="color"
                        className="color-picker-input"
                        aria-label="Text color"
                        title="Text color"
                        value={editingColor}
                        onChange={e => {
                          const c = e.target.value;
                          setEditingColor(c);
                          if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { color: c });
                        }}
                      />
                    </div>

                    <div className="text-styles-icon-row">
                      <button type="button" className={`style-toggle-btn ${editingAlign === 'left' ? 'active' : ''}`} title="Align Left" aria-label="Align Left" onClick={() => { setEditingAlign('left'); if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { align: 'left' }); }}><AlignLeft size={15} /></button>
                      <button type="button" className={`style-toggle-btn ${editingAlign === 'center' ? 'active' : ''}`} title="Align Center" aria-label="Align Center" onClick={() => { setEditingAlign('center'); if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { align: 'center' }); }}><AlignCenter size={15} /></button>
                      <button type="button" className={`style-toggle-btn ${editingAlign === 'right' ? 'active' : ''}`} title="Align Right" aria-label="Align Right" onClick={() => { setEditingAlign('right'); if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { align: 'right' }); }}><AlignRight size={15} /></button>
                      <button type="button" className={`style-toggle-btn ${editingAlign === 'justify' ? 'active' : ''}`} title="Justify" aria-label="Justify" onClick={() => { setEditingAlign('justify'); if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { align: 'justify' }); }}><AlignJustify size={15} /></button>
                    </div>

                    <div className="text-styles-icon-row">
                      <button
                        type="button"
                        className={`style-toggle-btn ${showSpanLinkInput || editingLinkUrl ? 'active' : ''}`}
                        title="Add hyperlink"
                        aria-label="Add hyperlink"
                        onClick={() => setShowSpanLinkInput(v => !v)}
                      >
                        <Link2 size={15} />
                      </button>
                      <div className="color-swatches-row" style={{ flex: 1 }}>
                        {PRESET_COLORS.slice(0, 5).map(c => (
                          <button
                            key={c.value}
                            type="button"
                            className={`swatch-circle ${editingColor === c.value ? 'active' : ''}`}
                            style={{ backgroundColor: c.value }}
                            title={c.label}
                            onClick={() => {
                              setEditingColor(c.value);
                              if (nativeEdits[selectedSpan.id]) commitSpanEdit(selectedSpan, editingText, { color: c.value });
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    <label className="prop-field" style={{ marginTop: 2 }}>
                      <span>Line height ({editingLineHeight.toFixed(2)})</span>
                      <input
                        type="number"
                        min={1.0}
                        max={2.4}
                        step={0.05}
                        value={editingLineHeight}
                        onChange={e => {
                          const lh = Math.max(1.0, Math.min(2.4, Number(e.target.value) || 1.28));
                          setEditingLineHeight(lh);
                        }}
                      />
                    </label>

                    {showSpanLinkInput && (
                      <label className="prop-field" style={{ marginTop: 4 }}>
                        <span>Link URL</span>
                        <input
                          type="url"
                          placeholder="https://example.com"
                          value={editingLinkUrl}
                          onChange={e => setEditingLinkUrl(e.target.value)}
                        />
                      </label>
                    )}
                  </div>

                  <div className="tool-panel-actions" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="button primary small"
                      onClick={() => commitSpanEdit(selectedSpan, editingText, { font_name: editingFont, font_size: editingFontSize, color: editingColor })}
                    >
                      Apply text change
                    </button>
                    {nativeEdits[selectedSpan.id] && (
                      <button
                        type="button"
                        className="button danger small"
                        onClick={() => revertSpanEdit(selectedSpan.id)}
                      >
                        Revert
                      </button>
                    )}
                    <button
                      type="button"
                      className="button quiet small"
                      onClick={() => setSelectedSpan(null)}
                    >
                      Done
                    </button>
                  </div>

                  {selectedSpan.is_subset && (
                    <small className="muted" style={{ display: 'block', marginTop: 8, fontSize: 11 }}>
                      {hasKhmerText(selectedSpan.text)
                        ? `Embedded subset font (${selectedSpan.font}). Replacements are shaped and rendered with high-fidelity OpenType font (KhmerOSBattambang).`
                        : `Embedded subset font (${selectedSpan.font}). Replacement text will be reconstructed with high-fidelity matching glyphs.`}
                    </small>
                  )}
                </div>
              )}

              {tool === 'edit-text' && selectedNativeImg && !selectedSpan && (() => {
                const imgEdit = nativeImageEdits[selectedNativeImg.id];
                const bbox = imgEdit?.target_bbox || selectedNativeImg.bbox;
                const wPt = Math.round(bbox[2] - bbox[0]);
                const hPt = Math.round(bbox[3] - bbox[1]);
                return (
                  <div className="native-inspector-panel">
                    <div className="field">
                      <label>Embedded PDF Image</label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                        <div>X: <strong>{Math.round(bbox[0])} pt</strong></div>
                        <div>Y: <strong>{Math.round(bbox[1])} pt</strong></div>
                        <div>Width: <strong>{wPt} pt</strong></div>
                        <div>Height: <strong>{hPt} pt</strong></div>
                      </div>
                    </div>
                    <div className="props-actions" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                      <button
                        type="button"
                        className="button primary small"
                        onClick={() => replaceNativeImgInputRef.current?.click()}
                      >
                        <ImageIcon size={14} /> Replace Image
                      </button>
                      <button
                        type="button"
                        className="button danger small"
                        onClick={() => {
                          setNativeImageEdits(prev => ({
                            ...prev,
                            [selectedNativeImg.id]: {
                              kind: 'image',
                              id: selectedNativeImg.id,
                              xref: selectedNativeImg.xref,
                              page: selectedNativeImg.page,
                              bbox: selectedNativeImg.bbox,
                              action: 'delete',
                            },
                          }));
                          setSelectedNativeImg(null);
                        }}
                      >
                        <Trash2 size={14} /> Delete Image
                      </button>
                      {imgEdit && (
                        <button
                          type="button"
                          className="button secondary small"
                          onClick={() => {
                            setNativeImageEdits(prev => {
                              const next = { ...prev };
                              delete next[selectedNativeImg.id];
                              return next;
                            });
                          }}
                        >
                          Revert Image Changes
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {tool === 'edit-text' && !selectedSpan && !selectedNativeImg && (
                <div className="inspector-empty-state">
                  <PenTool size={24} strokeWidth={1.5} className="muted" />
                  <p>Click any text paragraph or embedded image on the PDF to edit, move, or resize it directly in place.</p>
                  {Object.keys(nativeEdits).length > 0 && (
                    <div style={{ width: '100%', marginTop: 10, textAlign: 'left' }}>
                      <strong style={{ fontSize: 12 }}>Staged text edits ({Object.keys(nativeEdits).length}):</strong>
                      <ul className="native-list" style={{ marginTop: 4 }}>
                        {Object.values(nativeEdits).map(ed => (
                          <li key={ed.spanId} style={{ fontSize: 12 }}>
                            <span>&ldquo;{ed.original_text}&rdquo; &rarr; <strong>&ldquo;{ed.new_text}&rdquo;</strong></span>
                            <button className="text-link" style={{ fontSize: 11, color: 'var(--rust)' }} onClick={() => revertSpanEdit(ed.spanId)}>Revert</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {Object.keys(nativeImageEdits).length > 0 && (
                    <div style={{ width: '100%', marginTop: 10, textAlign: 'left' }}>
                      <strong style={{ fontSize: 12 }}>Staged image edits ({Object.keys(nativeImageEdits).length}):</strong>
                      <ul className="native-list" style={{ marginTop: 4 }}>
                        {Object.values(nativeImageEdits).map(ed => (
                          <li key={ed.id} style={{ fontSize: 12 }}>
                            <span>Image #{ed.xref} ({ed.action})</span>
                            <button
                              className="text-link"
                              style={{ fontSize: 11, color: 'var(--rust)' }}
                              onClick={() => setNativeImageEdits(prev => {
                                const next = { ...prev };
                                delete next[ed.id];
                                return next;
                              })}
                            >
                              Revert
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {tool !== 'edit-text' && !selectedObjects.length && (
                <div className="inspector-empty-state" style={{ padding: '24px 16px', textAlign: 'center' }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--brand-light)', color: 'var(--brand-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <Move size={20} strokeWidth={1.75} />
                  </div>
                  <h4 style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 600 }}>No element selected</h4>
                  <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--ink-secondary)' }}>Click any text, image, shape, or annotation on the canvas to inspect its properties.</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
                    <button type="button" className="button quiet small" style={{ width: '100%', justifyContent: 'flex-start', gap: 8 }} onClick={() => setTool('text')}>
                      <Type size={14} /> Add Text Overlay
                    </button>
                    <button type="button" className="button quiet small" style={{ width: '100%', justifyContent: 'flex-start', gap: 8 }} onClick={() => setShowSigModal(true)}>
                      <Signature size={14} /> Draw Signature
                    </button>
                    <button type="button" className="button quiet small" style={{ width: '100%', justifyContent: 'flex-start', gap: 8 }} onClick={() => setTool('rect')}>
                      <Square size={14} /> Add Rectangle
                    </button>
                    <button type="button" className="button quiet small" style={{ width: '100%', justifyContent: 'flex-start', gap: 8 }} onClick={() => setTool('note')}>
                      <StickyNote size={14} /> Add Sticky Note
                    </button>
                  </div>
                </div>
              )}

              {tool !== 'edit-text' && selectedObjects.length > 0 && (
                <div className="prop-group">
                  <div className="tool-panel-actions">
                    <button
                      type="button"
                      className="button quiet small"
                      onClick={() => { const d = duplicateEditorObjects(objects, selectedIds); pushObjects(d.next); setSelectedIds(new Set(d.newIds)); }}
                      title="Duplicate (Ctrl+D)"
                    >
                      <Copy size={13} /> Duplicate
                    </button>
                    <button
                      type="button"
                      className="button danger small"
                      onClick={deleteSelected}
                      title="Delete (Backspace / Del)"
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>

                  <div className="prop-row">
                    <span className="prop-label">Align</span>
                    <div className="document-actions">
                      <button type="button" className="icon-button" title="Align left" onClick={() => handleAlign('left')}><AlignLeft size={14} /></button>
                      <button type="button" className="icon-button" title="Align center" onClick={() => handleAlign('center')}><AlignCenter size={14} /></button>
                      <button type="button" className="icon-button" title="Align right" onClick={() => handleAlign('right')}><AlignRight size={14} /></button>
                      <button type="button" className="icon-button" title="Align top" onClick={() => handleAlign('top')}><ArrowUp size={14} /></button>
                      <button type="button" className="icon-button" title="Align middle" onClick={() => handleAlign('middle')}><Minus size={14} /></button>
                      <button type="button" className="icon-button" title="Align bottom" onClick={() => handleAlign('bottom')}><ArrowDown size={14} /></button>
                    </div>
                  </div>

                  <div className="prop-row">
                    <span className="prop-label">Arrange</span>
                    <div className="document-actions">
                      <button
                        type="button"
                        className="button quiet small"
                        title="Bring layer forward"
                        onClick={() => pushObjects(reorderZIndex(objects, selectedIds, 'bringForward'))}
                      >
                        Forward
                      </button>
                      <button
                        type="button"
                        className="button quiet small"
                        title="Send layer backward"
                        onClick={() => pushObjects(reorderZIndex(objects, selectedIds, 'sendBackward'))}
                      >
                        Backward
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {primarySelected && (
                <div className="prop-group">
                  {(primarySelected.kind === 'text' || primarySelected.kind === 'note' || primarySelected.kind === 'highlight' || primarySelected.kind === 'underline' || primarySelected.kind === 'strikeout') && (
                    <label className="prop-field">
                      <span>{primarySelected.kind === 'text' ? 'Text content' : 'Comment / Note'}</span>
                      <textarea rows={3} value={primarySelected.text || ''} onChange={e => updateSelected({ text: e.target.value })} />
                    </label>
                  )}

                  {primarySelected.kind === 'stamp' && (
                    <label className="prop-field">
                      <span>Stamp preset</span>
                      <select value={primarySelected.stampLabel || 'APPROVED'} onChange={e => updateSelected({ stampLabel: e.target.value })}>
                        <option value="APPROVED">APPROVED</option>
                        <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                        <option value="DRAFT">DRAFT</option>
                        <option value="REVIEWED">REVIEWED</option>
                        <option value="FINAL">FINAL</option>
                      </select>
                    </label>
                  )}

                  {primarySelected.kind === 'text' && (
                    <div className="text-styles-section">
                      <span className="text-styles-heading">Text Styles</span>
                      <div className="text-styles-font-row">
                        <select aria-label="Font family" value={primarySelected.fontFamily || 'Helvetica'} onChange={e => updateSelected({ fontFamily: e.target.value as FontFamilyOption })}>
                          <option value="Helvetica">Helvetica (Sans)</option>
                          <option value="TimesRoman">Times Roman (Serif)</option>
                          <option value="Courier">Courier (Mono)</option>
                        </select>
                        <select
                          aria-label="Font size"
                          value={String(Math.round(primarySelected.fontSize || 14))}
                          onChange={e => updateSelected({ fontSize: Number(e.target.value) || 14 })}
                        >
                          {![8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72].includes(Math.round(primarySelected.fontSize || 14)) && (
                            <option value={String(Math.round(primarySelected.fontSize || 14))}>{Math.round(primarySelected.fontSize || 14)}</option>
                          )}
                          {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72].map(sz => (
                            <option key={sz} value={String(sz)}>{sz}</option>
                          ))}
                        </select>
                      </div>
                      <div className="text-styles-icon-row">
                        <button type="button" className={`style-toggle-btn ${primarySelected.bold ? 'active' : ''}`} onClick={() => updateSelected({ bold: !primarySelected.bold })} title="Bold" aria-label="Bold"><Bold size={15} /></button>
                        <button type="button" className={`style-toggle-btn ${primarySelected.italic ? 'active' : ''}`} onClick={() => updateSelected({ italic: !primarySelected.italic })} title="Italic" aria-label="Italic"><Italic size={15} /></button>
                        <button type="button" className={`style-toggle-btn ${primarySelected.underline ? 'active' : ''}`} onClick={() => updateSelected({ underline: !primarySelected.underline })} title="Underline" aria-label="Underline"><Underline size={15} /></button>
                        <button type="button" className={`style-toggle-btn ${primarySelected.strikethrough ? 'active' : ''}`} onClick={() => updateSelected({ strikethrough: !primarySelected.strikethrough })} title="Strikethrough" aria-label="Strikethrough"><Strikethrough size={15} /></button>
                        <input type="color" className="color-picker-input" value={primarySelected.color} onChange={e => updateSelected({ color: e.target.value })} title="Text color" aria-label="Text color" />
                      </div>
                      <div className="text-styles-icon-row">
                        <button type="button" className={`style-toggle-btn ${primarySelected.align === 'left' || !primarySelected.align ? 'active' : ''}`} onClick={() => updateSelected({ align: 'left' })} title="Align Left" aria-label="Align Left"><AlignLeft size={15} /></button>
                        <button type="button" className={`style-toggle-btn ${primarySelected.align === 'center' ? 'active' : ''}`} onClick={() => updateSelected({ align: 'center' })} title="Align Center" aria-label="Align Center"><AlignCenter size={15} /></button>
                        <button type="button" className={`style-toggle-btn ${primarySelected.align === 'right' ? 'active' : ''}`} onClick={() => updateSelected({ align: 'right' })} title="Align Right" aria-label="Align Right"><AlignRight size={15} /></button>
                        <button type="button" className={`style-toggle-btn ${primarySelected.align === 'justify' ? 'active' : ''}`} onClick={() => updateSelected({ align: 'justify' })} title="Justify" aria-label="Justify"><AlignJustify size={15} /></button>
                      </div>
                      <div className="text-styles-icon-row">
                        <button type="button" className={`style-toggle-btn ${showObjLinkInput || primarySelected.linkUrl ? 'active' : ''}`} onClick={() => setShowObjLinkInput(v => !v)} title="Add hyperlink" aria-label="Add hyperlink"><Link2 size={15} /></button>
                      </div>
                      {(showObjLinkInput || primarySelected.linkUrl) && (
                        <label className="prop-field">
                          <span>Link URL</span>
                          <input type="url" placeholder="https://example.com" value={primarySelected.linkUrl || ''} onChange={e => updateSelected({ linkUrl: e.target.value })} />
                        </label>
                      )}
                      <div className="prop-grid-2">
                        <label className="prop-field">
                          <span>Line spacing</span>
                          <input type="number" min={0.9} max={3} step={0.05} value={primarySelected.lineHeight ?? 1.25} onChange={e => updateSelected({ lineHeight: Number(e.target.value) })} />
                        </label>
                        <label className="prop-field">
                          <span>Char spacing</span>
                          <input type="number" min={-2} max={12} step={0.5} value={primarySelected.letterSpacing ?? 0} onChange={e => updateSelected({ letterSpacing: Number(e.target.value) })} />
                        </label>
                      </div>
                    </div>
                  )}

                  {(primarySelected.kind === 'image' || primarySelected.kind === 'signature') && (
                    <>
                      <div className="prop-grid-2">
                        <label className="prop-field">
                          <span>Width (pt)</span>
                          <input
                            type="number"
                            min={16}
                            value={Math.round(primarySelected.width)}
                            onChange={e => {
                              const nextW = Math.max(16, Number(e.target.value) || 16);
                              if (primarySelected.lockAspectRatio !== false && primarySelected.width > 0) {
                                const ratio = primarySelected.height / primarySelected.width;
                                updateSelected({ width: nextW, height: Math.round(nextW * ratio) });
                              } else {
                                updateSelected({ width: nextW });
                              }
                            }}
                          />
                        </label>
                        <label className="prop-field">
                          <span>Height (pt)</span>
                          <input
                            type="number"
                            min={12}
                            value={Math.round(primarySelected.height)}
                            onChange={e => {
                              const nextH = Math.max(12, Number(e.target.value) || 12);
                              if (primarySelected.lockAspectRatio !== false && primarySelected.height > 0) {
                                const ratio = primarySelected.width / primarySelected.height;
                                updateSelected({ height: nextH, width: Math.round(nextH * ratio) });
                              } else {
                                updateSelected({ height: nextH });
                              }
                            }}
                          />
                        </label>
                      </div>
                      <div className="prop-row">
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                          <input type="checkbox" checked={primarySelected.lockAspectRatio !== false} onChange={e => updateSelected({ lockAspectRatio: e.target.checked })} />
                          <Link2 size={13} /> Lock aspect ratio
                        </label>
                        {primarySelected.kind === 'image' && (
                          <button type="button" className="button quiet small" onClick={() => replaceImageInputRef.current?.click()}>
                            Replace
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  <div className="prop-field">
                    <span>Preset colors</span>
                    <div className="color-swatches-row">
                      {PRESET_COLORS.map(sw => (
                        <button
                          key={sw.value}
                          type="button"
                          className={`swatch-circle ${primarySelected.color === sw.value ? 'active' : ''}`}
                          style={{ backgroundColor: sw.value }}
                          title={sw.label}
                          onClick={() => updateSelected({ color: sw.value })}
                        />
                      ))}
                      <input
                        type="color"
                        className="color-picker-input"
                        value={primarySelected.color}
                        onChange={e => updateSelected({ color: e.target.value })}
                        title="Custom hex color"
                      />
                    </div>
                  </div>

                  {(primarySelected.kind === 'rect' || primarySelected.kind === 'circle') && (
                    <>
                      <label className="prop-field">
                        <span>Border width ({primarySelected.strokeWidth ?? 2}px)</span>
                        <input type="range" min={0} max={12} value={primarySelected.strokeWidth ?? 2} onChange={e => updateSelected({ strokeWidth: Number(e.target.value) })} />
                      </label>
                      <label className="prop-field">
                        <span>Fill color</span>
                        <select value={primarySelected.fillColor || 'transparent'} onChange={e => updateSelected({ fillColor: e.target.value })}>
                          <option value="transparent">Transparent (None)</option>
                          <option value="#e4efec">Soft pine</option>
                          <option value="#fef6e6">Warm amber</option>
                          <option value="#ffffff">Pure white</option>
                          <option value="#1c302e">Dark ink</option>
                        </select>
                      </label>
                    </>
                  )}

                  <div className="prop-grid-2">
                    <label className="prop-field">
                      <span>X (pt)</span>
                      <input type="number" value={Math.round(primarySelected.x)} onChange={e => updateSelected({ x: Math.max(0, Number(e.target.value) || 0) })} />
                    </label>
                    <label className="prop-field">
                      <span>Y (pt)</span>
                      <input type="number" value={Math.round(primarySelected.y)} onChange={e => updateSelected({ y: Math.max(0, Number(e.target.value) || 0) })} />
                    </label>
                  </div>

                  <div className="prop-grid-2">
                    <label className="prop-field">
                      <span>Rotation ({primarySelected.rotation}°)</span>
                      <input type="range" min={-180} max={180} step={5} value={primarySelected.rotation} onChange={e => updateSelected({ rotation: Number(e.target.value) })} />
                    </label>
                    <label className="prop-field">
                      <span>Opacity ({Math.round((primarySelected.opacity ?? 1) * 100)}%)</span>
                      <input type="range" min={0.1} max={1} step={0.05} value={primarySelected.opacity ?? 1} onChange={e => updateSelected({ opacity: Number(e.target.value) })} />
                    </label>
                  </div>
                </div>
              )}

              <details className="advanced-stream-details" style={{ margin: '14px 0 0', borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)', display: 'flex', alignItems: 'center', gap: 6, userSelect: 'none' }}>
                  <Wrench size={13} /> Advanced: PDF Content Stream Inspector
                </summary>
                <div className="prop-group" style={{ marginTop: 8 }}>
                  <div className="panel-heading">
                    <h4 style={{ margin: 0, fontSize: 13 }}>Native stream editor (Page {page})</h4>
                    <button className="button quiet small" disabled={nativeLoading || !sourceBytes} onClick={() => void inspectNativePage()}>
                      <Search size={13} /> Inspect
                    </button>
                  </div>
                  <p className="muted" style={{ fontSize: 12, margin: '4px 0 8px' }}>
                    Inspects and replaces text operators in the underlying PDF stream. Subset and CID fonts are protected from glyph corruption.
                  </p>

                  {nativeRuns.length > 0 && (
                    <ul className="native-list">
                      {nativeRuns.map(run => (
                        <li key={run.op_index}>
                          <div style={{ fontSize: 12 }}>
                            <strong>{run.text}</strong>
                            <small style={{ display: 'block', color: 'var(--ink-muted)' }}>
                              {run.editable ? `Editable · ${run.font || 'Font'}` : `Unsupported: ${run.reason}`}
                            </small>
                          </div>
                          {run.editable && (
                            <button className="text-link" style={{ fontSize: 12 }} onClick={() => setEditingRun({ op_index: run.op_index, text: run.text })}>Edit</button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {editingRun && (
                    <div className="prop-group" style={{ marginTop: 8, padding: 8, background: 'var(--bg-subtle)', borderRadius: 6 }}>
                      <input type="text" value={editingRun.text} onChange={e => setEditingRun({ ...editingRun, text: e.target.value })} />
                      <div className="tool-panel-actions">
                        <button className="button primary small" disabled={nativeLoading} onClick={() => void applyNativeTextReplace()}>Apply stream edit</button>
                        <button className="button quiet small" onClick={() => setEditingRun(null)}>Cancel</button>
                      </div>
                    </div>
                  )}

                  {nativeImages.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <small className="muted">Embedded images on page {page}:</small>
                      <ul className="native-list">
                        {nativeImages.map(img => (
                          <li key={img.op_index}>
                            <span style={{ fontSize: 12 }}>{img.name} ({img.width}×{img.height})</span>
                            <button className="text-link" style={{ fontSize: 12, color: 'var(--rust)' }} onClick={() => void applyNativeImageDelete(img.op_index)}>Remove</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </details>
            </aside>
          </div>

          {/* Desktop Bottom Status Bar */}
          <footer className="editor-bottom-statusbar">
            <div className="statusbar-group">
              <button type="button" className="icon-button small" title="Previous page" aria-label="Previous page" disabled={page <= 1} onClick={() => goToPage(page - (viewMode === 'two-page' ? 2 : 1))}>
                <ChevronLeft size={14} />
              </button>
              <span>{t('editor.page')} <strong>{page}</strong> {t('nav.of')} {data.page_count}</span>
              <button type="button" className="icon-button small" title="Next page" aria-label="Next page" disabled={page >= data.page_count} onClick={() => goToPage(page + (viewMode === 'two-page' ? 2 : 1))}>
                <ChevronRight size={14} />
              </button>
              <span className="statusbar-group hide-sm">
                <div className="toolbar-divider" />
                <button type="button" className={`icon-button small ${viewMode === 'continuous' ? 'tool-active' : ''}`} title={t('editor.continuous')} onClick={() => setViewMode('continuous')}><ScrollText size={13} /></button>
                <button type="button" className={`icon-button small ${viewMode === 'single' ? 'tool-active' : ''}`} title={t('editor.singlePage')} onClick={() => setViewMode('single')}><Square size={12} /></button>
                <button type="button" className={`icon-button small ${viewMode === 'two-page' ? 'tool-active' : ''}`} title={t('editor.twoPage')} onClick={() => setViewMode('two-page')}><Columns2 size={13} /></button>
              </span>
            </div>

            <div className="statusbar-group">
              <button type="button" className="icon-button small" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.25, scale - 0.15))}>
                <Minus size={13} />
              </button>
              <select
                className="zoom-select compact"
                aria-label="Select zoom level"
                value={typeof zoom === 'number' ? (Math.abs(zoom - 1) < 0.01 ? '100%' : `${Math.round(zoom * 100)}%`) : zoom}
                onChange={e => {
                  const val = e.target.value;
                  if (val === 'width' || val === 'page') setZoom(val);
                  else setZoom(parseFloat(val) / 100);
                }}
              >
                <option value="width">{t('editor.fitWidth')}</option>
                <option value="page">{t('editor.fitPage')}</option>
                <option value="50%">50%</option>
                <option value="75%">75%</option>
                <option value="100%">{t('editor.actualSize')}</option>
                <option value="125%">125%</option>
                <option value="150%">150%</option>
                <option value="200%">200%</option>
              </select>
              <button type="button" className="icon-button small" aria-label="Zoom in" onClick={() => setZoom(Math.min(2.5, scale + 0.15))}>
                <Plus size={13} />
              </button>
              <button
                type="button"
                className="icon-button small mobile-props-toggle"
                title={t('editor.properties')}
                aria-label={t('editor.properties')}
                onClick={() => setMobilePropsOpen(v => !v)}
              >
                <SlidersHorizontal size={13} />
              </button>
              <button
                type="button"
                className="icon-button small hide-sm"
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                aria-label="Toggle fullscreen"
                onClick={() => void toggleFullscreen()}
              >
                {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
            </div>
          </footer>

          {/* Right-Click Context Menu */}
          {contextMenu && (
            <div
              className="editor-context-menu"
              style={{ left: Math.min(contextMenu.x, window.innerWidth - 190), top: Math.min(contextMenu.y, window.innerHeight - 220) }}
              role="menu"
              onClick={e => e.stopPropagation()}
            >
              {selectedIds.size > 0 ? (
                <>
                  <button type="button" role="menuitem" onClick={() => { copySelected(); setContextMenu(null); }}><Copy size={13} /> Copy (Ctrl+C)</button>
                  <button type="button" role="menuitem" onClick={() => { cutSelected(); setContextMenu(null); }}><Scissors size={13} /> Cut (Ctrl+X)</button>
                  <button type="button" role="menuitem" onClick={() => { const d = duplicateEditorObjects(objects, selectedIds); pushObjects(d.next); setSelectedIds(new Set(d.newIds)); setContextMenu(null); }}><Copy size={13} /> Duplicate (Ctrl+D)</button>
                  <button type="button" role="menuitem" onClick={() => { pushObjects(reorderZIndex(objects, selectedIds, 'bringForward')); setContextMenu(null); }}><ArrowUp size={13} /> Bring Forward</button>
                  <button type="button" role="menuitem" onClick={() => { pushObjects(reorderZIndex(objects, selectedIds, 'sendBackward')); setContextMenu(null); }}><ArrowDown size={13} /> Send Backward</button>
                  <div className="context-menu-divider" />
                  <button type="button" role="menuitem" className="danger-item" onClick={() => { deleteSelected(); setContextMenu(null); }}><Trash2 size={13} /> Delete</button>
                </>
              ) : (
                <>
                  {clipboard.length > 0 && (
                    <button type="button" role="menuitem" onClick={() => { pasteClipboard(); setContextMenu(null); }}><Clipboard size={13} /> Paste (Ctrl+V)</button>
                  )}
                  <button type="button" role="menuitem" onClick={() => { addObjectOnPage(contextMenu.pageIndex, 72, 100, 'text'); setContextMenu(null); }}><Type size={13} /> Add Text Here</button>
                  <button type="button" role="menuitem" onClick={() => { addObjectOnPage(contextMenu.pageIndex, 72, 100, 'note'); setContextMenu(null); }}><StickyNote size={13} /> Add Sticky Note</button>
                  <button type="button" role="menuitem" onClick={() => { setShowSigModal(true); setContextMenu(null); }}><Signature size={13} /> Place Signature</button>
                </>
              )}
            </div>
          )}
        </>
      )}

      <input
        ref={replaceNativeImgInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) handleReplaceNativeImage(f);
          e.target.value = '';
        }}
      />

      {showSigModal && (
        <SignaturePadModal
          onClose={() => setShowSigModal(false)}
          onConfirm={dataUrl => {
            addObjectOnPage(page - 1, 72, 140, 'signature', { imageDataUrl: dataUrl });
            setShowSigModal(false);
          }}
        />
      )}
    </div>
  );
}
