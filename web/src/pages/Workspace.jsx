import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { NotebookPen, Highlighter, Bookmark, Sparkles, Star, History, Search, Trash2, Pencil, Check, FileText } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Tabs, Empty, Loading, timeAgo, ITEM_LABEL } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';

const ACT = { lesson: 'Leçon', quiz: 'Quiz', exam: 'Examen', chat: 'Question IA', solve: 'Exercice résolu', document: 'Document lu', upload: 'Import', revision_plan: 'Plan de révision', flashcards_generated: 'Cartes générées', quiz_created: 'Quiz créé', exam_created: 'Examen créé' };

function NoteCard({ n, reload }) {
  const { t } = useApp();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState({ title: n.title || '', content: n.content });
  return (
    <Card className="pad-sm" id={`note-${n.id}`}>
      <div className="row between" style={{ marginBottom: 6 }}>
        <div className="row" style={{ gap: 6, minWidth: 0 }}>{n.color && <span className="mod-swatch" style={{ background: n.color }} />}<b className="truncate">{n.title || t(ITEM_LABEL[n.kind] || n.kind)}</b></div>
        <div className="row" style={{ gap: 2 }}>
          {n.document_id && <Link className="btn ghost sm" to={`/documents/${n.document_id}?page=${n.page_no || 1}`}><FileText size={13} /> p.{n.page_no}</Link>}
          <button className="btn ghost icon sm" onClick={async () => { if (edit) { await api.patch(`/study/notes/${n.id}`, v); reload(); } setEdit(!edit); }}>{edit ? <Check size={14} /> : <Pencil size={14} />}</button>
          <button className="btn ghost icon sm" onClick={async () => { if (confirm(t('Supprimer ?'))) { await api.del(`/study/notes/${n.id}`); reload(); } }}><Trash2 size={14} /></button>
        </div>
      </div>
      <div className="subtle" style={{ marginBottom: 6 }}>{[n.module_name, n.document_title].filter(Boolean).join(' · ')}</div>
      {edit ? <><input className="input" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} style={{ marginBottom: 6 }} /><textarea className="textarea" rows={8} value={v.content} onChange={(e) => setV({ ...v, content: e.target.value })} /></>
        : n.content ? <details open={n.content.length < 500}><summary className="subtle">{n.content.length >= 500 ? t('Afficher') : ''}</summary><Markdown text={n.kind === 'highlight' ? `> ${n.content}` : n.content} /></details> : <span className="subtle">{t('Signet')}</span>}
    </Card>
  );
}

export default function Workspace() {
  const { t, locale } = useApp();
  const [params] = useSearchParams();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const url = tab === 'history' ? null : `/study/notes?${tab !== 'all' ? `kind=${tab}&` : ''}${q ? `q=${encodeURIComponent(q)}` : ''}`;
  const notes = useFetch(url);
  const hist = useFetch(tab === 'history' ? '/study/history' : null);
  useEffect(() => { const id = params.get('note'); if (id && notes.data) document.getElementById(`note-${id}`)?.scrollIntoView({ behavior: 'smooth' }); }, [params, notes.data]);
  return (
    <div>
      <div className="page-head"><div><h1>{t('workspace')}</h1><p>{t('Notes, surlignages, signets, explications enregistrées, exercices favoris et historique.')}</p></div>
        <div className="search" style={{ maxWidth: 320 }}><Search size={16} /><input className="input" placeholder={t('Rechercher…')} value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'all', label: t('all') }, { value: 'note', label: t('notes'), icon: NotebookPen }, { value: 'highlight', label: t('highlights'), icon: Highlighter },
        { value: 'bookmark', label: t('bookmarks'), icon: Bookmark }, { value: 'explanation', label: t('saved'), icon: Sparkles }, { value: 'favorite_exercise', label: t('favorites'), icon: Star }, { value: 'history', label: t('history'), icon: History },
      ]} />
      <div style={{ marginTop: 16 }}>
        {tab === 'history' ? (!hist.data ? <Loading /> : (
          <Card className="pad-sm"><div className="list">
            {hist.data.activity.length === 0 && <Empty title={t('no_data')} />}
            {hist.data.activity.map((a) => (
              <div key={a.id} className="list-item">
                {a.color && <span className="mod-swatch" style={{ background: a.color }} />}
                <span className="badge">{t(ACT[a.kind] || a.kind)}</span>
                <span className="grow truncate">{a.kind === 'lesson' ? <Link to={`/lessons/${a.ref}`}>{a.label}</Link> : a.kind === 'document' ? <Link to={`/documents/${a.ref}`}>{a.label}</Link> : a.label}</span>
                <span className="subtle">{timeAgo(a.created_at, locale)}</span>
              </div>
            ))}
          </div></Card>
        )) : !notes.data ? <Loading /> : notes.data.notes.length === 0 ? <Card><Empty icon={NotebookPen} title={t('no_data')}>{t('Enregistre des explications, surligne des passages dans tes PDF, ajoute des signets et des notes.')}</Empty></Card> : (
          <div className="grid g2">{notes.data.notes.map((n) => <NoteCard key={n.id} n={n} reload={notes.reload} />)}</div>
        )}
      </div>
    </div>
  );
}
