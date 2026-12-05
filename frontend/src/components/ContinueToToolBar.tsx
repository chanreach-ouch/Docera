import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight, Edit3, FileCheck2, Layers, LoaderCircle, Minimize2, ScanText, Shield,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext';
import { uploadPdf } from '../services/api';

interface ContinueToToolBarProps {
  blob: Blob;
  filename: string;
  existingFileId?: string | null;
  excludeTool?: 'compress' | 'organize' | 'security' | 'sign' | 'ocr';
}

export function ContinueToToolBar({
  blob,
  filename,
  existingFileId,
  excludeTool,
}: ContinueToToolBarProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [savingTarget, setSavingTarget] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(existingFileId ?? null);
  const [error, setError] = useState<string | null>(null);

  const isPdf = filename.toLowerCase().endsWith('.pdf') || blob.type === 'application/pdf';
  if (!isPdf) return null;

  async function goToTarget(targetPath: string, key: string) {
    setError(null);
    if (savedId) {
      navigate(targetPath.replace('__ID__', savedId));
      return;
    }
    setSavingTarget(key);
    try {
      const pdfFile = new File([blob], filename.endsWith('.pdf') ? filename : `${filename}.pdf`, {
        type: 'application/pdf',
      });
      const uploaded = await uploadPdf(pdfFile, () => undefined, new AbortController().signal);
      setSavedId(uploaded.id);
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      navigate(targetPath.replace('__ID__', uploaded.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save document to workspace.');
    } finally {
      setSavingTarget(null);
    }
  }

  const actions = [
    { key: 'edit', label: t('tool.openInEditor'), path: '/documents/__ID__/edit', icon: Edit3, show: true },
    { key: 'compress', label: t('tool.sendToCompress'), path: '/tools/compress?file_id=__ID__', icon: Minimize2, show: excludeTool !== 'compress' },
    { key: 'organize', label: t('tool.sendToOrganize'), path: '/tools/organize?mode=pages&file_id=__ID__', icon: Layers, show: excludeTool !== 'organize' },
    { key: 'security', label: t('tool.sendToSecurity'), path: '/tools/security?file_id=__ID__', icon: Shield, show: excludeTool !== 'security' },
    { key: 'sign', label: t('tool.sendToSign'), path: '/tools/forms-sign?file_id=__ID__', icon: FileCheck2, show: excludeTool !== 'sign' },
    { key: 'ocr', label: t('tool.sendToOcr'), path: '/tools/ocr?file_id=__ID__', icon: ScanText, show: excludeTool !== 'ocr' },
  ].filter(a => a.show);

  return (
    <div className="continue-workflow-bar">
      <div className="continue-workflow-label">
        <ArrowRight size={14} aria-hidden="true" />
        <span>{savingTarget ? t('tool.savingToSession') : t('tool.continueWith')}</span>
      </div>
      <div className="continue-workflow-actions">
        {actions.map(action => {
          const Icon = action.icon;
          const isBusy = savingTarget === action.key;
          return (
            <button
              key={action.key}
              type="button"
              className="continue-chip-btn"
              disabled={savingTarget !== null}
              onClick={() => void goToTarget(action.path, action.key)}
            >
              {isBusy ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : <Icon size={13} aria-hidden="true" />}
              <span>{action.label}</span>
            </button>
          );
        })}
      </div>
      {error && <p className="continue-workflow-error" role="alert">{error}</p>}
    </div>
  );
}
