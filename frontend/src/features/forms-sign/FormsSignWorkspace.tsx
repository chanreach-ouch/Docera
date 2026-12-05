import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileSignature,
  PenTool,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ContinueToToolBar } from '../../components/ContinueToToolBar';
import { SourcePdfPicker, type SelectedPdfSource } from '../../components/SourcePdfPicker';
import { fileUrl } from '../../services/api';
import { fileSize } from '../../services/format';
import { toolsApi, type ToolBinaryResult } from '../../services/toolsApi';
import { SignaturePadModal } from '../editor/SignaturePadModal';
import { exportEditedPdf } from '../editor/editorExport';
import { triggerDownload } from '../organize/pdfOrganize';

export function FormsSignWorkspace() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tabParam = params.get('tab');
  const isTab = (v: string | null): v is 'visual-sign' | 'forms' | 'digital-sign' =>
    v === 'visual-sign' || v === 'forms' || v === 'digital-sign';
  const [tab, setTab] = useState<'visual-sign' | 'forms' | 'digital-sign'>(
    isTab(tabParam) ? tabParam : 'visual-sign'
  );

  useEffect(() => {
    if (isTab(tabParam)) setTab(tabParam);
  }, [tabParam]);

  const [source, setSource] = useState<SelectedPdfSource | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form inspection/fill
  const [fields, setFields] = useState<
    { name: string; type: string; value: string | null; options: string[]; page: number | null }[]
  >([]);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [flatten, setFlatten] = useState(false);
  const [newFieldName, setNewFieldName] = useState('full_name');
  const [newFieldType, setNewFieldType] = useState<'text' | 'checkbox' | 'choice'>('text');
  const [newFieldPage, setNewFieldPage] = useState(1);
  const [newFieldX, setNewFieldX] = useState(72);
  const [newFieldY, setNewFieldY] = useState(160);

  // Visual signature
  const [showPad, setShowPad] = useState(false);
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigPage, setSigPage] = useState(1);
  const [sigX, setSigX] = useState(380);
  const [sigY, setSigY] = useState(660);

  // Digital signature
  const [signerName, setSignerName] = useState('Docera Signer');
  const [reason, setReason] = useState('Approved and signed');
  const [location, setLocation] = useState('');
  const [certFile, setCertFile] = useState<File | undefined>(undefined);
  const [certPassword, setCertPassword] = useState('');
  const [verifyReport, setVerifyReport] = useState<{
    signature_count: number;
    signatures: {
      field_name: string;
      intact: boolean;
      valid: boolean;
      signer: string;
      self_signed: boolean;
    }[];
  } | null>(null);

  const [binaryOut, setBinaryOut] = useState<
    ToolBinaryResult<{
      field_name?: string;
      self_signed?: boolean;
      certificate_subject?: string;
    }> | null
  >(null);

  // Interactive mini page preview ref
  const pagePreviewRef = useRef<HTMLDivElement>(null);
  const PAGE_WIDTH_PT = 612; // Standard Letter / A4 approximate point width
  const PAGE_HEIGHT_PT = 792; // Standard Letter / A4 approximate point height
  const PREVIEW_WIDTH_PX = 240;
  const PREVIEW_HEIGHT_PX = Math.round((PAGE_HEIGHT_PT / PAGE_WIDTH_PT) * PREVIEW_WIDTH_PX);

  function handlePreviewClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!pagePreviewRef.current) return;
    const rect = pagePreviewRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    // Convert pixel coordinates to PDF point coordinates (centered on signature box 170x60)
    const scale = PAGE_WIDTH_PT / PREVIEW_WIDTH_PX;
    const targetX = Math.round(Math.max(10, Math.min(PAGE_WIDTH_PT - 180, clickX * scale - 85)));
    const targetY = Math.round(Math.max(10, Math.min(PAGE_HEIGHT_PT - 70, clickY * scale - 30)));

    setSigX(targetX);
    setSigY(targetY);
  }

  async function inspectForm() {
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
      const res = await toolsApi.formsInspect(src);
      setFields(res.fields);
      const init: Record<string, string | boolean> = {};
      for (const f of res.fields) {
        init[f.name] =
          f.type === 'checkbox' ? f.value === '/Yes' || f.value === 'Yes' : f.value || '';
      }
      setValues(init);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Form inspection failed.');
    } finally {
      setBusy(false);
    }
  }

  async function addFormField() {
    if (!source) return;
    setBusy(true);
    setError(null);
    setBinaryOut(null);
    try {
      const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
      const res = await toolsApi.formsCreate(src, [
        {
          name: newFieldName,
          type: newFieldType,
          page: newFieldPage,
          x: newFieldX,
          y: newFieldY,
          width: newFieldType === 'checkbox' ? 18 : 180,
          height: newFieldType === 'checkbox' ? 18 : 24,
        },
      ]);
      setBinaryOut(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add form field.');
    } finally {
      setBusy(false);
    }
  }

  async function fillFormSubmit() {
    if (!source) return;
    setBusy(true);
    setError(null);
    setBinaryOut(null);
    try {
      const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
      const res = await toolsApi.formsFill(src, values, flatten);
      setBinaryOut(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save form values.');
    } finally {
      setBusy(false);
    }
  }

  async function applyVisualSignature() {
    if (!source || !sigDataUrl) return;
    setBusy(true);
    setError(null);
    setBinaryOut(null);
    try {
      const raw =
        source.kind === 'local'
          ? new Uint8Array(await source.file.arrayBuffer())
          : new Uint8Array(
              await (await fetch(fileUrl(source.fileId), { credentials: 'same-origin' })).arrayBuffer()
            );
      const outBytes = await exportEditedPdf(raw, [
        {
          id: 'sig-1',
          kind: 'signature',
          pageIndex: Math.max(0, sigPage - 1),
          x: sigX,
          y: sigY,
          width: 170,
          height: 60,
          rotation: 0,
          opacity: 1,
          color: '#10302d',
          imageDataUrl: sigDataUrl,
        },
      ]);
      const stem = source.name.replace(/\.pdf$/i, '');
      const blob = new Blob(
        [
          outBytes.buffer.slice(
            outBytes.byteOffset,
            outBytes.byteOffset + outBytes.byteLength
          ) as ArrayBuffer,
        ],
        { type: 'application/pdf' }
      );
      setBinaryOut({ blob, filename: `${stem}-signed.pdf`, report: {} });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Visual signature placement failed.');
    } finally {
      setBusy(false);
    }
  }

  async function applyDigitalSignature() {
    if (!source) return;
    setBusy(true);
    setError(null);
    setBinaryOut(null);
    try {
      const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
      const res = await toolsApi.signCryptographic(src, {
        signerName,
        reason,
        location,
        certificate: certFile,
        password: certPassword,
      });
      setBinaryOut(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cryptographic signing failed.');
    } finally {
      setBusy(false);
    }
  }

  async function runVerifySignatures() {
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const src = source.kind === 'local' ? { file: source.file } : { fileId: source.fileId };
      setVerifyReport(await toolsApi.verifySignatures(src));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Signature verification failed.');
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
        <span className="breadcrumb-current">Sign & Fill PDF</span>
      </nav>

      {/* Header */}
      <header className="approved-tool-header">
        <div className="tool-header-icon-wrap" style={{ background: '#F3E8FF', color: '#9333EA' }}>
          <FileSignature size={24} aria-hidden="true" />
        </div>
        <div className="tool-header-text">
          <h1 className="approved-tool-title">Sign & Fill PDF</h1>
          <p className="approved-tool-subtitle">
            Place visual signatures, fill form fields, or apply secure cryptographic digital signatures.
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {source.kind === 'session' && (
                <button
                  type="button"
                  className="button quiet small"
                  style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}
                  onClick={() => navigate(`/documents/${source.fileId}/edit`)}
                >
                  <ExternalLink size={13} /> Open in Full Editor
                </button>
              )}
              <button
                type="button"
                className="remove-file-btn"
                onClick={() => {
                  setSource(null);
                  setBinaryOut(null);
                  setFields([]);
                  setVerifyReport(null);
                }}
                aria-label="Remove document"
                title="Remove document"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div className="tool-upload-box">
            <SourcePdfPicker
              value={source}
              onChange={s => {
                setSource(s);
                setBinaryOut(null);
                setFields([]);
                setVerifyReport(null);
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

      {/* Segmented Tab Navigation */}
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
          role="tab"
          aria-selected={tab === 'visual-sign'}
          className={`button small ${tab === 'visual-sign' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: tab === 'visual-sign' ? 600 : 500 }}
          onClick={() => {
            setTab('visual-sign');
            setBinaryOut(null);
            setError(null);
          }}
        >
          <PenTool size={14} style={{ marginRight: 6 }} /> Visual Signature
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'forms'}
          className={`button small ${tab === 'forms' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: tab === 'forms' ? 600 : 500 }}
          onClick={() => {
            setTab('forms');
            setBinaryOut(null);
            setError(null);
          }}
        >
          <FileCheck2 size={14} style={{ marginRight: 6 }} /> PDF Forms
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'digital-sign'}
          className={`button small ${tab === 'digital-sign' ? 'primary' : 'quiet'}`}
          style={{ flex: 1, borderRadius: 8, fontWeight: tab === 'digital-sign' ? 600 : 500 }}
          onClick={() => {
            setTab('digital-sign');
            setBinaryOut(null);
            setError(null);
          }}
        >
          <ShieldCheck size={14} style={{ marginRight: 6 }} /> Cryptographic PKCS#7
        </button>
      </div>

      {/* Tab Panels */}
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
        {/* TAB 1: Visual Signature */}
        {tab === 'visual-sign' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Notice banner */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '12px 16px',
                borderRadius: 8,
                background: 'var(--amber-bg)',
                border: '1px solid var(--amber-border)',
                color: 'var(--amber-text)',
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Visual signature only:</strong> Places a drawn, typed, or uploaded signature stamp directly onto your PDF page. For legally binding digital certificates with tampering verification, use the <em>Cryptographic PKCS#7</em> tab.
              </div>
            </div>

            {/* Signature Creator Card */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                background: 'var(--bg-subtle)',
                borderRadius: 10,
                border: '1px solid var(--border-default)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                {sigDataUrl ? (
                  <div
                    style={{
                      height: 52,
                      width: 140,
                      background: '#FFFFFF',
                      border: '1px solid var(--border-default)',
                      borderRadius: 6,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 4,
                    }}
                  >
                    <img
                      src={sigDataUrl}
                      alt="Signature thumbnail"
                      style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      height: 52,
                      width: 140,
                      background: 'var(--bg-subtle)',
                      border: '1.5px dashed var(--border-default)',
                      borderRadius: 6,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--ink-muted)',
                      fontSize: 11,
                    }}
                  >
                    <PenTool size={16} style={{ marginBottom: 2 }} />
                    <span>No signature</span>
                  </div>
                )}
                <div>
                  <h4 style={{ margin: '0 0 2px', fontSize: 14, fontWeight: 600 }}>
                    {sigDataUrl ? 'Signature ready' : 'Draw or upload your signature'}
                  </h4>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {sigDataUrl ? 'Click button to draw or change' : 'Draw, type, or upload transparent PNG'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="button secondary small"
                onClick={() => setShowPad(true)}
              >
                <PenTool size={14} /> {sigDataUrl ? 'Change signature' : 'Create signature'}
              </button>
            </div>

            {/* Visual Placement Section */}
            <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 24, alignItems: 'start' }}>
              {/* Mini page visual canvas preview */}
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                  Page preview (Click to place)
                </label>
                <div
                  ref={pagePreviewRef}
                  onClick={handlePreviewClick}
                  style={{
                    width: PREVIEW_WIDTH_PX,
                    height: PREVIEW_HEIGHT_PX,
                    background: '#FFFFFF',
                    border: '1.5px solid var(--border-default)',
                    borderRadius: 6,
                    position: 'relative',
                    cursor: 'crosshair',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                    overflow: 'hidden',
                  }}
                  title="Click anywhere to position signature"
                >
                  {/* Subtle document line guides */}
                  <div
                    style={{
                      position: 'absolute',
                      top: 24,
                      left: 18,
                      right: 18,
                      height: 8,
                      background: '#E5E7EB',
                      borderRadius: 2,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: 40,
                      left: 18,
                      right: 48,
                      height: 5,
                      background: '#F3F4F6',
                      borderRadius: 2,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: 52,
                      left: 18,
                      right: 28,
                      height: 5,
                      background: '#F3F4F6',
                      borderRadius: 2,
                    }}
                  />

                  {/* Representative signature box on preview */}
                  <div
                    style={{
                      position: 'absolute',
                      left: Math.round((sigX / PAGE_WIDTH_PT) * PREVIEW_WIDTH_PX),
                      top: Math.round((sigY / PAGE_HEIGHT_PT) * PREVIEW_HEIGHT_PX),
                      width: Math.round((170 / PAGE_WIDTH_PT) * PREVIEW_WIDTH_PX),
                      height: Math.round((60 / PAGE_HEIGHT_PT) * PREVIEW_HEIGHT_PX),
                      border: '1.5px solid var(--brand-primary)',
                      background: 'rgba(0, 143, 79, 0.12)',
                      borderRadius: 3,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      pointerEvents: 'none',
                      transition: 'all 0.15s ease-out',
                    }}
                  >
                    {sigDataUrl ? (
                      <img
                        src={sigDataUrl}
                        alt="sig"
                        style={{ maxHeight: '90%', maxWidth: '90%', objectFit: 'contain' }}
                      />
                    ) : (
                      <span style={{ fontSize: 9, color: 'var(--brand-primary)', fontWeight: 600 }}>
                        Signature
                      </span>
                    )}
                  </div>

                  <span
                    style={{
                      position: 'absolute',
                      bottom: 6,
                      right: 8,
                      fontSize: 10,
                      color: 'var(--ink-muted)',
                    }}
                  >
                    Page {sigPage}
                  </span>
                </div>
              </div>

              {/* Placement controls & presets */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                    Quick placement presets
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      className="button quiet small"
                      style={{
                        fontSize: 12,
                        background: sigX === 380 && sigY === 660 ? 'var(--brand-light)' : undefined,
                        borderColor: sigX === 380 && sigY === 660 ? 'var(--brand-primary)' : undefined,
                        color: sigX === 380 && sigY === 660 ? 'var(--brand-primary)' : undefined,
                      }}
                      onClick={() => {
                        setSigX(380);
                        setSigY(660);
                      }}
                    >
                      Bottom Right (Sign block)
                    </button>
                    <button
                      type="button"
                      className="button quiet small"
                      style={{
                        fontSize: 12,
                        background: sigX === 72 && sigY === 660 ? 'var(--brand-light)' : undefined,
                        borderColor: sigX === 72 && sigY === 660 ? 'var(--brand-primary)' : undefined,
                        color: sigX === 72 && sigY === 660 ? 'var(--brand-primary)' : undefined,
                      }}
                      onClick={() => {
                        setSigX(72);
                        setSigY(660);
                      }}
                    >
                      Bottom Left
                    </button>
                    <button
                      type="button"
                      className="button quiet small"
                      style={{
                        fontSize: 12,
                        background: sigX === 210 && sigY === 400 ? 'var(--brand-light)' : undefined,
                        borderColor: sigX === 210 && sigY === 400 ? 'var(--brand-primary)' : undefined,
                        color: sigX === 210 && sigY === 400 ? 'var(--brand-primary)' : undefined,
                      }}
                      onClick={() => {
                        setSigX(210);
                        setSigY(400);
                      }}
                    >
                      Center
                    </button>
                    <button
                      type="button"
                      className="button quiet small"
                      style={{
                        fontSize: 12,
                        background: sigX === 380 && sigY === 100 ? 'var(--brand-light)' : undefined,
                        borderColor: sigX === 380 && sigY === 100 ? 'var(--brand-primary)' : undefined,
                        color: sigX === 380 && sigY === 100 ? 'var(--brand-primary)' : undefined,
                      }}
                      onClick={() => {
                        setSigX(380);
                        setSigY(100);
                      }}
                    >
                      Top Right
                    </button>
                  </div>
                </div>

                <div className="form-grid" style={{ gridTemplateColumns: '120px 1fr' }}>
                  <label className="prop-field">
                    <span>Target Page</span>
                    <input
                      type="number"
                      min={1}
                      value={sigPage}
                      onChange={e => setSigPage(Math.max(1, Number(e.target.value)))}
                    />
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      Current position: <strong>{sigX} pt</strong> X, <strong>{sigY} pt</strong> Y
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      Click on the page preview to move anywhere
                    </span>
                  </div>
                </div>

                <details style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 4 }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                    Fine-tune exact coordinates (pt)
                  </summary>
                  <div
                    style={{
                      display: 'flex',
                      gap: 12,
                      marginTop: 8,
                      padding: 10,
                      background: 'var(--bg-subtle)',
                      borderRadius: 6,
                    }}
                  >
                    <label className="prop-field">
                      <span>X coordinate (pt)</span>
                      <input
                        type="number"
                        value={sigX}
                        onChange={e => setSigX(Number(e.target.value))}
                        style={{ width: 90 }}
                      />
                    </label>
                    <label className="prop-field">
                      <span>Y from top (pt)</span>
                      <input
                        type="number"
                        value={sigY}
                        onChange={e => setSigY(Number(e.target.value))}
                        style={{ width: 90 }}
                      />
                    </label>
                  </div>
                </details>
              </div>
            </div>

            {/* Action Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {source && sigDataUrl
                  ? 'Ready to export signed PDF'
                  : 'Select document and create signature to proceed'}
              </span>
              <button
                type="button"
                className="button primary"
                disabled={!source || !sigDataUrl || busy}
                onClick={() => void applyVisualSignature()}
              >
                <FileSignature size={16} /> {busy ? 'Applying signature…' : 'Place Visual Signature & Export'}
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: PDF Forms */}
        {tab === 'forms' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h4 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Interactive AcroForms</h4>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
                  Inspect existing PDF form fields, fill text & checkboxes, or inject new interactive fields.
                </p>
              </div>
              <button
                type="button"
                className="button secondary small"
                disabled={!source || busy}
                onClick={() => void inspectForm()}
              >
                <FileCheck2 size={14} /> Detect form fields
              </button>
            </div>

            {fields.length > 0 ? (
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  borderRadius: 10,
                  padding: 16,
                  border: '1px solid var(--border-default)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h4 style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>
                    Detected Fields ({fields.length})
                  </h4>
                  <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    Type your changes below
                  </span>
                </div>

                <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
                  {fields.map(f => (
                    <label key={f.name} className="prop-field">
                      <span style={{ fontWeight: 600 }}>{f.name} <small style={{ color: 'var(--ink-muted)' }}>({f.type})</small></span>
                      {f.type === 'checkbox' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(values[f.name])}
                          onChange={e => setValues(v => ({ ...v, [f.name]: e.target.checked }))}
                        />
                      ) : f.type === 'choice' && f.options.length ? (
                        <select
                          value={String(values[f.name] || '')}
                          onChange={e => setValues(v => ({ ...v, [f.name]: e.target.value }))}
                        >
                          {f.options.map(opt => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={String(values[f.name] || '')}
                          onChange={e => setValues(v => ({ ...v, [f.name]: e.target.value }))}
                        />
                      )}
                    </label>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-default)' }}>
                  <label className="checkbox-row" style={{ margin: 0, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={flatten}
                      onChange={e => setFlatten(e.target.checked)}
                    />
                    <span>Flatten form fields into permanent page graphics on save</span>
                  </label>
                  <button
                    type="button"
                    className="button primary small"
                    disabled={busy}
                    onClick={() => void fillFormSubmit()}
                  >
                    Save completed form
                  </button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: '24px',
                  background: 'var(--bg-subtle)',
                  borderRadius: 10,
                  textAlign: 'center',
                  color: 'var(--ink-secondary)',
                  fontSize: 13,
                  border: '1px dashed var(--border-default)',
                }}
              >
                Click &ldquo;Detect form fields&rdquo; to scan the selected document for editable AcroForm text boxes, checkboxes, and dropdowns.
              </div>
            )}

            {/* Add New Form Field Section */}
            <details
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-default)',
                borderRadius: 10,
                padding: '12px 16px',
              }}
            >
              <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)' }}>
                Add a new interactive form field to this PDF
              </summary>
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-grid">
                  <label className="prop-field">
                    <span>Field name</span>
                    <input
                      type="text"
                      value={newFieldName}
                      onChange={e => setNewFieldName(e.target.value)}
                    />
                  </label>
                  <label className="prop-field">
                    <span>Type</span>
                    <select
                      value={newFieldType}
                      onChange={e => setNewFieldType(e.target.value as typeof newFieldType)}
                    >
                      <option value="text">Text field</option>
                      <option value="checkbox">Checkbox</option>
                      <option value="choice">Dropdown</option>
                    </select>
                  </label>
                  <label className="prop-field">
                    <span>Page</span>
                    <input
                      type="number"
                      min={1}
                      value={newFieldPage}
                      onChange={e => setNewFieldPage(Number(e.target.value))}
                    />
                  </label>
                  <label className="prop-field">
                    <span>X / Y (pt)</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="number"
                        value={newFieldX}
                        onChange={e => setNewFieldX(Number(e.target.value))}
                        style={{ width: 80 }}
                      />
                      <input
                        type="number"
                        value={newFieldY}
                        onChange={e => setNewFieldY(Number(e.target.value))}
                        style={{ width: 80 }}
                      />
                    </div>
                  </label>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={!source || busy}
                    onClick={() => void addFormField()}
                  >
                    <Plus size={14} /> Add Field to PDF
                  </button>
                </div>
              </div>
            </details>
          </div>
        )}

        {/* TAB 3: Cryptographic Digital Signature */}
        {tab === 'digital-sign' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '12px 16px',
                borderRadius: 8,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-default)',
                color: 'var(--ink-secondary)',
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              <ShieldCheck size={18} style={{ color: 'var(--brand-primary)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>PKCS#7 Digital Signatures:</strong> Signs the PDF using pyHanko byte-range hashes (`/ByteRange` + `/Contents`). Upload your enterprise PKCS#12 (`.p12` / `.pfx`) certificate, or proceed with Docera&rsquo;s self-signed test certificate (clearly flagged as self-signed in viewers).
              </div>
            </div>

            <div className="form-grid">
              <label className="prop-field">
                <span>Signer full name</span>
                <input
                  type="text"
                  value={signerName}
                  onChange={e => setSignerName(e.target.value)}
                />
              </label>
              <label className="prop-field">
                <span>Signing reason</span>
                <input
                  type="text"
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                />
              </label>
              <label className="prop-field">
                <span>Location (optional)</span>
                <input
                  type="text"
                  value={location}
                  onChange={e => setLocation(e.target.value)}
                  placeholder="e.g. Phnom Penh, Cambodia"
                />
              </label>
              <label className="prop-field">
                <span>PKCS#12 Certificate (.p12 / .pfx, optional)</span>
                <input
                  type="file"
                  accept=".p12,.pfx"
                  onChange={e => setCertFile(e.target.files?.[0])}
                />
              </label>
              <label className="prop-field">
                <span>Certificate password</span>
                <input
                  type="password"
                  value={certPassword}
                  onChange={e => setCertPassword(e.target.value)}
                  placeholder="Password for .p12/.pfx"
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                className="button primary"
                disabled={!source || busy}
                onClick={() => void applyDigitalSignature()}
              >
                <ShieldCheck size={16} /> {busy ? 'Signing document…' : 'Sign Cryptographically'}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!source || busy}
                onClick={() => void runVerifySignatures()}
              >
                Verify Existing Signatures
              </button>
            </div>

            {verifyReport && (
              <div
                style={{
                  marginTop: 12,
                  padding: 14,
                  borderRadius: 8,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-default)',
                }}
              >
                <h4 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700 }}>
                  Verification Results ({verifyReport.signature_count} found)
                </h4>
                {verifyReport.signatures.map(sig => (
                  <div
                    key={sig.field_name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginTop: 6,
                      fontSize: 12,
                    }}
                  >
                    <CheckCircle2
                      size={14}
                      color={sig.valid && sig.intact ? '#10B981' : '#EF4444'}
                    />
                    <span>
                      <strong>{sig.field_name}</strong> · Signer: {sig.signer} · Document intact:{' '}
                      {String(sig.intact)} · Valid: {String(sig.valid)}{' '}
                      {sig.self_signed ? '(Self-signed certificate)' : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Output Bar */}
        {binaryOut && (
          <div
            className="tool-output-bar"
            style={{
              marginTop: 24,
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
              <span style={{ fontWeight: 600, color: 'var(--brand-dark)' }}>
                {binaryOut.filename}
              </span>
              <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-secondary)' }}>
                {fileSize(binaryOut.blob.size)}
                {binaryOut.report.field_name && (
                  <> · Field: {binaryOut.report.field_name} ({binaryOut.report.self_signed ? 'Self-signed' : 'Enterprise certificate'})</>
                )}
              </span>
            </div>
            <button
              type="button"
              className="button primary small"
              onClick={() => triggerDownload(binaryOut.blob, binaryOut.filename)}
            >
              <Download size={15} /> Download PDF
            </button>
          </div>
        )}
        {binaryOut && (
          <ContinueToToolBar blob={binaryOut.blob} filename={binaryOut.filename} excludeTool="sign" />
        )}
      </section>

      {/* Signature Pad Modal */}
      {showPad && (
        <SignaturePadModal
          onClose={() => setShowPad(false)}
          onConfirm={url => {
            setSigDataUrl(url);
            setShowPad(false);
          }}
        />
      )}
    </div>
  );
}
