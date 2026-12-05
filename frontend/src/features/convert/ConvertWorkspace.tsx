import {
  ArrowRightLeft,
  Download,
  FileCode,
  FileOutput,
  FileSpreadsheet,
  FileText,
  ImageIcon,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ContinueToToolBar } from '../../components/ContinueToToolBar';
import { SourcePdfPicker, type SelectedPdfSource } from '../../components/SourcePdfPicker';
import { fileSize } from '../../services/format';
import { toolsApi, type ToolBinaryResult } from '../../services/toolsApi';
import { triggerDownload } from '../organize/pdfOrganize';

type ConvertDirection = 'pdf-to-image' | 'pdf-to-doc' | 'images-to-pdf' | 'office-to-pdf' | 'html-to-pdf';

export function ConvertWorkspace() {
  const [params] = useSearchParams();
  const dirParam = params.get('direction');
  const validDir = (v: string | null): v is ConvertDirection =>
    v === 'pdf-to-image' ||
    v === 'pdf-to-doc' ||
    v === 'images-to-pdf' ||
    v === 'office-to-pdf' ||
    v === 'html-to-pdf';
  const [direction, setDirection] = useState<ConvertDirection>(
    validDir(dirParam) ? dirParam : 'pdf-to-image'
  );

  useEffect(() => {
    if (validDir(dirParam)) setDirection(dirParam);
  }, [dirParam]);

  const [source, setSource] = useState<SelectedPdfSource | null>(null);

  // PDF -> Image
  const [imgFmt, setImgFmt] = useState<'png' | 'jpeg'>('png');
  const [dpi, setDpi] = useState(150);
  const [quality, setQuality] = useState(88);
  const [pagesCsv, setPagesCsv] = useState('');

  // PDF -> Doc
  const [docTarget, setDocTarget] = useState<'docx' | 'xlsx' | 'pptx' | 'txt' | 'html'>('docx');
  const [docMode, setDocMode] = useState('default');

  // Images -> PDF
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [pageSize, setPageSize] = useState<'auto' | 'a4' | 'letter'>('auto');

  // Office -> PDF
  const [officeFile, setOfficeFile] = useState<File | null>(null);

  // HTML -> PDF
  const [htmlText, setHtmlText] = useState(
    '<h1>Document Title</h1>\n<p>Write or paste HTML content to convert offline into a clean PDF.</p>'
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<ToolBinaryResult<{
    limitations?: string | null;
    engine?: string;
    page_count?: number;
    table_count?: number;
    image_count?: number;
    page_size?: string;
  }> | null>(null);

  const imgInput = useRef<HTMLInputElement>(null);
  const officeInput = useRef<HTMLInputElement>(null);

  async function runConvert() {
    setBusy(true);
    setError(null);
    setOutput(null);
    try {
      if (direction === 'pdf-to-image') {
        if (!source) throw new Error('Please select a PDF document first.');
        const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
        setOutput(await toolsApi.pdfToImages(src, imgFmt, dpi, quality, pagesCsv));
      } else if (direction === 'pdf-to-doc') {
        if (!source) throw new Error('Please select a PDF document first.');
        const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
        setOutput(await toolsApi.pdfToDocument(src, docTarget, docMode));
      } else if (direction === 'images-to-pdf') {
        if (!imageFiles.length) throw new Error('Please choose at least one PNG or JPEG image.');
        setOutput(await toolsApi.imagesToPdf(imageFiles, pageSize, 24));
      } else if (direction === 'office-to-pdf') {
        if (!officeFile) throw new Error('Please choose a .docx, .xlsx, or .pptx file.');
        setOutput(await toolsApi.officeToPdf(officeFile));
      } else {
        setOutput(await toolsApi.htmlToPdf(htmlText));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Conversion failed.');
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
        <span className="breadcrumb-current">Convert PDF</span>
      </nav>

      {/* Header */}
      <header className="approved-tool-header">
        <div className="tool-header-icon-wrap" style={{ background: '#EFF6FF', color: '#2563EB' }}>
          <ArrowRightLeft size={24} aria-hidden="true" />
        </div>
        <div className="tool-header-text">
          <h1 className="approved-tool-title">Convert Documents & PDFs</h1>
          <p className="approved-tool-subtitle">
            Convert between PDF, PNG/JPEG images, Word, Excel, PowerPoint, Text, and HTML with full layout fidelity.
          </p>
        </div>
      </header>

      {/* Segmented Direction Tabs */}
      <div
        className="tool-tabs"
        role="tablist"
        style={{
          display: 'flex',
          gap: 6,
          marginBottom: 16,
          background: 'var(--bg-subtle)',
          padding: 4,
          borderRadius: 10,
          border: '1px solid var(--border-default)',
        }}
      >
        <button
          type="button"
          className={`button small ${direction === 'pdf-to-image' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: direction === 'pdf-to-image' ? 600 : 500 }}
          onClick={() => {
            setDirection('pdf-to-image');
            setOutput(null);
            setError(null);
          }}
        >
          <ImageIcon size={14} style={{ marginRight: 6 }} /> PDF → Images
        </button>
        <button
          type="button"
          className={`button small ${direction === 'pdf-to-doc' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: direction === 'pdf-to-doc' ? 600 : 500 }}
          onClick={() => {
            setDirection('pdf-to-doc');
            setOutput(null);
            setError(null);
          }}
        >
          <FileText size={14} style={{ marginRight: 6 }} /> PDF → Office / Text
        </button>
        <button
          type="button"
          className={`button small ${direction === 'images-to-pdf' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: direction === 'images-to-pdf' ? 600 : 500 }}
          onClick={() => {
            setDirection('images-to-pdf');
            setOutput(null);
            setError(null);
          }}
        >
          <Upload size={14} style={{ marginRight: 6 }} /> Images → PDF
        </button>
        <button
          type="button"
          className={`button small ${direction === 'office-to-pdf' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: direction === 'office-to-pdf' ? 600 : 500 }}
          onClick={() => {
            setDirection('office-to-pdf');
            setOutput(null);
            setError(null);
          }}
        >
          <FileSpreadsheet size={14} style={{ marginRight: 6 }} /> Office → PDF
        </button>
        <button
          type="button"
          className={`button small ${direction === 'html-to-pdf' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: direction === 'html-to-pdf' ? 600 : 500 }}
          onClick={() => {
            setDirection('html-to-pdf');
            setOutput(null);
            setError(null);
          }}
        >
          <FileCode size={14} style={{ marginRight: 6 }} /> HTML → PDF
        </button>
      </div>

      {/* Selected File or Upload Box for PDF-based directions */}
      {(direction === 'pdf-to-image' || direction === 'pdf-to-doc') && (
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
                  setOutput(null);
                  setError(null);
                }}
              />
            </div>
          )}
        </section>
      )}

      {error && (
        <div className="approved-error-banner" role="alert" style={{ marginTop: 16 }}>
          <p>{error}</p>
        </div>
      )}

      {/* Options Panel */}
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
        {direction === 'pdf-to-image' && (
          <div className="form-grid">
            <label className="prop-field">
              <span>Image Format</span>
              <select value={imgFmt} onChange={e => setImgFmt(e.target.value as 'png' | 'jpeg')}>
                <option value="png">PNG (lossless sharp images)</option>
                <option value="jpeg">JPEG (smaller compressed size)</option>
              </select>
            </label>
            <label className="prop-field">
              <span>Resolution (DPI)</span>
              <select value={dpi} onChange={e => setDpi(Number(e.target.value))}>
                <option value={96}>96 DPI (Fast screen view)</option>
                <option value={150}>150 DPI (Standard document balance)</option>
                <option value={240}>240 DPI (High resolution presentation)</option>
                <option value={300}>300 DPI (High fidelity print)</option>
              </select>
            </label>
            {imgFmt === 'jpeg' && (
              <label className="prop-field">
                <span>JPEG quality ({quality}%)</span>
                <input
                  type="range"
                  min={50}
                  max={95}
                  value={quality}
                  onChange={e => setQuality(Number(e.target.value))}
                />
              </label>
            )}
            <label className="prop-field">
              <span>Page range (optional)</span>
              <input
                type="text"
                value={pagesCsv}
                onChange={e => setPagesCsv(e.target.value)}
                placeholder="e.g. 1, 2, 4-6 (empty for all)"
              />
            </label>
          </div>
        )}

        {direction === 'pdf-to-doc' && (
          <div className="form-grid">
            <label className="prop-field">
              <span>Target format</span>
              <select
                value={docTarget}
                onChange={e => {
                  setDocTarget(e.target.value as typeof docTarget);
                  setDocMode('default');
                }}
              >
                <option value="docx">Microsoft Word (.docx)</option>
                <option value="xlsx">Microsoft Excel (.xlsx — extracted tables)</option>
                <option value="pptx">PowerPoint (.pptx — slides)</option>
                <option value="txt">Plain Text (.txt)</option>
                <option value="html">Web Page (.html)</option>
              </select>
            </label>
            {docTarget === 'docx' && (
              <label className="prop-field">
                <span>Word export layout mode</span>
                <select value={docMode} onChange={e => setDocMode(e.target.value)}>
                  <option value="default">Editable text & tables (simplified layout)</option>
                  <option value="page_images">Exact visual layout (page image background)</option>
                </select>
              </label>
            )}
            {docTarget === 'pptx' && (
              <label className="prop-field">
                <span>PowerPoint slide mode</span>
                <select value={docMode} onChange={e => setDocMode(e.target.value)}>
                  <option value="default">Exact slide images (high visual fidelity)</option>
                  <option value="editable_text">Editable text boxes (vector graphics simplified)</option>
                </select>
              </label>
            )}
          </div>
        )}

        {direction === 'images-to-pdf' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                border: '1.5px dashed var(--border-default)',
                borderRadius: 10,
                padding: '24px',
                textAlign: 'center',
                background: 'var(--bg-subtle)',
              }}
            >
              <button
                type="button"
                className="button secondary"
                onClick={() => imgInput.current?.click()}
              >
                <Upload size={16} /> Choose PNG, JPEG, or WebP Images
              </button>
              <input
                ref={imgInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="visually-hidden"
                onChange={e => setImageFiles(Array.from(e.target.files || []))}
              />
              {imageFiles.length > 0 && (
                <div style={{ marginTop: 12, fontSize: 13, color: 'var(--ink-primary)' }}>
                  <strong>{imageFiles.length} images selected:</strong>{' '}
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {imageFiles.map(f => f.name).join(', ')}
                  </span>
                </div>
              )}
            </div>

            <label className="prop-field" style={{ maxWidth: 280 }}>
              <span>Target Page Size</span>
              <select
                value={pageSize}
                onChange={e => setPageSize(e.target.value as typeof pageSize)}
              >
                <option value="auto">Fit page to each image dimensions</option>
                <option value="a4">Standard A4 Portrait</option>
                <option value="letter">US Letter</option>
              </select>
            </label>
          </div>
        )}

        {direction === 'office-to-pdf' && (
          <div
            style={{
              border: '1.5px dashed var(--border-default)',
              borderRadius: 10,
              padding: '28px',
              textAlign: 'center',
              background: 'var(--bg-subtle)',
            }}
          >
            <button
              type="button"
              className="button secondary"
              onClick={() => officeInput.current?.click()}
            >
              <Upload size={16} /> Select Word (.docx), Excel (.xlsx), or PowerPoint (.pptx)
            </button>
            <input
              ref={officeInput}
              type="file"
              accept=".docx,.xlsx,.pptx"
              className="visually-hidden"
              onChange={e => setOfficeFile(e.target.files?.[0] || null)}
            />
            {officeFile && (
              <div style={{ marginTop: 12, fontSize: 13 }}>
                <strong>{officeFile.name}</strong> · {fileSize(officeFile.size)}
              </div>
            )}
          </div>
        )}

        {direction === 'html-to-pdf' && (
          <label className="prop-field">
            <span>HTML Markup Input (external scripts are stripped for security)</span>
            <textarea
              rows={8}
              value={htmlText}
              onChange={e => setHtmlText(e.target.value)}
              style={{ fontFamily: 'monospace', fontSize: 13 }}
            />
          </label>
        )}

        {/* Action Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => void runConvert()}
          >
            <FileOutput size={16} /> {busy ? 'Converting document…' : 'Start Conversion'}
          </button>
        </div>

        {/* Conversion Output Bar */}
        {output && (
          <div
            style={{
              marginTop: 20,
              padding: '16px 20px',
              borderRadius: 8,
              background: 'var(--brand-light)',
              border: '1px solid var(--brand-primary)',
            }}
          >
            {output.report.engine && (
              <div style={{ fontSize: 12, color: 'var(--brand-dark)', marginBottom: 6 }}>
                <strong>Engine:</strong> {output.report.engine}
              </div>
            )}
            {output.report.limitations && (
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 10 }}>
                {output.report.limitations}
              </div>
            )}
            <div
              className="tool-output-bar"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <strong style={{ color: 'var(--brand-dark)' }}>{output.filename}</strong>
                <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-secondary)' }}>
                  {fileSize(output.blob.size)}
                </span>
              </div>
              <button
                type="button"
                className="button primary small"
                onClick={() => triggerDownload(output.blob, output.filename)}
              >
                <Download size={15} /> Download Converted File
              </button>
            </div>
            <ContinueToToolBar blob={output.blob} filename={output.filename} />
          </div>
        )}
      </section>
    </div>
  );
}
