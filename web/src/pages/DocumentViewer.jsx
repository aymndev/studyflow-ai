import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Image as ImageIcon, AlignLeft, Bookmark, Highlighter, Sparkles, MessageSquare, NotebookPen, Download, ZoomIn, ZoomOut, Calculator, BookOpen, ScanLine } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Loading, ErrorState, Seg, Tabs, KIND_LABEL, ITEM_LABEL, STATUS_LABEL } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';
import ChatPanel from '../components/ChatPanel.jsx';

export default function DocumentViewer() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { t, toast, aiEnabled } = useApp();
  const { data, error, loading, reload } = useFetch(`/documents/${id}`);
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [mode, setMode] = useState('image');
  const [zoom, setZoom] = useState(1);
  const [side, setSide] = useState('outline');
  const wide = useMedia('(min-width: 1500px)');
  const [pageText, setPageText] = useState(null);
  const [selection, setSelection] = useState('');
  const [chatKey, setChatKey] = useState(0);
  const [ask, setAsk] = useState(null);
  const notes = useFetch(`/study/notes?document_id=${id}`);
  const textRef = useRef(null);

  const doc = data?.document;
  useEffect(() => {
    if (!doc) return;
    api.get(`/documents/${id}/pages?from=${page}&to=${page}`).then((r) => setPageText(r.pages[0] || null)).catch(() => setPageText(null));
  }, [id, page, doc]);
  useEffect(() => {
    if (doc && !['ready', 'error'].includes(doc.status)) { const iv = setInterval(reload, 2500); return () => clearInterval(iv); }
  }, [doc, reload]);
  useEffect(() => {
    const onKey = (e) => { if (e.target.closest('input,textarea,select')) return; if (e.key === 'ArrowRight') go(page + 1); if (e.key === 'ArrowLeft') go(page - 1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const go = (p) => { if (p >= 1 && p <= (doc.pages || 1)) setParams({ page: String(p) }); };
  const pageItems = data.items.filter((i) => i.page_no === page);
  const pageNotes = (notes.data?.notes || []).filter((n) => n.page_no === page);
  const isImageDoc = doc.filename && /\.(png|jpe?g|webp)$/i.test(doc.filename);
  const currentLesson = data.chapters.flatMap((c) => c.lessons).find((l) => l.page_start <= page && page <= (l.page_end || l.page_start));

  const addNote = async (kind, content = '', title = null) => {
    await api.post('/study/notes', { kind, document_id: doc.id, page_no: page, content, title: title || `${doc.title} — p.${page}` });
    notes.reload();
    toast(t(kind === 'bookmark' ? 'Page ajoutée aux signets' : kind === 'highlight' ? 'Passage surligné' : 'Note enregistrée'), 'success');
  };
  const askAbout = (q) => { setSide('chat'); setAsk(q); setChatKey((k) => k + 1); };

  // Its own column on wide screens, a tab of the side panel elsewhere: the page keeps most of the width.
  const outline = (
    <>
      <div className="subtle" style={{ fontWeight: 650, marginBottom: 6 }}>{t('outline')}</div>
      {data.chapters.map((c) => (
        <div key={c.id}>
          <button className={`ch ${c.page_start <= page && page <= c.page_end ? 'active' : ''}`} onClick={() => go(c.page_start || 1)}>{c.title}</button>
          {c.lessons.map((l) => <button key={l.id} className={l === currentLesson ? 'active' : ''} onClick={() => go(l.page_start || 1)}>{l.title} <span className="subtle">p.{l.page_start}</span></button>)}
        </div>
      ))}
      {!!data.items.length && <>
        <div className="subtle" style={{ fontWeight: 650, margin: '14px 0 6px' }}>{t('knowledge')}</div>
        {data.items.slice(0, 60).map((it) => <button key={it.id} onClick={() => go(it.page_no)}><span className="badge" style={{ height: 18, fontSize: '.65rem' }}>{t(ITEM_LABEL[it.kind] || it.kind)}</span> {it.title}</button>)}
      </>}
    </>
  );
  const panel = wide && side === 'outline' ? 'chat' : side;

  return (
    <div>
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div className="subtle"><Link to={`/modules/${doc.module_id}?tab=documents`}>← {t('documents')}</Link> · {t(KIND_LABEL[doc.kind])}</div>
          <h2 className="truncate">{doc.title}</h2>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {doc.status !== 'ready' && <span className="badge warn">{t(STATUS_LABEL[doc.status] || doc.status)} {doc.progress}%</span>}
          <a className="btn sm" href={`/api/documents/${doc.id}/file`} target="_blank" rel="noreferrer"><Download size={14} /> PDF</a>
        </div>
      </div>
      <div className="viewer">
        <div className="card pad-sm viewer-pane outline-pane outline">
          {outline}
        </div>

        <div className="viewer-pane">
          <div className="card pad-sm row between wrap" style={{ marginBottom: 10, position: 'sticky', top: 0, zIndex: 5 }}>
            <div className="row" style={{ gap: 4 }}>
              <button className="btn icon sm" onClick={() => go(page - 1)} disabled={page <= 1} aria-label={t('previous')}><ChevronLeft size={16} /></button>
              <input className="input" style={{ width: 64, height: 32, textAlign: 'center' }} value={page} onChange={(e) => go(Number(e.target.value))} aria-label={t('page')} />
              <span className="subtle">/ {doc.pages}</span>
              <button className="btn icon sm" onClick={() => go(page + 1)} disabled={page >= doc.pages} aria-label={t('next')}><ChevronRight size={16} /></button>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <Seg value={mode} onChange={setMode} options={[{ value: 'image', label: <><ImageIcon size={14} /> {t('original')}</> }, { value: 'text', label: <><AlignLeft size={14} /> {t('text')}</> }]} />
              {mode === 'image' && <><button className="btn ghost icon sm" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))} aria-label={t('Zoom arrière')}><ZoomOut size={15} /></button><button className="btn ghost icon sm" onClick={() => setZoom((z) => Math.min(2.4, z + 0.2))} aria-label={t('Zoom avant')}><ZoomIn size={15} /></button></>}
              <button className="btn ghost icon sm" title={t('Signet')} onClick={() => addNote('bookmark')}><Bookmark size={15} /></button>
            </div>
          </div>
          <div className="row wrap" style={{ gap: 6, marginBottom: 10 }}>
            <button className="btn sm primary" disabled={!aiEnabled} onClick={() => askAbout(t('Explique-moi la page {n} de ce document, étape par étape.', { n: page }))}><Sparkles size={14} /> {t('Expliquer cette page')}</button>
            {currentLesson && <button className="btn sm" onClick={() => nav(`/lessons/${currentLesson.id}`)}><BookOpen size={14} /> {t('Leçon interactive')}</button>}
            {(doc.kind === 'td' || doc.kind === 'tp' || doc.kind === 'exam') && <button className="btn sm" onClick={() => nav(`/solver?document=${doc.id}&page=${page}`)}><Calculator size={14} /> {t('Résoudre l’exercice de cette page')}</button>}
          </div>
          {pageText?.source === 'none' && <div className="notice warn" style={{ marginBottom: 10 }}><ScanLine size={18} /><span>{t(aiEnabled ? 'Page scannée sans texte lisible. Relance le traitement pour lancer l’OCR.' : 'Page scannée sans texte lisible. L’OCR nécessite l’IA (ANTHROPIC_API_KEY).')}</span></div>}
          {mode === 'image' ? (
            <div style={{ overflow: 'auto' }}>
              <img className="page-img" style={{ width: `${zoom * 100}%`, maxWidth: 'none' }} src={isImageDoc ? `/api/documents/${doc.id}/page/1.png` : `/api/documents/${doc.id}/page/${page}.png${zoom > 1.3 ? '?hd=1' : ''}`} alt={`${doc.title} page ${page}`} onLoad={(e) => e.currentTarget.classList.add('loaded')} key={page} />
            </div>
          ) : (
            <div className="card" onMouseUp={() => setSelection(window.getSelection()?.toString().trim() || '')} onTouchEnd={() => setTimeout(() => setSelection(window.getSelection()?.toString().trim() || ''), 50)}>
              {selection && (
                <div className="row wrap" style={{ gap: 6, marginBottom: 10, position: 'sticky', top: 60 }}>
                  <button className="btn sm" onClick={() => { addNote('highlight', selection); setSelection(''); }}><Highlighter size={14} /> {t('Surligner')}</button>
                  <button className="btn sm primary" disabled={!aiEnabled} onClick={() => askAbout(t('Explique ce passage de la page {n} : « {x} »', { n: page, x: selection.slice(0, 800) }))}><Sparkles size={14} /> {t('Expliquer')}</button>
                </div>
              )}
              <div className="page-text" ref={textRef} dir="auto">{pageText?.text || <span className="subtle">{t('(pas de texte sur cette page)')}</span>}</div>
            </div>
          )}
          {!!pageItems.length && (
            <div className="card pad-sm" style={{ marginTop: 12 }}>
              <b>{t('Sur cette page')}</b>
              <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>{pageItems.map((it) => <span key={it.id} className="badge brand">{t(ITEM_LABEL[it.kind] || it.kind)} · {it.title}</span>)}</div>
            </div>
          )}
        </div>

        <div className="viewer-pane side-pane col" style={{ gap: 10, display: 'flex' }}>
          <Tabs value={panel} onChange={setSide} tabs={[!wide && { value: 'outline', label: t('outline'), icon: BookOpen }, { value: 'chat', label: t('chat'), icon: MessageSquare }, { value: 'notes', label: t('notes'), icon: NotebookPen, count: pageNotes.length }].filter(Boolean)} />
          {panel === 'outline' ? <div className="card pad-sm outline" style={{ flex: 1, overflow: 'auto' }}>{outline}</div> : panel === 'chat' ? (
            <div style={{ flex: 1, minHeight: 420 }}>
              <ChatPanel key={chatKey} moduleId={doc.module_id} documentId={doc.id} pageNo={page} initialQuestion={ask || undefined} compact title={`p.${page}`} onOpenSource={(s) => (s.document_id === doc.id ? go(s.page_no) : nav(`/documents/${s.document_id}?page=${s.page_no}`))} />
            </div>
          ) : (
            <PageNotes notes={pageNotes} onAdd={(c) => addNote('note', c)} reload={notes.reload} />
          )}
        </div>
      </div>
    </div>
  );
}

function useMedia(query) {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => { const m = matchMedia(query), f = () => setOn(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [query]);
  return on;
}

function PageNotes({ notes, onAdd, reload }) {
  const { t } = useApp();
  const [text, setText] = useState('');
  return (
    <div className="card pad-sm" style={{ flex: 1, overflow: 'auto' }}>
      <textarea className="textarea" rows={4} placeholder={t('Note pour cette page (Markdown, $LaTeX$)…')} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn primary sm" style={{ marginTop: 6 }} disabled={!text.trim()} onClick={() => { onAdd(text); setText(''); }}>{t('Ajouter')}</button>
      <div className="col" style={{ marginTop: 12 }}>
        {notes.map((n) => (
          <div key={n.id} className="term">
            <div className="row between"><span className="badge">{t(ITEM_LABEL[n.kind] || n.kind)}</span><button className="btn ghost sm" onClick={async () => { await api.del(`/study/notes/${n.id}`); reload(); }}>×</button></div>
            {n.content ? <Markdown text={n.kind === 'highlight' ? `> ${n.content}` : n.content} /> : <span className="subtle">{t('Signet')}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
