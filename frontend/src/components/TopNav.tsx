import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, Globe, LoaderCircle, Menu, Search } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext';
import { api, uploadPdf } from '../services/api';
import { Brand } from './Brand';
import { ThemeToggle } from './ThemeToggle';

export function TopNav({ onOpenMobileNav }: { onOpenMobileNav?: () => void }) {
  const { locale, setLocale, t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [openingFile, setOpeningFile] = useState(false);
  const openInputRef = useRef<HTMLInputElement>(null);
  const filesQuery = useQuery({ queryKey: ['files'], queryFn: api.files });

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

  async function handleQuickOpen(file: File | undefined) {
    if (!file || openingFile) return;
    setOpeningFile(true);
    try {
      const doc = await uploadPdf(file, () => undefined, new AbortController().signal);
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      navigate(`/documents/${doc.id}/edit`);
    } catch {
      navigate('/#browse');
    } finally {
      setOpeningFile(false);
    }
  }

  const latestDoc = filesQuery.data?.files?.[0];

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
            <Menu size={18} aria-hidden="true" />
          </button>
        )}
        <div className="mobile-top-brand">
          <Brand compact />
        </div>
        <nav className="top-nav-tabs" aria-label="Primary links">
          <NavLink to="/" end className={({ isActive }) => `top-nav-tab ${isActive ? 'active' : ''}`}>
            {t('nav.workspace')}
          </NavLink>
          <button
            type="button"
            className="top-nav-tab top-nav-tab-btn"
            onClick={() => {
              if (latestDoc) navigate(`/documents/${latestDoc.id}/edit`);
              else openInputRef.current?.click();
            }}
          >
            {t('nav.editor')}
          </button>
          <Link to="/#recent" className="top-nav-tab">
            {t('nav.recent')}
          </Link>
          <NavLink to="/templates" className={({ isActive }) => `top-nav-tab ${isActive ? 'active' : ''}`}>
            {t('nav.templates')}
          </NavLink>
        </nav>
      </div>

      <div className="top-nav-actions">
        <form className="top-nav-search" onSubmit={handleSearch} role="search">
          <Search size={15} className="search-icon" aria-hidden="true" />
          <input
            type="search"
            aria-label={t('nav.searchTools')}
            placeholder={t('nav.searchTools')}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </form>

        <button
          type="button"
          className="lang-toggle-btn"
          onClick={() => setLocale(locale === 'en' ? 'km' : 'en')}
          aria-label={`${t('nav.language')}: ${locale === 'en' ? 'English' : 'ភាសាខ្មែរ'}`}
          title={locale === 'en' ? 'Switch to Khmer (ភាសាខ្មែរ)' : 'Switch to English'}
        >
          <Globe size={14} aria-hidden="true" />
          <span>{locale === 'en' ? 'EN' : 'ខ្មែរ'}</span>
        </button>

        <ThemeToggle />

        <button
          type="button"
          className="top-open-file-btn"
          disabled={openingFile}
          onClick={() => openInputRef.current?.click()}
        >
          {openingFile ? (
            <LoaderCircle size={15} className="spin" aria-hidden="true" />
          ) : (
            <FolderOpen size={15} aria-hidden="true" />
          )}
          <span className="open-file-label">{t('nav.openFile')}</span>
        </button>
        <input
          ref={openInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="visually-hidden"
          aria-label={t('nav.openFile')}
          onChange={e => {
            void handleQuickOpen(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
    </header>
  );
}
