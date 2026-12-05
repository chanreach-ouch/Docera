import {
  Download,
  FileDigit,
  Heading,
  Palette,
  Stamp,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ContinueToToolBar } from '../../components/ContinueToToolBar';
import { SourcePdfPicker, type SelectedPdfSource } from '../../components/SourcePdfPicker';
import { fileUrl } from '../../services/api';
import { fileSize } from '../../services/format';
import { customizePdf, type CustomizeOptions } from '../editor/editorExport';
import { triggerDownload } from '../organize/pdfOrganize';

export function CustomizeWorkspace() {
  const [tab, setTab] = useState<'watermark' | 'headers' | 'numbers' | 'crop'>('watermark');
  const [source, setSource] = useState<SelectedPdfSource | null>(null);

  // Watermark
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [watermarkPosition, setWatermarkPosition] = useState<CustomizeOptions['watermarkPosition']>('center');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.25);
  const [watermarkRotation, setWatermarkRotation] = useState(-35);
  const [watermarkColor, setWatermarkColor] = useState('#163f3b');
  const [watermarkImageDataUrl, setWatermarkImageDataUrl] = useState<string | undefined>(undefined);

  // Page Numbers
  const [enablePageNumbers, setEnablePageNumbers] = useState(true);
  const [pageNumPos, setPageNumPos] = useState<
    'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right'
  >('bottom-right');
  const [pageNumFmt, setPageNumFmt] = useState<'number' | 'of_total'>('of_total');
  const [startAt, setStartAt] = useState(1);

  // Headers & Footers
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');

  // Margins & Appearance
  const [cropMarginPt, setCropMarginPt] = useState(0);
  const [backgroundTint, setBackgroundTint] = useState('none');
  const [pageRangeExpr, setPageRangeExpr] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ name: string; bytes: Uint8Array } | null>(null);

  function handleWatermarkImage(file: File | undefined) {
    if (!file) {
      setWatermarkImageDataUrl(undefined);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setWatermarkImageDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function runCustomize() {
    if (!source) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      let raw: Uint8Array;
      if (source.kind === 'local') {
        raw = new Uint8Array(await source.file.arrayBuffer());
      } else {
        const res = await fetch(fileUrl(source.fileId), { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Could not load workspace document.');
        raw = new Uint8Array(await res.arrayBuffer());
      }
      const out = await customizePdf(raw, {
        pageRangeExpr,
        watermarkText,
        watermarkColor,
        watermarkOpacity,
        watermarkRotation,
        watermarkPosition,
        watermarkImageDataUrl,
        pageNumbers: {
          enabled: enablePageNumbers,
          position: pageNumPos,
          format: pageNumFmt,
          startAt,
          fontSize: 10,
        },
        headerText,
        footerText,
        cropMarginPt,
        backgroundTint,
      });
      const stem = source.name.replace(/\.pdf$/i, '');
      setResult({ name: `${stem}-customized.pdf`, bytes: out });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Customization failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="approved-tool-page">
      {/* Breadcrumb */}
      <nav className="approved-breadcrumb" aria-label="Breadcrumb">
        <Link to="/" className="breadcrumb-brand">
          <span className="breadcrumb-dot" />
          Docera
        </Link>
        <span className="breadcrumb-separator" aria-hidden="true">&gt;</span>
        <span className="breadcrumb-current">Customize PDF</span>
      </nav>

      {/* Header */}
      <header className="approved-tool-header">
        <div className="tool-header-icon-wrap" style={{ background: '#CCFBF1', color: '#0D9488' }}>
          <Stamp size={24} aria-hidden="true" />
        </div>
        <div className="tool-header-text">
          <h1 className="approved-tool-title">Watermarks & Page Customization</h1>
          <p className="approved-tool-subtitle">
            Apply custom text or logo watermarks, headers, footers, page numbering, and background tints.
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
                setResult(null);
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
                setResult(null);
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

      {/* Segmented Option Tabs */}
      <div
        className="tool-tabs"
        role="tablist"
        style={{
          display: 'flex',
          gap: 6,
          margin: '20px 0 16px',
          background: 'var(--bg-subtle)',
          padding: 4,
          borderRadius: 10,
          border: '1px solid var(--border-default)',
        }}
      >
        <button
          type="button"
          className={`button small ${tab === 'watermark' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: tab === 'watermark' ? 600 : 500 }}
          onClick={() => setTab('watermark')}
        >
          <Stamp size={14} style={{ marginRight: 6 }} /> Watermark
        </button>
        <button
          type="button"
          className={`button small ${tab === 'headers' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: tab === 'headers' ? 600 : 500 }}
          onClick={() => setTab('headers')}
        >
          <Heading size={14} style={{ marginRight: 6 }} /> Headers & Footers
        </button>
        <button
          type="button"
          className={`button small ${tab === 'numbers' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: tab === 'numbers' ? 600 : 500 }}
          onClick={() => setTab('numbers')}
        >
          <FileDigit size={14} style={{ marginRight: 6 }} /> Page Numbers
        </button>
        <button
          type="button"
          className={`button small ${tab === 'crop' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: tab === 'crop' ? 600 : 500 }}
          onClick={() => setTab('crop')}
        >
          <Palette size={14} style={{ marginRight: 6 }} /> Crop & Appearance
        </button>
      </div>

      {/* Options Panel */}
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
        {/* Tab 1: Watermark */}
        {tab === 'watermark' && (
          <div className="form-grid">
            <label className="prop-field">
              <span>Watermark Text</span>
              <input
                type="text"
                value={watermarkText}
                onChange={e => setWatermarkText(e.target.value)}
                placeholder="e.g. CONFIDENTIAL, DRAFT"
              />
            </label>
            <label className="prop-field">
              <span>Position</span>
              <select
                value={watermarkPosition}
                onChange={e =>
                  setWatermarkPosition(e.target.value as CustomizeOptions['watermarkPosition'])
                }
              >
                <option value="center">Centered on page</option>
                <option value="tiled">Tiled diagonal pattern</option>
                <option value="top-left">Top left</option>
                <option value="top-right">Top right</option>
                <option value="bottom-left">Bottom left</option>
                <option value="bottom-right">Bottom right</option>
              </select>
            </label>
            <label className="prop-field">
              <span>Opacity ({Math.round(watermarkOpacity * 100)}%)</span>
              <input
                type="range"
                min={0.05}
                max={0.9}
                step={0.05}
                value={watermarkOpacity}
                onChange={e => setWatermarkOpacity(Number(e.target.value))}
              />
            </label>
            <label className="prop-field">
              <span>Rotation angle ({watermarkRotation}°)</span>
              <input
                type="number"
                min={-180}
                max={180}
                value={watermarkRotation}
                onChange={e => setWatermarkRotation(Number(e.target.value))}
              />
            </label>
            <label className="prop-field">
              <span>Color</span>
              <input
                type="color"
                value={watermarkColor}
                onChange={e => setWatermarkColor(e.target.value)}
              />
            </label>
            <label className="prop-field">
              <span>Optional Image / Logo Watermark</span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={e => handleWatermarkImage(e.target.files?.[0])}
              />
            </label>
          </div>
        )}

        {/* Tab 2: Headers & Footers */}
        {tab === 'headers' && (
          <div className="form-grid">
            <label className="prop-field">
              <span>Header Text (Top of page)</span>
              <input
                type="text"
                value={headerText}
                onChange={e => setHeaderText(e.target.value)}
                placeholder="e.g. Project Whitepaper • Confidential"
              />
            </label>
            <label className="prop-field">
              <span>Footer Text (Bottom of page)</span>
              <input
                type="text"
                value={footerText}
                onChange={e => setFooterText(e.target.value)}
                placeholder="e.g. © 2026 Docera Inc. All rights reserved."
              />
            </label>
          </div>
        )}

        {/* Tab 3: Page Numbers */}
        {tab === 'numbers' && (
          <div className="form-grid">
            <label className="prop-field">
              <span>Position</span>
              <select
                value={enablePageNumbers ? pageNumPos : 'off'}
                onChange={e => {
                  if (e.target.value === 'off') setEnablePageNumbers(false);
                  else {
                    setEnablePageNumbers(true);
                    setPageNumPos(e.target.value as typeof pageNumPos);
                  }
                }}
              >
                <option value="off">Disabled (No page numbers)</option>
                <option value="bottom-right">Bottom right (Standard)</option>
                <option value="bottom-center">Bottom center</option>
                <option value="bottom-left">Bottom left</option>
                <option value="top-center">Top center</option>
                <option value="top-right">Top right</option>
              </select>
            </label>
            <label className="prop-field">
              <span>Format & Starting Number</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  value={pageNumFmt}
                  onChange={e => setPageNumFmt(e.target.value as typeof pageNumFmt)}
                  disabled={!enablePageNumbers}
                >
                  <option value="of_total">Page 1 of N</option>
                  <option value="number">1, 2, 3</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={startAt}
                  onChange={e => setStartAt(Number(e.target.value))}
                  style={{ width: 75 }}
                  disabled={!enablePageNumbers}
                  aria-label="Start number"
                />
              </div>
            </label>
          </div>
        )}

        {/* Tab 4: Crop & Appearance */}
        {tab === 'crop' && (
          <div className="form-grid">
            <label className="prop-field">
              <span>Crop Margins (pt inward from all edges)</span>
              <input
                type="number"
                min={0}
                max={180}
                value={cropMarginPt}
                onChange={e => setCropMarginPt(Number(e.target.value))}
              />
            </label>
            <label className="prop-field">
              <span>Background Tint</span>
              <select
                value={backgroundTint}
                onChange={e => setBackgroundTint(e.target.value)}
              >
                <option value="none">None (Default white)</option>
                <option value="#f6f7f3">Warm subtle paper</option>
                <option value="#e4efec">Soft pine tint</option>
                <option value="#fef6e6">Cream parchment</option>
              </select>
            </label>
            <label className="prop-field">
              <span>Target Page Range (Optional)</span>
              <input
                type="text"
                value={pageRangeExpr}
                onChange={e => setPageRangeExpr(e.target.value)}
                placeholder="e.g. 1-3, 5 (empty for all)"
              />
            </label>
          </div>
        )}

        {/* Action Button */}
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
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            Processing runs locally inside your browser for maximum privacy
          </span>
          <button
            type="button"
            className="button primary"
            disabled={!source || busy}
            onClick={() => void runCustomize()}
          >
            <Stamp size={16} /> {busy ? 'Applying customizations…' : 'Apply Customization'}
          </button>
        </div>

        {/* Result Output Bar */}
        {result && (
          <div style={{ marginTop: 20 }}>
            <div
              className="tool-output-bar"
              style={{
                padding: '14px 18px',
                borderRadius: 8,
                background: 'var(--brand-light)',
                border: '1px solid var(--brand-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <strong style={{ color: 'var(--brand-dark)' }}>{result.name}</strong>
                <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-secondary)' }}>
                  {fileSize(result.bytes.byteLength)}
                </span>
              </div>
              <button
                type="button"
                className="button primary small"
                onClick={() => triggerDownload(result.bytes, result.name)}
              >
                <Download size={15} /> Download PDF
              </button>
            </div>
            <ContinueToToolBar
              blob={new Blob([result.bytes.slice()], { type: 'application/pdf' })}
              filename={result.name}
            />
          </div>
        )}
      </section>
    </div>
  );
}
