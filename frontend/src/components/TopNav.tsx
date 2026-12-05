import React from 'react';
import { Menu, Search, Settings2 } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Brand } from './Brand';
import { ThemeToggle } from './ThemeToggle';

export function TopNav({ onOpenMobileNav }: { onOpenMobileNav?: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = React.useState('');

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const term = searchTerm.trim();
    if (!term) return;
    if (location.pathname !== '/') {
      navigate(`/?q=${encodeURIComponent(term)}#tools`);
      return;
    }
    const el = document.getElementById('search-tools') as HTMLInputElement | null;
    if (el) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, term);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
  }

  return (
    <header className="app-top-nav" aria-label="Main horizontal navigation">
      <div className="top-nav-left">
        {onOpenMobileNav && (
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        )}
        <div className="mobile-top-brand">
          <Brand compact />
        </div>
        <div className="top-nav-tabs">
          <NavLink to="/" end className={({ isActive }) => `top-nav-tab ${isActive ? 'active' : ''}`}>
            Workspace
          </NavLink>
          <Link to="/#tools" className="top-nav-tab">
            All Tools
          </Link>
          <Link to="/#recent" className="top-nav-tab">
            Recent
          </Link>
          <NavLink to="/templates" className={({ isActive }) => `top-nav-tab ${isActive ? 'active' : ''}`}>
            Templates
          </NavLink>
        </div>
      </div>

      <div className="top-nav-actions">
        <form className="top-nav-search" onSubmit={handleSearch} role="search">
          <Search size={16} className="search-icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search tools"
            placeholder="Search tools…"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </form>

        <Link
          to="/settings"
          className="top-nav-icon-btn"
          aria-label="Workspace settings and limits"
          title="Workspace settings and limits"
        >
          <Settings2 size={18} aria-hidden="true" />
        </Link>

        <ThemeToggle />
      </div>
    </header>
  );
}
