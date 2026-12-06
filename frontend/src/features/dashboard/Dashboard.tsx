import { Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';
import type { SessionInfo } from '../../types/files';
import { RecentDocuments } from './RecentDocuments';
import { ToolIcon } from './ToolIcon';
import { matchingGroups } from './tools';
import { UploadArea } from './UploadArea';

export function Dashboard({ session }: { session: SessionInfo }) {
  const { locale, t } = useI18n();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [activeCategory, setActiveCategory] = useState<string>('all');

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setSearch(q);
  }, [searchParams]);

  const allGroups = matchingGroups(search);
  const totalTools = allGroups.reduce((acc, g) => acc + g.tools.length, 0);

  const filteredGroups = activeCategory === 'all'
    ? allGroups
    : allGroups.filter(g => g.id === activeCategory);

  return (
    <div className="approved-dashboard">
      {/* Compact Workbench Strip + Immediate Upload */}
      <section className="workbench-header-strip" aria-label="Workspace and upload">
        <div className="workbench-intro">
          <h1 className="hero-main-title">
            {t('home.title')}
            <span className="visually-hidden"> Good work starts here.</span>
          </h1>
          <p className="hero-subtitle">{t('home.subtitle')}</p>
        </div>

        <div className="workbench-upload-col" id="browse">
          <UploadArea session={session} />
        </div>
      </section>

      {/* Recent Documents directly below Upload so uploaded files are immediately accessible */}
      {!search && (
        <section id="recent" className="dashboard-recent-wrap" aria-label="Recent documents">
          <RecentDocuments />
        </section>
      )}

      {/* Immediate Searchable & Categorized Tool Directory */}
      <section id="tools" className="tools-directory-section" aria-labelledby="tools-heading">
        <div className="directory-header">
          <div>
            <h2 id="tools-heading" className="directory-title">{t('home.allTools')}</h2>
            <p className="directory-desc">
              {totalTools} tools · {t('home.footerPrivacy')}
            </p>
          </div>
          <div className="directory-search-wrap">
            <label className="directory-search-label">
              <Search size={15} aria-hidden="true" />
              <input
                id="search-tools"
                type="search"
                placeholder={t('nav.searchTools')}
                aria-label="Search tools"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </label>
          </div>
        </div>

        {/* Category Pills */}
        <div className="category-pill-bar" role="tablist" aria-label="Tool Categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'all'}
            className={`category-pill ${activeCategory === 'all' ? 'active' : ''}`}
            onClick={() => setActiveCategory('all')}
          >
            {t('cat.all')} ({totalTools})
          </button>
          {allGroups.map(group => (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === group.id}
              className={`category-pill ${activeCategory === group.id ? 'active' : ''}`}
              onClick={() => setActiveCategory(group.id)}
            >
              {locale === 'km' ? group.nameKm : group.name} ({group.tools.length})
            </button>
          ))}
        </div>

        {filteredGroups.length === 0 ? (
          <div className="empty-tools-state">
            <p>No tools matched “{search}”.</p>
            <button type="button" className="button quiet" onClick={() => setSearch('')}>
              Clear search filter
            </button>
          </div>
        ) : (
          <ul className="tool-directory-grid">
            {filteredGroups.flatMap(group =>
              group.tools.map(tool => (
                <li key={`${group.id}-${tool.id}`} className="tool-directory-item">
                  <Link
                    to={tool.to}
                    className="tool-tile-card"
                    title={locale === 'km' ? tool.descriptionKm : tool.description}
                  >
                    <div className="tool-tile-top">
                      <div className="deck-tool-icon-col">
                        <ToolIcon name={tool.icon} />
                      </div>
                      <span className="tool-status-badge" aria-label="Ready">{tool.execution === 'Local' ? 'Local' : 'Ready'}</span>
                    </div>
                    <h3 className="tool-tile-title">
                      {locale === 'km' ? tool.labelKm : tool.label}
                    </h3>
                    <p className="tool-tile-desc">
                      {locale === 'km' ? tool.descriptionKm : tool.description}
                    </p>
                  </Link>
                </li>
              )),
            )}
          </ul>
        )}
      </section>
    </div>
  );
}
