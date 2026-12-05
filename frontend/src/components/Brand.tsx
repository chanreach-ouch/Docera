import { Link } from 'react-router-dom';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={`brand ${compact ? 'brand-compact' : ''}`} aria-label="Docera home">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="brand-logo-icon">
        <rect width="28" height="28" rx="6" fill="var(--primary, #294FD0)" />
        <path
          d="M9 7.5H16.5L19.5 10.5V20.5H9V7.5Z"
          stroke="#FFFFFF"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M16 7.5V11H19.5"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M11.5 14H16.5M11.5 17H15"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="brand-name">Docera</span>
    </Link>
  );
}
