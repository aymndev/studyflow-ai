import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, BookOpen, Calculator, ListChecks, Layers, Siren, NotebookPen, Timer, BarChart3, Settings, Shield,
  Search, Moon, Sun, LogOut, Plus, FileText, WifiOff, Menu, X, Languages,
} from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { LOCALES } from '../i18n.js';
import UploadDialog from './UploadDialog.jsx';
import { ITEM_LABEL } from './ui.jsx';

function GlobalSearch() {
  const { t } = useApp();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    const id = setTimeout(() => api.get(`/documents/search?q=${encodeURIComponent(q)}`).then(setRes).catch(() => {}), 220);
    return () => clearTimeout(id);
  }, [q]);
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); box.current?.querySelector('input')?.focus(); } };
    const onClick = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    window.addEventListener('keydown', onKey); window.addEventListener('mousedown', onClick);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick); };
  }, []);
  const go = (url) => { setOpen(false); setQ(''); nav(url); };
  return (
    <div className="search" ref={box}>
      <Search size={16} />
      <input className="input" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={t('search_placeholder')} aria-label={t('search_placeholder')} />
      {open && res && (
        <div className="search-results">
          {res.results.length === 0 && res.notes.length === 0 && <p className="subtle" style={{ padding: 10 }}>{t('no_data')}</p>}
          {res.results.map((r) => (
            <button key={`${r.document_id}-${r.page_no}`} className="list-item" onClick={() => go(`/documents/${r.document_id}?page=${r.page_no}`)}>
              <FileText size={16} className="subtle" />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="truncate" style={{ fontWeight: 600, fontSize: '.88rem' }}>{r.title} · p.{r.page_no}</div>
                <div className="subtle snippet" dir="auto" dangerouslySetInnerHTML={{ __html: r.snippet.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\uE000/g, '<mark>').replace(/\uE001/g, '</mark>') }} />
              </div>
            </button>
          ))}
          {res.notes.map((n) => (
            <button key={'n' + n.id} className="list-item" onClick={() => go(`/workspace?note=${n.id}`)}>
              <NotebookPen size={16} className="subtle" /><span className="grow truncate">{n.title || n.content.slice(0, 80)}</span><span className="badge">{t(ITEM_LABEL[n.kind] || n.kind)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { t, user, logout, theme, setTheme, locale, setLocale, online } = useApp();
  const loc = useLocation();
  const [upload, setUpload] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { data: mods } = useFetch('/modules', [loc.pathname === '/modules']);
  const { data: decks } = useFetch('/flashcards/decks', [loc.pathname]);
  const due = decks?.decks?.reduce((s, d) => s + (d.due || 0), 0) || 0;
  useEffect(() => setMoreOpen(false), [loc.pathname]);

  const dark = document.documentElement.dataset.theme === 'dark';
  const nav = [
    { section: t('learn') },
    { to: '/', icon: LayoutDashboard, label: t('dashboard'), end: true },
    { to: '/modules', icon: BookOpen, label: t('modules') },
    { to: '/solver', icon: Calculator, label: t('solver') },
    { section: t('practice') },
    { to: '/quizzes', icon: ListChecks, label: t('quizzes') },
    { to: '/flashcards', icon: Layers, label: t('flashcards'), count: due },
    { to: '/revision', icon: Siren, label: t('rattrapage') },
    { section: t('organize') },
    { to: '/workspace', icon: NotebookPen, label: t('workspace') },
    { to: '/timer', icon: Timer, label: t('timer') },
    { to: '/stats', icon: BarChart3, label: t('stats') },
    { to: '/settings', icon: Settings, label: t('settings') },
    ...(user?.role === 'admin' ? [{ to: '/admin', icon: Shield, label: t('admin') }] : []),
  ];

  return (
    <div className="app">
      <aside className="sidebar" aria-label={t('Navigation principale')}>
        <div className="brand"><img src="/icon.svg" alt="" /> StudyFlow <span className="grad-text">AI</span></div>
        <button className="btn primary" style={{ margin: '0 4px 8px', flexShrink: 0 }} onClick={() => setUpload(true)}><Plus size={16} /> {t('upload_documents')}</button>
        {nav.map((n, i) => n.section ? <div key={i} className="nav-section">{n.section}</div> : (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <n.icon size={18} />{n.label}{!!n.count && <span className="count">{n.count}</span>}
          </NavLink>
        ))}
        {!!mods?.modules?.length && <div className="nav-section">{t('modules')}</div>}
        {mods?.modules?.slice(0, 8).map((m) => (
          <NavLink key={m.id} to={`/modules/${m.id}`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="dot" style={{ background: m.color }} /><span className="truncate">{m.name}</span>
          </NavLink>
        ))}
        <div className="sidebar-foot">
          <div className="row" style={{ padding: '8px 10px' }}>
            <div className="icon-tile" style={{ width: 34, height: 34, borderRadius: 11, background: 'var(--grad)', fontWeight: 700 }}>{user?.name?.[0]?.toUpperCase()}</div>
            <div className="grow" style={{ minWidth: 0 }}><div className="truncate" style={{ fontWeight: 650, fontSize: '.88rem' }}>{user?.name}</div><div className="subtle truncate" style={{ fontSize: '.75rem' }}>{user?.plan?.toUpperCase()}{user?.role === 'admin' ? ' · admin' : ''}</div></div>
            <button className="btn ghost icon sm" onClick={logout} title={t('logout')}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <img src="/icon.svg" alt="" width="28" className="only-mobile" />
          <GlobalSearch />
          <div className="row" style={{ gap: 4, marginInlineStart: 'auto' }}>
            {!online && <span className="badge warn"><WifiOff size={13} /> {t('Hors ligne')}</span>}
            <select className="select hide-mobile" style={{ width: 'auto', height: 36 }} value={locale} onChange={(e) => setLocale(e.target.value)} aria-label={t('interface_language')}>
              {LOCALES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
            <button className="btn ghost icon" onClick={() => setTheme(dark ? 'light' : 'dark')} title={t('theme')} aria-label={t('theme')}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          </div>
        </header>
        {!online && <div className="notice warn" style={{ margin: '12px 24px 0' }}><WifiOff size={18} /><span>{t('Mode hors ligne : les cours et pages déjà ouverts restent disponibles. Les fonctions IA reviendront avec la connexion.')}</span></div>}
        <main className="content fade-in" key={loc.pathname}><Outlet /></main>
      </div>

      <nav className="bottom-nav" aria-label={t('Navigation principale')}>
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}><LayoutDashboard size={21} />{t('home')}</NavLink>
        <NavLink to="/modules" className={({ isActive }) => (isActive ? 'active' : '')}><BookOpen size={21} />{t('modules')}</NavLink>
        <button onClick={() => setUpload(true)} aria-label={t('upload')}><span className="fab" style={{ display: 'grid', placeItems: 'center' }}><Plus size={24} /></span></button>
        <NavLink to="/flashcards" className={({ isActive }) => (isActive ? 'active' : '')}><Layers size={21} />{t('flashcards')}</NavLink>
        <button onClick={() => setMoreOpen(true)} className={moreOpen ? 'active' : ''}><Menu size={21} />{t('more')}</button>
      </nav>

      {moreOpen && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setMoreOpen(false)}>
          <div className="modal">
            <div className="modal-head"><h2>{t('more')}</h2><button className="btn ghost icon sm" onClick={() => setMoreOpen(false)} aria-label={t('close')}><X size={18} /></button></div>
            <div className="grid g3" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              {nav.filter((n) => n.to && !['/', '/modules', '/flashcards'].includes(n.to)).map((n) => (
                <NavLink key={n.to} to={n.to} className="card pad-sm" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, fontSize: '.78rem', fontWeight: 600, textAlign: 'center' }}>
                  <n.icon size={22} color="var(--brand)" />{n.label}
                </NavLink>
              ))}
            </div>
            <hr className="sep" />
            <div className="row between">
              <div className="row"><Languages size={18} /><select className="select" style={{ width: 'auto' }} value={locale} onChange={(e) => setLocale(e.target.value)}>{LOCALES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></div>
              <button className="btn" onClick={logout}><LogOut size={16} /> {t('logout')}</button>
            </div>
          </div>
        </div>
      )}
      <UploadDialog open={upload} onClose={() => setUpload(false)} />
    </div>
  );
}
