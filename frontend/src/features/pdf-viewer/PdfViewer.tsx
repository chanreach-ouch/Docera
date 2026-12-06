import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft, BookMarked, ChevronDown, ChevronLeft, ChevronRight, Columns2, Download,
  FileText, Info, Maximize, Maximize2, Minimize2, Minus, PanelLeftClose, PanelLeftOpen,
  PenLine, Plus, Printer, RotateCw, ScrollText, Search, Square, X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useI18n } from '../../i18n/I18nContext';
import { api, fileUrl } from '../../services/api';
import { expiryLabel, fileSize } from '../../services/format';
import { ErrorNotice } from '../../components/ErrorNotice';
import { PageCanvas } from './PageCanvas';
import { fitScale, formatPdfLoadError, loadPdf, pageDimensions } from './pdf';
import { usePinchZoom } from './usePinchZoom';

type ViewMode = 'continuous' | 'single' | 'two-page';
type ReaderSidebarTab = 'pages' | 'outline' | 'search';

interface OutlineItem {
  title: string;
  pageNumber: number | null;
  items: OutlineItem[];
}

export default function PdfViewer() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const fileQuery = useQuery({ queryKey: ['file', id], queryFn: () => api.file(id) });
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState<number | 'width' | 'page'>('width');
  const [viewMode, setViewMode] = useState<ViewMode>('continuous');
  const [sidebarTab, setSidebarTab] = useState<ReaderSidebarTab>('pages');
  const [panel, setPanel] = useState(() => window.innerWidth > 760);
  const [showInfo, setShowInfo] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState<number[]>([]);
  const [searchMessage, setSearchMessage] = useState('');
  const [viewport, setViewport] = useState({ width: 1000, height: 800 });
  const viewerRef = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const pagesStackRef = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const pageInput = useRef<HTMLInputElement>(null);
  const data = fileQuery.data;
  const validId = data?.id;

  useEffect(() => {
    if (!validId) return;
    let disposed = false;
    setPdf(null); setLoadError(null); setOutline([]);
    const task = loadPdf(fileUrl(validId));
    void task.promise.then(async value => {
      if (disposed) return;
      setPdf(value);
      try {
        const rawOutline = await value.getOutline();
        if (disposed || !rawOutline?.length) return;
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
      } catch {
        // ignore outline errors
      }
    }).catch(err => {
      if (!disposed) setLoadError(formatPdfLoadError(err));
    });
    return () => { disposed = true; void task.destroy().catch(() => undefined); };
  }, [validId, loadAttempt]);

  useEffect(() => {
    if (!scroll.current) return;
    const observer = new ResizeObserver(entries => {
      const bounds = entries[0]?.contentRect;
      if (bounds) setViewport({ width: bounds.width, height: bounds.height });
    });
    observer.observe(scroll.current);
    return () => observer.disconnect();
  }, [pdf]);

  useEffect(() => {
    if (pageInput.current && window.document.activeElement !== pageInput.current) {
      pageInput.current.value = String(page);
    }
  }, [page]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(window.document.fullscreenElement));
    window.document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => window.document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const goTo = useCallback((value: number) => {
    if (!data) return;
    const target = Math.max(1, Math.min(data.page_count, Math.round(value)));
    if (!Number.isFinite(target)) return;
    setPage(target);
    if (viewMode === 'continuous') {
      scroll.current?.querySelector(`[data-page="${target}"]`)?.scrollIntoView({ block: 'start' });
    } else if (scroll.current) {
      scroll.current.scrollTop = 0;
    }
  }, [data, viewMode]);

  const currentInfo = data?.pages[page - 1] ?? data?.pages[0];
  const dimensions = currentInfo ? pageDimensions(currentInfo.width, currentInfo.height, rotation) : { width: 612, height: 792 };
  const effectiveViewportW = viewMode === 'two-page' ? Math.max(300, (viewport.width - 36) / 2) : viewport.width;
  const scale = typeof zoom === 'number' ? zoom : fitScale(dimensions.width, dimensions.height, effectiveViewportW, viewport.height, zoom);

  usePinchZoom(scroll, pagesStackRef, scale, setZoom, {
    minScale: 0.1,
    maxScale: 3,
    enabled: Boolean(pdf),
  });

  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      const current = typeof zoom === 'number' ? zoom : scale;
      const factor = Math.exp(-event.deltaY * 0.0025);
      const next = Math.max(0.2, Math.min(3.5, Number((current * factor).toFixed(3))));
      setZoom(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, scale, pdf]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const element = event.target as HTMLElement | null;
      const isInput = element ? ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) || element.isContentEditable : false;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setPanel(true);
        setSidebarTab('search');
        requestAnimationFrame(() => searchInput.current?.focus());
        return;
      }
      if ((event.ctrlKey || event.metaKey) && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        setZoom(Math.min(3.5, scale + 0.15));
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === '-') {
        event.preventDefault();
        setZoom(Math.max(0.2, scale - 0.15));
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === '0') {
        event.preventDefault();
        setZoom(1);
        return;
      }
      if (isInput || event.altKey || event.metaKey || event.ctrlKey) return;
      const step = viewMode === 'two-page' ? 2 : 1;
      if (['PageDown', 'ArrowRight'].includes(event.key)) { event.preventDefault(); goTo(page + step); }
      if (['PageUp', 'ArrowLeft'].includes(event.key)) { event.preventDefault(); goTo(page - step); }
      if (event.key === '+' || event.key === '=') setZoom(Math.min(3, scale + 0.1));
      if (event.key === '-') setZoom(Math.max(0.1, scale - 0.1));
      if (event.key.toLowerCase() === 'r') setRotation(value => (value + 90) % 360);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, page, scale, viewMode]);

  useEffect(() => {
    let cancelled = false;
    setMatches([]);
    setSearchMessage('');
    const query = search.trim().toLocaleLowerCase();
    if (!pdf || !query) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        const found: number[] = [];
        let characters = 0;
        try {
          for (let index = 1; index <= pdf.numPages; index++) {
            if (cancelled) return;
            setSearchMessage(`Searching page ${index} of ${pdf.numPages}…`);
            const source = await (await pdf.getPage(index)).getTextContent();
            const text = source.items.map(item => 'str' in item ? item.str : '').join(' ');
            characters += text.length;
            if (characters > 10_000_000) { setSearchMessage(`Search stopped at page ${index}: text limit reached. ${found.length} matching pages so far.`); setMatches(found); return; }
            if (text.toLocaleLowerCase().includes(query)) found.push(index);
          }
          if (!cancelled) { setMatches(found); setSearchMessage(found.length ? `${found.length} matching ${found.length === 1 ? 'page' : 'pages'}` : 'No matching text. Scanned pages may need OCR.'); }
        } catch { if (!cancelled) setSearchMessage('Text search failed. Try another document.'); }
      })();
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [pdf, search]);

  async function toggleFullscreen() {
    try {
      if (window.document.fullscreenElement) {
        await window.document.exitFullscreen();
      } else if (viewerRef.current?.requestFullscreen) {
        await viewerRef.current.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted browsers.
    }
  }

  const displayedPages = data
    ? viewMode === 'continuous'
      ? data.pages
      : viewMode === 'single'
      ? data.pages.filter(p => p.index + 1 === page)
      : data.pages.filter(p => p.index + 1 === page || p.index + 1 === page + 1)
    : [];

  function renderOutlineNodes(nodes: OutlineItem[], depth = 0) {
    return (
      <ul className="outline-tree" style={{ paddingLeft: depth ? 14 : 0 }}>
        {nodes.map((node, i) => (
          <li key={`${depth}-${i}-${node.title}`}>
            <button
              type="button"
              className="outline-item-btn"
              disabled={!node.pageNumber}
              onClick={() => node.pageNumber && goTo(node.pageNumber)}
            >
              <span className="outline-item-title">{node.title}</span>
              {node.pageNumber && <span className="outline-item-page">{node.pageNumber}</span>}
            </button>
            {node.items.length > 0 && renderOutlineNodes(node.items, depth + 1)}
          </li>
        ))}
      </ul>
    );
  }

  return <div ref={viewerRef} className="viewer">
    <header className="viewer-header">
      <Link to="/" className="icon-button" title="Back to workspace" aria-label="Back to workspace"><ArrowLeft size={18} /></Link>
      <div className="viewer-title">
        <strong>{data?.filename ?? 'PDF viewer'}</strong>
        <span>{data ? `${data.page_count} ${data.page_count === 1 ? 'page' : 'pages'} · ${fileSize(data.size_bytes)}` : 'Opening document…'}</span>
      </div>
      <span className="badge available viewer-original">Original PDF</span>
      {data && <div className="doc-info-popover">
        <button className="icon-button" aria-label="Document information" aria-expanded={showInfo} title="Document information" onClick={() => setShowInfo(v => !v)}><Info size={18} /></button>
        {showInfo && <div className="doc-info-card" role="dialog" aria-label="Document information">
          <h3>Document info</h3>
          <dl>
            <dt>File</dt><dd>{data.filename}</dd>
            <dt>Pages</dt><dd>{data.page_count}</dd>
            <dt>Size</dt><dd>{fileSize(data.size_bytes)}</dd>
            {currentInfo && <><dt>Page {page}</dt><dd>{Math.round(dimensions.width)} × {Math.round(dimensions.height)} pt</dd></>}
            <dt>Expires</dt><dd>{expiryLabel(data.expires_at)}</dd>
          </dl>
        </div>}
      </div>}
      {data && <Link className="button secondary small" to={`/documents/${data.id}/edit`}><PenLine size={15} aria-hidden="true" /><span>{t('nav.editor')}</span></Link>}
      {data && <a className="button primary small" href={fileUrl(data.id)}><Download size={15} aria-hidden="true" /><span>{t('home.download')}</span></a>}
    </header>
    {fileQuery.isPending && <div className="boot-state" role="status">Checking document access…</div>}
    {fileQuery.error && <div className="viewer-error"><ErrorNotice error={fileQuery.error} onRetry={() => void fileQuery.refetch()} /><Link to="/" className="text-link">Return to workspace</Link></div>}
    {loadError && <div className="viewer-error"><ErrorNotice error={loadError} onRetry={() => setLoadAttempt(value => value + 1)} /></div>}
    {data && !pdf && !loadError && <div className="boot-state" role="status">Loading PDF pages…</div>}
    {data && pdf && <>
      <div className="viewer-toolbar" role="toolbar" aria-label="Document controls">
        <button className="icon-button" title="Toggle sidebar" aria-label="Toggle pages and search" aria-expanded={panel} onClick={() => setPanel(value => !value)}>{panel ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}</button>
        <div className="toolbar-divider" />
        <button className={`icon-button ${viewMode === 'continuous' ? 'tool-active' : ''}`} title={t('editor.continuous')} aria-label={t('editor.continuous')} onClick={() => setViewMode('continuous')}><ScrollText size={16} /></button>
        <button className={`icon-button ${viewMode === 'single' ? 'tool-active' : ''}`} title={t('editor.singlePage')} aria-label={t('editor.singlePage')} onClick={() => setViewMode('single')}><Square size={15} /></button>
        <button className={`icon-button ${viewMode === 'two-page' ? 'tool-active' : ''}`} title={t('editor.twoPage')} aria-label={t('editor.twoPage')} onClick={() => setViewMode('two-page')}><Columns2 size={16} /></button>
        <div className="toolbar-divider" />
        <button className="icon-button" aria-label="Zoom out" title="Zoom out (-)" disabled={scale <= 0.1} onClick={() => setZoom(Math.max(0.1, scale - 0.1))}><Minus size={16} /></button>
        <span className="zoom-value">{Math.round(scale * 100)}%</span>
        <button className="icon-button" aria-label="Zoom in" title="Zoom in (+)" disabled={scale >= 3} onClick={() => setZoom(Math.min(3, scale + 0.1))}><Plus size={16} /></button>
        <label className="fit-control">
          <Maximize size={14} aria-hidden="true" />
          <span className="visually-hidden">Fit mode</span>
          <select
            value={typeof zoom === 'number' ? (Math.abs(zoom - 1) < 0.01 ? '100' : 'custom') : zoom}
            onChange={event => {
              const val = event.target.value;
              if (val === '100') setZoom(1);
              else if (val === 'width' || val === 'page') setZoom(val);
            }}
          >
            <option value="width">{t('editor.fitWidth')}</option>
            <option value="page">{t('editor.fitPage')}</option>
            <option value="100">{t('editor.actualSize')}</option>
            {typeof zoom === 'number' && Math.abs(zoom - 1) >= 0.01 && <option value="custom">{Math.round(zoom * 100)}%</option>}
          </select>
          <ChevronDown size={12} aria-hidden="true" />
        </label>
        <button className="icon-button" aria-label="Rotate view clockwise" title="Rotate view (R) — original stays unchanged" onClick={() => setRotation(value => (value + 90) % 360)}><RotateCw size={16} /></button>
        <button className="icon-button" aria-label="Print document" title={t('editor.print')} onClick={() => window.print()}><Printer size={16} /></button>
        <button className="icon-button" aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => void toggleFullscreen()}>{isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
        <span className="view-only-note">Read mode{rotation ? ` · ${rotation}°` : ''}</span>
      </div>
      <div className="viewer-body">
        <aside className={`page-panel ${panel ? 'is-open' : ''}`} aria-label="Pages, outline and search" hidden={!panel}>
          <div className="panel-heading">
            <div className="sidebar-mini-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={sidebarTab === 'pages'} className={`sidebar-mini-tab ${sidebarTab === 'pages' ? 'active' : ''}`} onClick={() => setSidebarTab('pages')} title={t('editor.pagesTab')}><FileText size={14} /></button>
              <button type="button" role="tab" aria-selected={sidebarTab === 'outline'} className={`sidebar-mini-tab ${sidebarTab === 'outline' ? 'active' : ''}`} onClick={() => setSidebarTab('outline')} title={t('editor.outlineTab')}><BookMarked size={14} /></button>
              <button type="button" role="tab" aria-selected={sidebarTab === 'search'} className={`sidebar-mini-tab ${sidebarTab === 'search' ? 'active' : ''}`} onClick={() => setSidebarTab('search')} title={t('editor.searchTab')}><Search size={14} /></button>
            </div>
            <button className="icon-button mobile-panel-close" aria-label="Close pages panel" onClick={() => setPanel(false)}><X size={16} /></button>
          </div>
          {sidebarTab === 'search' && (
            <div className="sidebar-search-pane">
              <label className="document-search"><Search size={15} aria-hidden="true" /><input ref={searchInput} value={search} onChange={event => setSearch(event.target.value)} type="search" placeholder={t('editor.searchPlaceholder')} aria-label="Find in document" /></label>
              {search && <div className="search-results"><p role="status">{searchMessage}</p>{matches.length > 0 && <ul>{matches.map(index => <li key={index}><button onClick={() => goTo(index)}>Page {index}<ChevronRight size={14} aria-hidden="true" /></button></li>)}</ul>}</div>}
            </div>
          )}
          {sidebarTab === 'outline' && (
            <div className="sidebar-outline-pane">
              {outline.length ? renderOutlineNodes(outline) : <p className="sidebar-empty-hint">{t('editor.noOutline')}</p>}
            </div>
          )}
          {sidebarTab === 'pages' && (
            <>
              <h3 className="pages-label">{t('editor.pagesTab')} <span>{data.page_count}</span></h3>
              <ol className="thumbnail-list">{data.pages.map(info => <li key={info.index}><button className={`thumbnail-button ${page === info.index + 1 ? 'selected' : ''}`} aria-label={`Go to page ${info.index + 1}`} aria-current={page === info.index + 1 ? 'page' : undefined} onClick={() => goTo(info.index + 1)}><PageCanvas pdf={pdf} info={info} scale={116 / Math.max(info.width, info.height)} rotation={rotation} thumbnail /><span>{info.index + 1}</span></button></li>)}</ol>
            </>
          )}
        </aside>
        <div ref={scroll} className="document-scroll" tabIndex={0} aria-label="PDF document pages">
          <div ref={pagesStackRef} className={`pages-stack ${viewMode === 'two-page' ? 'two-page-spread' : ''}`}>
            {displayedPages.map(info => (
              <PageCanvas key={info.index} pdf={pdf} info={info} scale={scale} rotation={rotation} search={search} onActive={index => setPage(index + 1)} />
            ))}
          </div>
        </div>
      </div>
      <footer className="viewer-status">
        <div className="statusbar-nav">
          <button className="icon-button small" title="Previous page" aria-label="Previous page" disabled={page <= 1} onClick={() => goTo(page - (viewMode === 'two-page' ? 2 : 1))}><ChevronLeft size={14} /></button>
          <label className="page-control compact">
            <span className="visually-hidden">Page number</span>
            <input ref={pageInput} type="number" defaultValue={page} min={1} max={data.page_count} onBlur={event => { if (event.target.value) goTo(Number(event.target.value)); else event.target.value = String(page); }} onKeyDown={event => { if (event.key === 'Enter') { goTo(Number(event.currentTarget.value)); event.currentTarget.blur(); } }} />
            <span>/ {data.page_count}</span>
          </label>
          <button className="icon-button small" title="Next page" aria-label="Next page" disabled={page >= data.page_count} onClick={() => goTo(page + (viewMode === 'two-page' ? 2 : 1))}><ChevronRight size={14} /></button>
        </div>
        <span>← → Pages · + − Zoom · Ctrl+F Search · R Rotate</span>
      </footer>
    </>}
  </div>;
}
