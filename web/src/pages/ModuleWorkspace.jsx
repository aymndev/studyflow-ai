import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BookOpen, FileText, Sparkles, MessageSquare, ListChecks, Layers, NotebookPen, Video, Upload, RefreshCw, Trash2, CheckCircle2, Circle, Pencil,
  Sigma, Lightbulb, Dumbbell, Quote, Calculator, Star, GraduationCap, Plus, AlertTriangle, Settings2,
} from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { serverMessage } from '../i18n-text.js';
import { Card, Tabs, Progress, Ring, Empty, Loading, ErrorState, Modal, AiOffNotice, KIND_LABEL, ITEM_LABEL, STATUS_LABEL as STATUS, fmtDate } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import UploadDialog from '../components/UploadDialog.jsx';
import { ModuleForm } from './Modules.jsx';

function Outline({ data }) {
  const { t } = useApp();
  const nav = useNavigate();
  if (!data.chapters.length) return <Empty icon={BookOpen} title={t('Pas encore de chapitres')}>{t('Importe un PDF de cours : chapitres et leçons sont détectés automatiquement.')}</Empty>;
  const byDoc = data.documents.reduce((a, d) => ({ ...a, [d.id]: d }), {});
  return (
    <div className="col" style={{ gap: 12 }}>
      {data.chapters.map((c) => {
        const done = c.lessons.filter((l) => l.studied).length;
        return (
          <div key={c.id} className="card pad-sm">
            <div className="row between wrap" style={{ marginBottom: 8 }}>
              <div style={{ minWidth: 0 }}>
                <h3 className="truncate">{c.title}</h3>
                <div className="subtle">{byDoc[c.document_id]?.title}{c.page_start ? ` · p. ${c.page_start}–${c.page_end}` : ''} · {t('{d}/{n} leçons', { d: done, n: c.lessons.length })}</div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {c.document_id && <Link className="btn sm" to={`/documents/${c.document_id}?page=${c.page_start || 1}`}><FileText size={14} /> PDF</Link>}
                {c.lessons[0] && <button className="btn sm primary" onClick={() => nav(`/lessons/${(c.lessons.find((l) => !l.studied) || c.lessons[0]).id}`)}><Sparkles size={14} /> {done ? t('continue_learning') : t('start')}</button>}
              </div>
            </div>
            {c.summary && <p className="muted" style={{ fontSize: '.9rem' }}>{c.summary}</p>}
            <Progress value={(done / Math.max(1, c.lessons.length)) * 100} height={5} />
            <div className="list" style={{ marginTop: 8 }}>
              {c.lessons.map((l) => (
                <Link key={l.id} to={`/lessons/${l.id}`} className="list-item" style={{ padding: '8px 6px' }}>
                  {l.studied ? <CheckCircle2 size={17} color="var(--good)" /> : <Circle size={17} className="subtle" />}
                  <span className="grow truncate" dir="auto">{l.title}</span>
                  {l.page_start && <span className="subtle">p.{l.page_start}{l.page_end > l.page_start ? `–${l.page_end}` : ''}</span>}
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Documents({ data, reload, moduleId }) {
  const { t, toast, locale, aiEnabled } = useApp();
  const nav = useNavigate();
  const [upload, setUpload] = useState(false);
  const processing = data.documents.some((d) => !['ready', 'error'].includes(d.status));
  useEffect(() => { if (!processing) return; const id = setInterval(reload, 2500); return () => clearInterval(id); }, [processing, reload]);
  const importExam = async (d) => {
    try { const r = await api.post('/quizzes/official', { document_id: d.id }); toast(t('{n} questions importées comme examen officiel', { n: r.questions }), 'success'); nav(`/quizzes?module=${moduleId}`); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div>
      <div className="row between" style={{ marginBottom: 12 }}>
        <span className="muted">{t('{n} document(s)', { n: data.documents.length })}</span>
        <button className="btn primary" onClick={() => setUpload(true)}><Upload size={16} /> {t('Importer')}</button>
      </div>
      {data.documents.length === 0 ? <Card><Empty icon={FileText} title={t('Aucun document')} action={<button className="btn primary" onClick={() => setUpload(true)}><Upload size={16} /> {t('Importer des PDF')}</button>}>{t('Cours, notes, séries d’exercices, examens passés, scans…')}</Empty></Card> : (
        <div className="card flush"><div className="table-wrap"><table className="table">
          <thead><tr><th>{t('Document')}</th><th className="hide-mobile">{t('Type')}</th><th className="hide-mobile">{t('Pages')}</th><th>{t('Statut')}</th><th /></tr></thead>
          <tbody>{data.documents.map((d) => (
            <tr key={d.id}>
              <td><Link to={`/documents/${d.id}`} style={{ fontWeight: 600 }}>{d.title}</Link>
                <div className="subtle">{[d.structured_by === 'ai' ? t('Structuré par IA (pages vérifiées)') : d.structured_by === 'rules' ? t('Structure automatique (sans IA)') : '', d.pending_ocr_pages ? `${t('{n} page(s) scannée(s) sans texte', { n: d.pending_ocr_pages })}${aiEnabled ? '' : ` (${t('OCR IA requis')})`}` : '', d.ocr_pages ? t('{n} page(s) OCR', { n: d.ocr_pages }) : ''].filter(Boolean).join(' · ')}</div>
                {d.error && <div className="subtle" style={{ color: 'var(--bad)' }}>{serverMessage(d.error, locale)}</div>}</td>
              <td className="hide-mobile"><span className="badge">{t(KIND_LABEL[d.kind])}</span></td>
              <td className="hide-mobile">{d.pages}</td>
              <td>{d.status === 'ready' ? <span className="badge good">{t(STATUS.ready)}</span> : d.status === 'error' ? <span className="badge bad">{t(STATUS.error)}</span> : <div style={{ minWidth: 110 }}><span className="subtle">{t(STATUS[d.status])} {d.progress}%</span><Progress value={d.progress} height={5} /></div>}</td>
              <td><div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
                {d.kind === 'exam' && d.status === 'ready' && <button className="btn sm" onClick={() => importExam(d)} title={t('Créer un examen blanc officiel')}><GraduationCap size={14} /></button>}
                <button className="btn ghost icon sm" title={t('Retraiter')} onClick={async () => { await api.post(`/documents/${d.id}/reprocess`, {}); reload(); }}><RefreshCw size={14} /></button>
                <button className="btn ghost icon sm danger" title={t('Supprimer')} onClick={async () => { if (confirm(t('Supprimer « {x} » ? Ses chapitres et cartes associées seront retirés.', { x: d.title }))) { await api.del(`/documents/${d.id}`); reload(); } }}><Trash2 size={14} /></button>
              </div></td>
            </tr>
          ))}</tbody>
        </table></div></div>
      )}
      <UploadDialog open={upload} onClose={() => setUpload(false)} moduleId={String(moduleId)} onUploaded={reload} />
    </div>
  );
}

const KICON = { definition: Quote, formula: Sigma, concept: Lightbulb, example: BookOpen, exercise: Dumbbell };
function Knowledge({ moduleId, counts }) {
  const { t, toast } = useApp();
  const nav = useNavigate();
  const [kind, setKind] = useState('definition');
  const { data, loading } = useFetch(`/modules/${moduleId}/knowledge?kind=${kind}`);
  const tabs = ['definition', 'formula', 'concept', 'example', 'exercise'].map((k) => ({ value: k, label: t(k === 'definition' ? 'definitions' : k + 's'), count: counts[k] || 0 }));
  const fav = async (it) => { await api.post('/study/notes', { kind: 'favorite_exercise', module_id: moduleId, document_id: it.document_id, page_no: it.page_no, title: it.title, content: it.content }); toast(t('Ajouté aux favoris'), 'success'); };
  return (
    <div>
      <Tabs tabs={tabs} value={kind} onChange={setKind} />
      <div style={{ marginTop: 16 }}>
        {loading ? <Loading /> : data.items.length === 0 ? <Empty title={t('no_data')}>{t('Les éléments sont extraits automatiquement de tes documents (plus complets avec l’analyse IA).')}</Empty> : (
          <div className="grid g2">
            {data.items.map((it) => {
              const Icon = KICON[it.kind];
              return (
                <div key={it.id} className="card pad-sm">
                  <div className="row" style={{ marginBottom: 8, alignItems: 'flex-start' }}>
                    <div className="icon-tile soft" style={{ width: 32, height: 32 }}><Icon size={16} /></div>
                    <div className="grow" style={{ minWidth: 0 }}><b>{it.title}</b><div className="subtle truncate">{it.document_title} · p.{it.page_no}</div></div>
                  </div>
                  {it.kind === 'formula' ? <Markdown text={`$$${it.content}$$${it.extra?.variables?.length ? '\n\n' + it.extra.variables.map((v) => `- $${v.symbol}$ : ${v.meaning}`).join('\n') : ''}${it.extra?.explanation ? '\n\n' + it.extra.explanation : ''}`} />
                    : <Markdown text={it.content.length > 700 ? it.content.slice(0, 700) + '…' : it.content} />}
                  <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
                    <Link className="btn sm" to={`/documents/${it.document_id}?page=${it.page_no}`}><FileText size={14} /> p.{it.page_no}</Link>
                    {it.kind === 'exercise' && <><button className="btn sm primary" onClick={() => nav(`/solver?item=${it.id}`)}><Calculator size={14} /> {t('Résoudre')}</button><button className="btn ghost icon sm" title={t('Favori')} onClick={() => fav(it)}><Star size={14} /></button></>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function ModuleQuizzes({ moduleId }) {
  const { t } = useApp();
  const { data } = useFetch(`/quizzes?module_id=${moduleId}`);
  return (
    <div>
      <div className="row" style={{ marginBottom: 12, justifyContent: 'flex-end' }}>
        <Link className="btn" to={`/quizzes?new=quiz&module=${moduleId}`}><ListChecks size={16} /> {t('generate_quiz')}</Link>
        <Link className="btn primary" to={`/quizzes?new=exam&module=${moduleId}`}><GraduationCap size={16} /> {t('exam_simulation')}</Link>
      </div>
      {!data ? <Loading /> : data.quizzes.length === 0 ? <Card><Empty icon={ListChecks} title={t('no_data')} /></Card> : (
        <div className="list card pad-sm">{data.quizzes.map((q) => (
          <Link key={q.id} to={`/quizzes/${q.id}/take`} className="list-item">
            {q.kind === 'exam' ? <GraduationCap size={18} /> : <ListChecks size={18} />}
            <div className="grow"><b>{q.title}</b><div className="subtle">{t('{n} questions', { n: q.question_count })}{q.duration_min ? ` · ${t('{n} min', { n: q.duration_min })}` : ''}</div></div>
            <span className={`badge ${q.origin === 'official' ? 'good' : 'brand'}`}>{q.origin === 'official' ? t('official') : t('ai_generated')}</span>
            {q.best != null && <span className="badge">{Math.round(q.best)}%</span>}
          </Link>
        ))}</div>
      )}
    </div>
  );
}

function ModuleCards({ data, moduleId }) {
  const { t, toast, aiEnabled } = useApp();
  const [busy, setBusy] = useState(null);
  const gen = async (c) => {
    setBusy(c.id);
    try { const r = await api.post('/flashcards/generate', { chapter_id: c.id, count: 15 }); toast(t('{n} nouvelles cartes', { n: r.created }), 'success'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  return (
    <div className="grid g2">
      <Card title={t('Réviser')} icon={Layers}>
        <p className="muted">{t('{n} cartes · {d} à réviser maintenant. Créées automatiquement à partir des définitions et formules vérifiées de tes cours.', { n: data.stats.flashcards, d: data.stats.flashcards_due })}</p>
        <Link className="btn primary" to={`/flashcards?module=${moduleId}`}><Layers size={16} /> {t('Lancer la révision')}</Link>
      </Card>
      <Card title={t('Générer depuis un chapitre (IA)')} icon={Sparkles}>
        {!aiEnabled && <p className="subtle">{t('Nécessite l’IA.')}</p>}
        <div className="list">{data.chapters.filter((c) => c.document_id).map((c) => (
          <div key={c.id} className="list-item"><span className="grow truncate">{c.title}</span><button className="btn sm" disabled={!aiEnabled || busy === c.id} onClick={() => gen(c)}>{busy === c.id ? <span className="spinner" /> : <Plus size={14} />} {t('Cartes')}</button></div>
        ))}</div>
      </Card>
    </div>
  );
}

function Notes({ moduleId }) {
  const { t, toast } = useApp();
  const { data, reload } = useFetch(`/study/notes?module_id=${moduleId}`);
  const [draft, setDraft] = useState({ title: '', content: '' });
  const add = async () => { if (!draft.content.trim() && !draft.title.trim()) return; await api.post('/study/notes', { ...draft, module_id: moduleId, kind: 'note' }); setDraft({ title: '', content: '' }); reload(); toast(t('Note enregistrée'), 'success'); };
  return (
    <div className="grid g2">
      <Card title={t('Nouvelle note')} icon={Pencil}>
        <input className="input" placeholder={t('Titre')} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} style={{ marginBottom: 8 }} />
        <textarea className="textarea" rows={7} placeholder={t('Markdown et LaTeX ($x^2$) acceptés')} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
        <button className="btn primary" style={{ marginTop: 8 }} onClick={add}>{t('Enregistrer')}</button>
      </Card>
      <div className="col">
        {data?.notes?.length === 0 && <Card><Empty icon={NotebookPen} title={t('Aucune note')} /></Card>}
        {data?.notes?.map((n) => (
          <Card key={n.id} className="pad-sm">
            <div className="row between"><b>{n.title || t(ITEM_LABEL[n.kind] || n.kind)}</b><div className="row" style={{ gap: 4 }}><span className="badge">{t(ITEM_LABEL[n.kind] || n.kind)}</span>{n.document_id && <Link className="btn ghost sm" to={`/documents/${n.document_id}?page=${n.page_no || 1}`}>p.{n.page_no}</Link>}<button className="btn ghost icon sm" onClick={async () => { await api.del(`/study/notes/${n.id}`); reload(); }}><Trash2 size={14} /></button></div></div>
            {n.content && <Markdown text={n.content.length > 600 ? n.content.slice(0, 600) + '…' : n.content} />}
          </Card>
        ))}
      </div>
    </div>
  );
}

function embedUrl(url) {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}
function Resources({ moduleId, resources, reload }) {
  const { t, toast } = useApp();
  const [f, setF] = useState({ title: '', url: '' });
  const add = async (e) => { e.preventDefault(); try { await api.post(`/modules/${moduleId}/resources`, { ...f, kind: embedUrl(f.url) ? 'video' : 'link' }); setF({ title: '', url: '' }); reload(); } catch (err) { toast(err.message, 'error'); } };
  return (
    <div>
      <form className="card pad-sm row wrap" onSubmit={add} style={{ marginBottom: 16 }}>
        <input className="input grow" style={{ minWidth: 160 }} required placeholder={t('Titre (ex. Cours vidéo ACP)')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <input className="input grow" style={{ minWidth: 220 }} required type="url" placeholder="https://www.youtube.com/watch?v=…" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
        <button className="btn primary"><Plus size={16} /> {t('Ajouter')}</button>
      </form>
      <p className="subtle" style={{ marginBottom: 12 }}>{t('Les vidéos YouTube et Vimeo sont intégrées via leurs lecteurs officiels (contenu sous la licence de leur auteur).')}</p>
      <div className="grid g2">
        {resources.map((r) => {
          const src = embedUrl(r.url);
          return (
            <Card key={r.id} className="pad-sm">
              <div className="row between" style={{ marginBottom: 8 }}><b className="truncate">{r.title}</b><button className="btn ghost icon sm" onClick={async () => { await api.del(`/resources/${r.id}`); reload(); }}><Trash2 size={14} /></button></div>
              {src ? <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden' }}><iframe src={src} title={r.title} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" /></div>
                : <a href={r.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)' }}>{r.url}</a>}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export default function ModuleWorkspace() {
  const { id } = useParams();
  const { t, locale } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'outline';
  const { data, error, loading, reload } = useFetch(`/modules/${id}`);
  const org = useFetch('/org');
  const [editing, setEditing] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const m = data.module;
  const s = data.stats;
  const tabs = [
    { value: 'outline', label: t('outline'), icon: BookOpen },
    { value: 'documents', label: t('documents'), icon: FileText, count: data.documents.length },
    { value: 'knowledge', label: t('knowledge'), icon: Sigma },
    { value: 'chat', label: t('chat'), icon: MessageSquare },
    { value: 'quizzes', label: t('quizzes'), icon: ListChecks },
    { value: 'flashcards', label: t('flashcards'), icon: Layers },
    { value: 'notes', label: t('notes'), icon: NotebookPen },
    { value: 'resources', label: t('resources'), icon: Video },
  ];
  const daysLeft = m.exam_date ? Math.round((new Date(m.exam_date) - new Date(new Date().toISOString().slice(0, 10))) / 86400000) : null;
  return (
    <div>
      <AiOffNotice adminOnly />
      <div className="card mod-card" style={{ '--mc': m.color, marginBottom: 16 }}>
        <div className="row wrap" style={{ gap: 20 }}>
          <div className="icon-tile" style={{ background: m.color, width: 56, height: 56, borderRadius: 18 }}><BookOpen size={26} /></div>
          <div className="grow" style={{ minWidth: 200 }}>
            <h1>{m.name}</h1>
            <div className="muted">{[m.code, m.professor].filter(Boolean).join(' · ') || '—'}{m.exam_date ? ` · ${t('Examen le {d}', { d: fmtDate(m.exam_date, locale) })}${daysLeft >= 0 ? ` (${t('J-{n}', { n: daysLeft })})` : ''}` : ''}</div>
          </div>
          <div className="row wrap" style={{ gap: 20 }}>
            <div className="stat"><span className="v">{s.lessons_studied}/{s.lessons}</span><span className="l">{t('Leçons')}</span></div>
            <div className="stat"><span className="v">{s.quiz_average != null ? s.quiz_average + '%' : '—'}</span><span className="l">{t('Quiz')}</span></div>
            <div className="stat"><span className="v">{s.flashcards_due}</span><span className="l">{t('due_cards')}</span></div>
            <Ring value={s.progress} size={64} />
            <button className="btn ghost icon" onClick={() => setEditing(true)} title={t('edit')}><Settings2 size={18} /></button>
          </div>
        </div>
        {daysLeft != null && daysLeft >= 0 && daysLeft <= 7 && (
          <div className="notice warn" style={{ marginTop: 14 }}><AlertTriangle size={18} /><span>{t('Examen dans {n} jour(s).', { n: daysLeft })} <Link to={`/revision?new=1&module=${m.id}`} style={{ fontWeight: 700, color: 'var(--warn)' }}>{t('Lancer le mode Rattrapage →')}</Link></span></div>
        )}
      </div>
      <Tabs tabs={tabs} value={tab} onChange={(v) => setParams({ tab: v })} />
      <div style={{ marginTop: 16 }}>
        {tab === 'outline' && <Outline data={data} />}
        {tab === 'documents' && <Documents data={data} reload={reload} moduleId={m.id} />}
        {tab === 'knowledge' && <Knowledge moduleId={m.id} counts={data.knowledge_counts} />}
        {tab === 'chat' && <div style={{ height: 'min(72vh, 760px)' }}><ChatPanel moduleId={m.id} initialQuestion={params.get('ask') || undefined} title={`${t('chat')} · ${m.name}`} /></div>}
        {tab === 'quizzes' && <ModuleQuizzes moduleId={m.id} />}
        {tab === 'flashcards' && <ModuleCards data={data} moduleId={m.id} />}
        {tab === 'notes' && <Notes moduleId={m.id} />}
        {tab === 'resources' && <Resources moduleId={m.id} resources={data.resources} reload={reload} />}
      </div>
      <Modal open={editing} onClose={() => setEditing(false)} title={t('edit')}>
        <ModuleForm initial={m} units={org.data?.units || []} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />
        <hr className="sep" />
        <button className="btn danger" onClick={async () => { if (confirm(t('Supprimer définitivement le module « {x} » avec ses documents, quiz et cartes ? Cette action est irréversible.', { x: m.name }))) { await api.del(`/modules/${m.id}`); window.location.href = '/modules'; } }}><Trash2 size={16} /> {t('Supprimer le module')}</button>
      </Modal>
    </div>
  );
}
