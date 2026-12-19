import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Sparkles, RefreshCw, Volume2, VolumeX, Bookmark, ChevronLeft, ChevronRight, FileText, Lightbulb, Quote, BookA, ListOrdered, FlaskConical,
  Sigma, Network, LineChart, Link2, CircleHelp, ClipboardList, GraduationCap, MessageSquare, Target,
} from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Loading, ErrorState, Seg, Tabs, AiOffNotice, Spinner } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { Mermaid, FormulaPlayground, GraphPlot, CheckQuestion } from '../components/Interactive.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import { useSpeaker } from '../components/speech.js';
import { EXPLAIN_LANGS } from '../i18n.js';

const BLOCK_META = {
  intro: { icon: Lightbulb, label: 'L’idée' }, definition: { icon: Quote, label: 'Définition' }, terminology: { icon: BookA, label: 'Vocabulaire' },
  steps: { icon: ListOrdered, label: 'Étape par étape' }, example: { icon: FlaskConical, label: 'Exemple' }, formula: { icon: Sigma, label: 'Formule interactive' },
  diagram: { icon: Network, label: 'Schéma' }, graph: { icon: LineChart, label: 'Graphique interactif' }, connections: { icon: Link2, label: 'Liens entre concepts' },
  check: { icon: CircleHelp, label: 'Vérifie ta compréhension' }, summary: { icon: ClipboardList, label: 'Résumé' }, exam_tips: { icon: GraduationCap, label: 'Pour l’examen' },
};

function Steps({ steps }) {
  const { t } = useApp();
  const [shown, setShown] = useState(1);
  return (
    <div>
      <ol className="steps">
        {steps.slice(0, shown).map((s, i) => <li key={i} className={i < shown - 1 ? 'done' : 'current'}><Markdown text={s} /></li>)}
      </ol>
      <div className="row" style={{ marginTop: 8 }}>
        {shown < steps.length ? <button className="btn sm primary" onClick={() => setShown(shown + 1)}>{t('Étape suivante ({a}/{b})', { a: shown, b: steps.length })}</button> : <span className="subtle">{t('✓ {n} étapes', { n: steps.length })}</span>}
        {shown > 1 && <button className="btn ghost sm" onClick={() => setShown(steps.length)}>{t('Tout afficher')}</button>}
      </div>
    </div>
  );
}

function Block({ b, docId, lessonId }) {
  const { t } = useApp();
  const meta = BLOCK_META[b.type] || BLOCK_META.intro;
  const Icon = meta.icon;
  return (
    <section className={`card block block-${b.type} fade-in`}>
      <div className="block-kind"><Icon size={14} /> {t(meta.label)}{!b.from_course && b.type !== 'check' && <span className="badge" style={{ marginInlineStart: 8, textTransform: 'none', letterSpacing: 0 }}>{t('Hors cours')}</span>}</div>
      {b.title && <h3 style={{ marginBottom: 8 }}>{b.title}</h3>}
      {b.body && b.type !== 'check' && <Markdown text={b.body} />}
      {b.type === 'terminology' && !!b.terms?.length && <div className="grid g2" style={{ gap: 8, marginTop: 8 }}>{b.terms.map((x) => <div key={x.term} className="term"><b>{x.term}</b><Markdown text={x.meaning} /></div>)}</div>}
      {b.type === 'steps' && !!b.steps?.length && <Steps steps={b.steps} />}
      {b.formula && <div style={{ marginTop: 10 }}><FormulaPlayground formula={b.formula} /></div>}
      {b.diagram && <div style={{ marginTop: 10 }}><Mermaid code={b.diagram.mermaid} caption={b.diagram.caption} /></div>}
      {b.graph && <div style={{ marginTop: 10 }}><GraphPlot graph={b.graph} /></div>}
      {b.check && <CheckQuestion check={b.check} onAnswered={(ok) => api.post(`/ai/lessons/${lessonId}/check`, { concept: b.title || b.check.question.slice(0, 80), correct: ok }).catch(() => {})} />}
      {!!b.source_pages?.length && docId && (
        <div className="page-refs">{b.source_pages.map((p) => <Link key={p} className="source-chip" to={`/documents/${docId}?page=${p}`}><FileText size={12} /> p.{p}</Link>)}</div>
      )}
    </section>
  );
}

export default function Lesson() {
  const { id } = useParams();
  const nav = useNavigate();
  const { t, user, toast, aiEnabled, usage } = useApp();
  const [level, setLevel] = useState('intermediate');
  const [lang, setLang] = useState(user.explain_lang || 'fr');
  const { data, error, loading, reload, setData } = useFetch(`/ai/lessons/${id}?level=${level}&lang=${lang}`);
  const [busy, setBusy] = useState(false);
  const [genError, setGenError] = useState(null);
  const [side, setSide] = useState('ask');
  const speaker = useSpeaker();
  useEffect(() => { setGenError(null); }, [id, level, lang]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const l = data.lesson;
  const ex = data.explanation;
  const idx = data.siblings.findIndex((s) => s.id === l.id);
  const advancedLocked = ['advanced', 'exam'].includes(level) && usage?.features?.explanations !== 'advanced';

  const generate = async (regenerate = false) => {
    setBusy(true); setGenError(null);
    try { const r = await api.post(`/ai/lessons/${id}/explain`, { level, lang, regenerate }); setData((d) => ({ ...d, explanation: r.explanation })); }
    catch (e) { setGenError(e.message); toast(e.message, 'error'); }
    finally { setBusy(false); }
  };
  const fullText = ex ? ex.blocks.filter((b) => b.type !== 'check').map((b) => `${b.title}. ${b.body} ${(b.steps || []).join(' ')}`).join('\n') : '';
  const save = async () => {
    const md = `# ${ex.title}\n\n` + ex.blocks.filter((b) => b.type !== 'check').map((b) => `## ${b.title}\n\n${b.body}${b.steps?.length ? '\n\n' + b.steps.map((s, i) => `${i + 1}. ${s}`).join('\n') : ''}${b.formula ? `\n\n$$${b.formula.latex}$$` : ''}`).join('\n\n');
    await api.post('/study/notes', { kind: 'explanation', module_id: l.module_id, document_id: l.document_id, page_no: l.page_start, title: `${l.title} (${t('level_' + level)})`, content: md });
    toast(t('Explication enregistrée'), 'success');
  };

  return (
    <div>
      <AiOffNotice />
      <div className="row between wrap" style={{ marginBottom: 16, gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div className="subtle"><Link to={`/modules/${l.module_id}`}>← {l.chapter_title}</Link></div>
          <h1 style={{ marginTop: 4 }}>{l.title}</h1>
          {l.page_start && <Link className="subtle" to={`/documents/${l.document_id}?page=${l.page_start}`}><FileText size={13} style={{ verticalAlign: -2 }} /> p. {l.page_start}{l.page_end > l.page_start ? `–${l.page_end}` : ''}</Link>}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <Seg value={level} onChange={setLevel} options={['beginner', 'intermediate', 'advanced', 'exam'].map((v) => ({ value: v, label: t('level_' + v) }))} />
          <select className="select" style={{ width: 'auto' }} value={lang} onChange={(e) => setLang(e.target.value)} aria-label={t('explanation_language')}>{EXPLAIN_LANGS.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
        </div>
      </div>

      <div className="lesson-layout">
        <div>
          {!ex ? (
            <div className="card" style={{ textAlign: 'center', padding: 40 }}>
              <div className="icon-tile soft" style={{ width: 64, height: 64, margin: '0 auto 14px', borderRadius: 20 }}><Sparkles size={28} /></div>
              <h2>{t('explain_lesson')}</h2>
              <p className="muted" style={{ maxWidth: 520, margin: '8px auto 18px' }}>{t('Le professeur IA lit les pages de cette leçon et construit une explication interactive : idée simple, définition du cours, vocabulaire, étapes, exemples, formules manipulables, schémas, questions de vérification et résumé — avec les pages sources.')}</p>
              {advancedLocked ? <p className="subtle">{t('Le niveau « {x} » fait partie des abonnements Pro et Premium.', { x: t('level_' + level) })}</p> : (
                <button className="btn primary lg" disabled={!aiEnabled || busy} onClick={() => generate(false)}>{busy ? <><Spinner /> {t('Le professeur prépare ta leçon… (≈ 30-60 s)')}</> : <><Sparkles size={18} /> {t('explain_lesson')} · {t('level_' + level)}</>}</button>
              )}
              {genError && <div className="feedback bad" style={{ marginTop: 14 }}>{genError}</div>}
              {busy && <div className="col" style={{ marginTop: 24, gap: 10 }}>{[90, 70, 80].map((w, i) => <div key={i} className="skeleton" style={{ height: 14, width: `${w}%`, margin: '0 auto' }} />)}</div>}
              {!!data.items.length && (
                <div style={{ textAlign: 'start', marginTop: 28 }}>
                  <h3 style={{ marginBottom: 10 }}>{t('Extrait de ton cours')}</h3>
                  {data.items.map((it, i) => <div key={i} className="term" style={{ marginBottom: 8 }}><b>{it.title}</b> <span className="subtle">p.{it.page_no}</span><Markdown text={it.kind === 'formula' ? `$$${it.content}$$` : it.content} /></div>)}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="card" style={{ marginBottom: 16, background: 'var(--grad-soft)' }}>
                <div className="row between wrap">
                  <div><div className="block-kind"><Target size={14} /> {t('Objectifs')}</div><ul style={{ margin: 0, paddingInlineStart: 18 }}>{ex.objectives.map((o) => <li key={o}>{o}</li>)}</ul></div>
                  <div className="row" style={{ gap: 4 }}>
                    {speaker.supported && <button className="btn sm" onClick={() => (speaker.speaking ? speaker.stop() : speaker.speak(fullText, lang))}>{speaker.speaking ? <><VolumeX size={14} /> {t('stop')}</> : <><Volume2 size={14} /> {t('listen')}</>}</button>}
                    <button className="btn sm" onClick={save}><Bookmark size={14} /> {t('save')}</button>
                    <button className="btn sm ghost" disabled={busy || !aiEnabled} onClick={() => generate(true)} title={t('regenerate')}>{busy ? <Spinner /> : <RefreshCw size={14} />}</button>
                  </div>
                </div>
              </div>
              {ex.blocks.map((b, i) => <Block key={`${level}-${lang}-${i}`} b={b} docId={ex.document_id || l.document_id} lessonId={l.id} />)}
            </>
          )}
          <div className="row between" style={{ marginTop: 20 }}>
            {idx > 0 ? <button className="btn" onClick={() => nav(`/lessons/${data.siblings[idx - 1].id}`)}><ChevronLeft size={16} /> {data.siblings[idx - 1].title}</button> : <span />}
            {idx < data.siblings.length - 1 && <button className="btn primary" onClick={() => nav(`/lessons/${data.siblings[idx + 1].id}`)}>{data.siblings[idx + 1].title} <ChevronRight size={16} /></button>}
          </div>
        </div>

        <aside className="lesson-side col" style={{ gap: 10, display: 'flex' }}>
          <Tabs value={side} onChange={setSide} tabs={[{ value: 'ask', label: t('ask_professor'), icon: MessageSquare }, { value: 'pages', label: t('original'), icon: FileText }]} />
          {side === 'ask' ? (
            <div style={{ flex: 1, minHeight: 0 }}><ChatPanel moduleId={l.module_id} lessonId={l.id} documentId={l.document_id} kind="professor" compact title={t('ask_professor')} /></div>
          ) : (
            <div className="card pad-sm" style={{ flex: 1, overflow: 'auto' }}>
              {data.pages.length === 0 && <p className="subtle">{t('Pas de pages liées.')}</p>}
              {data.pages.map((p) => (
                <div key={p.page_no} style={{ marginBottom: 16 }}>
                  <Link to={`/documents/${l.document_id}?page=${p.page_no}`} className="badge brand" style={{ marginBottom: 6 }}>{t('Page {n}', { n: p.page_no })}</Link>
                  <img className="page-img" src={`/api/documents/${l.document_id}/page/${p.page_no}.png`} alt={`page ${p.page_no}`} loading="lazy" />
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
