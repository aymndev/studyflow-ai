import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Siren, Plus, CalendarDays, Clock, Target, AlertTriangle, BookOpen, Layers, ListChecks, GraduationCap, Timer, Sparkles, Trash2, Bell, ShieldAlert } from 'lucide-react';
import { api } from '../api.js';
import { notify, notifyPermission } from '../notify.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Ring, Empty, Loading, Progress, Seg, PlanLocked, Spinner, fmtDate } from '../components/ui.jsx';

const KIND_ICON = { learn: BookOpen, flashcards: Layers, quiz: ListChecks, timed_quiz: Timer, mistakes: AlertTriangle, exam: GraduationCap, review: Sparkles, readiness: Target };
const READY_LABEL = { well_prepared: 'Bien préparé', on_track: 'En bonne voie', needs_work: 'À renforcer', just_started: 'Début de préparation' };

function Countdown({ date }) {
  const { t } = useApp();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const target = new Date(date + 'T08:00:00').getTime();
  const left = Math.max(0, target - now);
  const d = Math.floor(left / 86400000), h = Math.floor((left % 86400000) / 3600000), m = Math.floor((left % 3600000) / 60000), s = Math.floor((left % 60000) / 1000);
  return <div className="countdown">{[[d, 'jours'], [h, 'h'], [m, 'min'], [s, 's']].map(([v, l]) => <div key={l}><b>{String(v).padStart(2, '0')}</b><span>{t(l)}</span></div>)}</div>;
}

function NewPlan() {
  const { t, toast, usage } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const mods = useFetch('/modules');
  const tomorrow3 = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState({ exam_date: tomorrow3, hours_per_day: 6, module_ids: params.get('module') ? [Number(params.get('module'))] : [], level: 'average', difficult_chapter_ids: [] });
  const [chapters, setChapters] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all(f.module_ids.map((id) => api.get(`/modules/${id}`))).then((rs) => setChapters(rs.flatMap((r) => r.chapters.map((c) => ({ ...c, module_name: r.module.name })))));
  }, [f.module_ids]);
  useEffect(() => {
    if (f.module_ids.length === 1 && mods.data) { const m = mods.data.modules.find((x) => x.id === f.module_ids[0]); if (m?.exam_date && m.exam_date > new Date().toISOString().slice(0, 10)) setF((x) => ({ ...x, exam_date: m.exam_date })); }
  }, [f.module_ids, mods.data]);
  const toggle = (k, v) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const locked = usage && !usage.features?.revision;
  const submit = async () => {
    setBusy(true);
    try { const r = await api.post('/revision', f); nav(`/revision/${r.plan_id}`); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div style={{ maxWidth: 820 }}>
      <div className="page-head"><div><h1 className="row" style={{ gap: 10 }}><Siren color="var(--bad)" /> {t('Nouveau plan de Rattrapage')}</h1><p>{t('Un plan réaliste sur 3 jours (ou moins si l’examen est plus proche), basé sur tes cours, tes anciens examens et tes points faibles.')}</p></div></div>
      {locked && <div style={{ marginBottom: 16 }}><PlanLocked>{t('Le mode Rattrapage fait partie des abonnements Pro et Premium.')}</PlanLocked></div>}
      <Card>
        <div className="grid g2" style={{ gap: 12 }}>
          <div className="field"><label className="label">{t('exam_date')}</label><input className="input" type="date" min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} value={f.exam_date} onChange={(e) => setF({ ...f, exam_date: e.target.value })} /></div>
          <div className="field"><label className="label">{t('hours_per_day')} : <b>{t('{n} h', { n: f.hours_per_day })}</b></label><input type="range" min="1" max="14" step="0.5" value={f.hours_per_day} onChange={(e) => setF({ ...f, hours_per_day: Number(e.target.value) })} style={{ width: '100%', accentColor: 'var(--brand)', marginTop: 12 }} /></div>
        </div>
        <div className="field"><label className="label">{t('modules')}</label><div className="row wrap" style={{ gap: 6 }}>{mods.data?.modules.map((m) => <button type="button" key={m.id} className={`chip ${f.module_ids.includes(m.id) ? 'active' : ''}`} onClick={() => toggle('module_ids', m.id)}>{m.name}</button>)}</div></div>
        <div className="field"><label className="label">{t('level')}</label><Seg value={f.level} onChange={(v) => setF({ ...f, level: v })} options={[{ value: 'weak', label: t('Faible — je pars de loin') }, { value: 'average', label: t('Moyen') }, { value: 'good', label: t('Bon — je consolide') }]} /></div>
        {!!chapters.length && (
          <div className="field"><label className="label">{t('difficult_chapters')}</label>
            <div style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 12, padding: 8 }}>
              {chapters.map((c) => <label key={c.id} className="check" style={{ display: 'flex', padding: '4px 2px' }}><input type="checkbox" checked={f.difficult_chapter_ids.includes(c.id)} onChange={() => toggle('difficult_chapter_ids', c.id)} /><span className="truncate">{c.title}</span><span className="subtle" style={{ marginInlineStart: 'auto' }}>{c.module_name}</span></label>)}
            </div></div>
        )}
        <div className="notice" style={{ marginBottom: 14 }}><ShieldAlert size={18} /><span>{t('no_guarantee')}</span></div>
        <button className="btn primary lg" disabled={busy || !f.module_ids.length || locked} onClick={submit}>{busy ? <><Spinner /> {t('Analyse de tes cours…')}</> : <><Sparkles size={18} /> {t('generate_plan')}</>}</button>
      </Card>
    </div>
  );
}

function PlanView({ id }) {
  const { t, locale, toast } = useApp();
  const nav = useNavigate();
  const { data, reload, setData } = useFetch(`/revision/${id}`);
  const [day, setDay] = useState(null);
  const [notif, setNotif] = useState(notifyPermission);
  const days = useMemo(() => [...new Set((data?.tasks || []).map((x) => x.day))], [data]);
  useEffect(() => {
    if (!data) return;
    const start = new Date(data.plan.created_at.slice(0, 10));
    const today = Math.min(days.length, Math.max(1, Math.floor((Date.now() - start) / 86400000) + 1));
    setDay((d) => d ?? today);
  }, [data, days.length]);
  // Revision reminder: while the plan is open, nudge every 50 minutes if there are pending tasks today.
  useEffect(() => {
    if (notif !== 'granted' || !data) return;
    const iv = setInterval(() => {
      const next = data.tasks.find((x) => !x.done);
      if (next) notify(`StudyFlow — ${t('rattrapage')}`, t('Prochaine tâche : {x}', { x: next.title }));
    }, 50 * 60000);
    return () => clearInterval(iv);
  }, [notif, data, t]);
  if (!data || day == null) return <Loading />;
  const { plan, tasks, readiness: r, chapters } = data;
  const dayTasks = tasks.filter((x) => x.day === day);
  const dayMin = dayTasks.reduce((s, x) => s + x.minutes, 0);
  const toggleTask = async (task) => {
    setData((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === task.id ? { ...x, done: x.done ? 0 : 1 } : x)) }));
    await api.patch(`/revision/tasks/${task.id}`, { done: !task.done });
    reload();
  };
  const act = async (task) => {
    if (task.kind === 'learn' || task.kind === 'review') return task.first_lesson_id ? nav(`/lessons/${task.first_lesson_id}`) : nav(`/modules/${task.module_id}`);
    if (task.kind === 'flashcards') return nav(`/flashcards?module=${task.module_id}`);
    if (task.kind === 'mistakes') return nav('/stats');
    if (task.kind === 'exam') return nav(`/quizzes?module=${task.module_id}&new=exam`);
    const quizBody = { module_id: task.module_id, chapter_ids: task.chapter_id ? [task.chapter_id] : [], count: task.kind === 'timed_quiz' ? 12 : 8, difficulty: task.kind === 'timed_quiz' ? 'mixed' : task.day === 1 ? 'easy' : 'hard', types: ['mcq', 'true_false', 'short', 'numeric'], duration_min: task.kind === 'timed_quiz' ? 20 : 0 };
    if (task.kind === 'quiz' || task.kind === 'timed_quiz') {
      toast(t('Génération du quiz…'));
      try { const q = await api.post('/quizzes/generate', quizBody); nav(`/quizzes/${q.quiz_id}/take`); } catch (e) { toast(e.message, 'error'); }
      return;
    }
    if (task.kind === 'readiness' && plan.module_ids[0]) {
      try { const q = await api.post('/quizzes/generate', { module_id: plan.module_ids[0], count: 10, difficulty: 'mixed', types: ['mcq', 'true_false', 'numeric', 'short'], focus: r.remaining_weaknesses.join(', ') || undefined }); nav(`/quizzes/${q.quiz_id}/take`); } catch (e) { toast(e.message, 'error'); }
    }
  };
  return (
    <div>
      <section className="hero" style={{ marginBottom: 16, background: 'linear-gradient(135deg, #ef4444 0%, #8b5cf6 60%, #6366f1 100%)' }}>
        <div className="row between wrap" style={{ position: 'relative', zIndex: 1, gap: 20 }}>
          <div>
            <div className="muted row" style={{ gap: 6, fontWeight: 650 }}><Siren size={16} /> {t('rattrapage')}</div>
            <h1 style={{ margin: '4px 0 6px' }}>{plan.title}</h1>
            <div className="muted">{t('exam_date')} : {fmtDate(plan.exam_date, locale)} · {t('{n} h/jour', { n: plan.hours_per_day })} · {t(plan.generated_by === 'ai' ? 'Détails personnalisés par IA' : 'Plan automatique')}</div>
          </div>
          <Countdown date={plan.exam_date} />
        </div>
      </section>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 340px', alignItems: 'start' }}>
        <div>
          <div className="row between wrap" style={{ marginBottom: 12 }}>
            <div className="tabs">{days.map((d) => { const tk = tasks.filter((x) => x.day === d); const dn = tk.filter((x) => x.done).length; return <button key={d} className={`tab ${day === d ? 'active' : ''}`} onClick={() => setDay(d)}>{t('day')} {d} <span className="subtle">{dn}/{tk.length}</span></button>; })}</div>
            <span className="subtle"><Clock size={13} style={{ verticalAlign: -2 }} /> {t('{n} h prévues', { n: Math.round(dayMin / 6) / 10 })}</span>
          </div>
          <p className="muted" style={{ marginBottom: 12 }}>{t({ 1: 'Jour 1 — l’essentiel : comprendre les chapitres importants, revoir définitions et formules, exercices de base.', 2: 'Jour 2 — entraînement : exercices moyens et difficiles, erreurs fréquentes, chapitres faibles, quiz chronométrés.', 3: 'Jour 3 — simulation : examens blancs, formules essentielles, anciens examens, révision rapide des points faibles.' }[days.length === 3 ? day : day === days.length ? 3 : day])}</p>
          {dayTasks.map((task) => {
            const I = KIND_ICON[task.kind] || Target;
            return (
              <div key={task.id} className={`task ${task.done ? 'done' : ''}`}>
                <input type="checkbox" checked={!!task.done} onChange={() => toggleTask(task)} aria-label={task.title} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 6, marginBottom: 2 }}>
                    <I size={15} color="var(--brand)" /><b className="task-title">{task.title}</b>
                    <span className={`badge ${task.priority}`}>{t(`prio_${task.priority}`)}</span><span className="badge">{t('{n} min', { n: task.minutes })}</span>
                    {task.module_name && <span className="subtle">{task.module_name}</span>}
                  </div>
                  {task.detail && <div className="muted" style={{ fontSize: '.88rem' }}>{task.detail}</div>}
                </div>
                {!task.done && <button className="btn sm" onClick={() => act(task)}>{t('start')}</button>}
              </div>
            );
          })}
          <div className="row" style={{ marginTop: 14, gap: 8 }}>
            <Link className="btn" to="/timer?mode=focus"><Timer size={16} /> {t('Session focus')}</Link>
            {notif === 'default' && <button className="btn ghost" onClick={async () => setNotif(await Notification.requestPermission())}><Bell size={16} /> {t('Activer les rappels')}</button>}
            {notif === 'granted' && <span className="badge good"><Bell size={13} /> {t('Rappels actifs (toutes les 50 min, page ouverte)')}</span>}
          </div>
        </div>

        <div className="col" style={{ gap: 16 }}>
          <Card title={t('readiness')} icon={Target}>
            <div className="row" style={{ gap: 16 }}>
              <Ring value={r.score} size={96} stroke={9} />
              <div><b>{t(READY_LABEL[r.label])}</b>
                <div className="subtle">{t('Tâches : {a}/{b} (critiques {c}/{d})', { a: r.tasks.done, b: r.tasks.total, c: r.tasks.critical_done, d: r.tasks.critical })}</div>
                <div className="subtle">{t('Quiz depuis le début : {x}', { x: r.quiz_average != null ? `${r.quiz_average}% (${r.quizzes})` : '—' })}</div>
                <div className="subtle">{t('Rétention cartes : {x}', { x: r.flashcard_retention != null ? `${r.flashcard_retention}%` : '—' })}</div></div>
            </div>
            {!!r.remaining_weaknesses.length && <><hr className="sep" /><b style={{ fontSize: '.88rem' }}>{t('Points faibles restants')}</b><div className="row wrap" style={{ gap: 6, marginTop: 6 }}>{r.remaining_weaknesses.map((w) => <span key={w} className="badge warn">{w}</span>)}</div></>}
            <p className="subtle" style={{ marginTop: 12 }}>{t('no_guarantee')}</p>
          </Card>
          <Card title={t('Priorités')} icon={AlertTriangle}>
            <div className="list">{chapters.slice(0, 12).map((c) => (
              <div key={c.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                <span className={`badge ${c.priority}`}>{t(`prio_${c.priority}`)}</span>
                <div className="grow" style={{ minWidth: 0 }}><div className="truncate" style={{ fontWeight: 600, fontSize: '.88rem' }}>{c.title}</div>{!!c.reasons.length && <div className="subtle" style={{ fontSize: '.76rem' }}>{c.reasons.join(' · ')}</div>}</div>
              </div>
            ))}</div>
          </Card>
          <Card title={t('progress')} icon={CalendarDays}>
            {days.map((d) => { const tk = tasks.filter((x) => x.day === d); return <div key={d} style={{ marginBottom: 8 }}><div className="row between subtle"><span>{t('day')} {d}</span><span>{tk.filter((x) => x.done).length}/{tk.length}</span></div><Progress value={(tk.filter((x) => x.done).length / tk.length) * 100} height={6} /></div>; })}
          </Card>
        </div>
      </div>
      <style>{`@media (max-width: 1000px) { .grid[style*="340px"] { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}

export default function Revision() {
  const { id } = useParams();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { t, locale } = useApp();
  const list = useFetch(id || params.get('new') ? null : '/revision');
  if (id) return <PlanView id={id} />;
  if (params.get('new')) return <NewPlan />;
  if (!list.data) return <Loading />;
  return (
    <div>
      <div className="page-head">
        <div><h1 className="row" style={{ gap: 10 }}><Siren color="var(--bad)" /> {t('rattrapage')}</h1><p>{t('Examen dans quelques jours ? Obtiens un plan intensif de 3 jours basé sur ton propre cours.')}</p></div>
        <Link className="btn primary lg" to="/revision?new=1"><Plus size={18} /> {t('Nouveau plan')}</Link>
      </div>
      {list.data.plans.length === 0 ? <Card><Empty icon={Siren} title={t('Aucun plan pour l’instant')} action={<Link className="btn primary" to="/revision?new=1"><Plus size={16} /> {t('Créer mon plan')}</Link>}>{t('Choisis la date d’examen, tes heures disponibles, tes modules et tes chapitres difficiles.')}</Empty></Card> : (
        <div className="grid g2">{list.data.plans.map((p) => (
          <div key={p.id} className="card hover" role="link" tabIndex={0} onClick={() => nav(`/revision/${p.id}`)} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && nav(`/revision/${p.id}`)}>
            <div className="row between"><b>{p.title}</b><button className="btn ghost icon sm" onClick={async (e) => { e.stopPropagation(); if (confirm(t('Supprimer ce plan ?'))) { await api.del(`/revision/${p.id}`); list.reload(); } }}><Trash2 size={14} /></button></div>
            <div className="subtle" style={{ margin: '4px 0 10px' }}>{t('exam_date')} : {fmtDate(p.exam_date, locale)} · {p.done}/{p.total} {t('tasks')}</div>
            <Progress value={(p.done / Math.max(1, p.total)) * 100} />
          </div>
        ))}</div>
      )}
    </div>
  );
}
