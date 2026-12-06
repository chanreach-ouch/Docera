import {
  Archive, Check, Download, GitCompare, ShieldCheck, Wrench, X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ContinueToToolBar } from '../../components/ContinueToToolBar';
import { SourcePdfPicker, type SelectedPdfSource } from '../../components/SourcePdfPicker';
import { fileSize } from '../../services/format';
import { toolsApi, type ToolBinaryResult } from '../../services/toolsApi';
import { triggerDownload } from '../organize/pdfOrganize';

type MaintenanceTab = 'repair' | 'compare' | 'pdfa';

type CompareResult = Awaited<ReturnType<typeof toolsApi.comparePdfs>>;

export function MaintenanceWorkspace() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tabParam = params.get('tab');
  const routeTab: MaintenanceTab =
    tabParam === 'compare' || (!tabParam && location.pathname.endsWith('/compare'))
      ? 'compare'
      : tabParam === 'pdfa' || (!tabParam && location.pathname.endsWith('/pdfa'))
      ? 'pdfa'
      : 'repair';

  const [tab, setTab] = useState<MaintenanceTab>(routeTab);
  useEffect(() => {
    setTab(routeTab);
  }, [routeTab]);

  function selectTab(next: MaintenanceTab) {
    setTab(next);
    setError(null);
    navigate(`/tools/${next}`, { replace: true });
  }

  // Repair state
  const [repairSource, setRepairSource] = useState<SelectedPdfSource | null>(null);
  const [aggressiveRebuild, setAggressiveRebuild] = useState(false);
  const [repairOutput, setRepairOutput] = useState<ToolBinaryResult<{
    original_bytes: number;
    repaired_bytes: number;
    recovered_pages: number;
    header_offset_stripped: number;
    rebuilt_xref: boolean;
    used_fallback_raster: boolean;
    verification_passed: boolean;
    warnings: string[];
  }> | null>(null);

  // Compare state
  const [compareA, setCompareA] = useState<SelectedPdfSource | null>(null);
  const [compareB, setCompareB] = useState<SelectedPdfSource | null>(null);
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null);
  const [activeComparePage, setActiveComparePage] = useState(1);
  const [compareView, setCompareView] = useState<'overlay' | 'side-by-side' | 'text'>('overlay');

  // PDF/A state
  const [pdfaSource, setPdfaSource] = useState<SelectedPdfSource | null>(null);
  const [conformance, setConformance] = useState<'pdfa-1b' | 'pdfa-2b'>('pdfa-2b');
  const [archivalTitle, setArchivalTitle] = useState('');
  const [pdfaOutput, setPdfaOutput] = useState<ToolBinaryResult<{
    conformance: string;
    pdfaid_part: string | null;
    pdfaid_conformance: string | null;
    pdf_version: string;
    page_count: number;
    icc_profile_embedded: boolean;
    fonts_checked: number;
    unembedded_fonts: string[];
    removed_prohibited_items: string[];
    warnings: string[];
  }> | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toApiSource = (src: SelectedPdfSource) =>
    src.kind === 'local' ? { file: src.file } : { fileId: src.fileId };

  async function runRepair() {
    if (!repairSource) return;
    setBusy(true);
    setError(null);
    setRepairOutput(null);
    try {
      const res = await toolsApi.repairPdf(toApiSource(repairSource), aggressiveRebuild);
      setRepairOutput(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF repair failed.');
    } finally {
      setBusy(false);
    }
  }

  async function runCompare() {
    if (!compareA || !compareB) return;
    setBusy(true);
    setError(null);
    setCompareResult(null);
    try {
      const res = await toolsApi.comparePdfs(toApiSource(compareA), toApiSource(compareB));
      setCompareResult(res);
      setActiveComparePage(res.changed_pages[0] || 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF comparison failed.');
    } finally {
      setBusy(false);
    }
  }

  async function runPdfa() {
    if (!pdfaSource) return;
    setBusy(true);
    setError(null);
    setPdfaOutput(null);
    try {
      const res = await toolsApi.convertToPdfa(toApiSource(pdfaSource), conformance, archivalTitle);
      setPdfaOutput(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF/A conversion failed.');
    } finally {
      setBusy(false);
    }
  }

  const headerMeta =
    tab === 'compare'
      ? {
          title: 'Compare PDF',
          subtitle: 'Spot text additions, deletions, and visual pixel differences between two PDF versions.',
          icon: <GitCompare size={24} color="#294FD0" aria-hidden="true" />,
          badgeBg: 'icon-bg-blue',
        }
      : tab === 'pdfa'
      ? {
          title: 'PDF to PDF/A',
          subtitle: 'Convert PDFs to ISO-archivable PDF/A-1b or PDF/A-2b with embedded sRGB ICC profile and XMP IDs.',
          icon: <Archive size={24} color="#26816C" aria-hidden="true" />,
          badgeBg: 'icon-bg-green',
        }
      : {
          title: 'Repair PDF',
          subtitle: 'Recover corrupted PDF cross-reference tables, broken streams, and malformed file headers.',
          icon: <Wrench size={24} color="#C07C32" aria-hidden="true" />,
          badgeBg: 'icon-bg-amber',
        };

  const currentComparePageData =
    compareResult?.pages.find(p => p.page === activeComparePage) || compareResult?.pages[0];

  return (
    <div className="approved-tool-page">
      <nav className="approved-breadcrumb" aria-label="Breadcrumb">
        <Link to="/" className="breadcrumb-brand">
          <span className="breadcrumb-dot" />
          Docera
        </Link>
        <span className="breadcrumb-separator" aria-hidden="true">&gt;</span>
        <span className="breadcrumb-current">{headerMeta.title}</span>
      </nav>

      <header className="approved-tool-header">
        <div className={`tool-header-icon-wrap ${headerMeta.badgeBg}`}>
          {headerMeta.icon}
        </div>
        <div className="tool-header-text">
          <h1 className="approved-tool-title">{headerMeta.title}</h1>
          <p className="approved-tool-subtitle">{headerMeta.subtitle}</p>
        </div>
      </header>

      <div className="tool-tabs" role="tablist" aria-label="PDF recovery and compliance tools" style={{ marginBottom: 18 }}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'repair'}
          className={`button small ${tab === 'repair' ? 'primary' : 'quiet'}`}
          onClick={() => selectTab('repair')}
        >
          <Wrench size={14} aria-hidden="true" /> Repair PDF
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'compare'}
          className={`button small ${tab === 'compare' ? 'primary' : 'quiet'}`}
          onClick={() => selectTab('compare')}
        >
          <GitCompare size={14} aria-hidden="true" /> Compare PDF
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pdfa'}
          className={`button small ${tab === 'pdfa' ? 'primary' : 'quiet'}`}
          onClick={() => selectTab('pdfa')}
        >
          <Archive size={14} aria-hidden="true" /> PDF to PDF/A
        </button>
      </div>

      {error && (
        <div className="error-notice" role="alert" style={{ marginBottom: 18 }}>
          <p style={{ margin: 0 }}>{error}</p>
          <button type="button" className="icon-button small" onClick={() => setError(null)} aria-label="Dismiss error">
            <X size={14} />
          </button>
        </div>
      )}

      {tab === 'repair' && (
        <>
          <section className="approved-file-section" aria-label="Damaged PDF source">
            {repairSource ? (
              <div className="approved-selected-card">
                <div className="selected-card-left">
                  <div className="pdf-type-badge">PDF</div>
                  <div className="selected-file-info">
                    <span className="selected-filename">{repairSource.name}</span>
                    <span className="selected-file-meta">
                      {fileSize(repairSource.size)} · {repairSource.kind === 'session' ? 'Workspace file' : 'Local file'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="remove-file-btn"
                  onClick={() => {
                    setRepairSource(null);
                    setRepairOutput(null);
                    setError(null);
                  }}
                >
                  Change file
                </button>
              </div>
            ) : (
              <SourcePdfPicker value={repairSource} onChange={setRepairSource} label="Select damaged PDF" />
            )}
          </section>

          <section className="approved-options-section">
            <h2 className="section-label">Recovery Options</h2>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={aggressiveRebuild}
                onChange={e => setAggressiveRebuild(e.target.checked)}
              />
              <span>
                <strong>Aggressive page raster fallback</strong> — if a page stream is unreadable, re-render recoverable pages at 150 DPI so they can still open cleanly.
              </span>
            </label>
          </section>

          <div className="approved-action-row">
            <button
              type="button"
              className="button primary"
              disabled={!repairSource || busy}
              onClick={() => void runRepair()}
            >
              <Wrench size={16} aria-hidden="true" />
              {busy ? 'Repairing PDF…' : 'Repair PDF'}
            </button>
          </div>

          {repairOutput && (
            <section className="tool-panel" style={{ marginTop: 20 }}>
              <div className="upload-result done" role="status" style={{ marginBottom: 14 }}>
                <Check size={16} aria-hidden="true" />
                <span>
                  Recovered {repairOutput.report.recovered_pages} {repairOutput.report.recovered_pages === 1 ? 'page' : 'pages'} ·{' '}
                  {fileSize(repairOutput.report.repaired_bytes)}
                  {repairOutput.report.verification_passed ? ' · Structural check passed' : ''}
                </span>
              </div>
              {repairOutput.report.warnings.length > 0 && (
                <ul className="compare-warning-list">
                  {repairOutput.report.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              <div className="approved-action-row">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => void repairOutput.blob.arrayBuffer().then(buf => triggerDownload(new Uint8Array(buf), repairOutput.filename))}
                >
                  <Download size={16} aria-hidden="true" /> Download Repaired PDF
                </button>
              </div>
              <ContinueToToolBar blob={repairOutput.blob} filename={repairOutput.filename} />
            </section>
          )}
        </>
      )}

      {tab === 'compare' && (
        <>
          <div className="compare-pickers-grid">
            <section className="approved-file-section" aria-label="Original document A">
              <h2 className="section-label">Original PDF (A)</h2>
              {compareA ? (
                <div className="approved-selected-card">
                  <div className="selected-card-left">
                    <div className="pdf-type-badge">A</div>
                    <div className="selected-file-info">
                      <span className="selected-filename">{compareA.name}</span>
                      <span className="selected-file-meta">{fileSize(compareA.size)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="remove-file-btn"
                    onClick={() => {
                      setCompareA(null);
                      setCompareResult(null);
                    }}
                  >
                    Change
                  </button>
                </div>
              ) : (
                <SourcePdfPicker value={compareA} onChange={setCompareA} label="Select Original PDF (A)" />
              )}
            </section>

            <section className="approved-file-section" aria-label="Revised document B">
              <h2 className="section-label">Revised PDF (B)</h2>
              {compareB ? (
                <div className="approved-selected-card">
                  <div className="selected-card-left">
                    <div className="pdf-type-badge">B</div>
                    <div className="selected-file-info">
                      <span className="selected-filename">{compareB.name}</span>
                      <span className="selected-file-meta">{fileSize(compareB.size)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="remove-file-btn"
                    onClick={() => {
                      setCompareB(null);
                      setCompareResult(null);
                    }}
                  >
                    Change
                  </button>
                </div>
              ) : (
                <SourcePdfPicker value={compareB} onChange={setCompareB} label="Select Revised PDF (B)" />
              )}
            </section>
          </div>

          <div className="approved-action-row">
            <button
              type="button"
              className="button primary"
              disabled={!compareA || !compareB || busy}
              onClick={() => void runCompare()}
            >
              <GitCompare size={16} aria-hidden="true" />
              {busy ? 'Comparing Documents…' : 'Compare PDFs'}
            </button>
          </div>

          {compareResult && (
            <section className="tool-panel compare-results-panel" style={{ marginTop: 22 }}>
              <div className="compare-summary-strip">
                <div className="compare-stat">
                  <span>Changed Pages</span>
                  <strong>
                    {compareResult.changed_pages.length} / {compareResult.compared_pages}
                  </strong>
                </div>
                <div className="compare-stat compare-stat-added">
                  <span>Added Lines</span>
                  <strong>+{compareResult.total_added_lines}</strong>
                </div>
                <div className="compare-stat compare-stat-removed">
                  <span>Removed Lines</span>
                  <strong>-{compareResult.total_removed_lines}</strong>
                </div>
                <div className="compare-view-toggle">
                  <button
                    type="button"
                    className={`button small ${compareView === 'overlay' ? 'primary' : 'quiet'}`}
                    onClick={() => setCompareView('overlay')}
                  >
                    Visual Diff
                  </button>
                  <button
                    type="button"
                    className={`button small ${compareView === 'side-by-side' ? 'primary' : 'quiet'}`}
                    onClick={() => setCompareView('side-by-side')}
                  >
                    Side by Side
                  </button>
                  <button
                    type="button"
                    className={`button small ${compareView === 'text' ? 'primary' : 'quiet'}`}
                    onClick={() => setCompareView('text')}
                  >
                    Text Diff
                  </button>
                </div>
              </div>

              {compareResult.pages.length > 1 && (
                <div className="compare-page-pills" role="tablist" aria-label="Compared pages">
                  {compareResult.pages.map(p => (
                    <button
                      key={p.page}
                      type="button"
                      className={`button small ${activeComparePage === p.page ? 'primary' : 'quiet'}`}
                      onClick={() => setActiveComparePage(p.page)}
                    >
                      Page {p.page} {p.has_changes ? '•' : ''}
                    </button>
                  ))}
                </div>
              )}

              {currentComparePageData && (
                <div className="compare-stage">
                  <div className="compare-page-meta">
                    <span>
                      Page {currentComparePageData.page} · Visual difference:{' '}
                      <strong>{currentComparePageData.visual_diff_percent}%</strong>
                    </span>
                    <span>
                      +{currentComparePageData.added_lines} / -{currentComparePageData.removed_lines} lines
                    </span>
                  </div>

                  {compareView === 'overlay' && currentComparePageData.diff_image_url && (
                    <div className="compare-single-image-wrap">
                      <img
                        src={currentComparePageData.diff_image_url}
                        alt={`Visual difference overlay for page ${currentComparePageData.page}`}
                        className="compare-page-img"
                      />
                    </div>
                  )}

                  {compareView === 'side-by-side' && (
                    <div className="compare-side-grid">
                      <div className="compare-side-card">
                        <div className="compare-side-label">Original (A): {compareResult.name_a}</div>
                        {currentComparePageData.image_a_url ? (
                          <img
                            src={currentComparePageData.image_a_url}
                            alt={`Document A page ${currentComparePageData.page}`}
                            className="compare-page-img"
                          />
                        ) : (
                          <div className="compare-missing-page">Page missing in Original PDF</div>
                        )}
                      </div>
                      <div className="compare-side-card">
                        <div className="compare-side-label">Revised (B): {compareResult.name_b}</div>
                        {currentComparePageData.image_b_url ? (
                          <img
                            src={currentComparePageData.image_b_url}
                            alt={`Document B page ${currentComparePageData.page}`}
                            className="compare-page-img"
                          />
                        ) : (
                          <div className="compare-missing-page">Page missing in Revised PDF</div>
                        )}
                      </div>
                    </div>
                  )}

                  {compareView === 'text' && (
                    <div className="compare-text-diff-list">
                      {currentComparePageData.diff_lines.filter(l => l.type !== 'equal').length === 0 ? (
                        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
                          No extractable text changes on page {currentComparePageData.page}.
                        </p>
                      ) : (
                        currentComparePageData.diff_lines.map((line, i) => (
                          <div key={i} className={`compare-diff-line diff-${line.type}`}>
                            <span className="diff-sigil">
                              {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                            </span>
                            <span>{line.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {tab === 'pdfa' && (
        <>
          <section className="approved-file-section" aria-label="PDF to archive">
            {pdfaSource ? (
              <div className="approved-selected-card">
                <div className="selected-card-left">
                  <div className="pdf-type-badge">PDF</div>
                  <div className="selected-file-info">
                    <span className="selected-filename">{pdfaSource.name}</span>
                    <span className="selected-file-meta">
                      {fileSize(pdfaSource.size)} · {pdfaSource.kind === 'session' ? 'Workspace file' : 'Local file'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="remove-file-btn"
                  onClick={() => {
                    setPdfaSource(null);
                    setPdfaOutput(null);
                    setError(null);
                  }}
                >
                  Change file
                </button>
              </div>
            ) : (
              <SourcePdfPicker value={pdfaSource} onChange={setPdfaSource} label="Select PDF for PDF/A archive" />
            )}
          </section>

          <section className="approved-options-section">
            <h2 className="section-label">ISO Archival Profile</h2>
            <div className="preset-cards-grid">
              <button
                type="button"
                className={`preset-card ${conformance === 'pdfa-2b' ? 'active' : ''}`}
                onClick={() => setConformance('pdfa-2b')}
              >
                <strong>PDF/A-2b (Recommended)</strong>
                <span>ISO 19005-2 · Keeps transparency & modern compression with sRGB OutputIntent.</span>
              </button>
              <button
                type="button"
                className={`preset-card ${conformance === 'pdfa-1b' ? 'active' : ''}`}
                onClick={() => setConformance('pdfa-1b')}
              >
                <strong>PDF/A-1b (Strict Legacy)</strong>
                <span>ISO 19005-1 · Strict PDF 1.4 structure for older government/legal archives.</span>
              </button>
            </div>
            <label className="prop-field" style={{ marginTop: 14, maxWidth: 420 }}>
              <span>Archival Document Title (Optional XMP dc:title)</span>
              <input
                type="text"
                value={archivalTitle}
                onChange={e => setArchivalTitle(e.target.value)}
                placeholder="e.g. Signed Contract 2026"
              />
            </label>
          </section>

          <div className="approved-action-row">
            <button
              type="button"
              className="button primary"
              disabled={!pdfaSource || busy}
              onClick={() => void runPdfa()}
            >
              <Archive size={16} aria-hidden="true" />
              {busy ? 'Converting to PDF/A…' : `Convert to ${conformance.toUpperCase()}`}
            </button>
          </div>

          {pdfaOutput && (
            <section className="tool-panel" style={{ marginTop: 20 }}>
              <div className="upload-result done" role="status" style={{ marginBottom: 14 }}>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>
                  {pdfaOutput.report.conformance} ready · PDF {pdfaOutput.report.pdf_version} ·{' '}
                  {pdfaOutput.report.icc_profile_embedded ? 'sRGB ICC embedded' : 'No ICC'} ·{' '}
                  XMP Part {pdfaOutput.report.pdfaid_part}
                  {pdfaOutput.report.pdfaid_conformance}
                </span>
              </div>
              {pdfaOutput.report.warnings.length > 0 && (
                <ul className="compare-warning-list">
                  {pdfaOutput.report.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              <div className="approved-action-row">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => void pdfaOutput.blob.arrayBuffer().then(buf => triggerDownload(new Uint8Array(buf), pdfaOutput.filename))}
                >
                  <Download size={16} aria-hidden="true" /> Download {pdfaOutput.report.conformance}
                </button>
              </div>
              <ContinueToToolBar blob={pdfaOutput.blob} filename={pdfaOutput.filename} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
