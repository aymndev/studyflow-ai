import { useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Calculator, Camera, PenLine, FileText, Square, Sparkles, Bookmark, Terminal, History, Lightbulb, Volume2, VolumeX } from 'lucide-react';
import { api, stream } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Seg, AiOffNotice, PlanLocked, Spinner } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { useSpeaker } from '../components/speech.js';
import { EXPLAIN_LANGS } from '../i18n.js';

export default function Solver() {
  const { t, user, toast, aiEnabled, usage } = useApp();
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get('document') ? 'document' : 'write');
  const [text, setText] = useState('');
  const [image, setImage] = useState(null);
  const [moduleId, setModuleId] = useState('');
  const [docId, setDocId] = useState(params.get('document') || '');
  const [page, setPage] = useState(params.get('page') || '1');
  const [detail, setDetail] = useState('full');
  const [lang, setLang] = useState(user.explain_lang || 'fr');
  const [answer, setAnswer] = useState('');
  const [tools, setTools] = useState([]);
  const [sources, setSources] = useState([]);
  const [busy, setBusy] = useState(false);
  const abort = useRef(null);
  const speaker = useSpeaker();
  const mods = useFetch('/modules');
  const docs = useFetch(moduleId ? `/documents?module_id=${moduleId}` : null);
  const history = useFetch('/ai/conversations?kind=solver');
  const itemId = params.get('item');
  const locked = usage && !usage.features?.solver;

  useEffect(() => () => abort.current?.(), []);
  useEffect(() => {
    if (params.get('document')) api.get(`/documents/${params.get('document')}`).then((r) => setModuleId(String(r.document.module_id))).catch(() => {});
  }, [params]);

  const solve = () => {
    const fd = new FormData();
    if (text.trim()) fd.append('text', text.trim());
    if (moduleId) fd.append('module_id', moduleId);
    if (mode === 'photo' && image) fd.append('image', image);
    if (mode === 'document' && docId) { fd.append('document_id', docId); fd.append('page_no', page); }
    if (itemId) fd.append('item_id', itemId);
    fd.append('detail', detail);
    fd.append('lang', lang);
    setAnswer(''); setTools([]); setSources([]); setBusy(true);
    abort.current = stream('/ai/solve', fd, {
      meta: (d) => setSources(d.sources),
      delta: (d) => setAnswer((a) => a + d.t),
      tool: (ev) => setTools((x) => [...x, ev]),
      error: (e) => toast(e.message, 'error'),
      done: () => history.reload(),
      finally: () => setBusy(false),
    }, { form: true });
  };
  const canSolve = aiEnabled && !locked && !busy && (itemId || (mode === 'write' && text.trim()) || (mode === 'photo' && image) || (mode === 'document' && docId));
  const codeRuns = tools.filter((x) => x.type === 'tool_input' || x.type === 'tool_result');

  return (
    <div>
      <div className="page-head"><div><h1>{t('solver')}</h1><p>{t('Compréhension, théorie, méthode, solution détaillée, vérification, erreurs fréquentes et exercice similaire.')}</p></div></div>
      <AiOffNotice />
      {locked && <div style={{ marginBottom: 16 }}><PlanLocked>{t('Le solveur d’exercices fait partie des abonnements Pro et Premium.')}</PlanLocked></div>}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 420px) minmax(0, 1fr)', alignItems: 'start' }}>
        <div className="col" style={{ gap: 16 }}>
          <Card>
            {itemId ? <div className="notice" style={{ marginBottom: 12 }}><FileText size={18} /><span>{t('Exercice sélectionné depuis ton module. Ajoute une précision si besoin.')}</span></div> : (
              <Seg value={mode} onChange={setMode} options={[{ value: 'write', label: <><PenLine size={14} /> {t('Écrire')}</> }, { value: 'photo', label: <><Camera size={14} /> {t('Photo')}</> }, { value: 'document', label: <><FileText size={14} /> PDF</> }]} />
            )}
            <div style={{ marginTop: 14 }}>
              <div className="field"><label className="label">{t('Module (pour utiliser ton cours)')}</label>
                <select className="select" value={moduleId} onChange={(e) => { setModuleId(e.target.value); setDocId(''); }}><option value="">—</option>{mods.data?.modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
              {mode === 'photo' && !itemId && (
                <div className="field"><label className="label">{t('Photo ou capture de l’exercice')}</label>
                  <input className="input" style={{ paddingTop: 8 }} type="file" accept="image/*" capture="environment" onChange={(e) => setImage(e.target.files[0] || null)} />
                  {image && <img src={URL.createObjectURL(image)} alt="" style={{ marginTop: 8, borderRadius: 12, maxHeight: 220, objectFit: 'contain', width: '100%' }} />}</div>
              )}
              {mode === 'document' && !itemId && (
                <div className="grid" style={{ gridTemplateColumns: '1fr 90px', gap: 8 }}>
                  <div className="field"><label className="label">{t('Document')}</label><select className="select" value={docId} onChange={(e) => setDocId(e.target.value)} disabled={!moduleId}><option value="">—</option>{docs.data?.documents.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></div>
                  <div className="field"><label className="label">{t('page')}</label><input className="input" type="number" min="1" value={page} onChange={(e) => setPage(e.target.value)} /></div>
                </div>
              )}
              <div className="field"><label className="label">{t(mode === 'write' && !itemId ? 'Énoncé de l’exercice' : 'Précision (facultatif)')}</label>
                <textarea className="textarea" rows={mode === 'write' ? 8 : 3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t(mode === 'write' ? 'Ex. Calculer les coefficients β0 et β1 de la droite de régression pour les points (1,2), (2,4), (3,5)…' : 'Ex. seulement la question 2')} /></div>
              <div className="row wrap" style={{ gap: 8 }}>
                <Seg value={detail} onChange={setDetail} options={[{ value: 'full', label: t('Solution complète') }, { value: 'hints', label: <><Lightbulb size={14} /> {t('Indices seulement')}</> }]} />
                <select className="select" style={{ width: 'auto' }} value={lang} onChange={(e) => setLang(e.target.value)}>{EXPLAIN_LANGS.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
              </div>
              <button className="btn primary lg block" style={{ marginTop: 14 }} disabled={!canSolve} onClick={solve}>{busy ? <><Spinner /> {t('Résolution…')}</> : <><Calculator size={18} /> {t('Résoudre pas à pas')}</>}</button>
            </div>
          </Card>
          <Card title={t('Historique')} icon={History}>
            <div className="list">
              {history.data?.conversations.slice(0, 8).map((c) => (
                <button key={c.id} className="list-item" onClick={async () => { const r = await api.get(`/ai/conversations/${c.id}`); setAnswer(r.messages.find((m) => m.role === 'assistant')?.content || ''); setSources(r.messages.find((m) => m.role === 'assistant')?.sources || []); setTools([]); }}>
                  <span className="grow truncate">{c.title}</span><span className="subtle">{c.created_at.slice(5, 10)}</span>
                </button>
              ))}
              {!history.data?.conversations.length && <p className="subtle">{t('no_data')}</p>}
            </div>
          </Card>
        </div>

        <div>
          {!answer && !busy ? (
            <Card><div className="empty"><Calculator size={40} strokeWidth={1.5} /><h3>{t('Mathématiques, statistiques, physique, programmation, électronique, économie…')}</h3><p>{t('Chaque calcul est expliqué ; les résultats numériques et le code sont vérifiés par exécution de code quand c’est utile.')}</p></div></Card>
          ) : (
            <Card>
              <div className="row between" style={{ marginBottom: 10 }}>
                <div className="row" style={{ gap: 8 }}><Sparkles size={16} color="var(--brand)" /><b>{t('Solution')}</b>{busy && <Spinner />}</div>
                <div className="row" style={{ gap: 4 }}>
                  {busy && <button className="btn sm" onClick={() => { abort.current?.(); setBusy(false); }}><Square size={12} /> {t('stop')}</button>}
                  {!busy && speaker.supported && <button className="btn ghost icon sm" onClick={() => (speaker.speaking ? speaker.stop() : speaker.speak(answer, lang))}>{speaker.speaking ? <VolumeX size={15} /> : <Volume2 size={15} />}</button>}
                  {!busy && <button className="btn sm" onClick={async () => { await api.post('/study/notes', { kind: 'favorite_exercise', module_id: moduleId ? Number(moduleId) : null, title: (text || t('Exercice')).slice(0, 120), content: answer }); toast(t('Ajouté aux exercices favoris'), 'success'); }}><Bookmark size={14} /> {t('save')}</button>}
                </div>
              </div>
              {!!codeRuns.length && (
                <details className="card pad-sm" style={{ marginBottom: 12, background: 'var(--surface-2)' }}>
                  <summary className="row" style={{ gap: 8, cursor: 'pointer' }}><Terminal size={15} /> {t('Vérification par exécution de code ({n})', { n: codeRuns.filter((x) => x.type === 'tool_result').length })}</summary>
                  {codeRuns.map((x, i) => x.type === 'tool_input'
                    ? <pre key={i} className="md" style={{ background: 'var(--code-bg)', color: '#e2e8f0', padding: 10, borderRadius: 10, overflow: 'auto', fontSize: '.8rem' }}>{x.input.command || x.input.code || JSON.stringify(x.input, null, 2)}</pre>
                    : <pre key={i} style={{ fontSize: '.8rem', whiteSpace: 'pre-wrap', color: x.return_code ? 'var(--bad)' : 'var(--text-2)' }}>{x.stdout || x.stderr || '(no output)'}</pre>)}
                </details>
              )}
              <Markdown text={answer} />
              {!!sources.length && !busy && (
                <div className="sources">{sources.map((s) => <Link key={s.id} className="source-chip" to={`/documents/${s.document_id}?page=${s.page_no}`}><b>{s.id}</b><span className="truncate">{s.title}</span> p.{s.page_no}</Link>)}</div>
              )}
            </Card>
          )}
        </div>
      </div>
      <style>{`@media (max-width: 900px) { .grid[style*="420px"] { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}
