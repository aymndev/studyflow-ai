import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ListChecks, GraduationCap, Plus, Trash2, Play, BookOpenCheck, History } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Modal, Empty, Loading, Seg, Tabs, AiOffNotice, PlanLocked, Spinner, fmtDate } from '../components/ui.jsx';
import { EXPLAIN_LANGS } from '../i18n.js';

const TYPES = [['mcq', 'QCM'], ['true_false', 'Vrai / Faux'], ['short', 'Réponse courte'], ['numeric', 'Problème numérique'], ['code', 'Programmation'], ['written', 'Rédaction']];

function Generator({ kind, initialModule, onDone, onCancel }) {
  const { t, user, toast, aiEnabled, usage } = useApp();
  const mods = useFetch('/modules');
  const [moduleId, setModuleId] = useState(initialModule || '');
  const mod = useFetch(moduleId ? `/modules/${moduleId}` : null);
  const [f, setF] = useState({ count: kind === 'exam' ? 15 : 10, difficulty: 'mixed', types: kind === 'exam' ? ['mcq', 'short', 'numeric', 'written'] : ['mcq', 'true_false', 'short'], duration_min: kind === 'exam' ? 90 : 0, chapter_ids: [], focus: '', lang: user.explain_lang || 'fr' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!moduleId && mods.data?.modules[0]) setModuleId(String(mods.data.modules[0].id)); }, [mods.data, moduleId]);
  const locked = kind === 'exam' && usage && !usage.features?.exams;
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post('/quizzes/generate', { ...f, module_id: Number(moduleId), kind, focus: f.focus || undefined });
      toast(t('Prêt !'), 'success'); onDone(r.quiz_id);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <div>
      {locked && <div style={{ marginBottom: 12 }}><PlanLocked>{t('Les simulations d’examen font partie des abonnements Pro et Premium.')}</PlanLocked></div>}
      <div className="field"><label className="label">{t('Module')}</label><select className="select" value={moduleId} onChange={(e) => { setModuleId(e.target.value); setF({ ...f, chapter_ids: [] }); }}>{mods.data?.modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
      <div className="field"><label className="label">{t('Chapitres (aucun = tout le module)')}</label>
        <div style={{ maxHeight: 170, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 12, padding: 8 }}>
          {mod.data?.chapters.map((c) => <label key={c.id} className="check" style={{ display: 'flex', padding: '4px 2px' }}><input type="checkbox" checked={f.chapter_ids.includes(c.id)} onChange={() => setF({ ...f, chapter_ids: toggle(f.chapter_ids, c.id) })} /> <span className="truncate">{c.title}</span></label>)}
          {!mod.data?.chapters.length && <span className="subtle">{t('Aucun chapitre — importe d’abord un cours.')}</span>}
        </div></div>
      <div className="field"><label className="label">{t('Types de questions')}</label><div className="row wrap" style={{ gap: 6 }}>{TYPES.map(([v, l]) => <button type="button" key={v} className={`chip ${f.types.includes(v) ? 'active' : ''}`} onClick={() => setF({ ...f, types: toggle(f.types, v).length ? toggle(f.types, v) : f.types })}>{t(l)}</button>)}</div></div>
      <div className="grid g3" style={{ gap: 12 }}>
        <div className="field"><label className="label">{t('questions')}</label><input className="input" type="number" min="1" max="40" value={f.count} onChange={(e) => setF({ ...f, count: Number(e.target.value) })} /></div>
        <div className="field"><label className="label">{t('{x} (min, 0 = libre)', { x: t('duration') })}</label><input className="input" type="number" min="0" max="300" value={f.duration_min} onChange={(e) => setF({ ...f, duration_min: Number(e.target.value) })} /></div>
        <div className="field"><label className="label">{t('Langue')}</label><select className="select" value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value })}>{EXPLAIN_LANGS.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></div>
      </div>
      <div className="field"><label className="label">{t('difficulty')}</label><Seg value={f.difficulty} onChange={(v) => setF({ ...f, difficulty: v })} options={[{ value: 'easy', label: t('Facile') }, { value: 'medium', label: t('Moyen') }, { value: 'hard', label: t('Difficile') }, { value: 'mixed', label: t('mixed') }]} /></div>
      <div className="field"><label className="label">{t('Focus (facultatif)')}</label><input className="input" placeholder={t('ex. ACP et valeurs propres')} value={f.focus} onChange={(e) => setF({ ...f, focus: e.target.value })} /></div>
      {kind === 'exam' && <p className="subtle">{t('Cet examen sera clairement marqué « {x} ». S’il existe des examens officiels importés pour ce module, leur structure sert de modèle.', { x: t('ai_generated') })}</p>}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
        <button className="btn" onClick={onCancel}>{t('cancel')}</button>
        <button className="btn primary" disabled={busy || !aiEnabled || !moduleId || locked} onClick={submit}>{busy ? <><Spinner /> {t('Génération à partir de ton cours…')}</> : <><Plus size={16} /> {t('create')}</>}</button>
      </div>
    </div>
  );
}

export default function Quizzes() {
  const { t, locale } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('all');
  const { data, loading, reload } = useFetch(`/quizzes${params.get('module') ? `?module_id=${params.get('module')}` : ''}`);
  const hist = useFetch('/quizzes/attempts/history');
  const newKind = params.get('new');
  const [startQuiz, setStartQuiz] = useState(null);
  if (loading && !data) return <Loading />;
  const list = data.quizzes.filter((q) => tab === 'all' || (tab === 'official' ? q.origin === 'official' : q.kind === tab && q.origin === 'ai'));
  return (
    <div>
      <div className="page-head">
        <div><h1>{t('quizzes')}</h1><p>{t('Quiz générés depuis tes cours, simulations d’examen chronométrées et examens officiels importés.')}</p></div>
        <div className="row wrap">
          <button className="btn" onClick={() => setParams({ new: 'quiz' })}><ListChecks size={16} /> {t('generate_quiz')}</button>
          <button className="btn primary" onClick={() => setParams({ new: 'exam' })}><GraduationCap size={16} /> {t('exam_simulation')}</button>
        </div>
      </div>
      <AiOffNotice />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'all', label: t('all') }, { value: 'quiz', label: t('Quiz') }, { value: 'exam', label: t('ai_generated') }, { value: 'official', label: t('official') }, { value: 'history', label: t('history'), icon: History }]} />
      <div style={{ marginTop: 16 }}>
        {tab === 'history' ? (
          <Card className="flush"><div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Quiz')}</th><th className="hide-mobile">{t('Module')}</th><th>{t('score')}</th><th className="hide-mobile">{t('Date')}</th><th /></tr></thead>
            <tbody>{hist.data?.attempts.map((a) => (
              <tr key={a.id}><td><b>{a.title}</b> {a.origin === 'official' && <span className="badge good">{t('official')}</span>}</td><td className="hide-mobile">{a.module_name}</td>
                <td><b>{Math.round((a.score / Math.max(1, a.max_score)) * 100)}%</b> <span className="subtle">({a.score}/{a.max_score})</span></td><td className="hide-mobile">{fmtDate(a.submitted_at, locale)}</td>
                <td><Link className="btn sm" to={`/attempts/${a.id}`}>{t('review')}</Link></td></tr>
            ))}</tbody></table>
            {!hist.data?.attempts.length && <Empty title={t('no_data')} />}</div></Card>
        ) : list.length === 0 ? <Card><Empty icon={ListChecks} title={t('no_data')}>{t('Génère un quiz : les questions viennent uniquement de tes documents, avec la page source.')}</Empty></Card> : (
          <div className="grid g3">
            {list.map((q) => (
              <div key={q.id} className="card pad-sm">
                <div className="row" style={{ alignItems: 'flex-start', marginBottom: 8 }}>
                  <div className="icon-tile" style={{ background: q.module_color || 'var(--brand)', width: 36, height: 36 }}>{q.kind === 'exam' ? <GraduationCap size={18} /> : <ListChecks size={18} />}</div>
                  <div className="grow" style={{ minWidth: 0 }}><b className="truncate" style={{ display: 'block' }}>{q.title}</b><div className="subtle truncate">{q.module_name}</div></div>
                </div>
                <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
                  <span className={`badge ${q.origin === 'official' ? 'good' : 'brand'}`}>{q.origin === 'official' ? t('official') : t('ai_generated')}</span>
                  <span className="badge">{t('{n} questions', { n: q.question_count })}</span>{q.duration_min && <span className="badge">{t('{n} min', { n: q.duration_min })}</span>}
                  {q.best != null && <span className="badge">{t('Meilleur : {n}%', { n: Math.round(q.best) })}</span>}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn primary sm grow" onClick={() => setStartQuiz(q)}><Play size={14} /> {t('start')}</button>
                  <button className="btn ghost icon sm" onClick={async () => { if (confirm(t('Supprimer « {x} » et ses tentatives ?', { x: q.title }))) { await api.del(`/quizzes/${q.id}`); reload(); } }}><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <Modal open={!!newKind} onClose={() => setParams({})} title={newKind === 'exam' ? t('exam_simulation') : t('generate_quiz')} size="lg">
        {newKind && <Generator kind={newKind} initialModule={params.get('module') || ''} onCancel={() => setParams({})} onDone={(id) => nav(`/quizzes/${id}/take`)} />}
      </Modal>
      <Modal open={!!startQuiz} onClose={() => setStartQuiz(null)} title={startQuiz?.title}>
        {startQuiz && (
          <div className="col">
            <button className="btn primary lg" onClick={() => nav(`/quizzes/${startQuiz.id}/take?mode=test`)}><GraduationCap size={18} /> {t('test_mode')}{startQuiz.duration_min ? ` · ${t('{n} min', { n: startQuiz.duration_min })}` : ''}</button>
            {startQuiz.origin !== 'official' && <button className="btn lg" onClick={() => nav(`/quizzes/${startQuiz.id}/take?mode=study`)}><BookOpenCheck size={18} /> {t('study_mode')}</button>}
            <p className="subtle">{t('En mode test, les réponses ne sont jamais envoyées à ton appareil avant la validation.')}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
