import { ArrowRight, Clock, HardDrive, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { fileSize } from '../../services/format';
import type { SessionInfo } from '../../types/files';

export function PromoCard({ session }: { session?: SessionInfo }) {
  const maxFile = session ? fileSize(session.max_upload_bytes) : '25 MB';
  const retentionHours = session ? Math.round(session.retention_seconds / 3600) : 24;

  return (
    <aside className="approved-promo-card" aria-label="Session parameters">
      <div className="promo-header">
        <ShieldCheck size={18} className="promo-crown-icon" aria-hidden="true" />
        <h3 className="promo-title">Private Session</h3>
      </div>
      <dl className="session-facts-list">
        <div className="session-fact-row">
          <dt><HardDrive size={14} aria-hidden="true" /> Max file size</dt>
          <dd>{maxFile}</dd>
        </div>
        <div className="session-fact-row">
          <dt><Clock size={14} aria-hidden="true" /> Auto-cleanup</dt>
          <dd>{retentionHours}h ephemeral</dd>
        </div>
      </dl>
      <p className="promo-note">
        Merge, split, organize, and annotate run locally in your browser without uploading edits.
      </p>
      <Link to="/settings" className="approved-promo-btn">
        <span>Session Settings</span>
        <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </aside>
  );
}
