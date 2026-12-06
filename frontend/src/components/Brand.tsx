import { Link } from 'react-router-dom';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={`brand ${compact ? 'brand-compact' : ''}`} aria-label="Docera home">
      <img
        src="/docera-icon.png"
        alt=""
        width={compact ? 26 : 28}
        height={compact ? 26 : 28}
        aria-hidden="true"
        className="brand-logo-icon"
      />
      <span className="brand-name">Docera</span>
    </Link>
  );
}
