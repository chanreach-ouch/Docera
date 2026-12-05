import { FileQuestion, Home, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from '../../components/Brand';

export function NotFoundView() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--bg-app)',
      padding: '24px',
      boxSizing: 'border-box',
      textAlign: 'center',
    }}>
      <div style={{ marginBottom: 28 }}>
        <Brand />
      </div>

      <div style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-default)',
        borderRadius: 16,
        padding: '40px 32px',
        maxWidth: 520,
        width: '100%',
        boxShadow: 'var(--paper-shadow)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}>
        <div style={{
          width: 64,
          height: 64,
          borderRadius: 16,
          background: 'var(--brand-light)',
          color: 'var(--brand-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 20,
        }}>
          <FileQuestion size={32} />
        </div>

        <span style={{
          fontSize: 12,
          fontWeight: 700,
          color: 'var(--brand-primary)',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          marginBottom: 8,
        }}>
          Error 404 · Page Not Found
        </span>

        <h1 style={{
          fontSize: 22,
          fontWeight: 700,
          color: 'var(--text-primary)',
          margin: '0 0 10px 0',
        }}>
          Document or Page Not Found
        </h1>

        <p style={{
          fontSize: 14,
          color: 'var(--text-secondary)',
          lineHeight: 1.5,
          margin: '0 0 28px 0',
        }}>
          The page, document, or tool route you are looking for doesn't exist, may have expired from your local session, or has been relocated.
        </p>

        <div style={{
          display: 'flex',
          gap: 12,
          width: '100%',
          flexDirection: 'column',
        }}>
          <Link
            to="/"
            className="button primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '11px 20px',
              textDecoration: 'none',
              borderRadius: 8,
              fontWeight: 600,
            }}
          >
            <Home size={16} /> Return to Workspace
          </Link>

          <Link
            to="/#tools"
            className="button secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '10px 20px',
              textDecoration: 'none',
              borderRadius: 8,
              fontWeight: 500,
            }}
          >
            <Layers size={16} /> Explore All Tools
          </Link>
        </div>
      </div>
    </div>
  );
}
