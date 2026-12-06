import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import {
  ArrowRightLeft, ChevronDown, Edit3, FileCheck2, Folder,
  Grid2X2, Home, Layers, Minimize2, ScanText, Scissors,
  Settings2, Shield, X,
} from 'lucide-react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { ErrorNotice } from '../components/ErrorNotice';
import { TopNav } from '../components/TopNav';
import { Dashboard } from '../features/dashboard/Dashboard';
import { useI18n } from '../i18n/I18nContext';
import { api } from '../services/api';
import { fileSize } from '../services/format';
import type { SessionInfo } from '../types/files';

const PdfViewer = lazy(() => import('../features/pdf-viewer/PdfViewer'));
const PdfEditor = lazy(() => import('../features/editor/PdfEditor'));
const OrganizeWorkspace = lazy(() => import('../features/organize/OrganizeWorkspace').then(m => ({ default: m.OrganizeWorkspace })));
const CustomizeWorkspace = lazy(() => import('../features/customize/CustomizeWorkspace').then(m => ({ default: m.CustomizeWorkspace })));
const CompressWorkspace = lazy(() => import('../features/compress/CompressWorkspace').then(m => ({ default: m.CompressWorkspace })));
const ConvertWorkspace = lazy(() => import('../features/convert/ConvertWorkspace').then(m => ({ default: m.ConvertWorkspace })));
const OcrWorkspace = lazy(() => import('../features/ocr/OcrWorkspace').then(m => ({ default: m.OcrWorkspace })));
const FormsSignWorkspace = lazy(() => import('../features/forms-sign/FormsSignWorkspace').then(m => ({ default: m.FormsSignWorkspace })));
const SecurityWorkspace = lazy(() => import('../features/security/SecurityWorkspace').then(m => ({ default: m.SecurityWorkspace })));
const BatchWorkspace = lazy(() => import('../features/batch/BatchWorkspace').then(m => ({ default: m.BatchWorkspace })));
const MaintenanceWorkspace = lazy(() => import('../features/maintenance/MaintenanceWorkspace').then(m => ({ default: m.MaintenanceWorkspace })));
const TemplatesView = lazy(() => import('../features/templates/TemplatesView').then(m => ({ default: m.TemplatesView })));
const NotFoundView = lazy(() => import('../features/not-found/NotFoundView').then(m => ({ default: m.NotFoundView })));

function Settings({ session }: { session: SessionInfo }) {
  return (
    <main id="main-content" className="approved-tool-page">
      <nav className="approved-breadcrumb" aria-label="Breadcrumb">
        <Link to="/" className="breadcrumb-brand">
          <span className="breadcrumb-dot" />
          Docera
        </Link>
        <span className="breadcrumb-separator" aria-hidden="true">&gt;</span>
        <span className="breadcrumb-current">Settings & Storage</span>
      </nav>

      <header className="approved-tool-header">
        <div className="tool-header-icon-wrap" style={{ background: '#F3F4F6', color: '#374151' }}>
          <Settings2 size={24} aria-hidden="true" />
        </div>
        <div className="tool-header-text">
          <h1 className="approved-tool-title">Workspace Settings & Limits</h1>
          <p className="approved-tool-subtitle">
            Configure local session storage, verify document retention rules, and view private sandbox parameters.
          </p>
        </div>
      </header>

      <section
        className="tool-panel"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-default)',
          borderRadius: 12,
          padding: '24px 28px',
          boxShadow: 'var(--paper-shadow)',
          marginBottom: 20,
        }}
      >
        <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700 }}>Active Session Allocation</h3>
        <dl className="settings-list" style={{ margin: 0 }}>
          <div><dt>File retention policy</dt><dd>{session.retention_seconds / 3600} hours from upload (ephemeral)</dd></div>
          <div><dt>Maximum document size</dt><dd>{fileSize(session.max_upload_bytes)} per document</dd></div>
          <div><dt>Maximum page count</dt><dd>{session.max_pages} pages per document</dd></div>
          <div><dt>Total workspace quota</dt><dd>{fileSize(session.session_quota_bytes)} · up to {session.max_session_files} concurrent files</dd></div>
          <div><dt>Session boundary</dt><dd>Isolated to this browser session</dd></div>
        </dl>
      </section>

      <section
        className="tool-panel"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-default)',
          borderRadius: 12,
          padding: '24px 28px',
          boxShadow: 'var(--paper-shadow)',
        }}
      >
        <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700 }}>Document Privacy & Architecture Guarantee</h3>
        <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
          Previewing, searching, and rotating in the viewer do not alter uploaded originals. Local browser tools (merge, split, organize, edit overlays, customize) export new files directly in your browser without uploading private changes unless you explicitly save them to your session workspace.
        </p>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
          Server-side conversions and cryptographic operations run in an isolated memory buffer and are automatically cleared according to the session retention policy above.
        </p>
      </section>
    </main>
  );
}

function Shell({ session, children }: { session?: SessionInfo; children: React.ReactNode }) {
  const { t } = useI18n();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();
  const filesQuery = useQuery({ queryKey: ['files'], queryFn: api.files });

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);

  const files = filesQuery.data?.files ?? [];
  const usedBytes = files.reduce((sum, f) => sum + (f.size_bytes || 0), 0);
  const quotaBytes = session?.session_quota_bytes ?? 250 * 1024 * 1024;
  const usedPct = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;

  return (
    <div className="app-shell">
      {mobileNavOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside className={`sidebar docera-sidebar ${mobileNavOpen ? 'is-mobile-open' : ''}`} aria-label="Sidebar navigation">
        <div className="sidebar-brand-wrap">
          <Brand />
          <button
            type="button"
            className="sidebar-mobile-close"
            aria-label="Close navigation menu"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Main navigation">
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Home size={18} aria-hidden="true" />
            <span>Workspace</span>
          </NavLink>
          <Link to="/#tools" className="nav-item">
            <Grid2X2 size={18} aria-hidden="true" />
            <span>All Tools</span>
          </Link>

          <div className="nav-section-title">TOOLS</div>

          <Link to="/#tools" className="nav-item nav-item-edit">
            <span className="nav-icon-badge badge-pink">
              <Edit3 size={15} aria-hidden="true" />
            </span>
            <span>Edit PDF</span>
          </Link>
          <NavLink to="/tools/convert" className={({ isActive }) => `nav-item nav-item-convert ${isActive ? 'active' : ''}`}>
            <span className="nav-icon-badge badge-blue">
              <ArrowRightLeft size={15} aria-hidden="true" />
            </span>
            <span>Convert PDF</span>
          </NavLink>
          <NavLink to="/tools/compress" className={({ isActive }) => `nav-item nav-item-compress ${isActive ? 'active' : ''}`}>
            <span className="nav-icon-badge badge-purple">
              <Minimize2 size={15} aria-hidden="true" />
            </span>
            <span>Compress PDF</span>
          </NavLink>
          <NavLink to="/tools/organize" className={({ isActive }) => `nav-item nav-item-organize ${isActive ? 'active' : ''}`}>
            <span className="nav-icon-badge badge-orange">
              <Layers size={15} aria-hidden="true" />
            </span>
            <span>Merge PDF</span>
          </NavLink>
          <NavLink to="/tools/organize?mode=split" className={({ isActive }) => `nav-item nav-item-split ${isActive ? 'active' : ''}`}>
            <span className="nav-icon-badge badge-red">
              <Scissors size={15} aria-hidden="true" />
            </span>
            <span>Split PDF</span>
          </NavLink>
          <NavLink to="/tools/forms-sign" className={({ isActive }) => `nav-item nav-item-sign ${isActive ? 'active' : ''}`}>
            <span className="nav-icon-badge badge-purple">
              <FileCheck2 size={15} aria-hidden="true" />
            </span>
            <span>Sign PDF</span>
          </NavLink>
          <NavLink to="/tools/security" className={({ isActive }) => `nav-item nav-item-protect ${isActive ? 'active' : ''}`}>
            <span className="nav-icon-badge badge-green">
              <Shield size={15} aria-hidden="true" />
            </span>
            <span>Protect PDF</span>
          </NavLink>
          <NavLink to="/tools/ocr" className={({ isActive }) => `nav-item nav-item-ocr ${isActive ? 'active' : ''}`}>
            <span className="nav-icon-badge badge-amber">
              <ScanText size={15} aria-hidden="true" />
            </span>
            <span>OCR (Scan to Text)</span>
          </NavLink>
          <NavLink to="/tools/customize" className="nav-item nav-item-more">
            <span className="nav-icon-badge badge-gray">
              <ChevronDown size={15} aria-hidden="true" />
            </span>
            <span>More Tools</span>
          </NavLink>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-storage-card">
            <div className="storage-card-header">
              <Folder size={15} className="storage-icon" aria-hidden="true" />
              <span className="storage-title">{t('nav.sessionStorage')}</span>
            </div>
            <div
              className="storage-meter-track"
              role="progressbar"
              aria-label={t('nav.sessionStorage')}
              aria-valuenow={usedPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="storage-meter-fill"
                style={{ transform: `scaleX(${Math.max(0.02, usedPct / 100)})` }}
              />
            </div>
            <div className="storage-meta-text">
              {fileSize(usedBytes)} {t('nav.of')} {fileSize(quotaBytes)} · {files.length} {files.length === 1 ? t('nav.file') : t('nav.files')}
            </div>
          </div>

          <NavLink to="/settings" className={({ isActive }) => `settings-link ${isActive ? 'active' : ''}`}>
            <Settings2 size={17} aria-hidden="true" />
            <span>{t('nav.settings')}</span>
          </NavLink>
        </div>
      </aside>

      <div className="main-viewport">
        <TopNav onOpenMobileNav={() => setMobileNavOpen(true)} />
        <div className="main-content-grow">{children}</div>
        <footer className="app-footer">
          <span>Docera · {t('home.footerPrivacy')}</span>
          {session && (
            <span>
              {t('home.footerRetention')}: {Math.round(session.retention_seconds / 3600)}h · Max {fileSize(session.max_upload_bytes)}
            </span>
          )}
        </footer>
      </div>
    </div>
  );
}

function ToolRoute({ session, children }: { session?: SessionInfo; children: React.ReactNode }) {
  return (
    <Shell session={session}>
      <main id="main-content" className="tool-main-content">
        <Suspense fallback={<div className="boot-state" role="status">Loading tool…</div>}>
          {children}
        </Suspense>
      </main>
    </Shell>
  );
}

export function App() {
  const session = useQuery({ queryKey: ['session'], queryFn: api.session, staleTime: 5 * 60 * 1000 });
  const location = useLocation();
  useEffect(() => {
    if (location.hash) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    else window.scrollTo(0, 0);
  }, [location]);
  if (session.isPending) return <div className="boot-state" role="status"><Brand /><p>Opening your workspace…</p></div>;
  if (session.error) return <div className="boot-state"><Brand /><h1>Let’s reconnect your workspace.</h1><ErrorNotice error={session.error} onRetry={() => void session.refetch()} /></div>;
  return <><a className="skip-link" href="#main-content">Skip to content</a><Routes>
    <Route path="/documents/:id" element={<main id="main-content"><Suspense fallback={<div className="boot-state" role="status">Loading PDF viewer…</div>}><PdfViewer /></Suspense></main>} />
    <Route path="/documents/:id/edit" element={<main id="main-content"><Suspense fallback={<div className="boot-state" role="status">Loading PDF editor…</div>}><PdfEditor /></Suspense></main>} />
    <Route path="/" element={<Shell session={session.data}><main id="main-content"><Dashboard session={session.data} /></main></Shell>} />
    <Route path="/tools/organize" element={<ToolRoute session={session.data}><OrganizeWorkspace /></ToolRoute>} />
    <Route path="/tools/customize" element={<ToolRoute session={session.data}><CustomizeWorkspace /></ToolRoute>} />
    <Route path="/tools/compress" element={<ToolRoute session={session.data}><CompressWorkspace /></ToolRoute>} />
    <Route path="/tools/convert" element={<ToolRoute session={session.data}><ConvertWorkspace /></ToolRoute>} />
    <Route path="/tools/ocr" element={<ToolRoute session={session.data}><OcrWorkspace /></ToolRoute>} />
    <Route path="/tools/forms-sign" element={<ToolRoute session={session.data}><FormsSignWorkspace /></ToolRoute>} />
    <Route path="/tools/security" element={<ToolRoute session={session.data}><SecurityWorkspace /></ToolRoute>} />
    <Route path="/tools/batch" element={<ToolRoute session={session.data}><BatchWorkspace /></ToolRoute>} />
    <Route path="/tools/repair" element={<ToolRoute session={session.data}><MaintenanceWorkspace /></ToolRoute>} />
    <Route path="/tools/compare" element={<ToolRoute session={session.data}><MaintenanceWorkspace /></ToolRoute>} />
    <Route path="/tools/pdfa" element={<ToolRoute session={session.data}><MaintenanceWorkspace /></ToolRoute>} />
    <Route path="/templates" element={<ToolRoute session={session.data}><TemplatesView /></ToolRoute>} />
    <Route path="/settings" element={<Shell session={session.data}><Settings session={session.data} /></Shell>} />
    <Route path="*" element={<Suspense fallback={<div className="boot-state" role="status">Loading…</div>}><NotFoundView /></Suspense>} />
  </Routes></>;
}
