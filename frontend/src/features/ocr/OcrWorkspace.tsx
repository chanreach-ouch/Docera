import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Download,
  ScanText,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ContinueToToolBar } from '../../components/ContinueToToolBar';
import { SourcePdfPicker, type SelectedPdfSource } from '../../components/SourcePdfPicker';
import { fileSize } from '../../services/format';
import { toolsApi, type ToolBinaryResult } from '../../services/toolsApi';
import { triggerDownload } from '../organize/pdfOrganize';

export function OcrWorkspace() {
  const [source, setSource] = useState<SelectedPdfSource | null>(null);
  const [lang, setLang] = useState('eng');
  const [dpi, setDpi] = useState(200);
  const [pagesCsv, setPagesCsv] = useState('');
  const [scanReport, setScanReport] = useState<{
    page_count: number;
    scanned_pages: number[];
    pages: { page: number; char_count: number; image_count: number; needs_ocr: boolean }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<
    ToolBinaryResult<{
      engine: string;
      language: string;
      average_confidence: number | null;
      text: string;
    }> | null
  >(null);

  const capsQuery = useQuery({ queryKey: ['ocr-caps'], queryFn: toolsApi.ocrCapabilities });

  async function detectScans() {
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
      const res = await toolsApi.ocrDetectScans(src);
      setScanReport(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan detection failed.');
    } finally {
      setBusy(false);
    }
  }

  async function runOcr() {
    if (!source) return;
    setBusy(true);
    setError(null);
    setOutput(null);
    try {
      const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
      const res = await toolsApi.ocrProcess(src, lang, dpi, pagesCsv);
      setOutput(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'OCR failed.');
    } finally {
      setBusy(false);
    }
  }

  const availableLangs = capsQuery.data?.engines.flatMap(e => e.languages) ?? [];
  const isEngineReady = Boolean(capsQuery.data?.available);

  return (
    <div className="approved-tool-page">
      {/* Breadcrumb */}
      <nav className="approved-breadcrumb" aria-label="Breadcrumb">
        <Link to="/" className="breadcrumb-brand">
          <span className="breadcrumb-dot" />
          Docera
        </Link>
        <span className="breadcrumb-separator" aria-hidden="true">&gt;</span>
        <span className="breadcrumb-current">OCR (Scan to Text)</span>
      </nav>

      {/* Header */}
      <header className="approved-tool-header">
        <div className="tool-header-icon-wrap" style={{ background: '#FEF3C7', color: '#D97706' }}>
          <ScanText size={24} aria-hidden="true" />
        </div>
        <div className="tool-header-text">
          <h1 className="approved-tool-title">OCR & Scan Detection</h1>
          <p className="approved-tool-subtitle">
            Detect scanned pages and generate searchable PDFs with high-accuracy invisible text overlays.
          </p>
        </div>
      </header>

      {/* Selected File Card or Upload Picker */}
      <section className="approved-file-section" aria-label="Selected Document">
        {source ? (
          <div className="approved-selected-card">
            <div className="selected-card-left">
              <div className="pdf-type-badge">PDF</div>
              <div className="selected-file-info">
                <span className="selected-filename">{source.name}</span>
                <span className="selected-file-meta">{fileSize(source.size)}</span>
              </div>
            </div>
            <button
              type="button"
              className="remove-file-btn"
              onClick={() => {
                setSource(null);
                setScanReport(null);
                setOutput(null);
              }}
              aria-label="Remove document"
              title="Remove document"
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <div className="tool-upload-box">
            <SourcePdfPicker
              value={source}
              onChange={s => {
                setSource(s);
                setScanReport(null);
                setOutput(null);
                setError(null);
              }}
            />
          </div>
        )}
      </section>

      {error && (
        <div className="approved-error-banner" role="alert" style={{ marginTop: 16 }}>
          <p>{error}</p>
        </div>
      )}

      {/* Engine Status Banner */}
      <div
        style={{
          marginTop: 16,
          padding: '10px 16px',
          borderRadius: 8,
          background: isEngineReady ? 'var(--brand-light)' : 'var(--bg-subtle)',
          border: `1px solid ${isEngineReady ? 'var(--brand-primary)' : 'var(--border-default)'}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 12.5,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2
            size={16}
            color={isEngineReady ? 'var(--brand-primary)' : 'var(--ink-muted)'}
          />
          <span>
            <strong>OCR Engine:</strong>{' '}
            {capsQuery.data?.engines.map(e => e.name).join(', ') || 'Tesseract OCR'} ·{' '}
            {isEngineReady ? 'Active & Ready' : 'Standby / Fallback'}
          </span>
        </div>
        <span style={{ color: 'var(--ink-secondary)' }}>
          Supported languages:{' '}
          {availableLangs.length ? availableLangs.map(l => l.label).join(', ') : 'English (eng)'}
        </span>
      </div>

      {/* Tool Settings & Execution Panel */}
      <section
        className="tool-panel"
        style={{
          marginTop: 16,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-default)',
          borderRadius: 12,
          padding: '24px 28px',
          boxShadow: 'var(--paper-shadow)',
        }}
      >
        <div className="form-grid">
          <label className="prop-field">
            <span>OCR Language</span>
            <select value={lang} onChange={e => setLang(e.target.value)}>
              {availableLangs.length ? (
                availableLangs.map(l => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))
              ) : (
                <>
                  <option value="eng">English (eng)</option>
                  <option value="khm">Khmer (khm)</option>
                </>
              )}
            </select>
          </label>

          <label className="prop-field">
            <span>Page Render Quality (DPI)</span>
            <select value={dpi} onChange={e => setDpi(Number(e.target.value))}>
              <option value={150}>150 DPI (Fast recognition)</option>
              <option value={200}>200 DPI (Recommended balance)</option>
              <option value={300}>300 DPI (Small fonts & faded scans)</option>
            </select>
          </label>

          <label className="prop-field">
            <span>Page Range (Optional)</span>
            <input
              type="text"
              value={pagesCsv}
              onChange={e => setPagesCsv(e.target.value)}
              placeholder="e.g. 1-3, 5 (empty for all)"
            />
          </label>
        </div>

        {/* Action Buttons */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 20,
            paddingTop: 16,
            borderTop: '1px solid var(--border-default)',
          }}
        >
          <button
            type="button"
            className="button secondary"
            disabled={!source || busy}
            onClick={() => void detectScans()}
          >
            Detect Scanned Pages
          </button>

          <button
            type="button"
            className="button primary"
            disabled={!source || busy || !isEngineReady}
            onClick={() => void runOcr()}
          >
            <ScanText size={16} />{' '}
            {busy ? 'Recognizing text…' : 'Run OCR & Build Searchable PDF'}
          </button>
        </div>

        {/* Scan Detection Summary */}
        {scanReport && (
          <div
            style={{
              marginTop: 18,
              padding: '12px 16px',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-default)',
              fontSize: 13,
            }}
          >
            <strong style={{ color: 'var(--brand-dark)' }}>Scan Check Result: </strong>
            {scanReport.scanned_pages.length
              ? `Pages ${scanReport.scanned_pages.join(', ')} contain raster images without selectable text.`
              : `All ${scanReport.page_count} pages already contain native selectable text.`}
          </div>
        )}

        {/* Output Section */}
        {output && (
          <div
            style={{
              marginTop: 20,
              padding: '18px 20px',
              borderRadius: 10,
              background: 'var(--brand-light)',
              border: '1px solid var(--brand-primary)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 13 }}>
              <span>
                <strong>Engine:</strong> {output.report.engine} · <strong>Language:</strong>{' '}
                {output.report.language}
              </span>
              {output.report.average_confidence != null && (
                <span style={{ fontWeight: 600, color: 'var(--brand-primary)' }}>
                  Avg confidence: {output.report.average_confidence}%
                </span>
              )}
            </div>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--ink-secondary)' }}>
              Extracted OCR text preview
            </label>
            <textarea
              readOnly
              rows={5}
              value={output.report.text}
              aria-label="Recognized text"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                fontFamily: 'monospace',
                fontSize: 12,
                lineHeight: 1.5,
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid var(--border-default)',
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                marginBottom: 14,
              }}
            />

            <div
              className="tool-output-bar"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>{output.filename}</strong>
                <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-secondary)' }}>
                  {fileSize(output.blob.size)}
                </span>
              </div>
              <button
                type="button"
                className="button primary small"
                onClick={() => triggerDownload(output.blob, output.filename)}
              >
                <Download size={15} /> Download Searchable PDF
              </button>
            </div>
            <ContinueToToolBar blob={output.blob} filename={output.filename} excludeTool="ocr" />
          </div>
        )}
      </section>
    </div>
  );
}
