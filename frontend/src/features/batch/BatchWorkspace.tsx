import {
  CheckCircle2,
  Download,
  FileArchive,
  Layers,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fileSize } from '../../services/format';
import { toolsApi, type ToolBinaryResult } from '../../services/toolsApi';
import { triggerDownload } from '../organize/pdfOrganize';

export function BatchWorkspace() {
  const [files, setFiles] = useState<File[]>([]);
  const [operation, setOperation] = useState<
    'compress' | 'to_png' | 'to_jpeg' | 'strip_metadata' | 'rotate_90'
  >('compress');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<
    ToolBinaryResult<{
      operation: string;
      total: number;
      succeeded: number;
      failed: number;
      items: { file: string; status: string; error?: string; saved_bytes?: number; pages?: number }[];
    }> | null
  >(null);

  const inputRef = useRef<HTMLInputElement>(null);

  function removeFile(index: number) {
    setFiles(prev => prev.filter((_, i) => i !== index));
    setOutput(null);
  }

  async function runBatch() {
    if (!files.length) return;
    setBusy(true);
    setError(null);
    setOutput(null);
    try {
      setOutput(await toolsApi.batch(files, operation));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Batch processing failed.');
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
        <span className="breadcrumb-current">Batch Processing</span>
      </nav>

      {/* Header */}
      <header className="approved-tool-header">
        <div className="tool-header-icon-wrap" style={{ background: '#EEF2FF', color: '#4F46E5' }}>
          <Layers size={24} aria-hidden="true" />
        </div>
        <div className="tool-header-text">
          <h1 className="approved-tool-title">Batch PDF Processing</h1>
          <p className="approved-tool-subtitle">
            Batch-process multiple PDF files at once with resilient per-file isolation and download a unified ZIP archive.
          </p>
        </div>
      </header>

      {/* Upload & Operation Selector Card */}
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
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={16} /> Select Multiple PDF Files
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="visually-hidden"
            onChange={e => {
              const selected = Array.from(e.target.files || []);
              setFiles(prev => [...prev, ...selected]);
              setOutput(null);
            }}
          />
          <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--ink-secondary)' }}>
            Supports drag-and-drop or multi-file selection (up to 50 files per batch)
          </p>
        </div>

        {error && (
          <div className="approved-error-banner" role="alert" style={{ marginTop: 16 }}>
            <p>{error}</p>
          </div>
        )}

        {/* Selected Files List */}
        {files.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <strong style={{ fontSize: 13, color: 'var(--ink-primary)' }}>
                Queued Documents ({files.length})
              </strong>
              <button
                type="button"
                className="button quiet small"
                style={{ fontSize: 11, color: '#DC2626' }}
                onClick={() => setFiles([])}
              >
                Clear all
              </button>
            </div>

            <ul
              className="document-list"
              style={{
                maxHeight: 220,
                overflowY: 'auto',
                border: '1px solid var(--border-default)',
                borderRadius: 8,
                padding: '4px 8px',
              }}
            >
              {files.map((f, i) => (
                <li
                  key={`${i}-${f.name}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderBottom: i < files.length - 1 ? '1px solid var(--border-default)' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="pdf-type-badge" style={{ fontSize: 9, padding: '2px 5px' }}>
                      PDF
                    </div>
                    <div>
                      <strong style={{ fontSize: 13 }}>{f.name}</strong>
                      <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--ink-muted)' }}>
                        {fileSize(f.size)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="button quiet small"
                    onClick={() => removeFile(i)}
                    aria-label={`Remove ${f.name}`}
                  >
                    <Trash2 size={13} color="var(--ink-muted)" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Batch Operation Selection & Action Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 22,
            paddingTop: 16,
            borderTop: '1px solid var(--border-default)',
          }}
        >
          <label className="prop-field" style={{ margin: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>Batch Operation:</span>
            <select
              value={operation}
              onChange={e => setOperation(e.target.value as typeof operation)}
              style={{ minWidth: 220 }}
            >
              <option value="compress">Compress PDFs (Balanced)</option>
              <option value="to_png">Convert to PNG Image Archives</option>
              <option value="to_jpeg">Convert to JPEG Image Archives</option>
              <option value="strip_metadata">Strip Metadata & Sanitize</option>
              <option value="rotate_90">Rotate All Pages +90° Clockwise</option>
            </select>
          </label>

          <button
            type="button"
            className="button primary"
            disabled={!files.length || busy}
            onClick={() => void runBatch()}
          >
            <Layers size={15} />{' '}
            {busy ? 'Processing Batch…' : `Run Batch on ${files.length || 0} Files`}
          </button>
        </div>

        {/* Output Section */}
        {output && (
          <div
            style={{
              marginTop: 22,
              padding: '18px 20px',
              borderRadius: 10,
              background: 'var(--brand-light)',
              border: '1px solid var(--brand-primary)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--brand-dark)' }}>
                Batch Completed: {output.report.succeeded} succeeded, {output.report.failed} failed
                (Total: {output.report.total})
              </span>
            </div>

            <ul
              style={{
                listStyle: 'none',
                padding: 0,
                margin: '0 0 14px',
                maxHeight: 180,
                overflowY: 'auto',
              }}
            >
              {output.report.items.map((item, i) => (
                <li
                  key={`${i}-${item.file}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    fontSize: 12.5,
                    borderBottom: '1px solid rgba(0, 143, 79, 0.15)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {item.status === 'ok' ? (
                      <CheckCircle2 size={14} color="#10B981" />
                    ) : (
                      <XCircle size={14} color="#EF4444" />
                    )}
                    <strong>{item.file}</strong>
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      color: item.status === 'ok' ? 'var(--brand-dark)' : '#DC2626',
                    }}
                  >
                    {item.status === 'ok' ? 'Processed cleanly' : `Failed: ${item.error}`}
                  </span>
                </li>
              ))}
            </ul>

            <div
              className="tool-output-bar"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileArchive size={18} color="var(--brand-primary)" />
                <div>
                  <strong style={{ color: 'var(--brand-dark)' }}>{output.filename}</strong>
                  <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {fileSize(output.blob.size)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="button primary small"
                onClick={() => triggerDownload(output.blob, output.filename)}
              >
                <Download size={15} /> Download ZIP Archive
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
