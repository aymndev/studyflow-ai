import { Link, useNavigate } from 'react-router-dom';
import {
  PlayCircle, FileText, Calculator, ListChecks, GraduationCap, CalendarClock, Flame, Target, Layers, AlertTriangle, Sparkles, BookOpen, Siren, ArrowRight, Clock,
} from 'lucide-react';
import { useApp, useFetch } from '../store.jsx';
import { Card, Progress, Ring, Empty, Loading, ErrorState, AiOffNotice, BarChart, fmtDate, KIND_LABEL, STATUS_LABEL, LIMIT_LABEL } from '../components/ui.jsx';

function greeting(t) {
  const h = new Date().getHours();
  return h < 12 ? t('good_morning') : h < 18 ? t('good_afternoon') : t('good_evening');
}

export default function Dashboard() {
  const { t, locale } = useApp();
  const nav = useNavigate();
  const { data: d, error, loading, reload } = useFetch('/study/dashboard');
  if (loading && !d) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const goalPct = Math.min(100, (d.today.minutes / Math.max(1, d.today.goal)) * 100);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
    const w = d.week.find((x) => x.day === day);
    return { key: day, label: new Date(day).toLocaleDateString(locale === 'ar' ? 'ar' : locale, { weekday: 'narrow' }), value: Math.round(w?.minutes || 0), muted: i !== 6 };
  });

  const quick = [
    { icon: PlayCircle, label: t('continue_learning'), onClick: () => nav(d.continue_lesson ? `/lessons/${d.continue_lesson.lesson_id}` : '/modules'), sub: d.continue_lesson?.label },
    { icon: FileText, label: t('explain_pdf'), onClick: () => nav(d.recent_documents[0] ? `/documents/${d.recent_documents[0].id}` : '/modules'), sub: d.recent_documents[0]?.title },
    { icon: Calculator, label: t('solve_exercise'), onClick: () => nav('/solver') },
    { icon: ListChecks, label: t('generate_quiz'), onClick: () => nav('/quizzes?new=quiz') },
    { icon: GraduationCap, label: t('exam_simulation'), onClick: () => nav('/quizzes?new=exam') },
  ];

  return (
    <div>
      <AiOffNotice adminOnly />
      <section className="hero" style={{ marginBottom: 20 }}>
        <div className="row between wrap" style={{ position: 'relative', zIndex: 1, gap: 24 }}>
          <div>
            <div className="muted" style={{ fontWeight: 600 }}>{greeting(t)}{d.semester ? ` · ${d.semester.name}` : ''}</div>
            <h1 style={{ fontSize: '2rem', margin: '4px 0 8px' }}>{d.user.name} 👋</h1>
            <p className="muted" style={{ maxWidth: 520, margin: 0 }}>
              {d.modules.length ? t('{m} modules · {d} documents · {l} leçons étudiées', { m: d.modules.length, d: d.totals.documents, l: d.totals.lessons_studied }) : t('Commence par créer tes modules et importer tes cours.')}
            </p>
          </div>
          <div className="row" style={{ gap: 20 }}>
            <div className="col" style={{ alignItems: 'center', gap: 4 }}>
              <Ring value={goalPct} size={84} color="#fff" label={`${d.today.minutes}′`} />
              <span className="muted" style={{ fontSize: '.78rem' }}>{t('daily_goal')} {d.today.goal}′</span>
            </div>
            <div className="col" style={{ gap: 10 }}>
              <div className="row" style={{ gap: 8 }}><Flame size={20} /><b style={{ fontSize: '1.3rem' }}>{d.streak}</b><span className="muted">{t('streak')}</span></div>
              <div className="row" style={{ gap: 8 }}><Layers size={20} /><b style={{ fontSize: '1.3rem' }}>{d.flashcards_due}</b><span className="muted">{t('due_cards')}</span></div>
            </div>
          </div>
        </div>
      </section>

      <h2 style={{ margin: '8px 0 12px' }}>{t('quick_study')}</h2>
      <div className="grid g4 quick" style={{ marginBottom: 24 }}>
        {quick.map((q) => (
          <button key={q.label} className="card hover pad-sm" onClick={q.onClick} style={{ textAlign: 'start', border: '1px solid var(--border)' }}>
            <div className="icon-tile soft" style={{ marginBottom: 10 }}><q.icon size={20} /></div>
            <div style={{ fontWeight: 650 }}>{q.label}</div>
            {q.sub && <div className="subtle truncate">{q.sub}</div>}
          </button>
        ))}
      </div>

      <div className="grid g2">
        {d.active_plan && (
          <Card title={t('rattrapage')} icon={Siren} action={<Link className="btn sm" to={`/revision/${d.active_plan.id}`}>{t('open')}</Link>}>
            <div className="row" style={{ gap: 16 }}>
              <Ring value={d.active_plan.readiness.score} />
              <div className="grow">
                <b>{d.active_plan.title}</b>
                <div className="subtle">{t('exam_date')} : {fmtDate(d.active_plan.exam_date, locale)} · {d.active_plan.readiness.tasks.done}/{d.active_plan.readiness.tasks.total} {t('tasks')}</div>
                <Progress value={(d.active_plan.readiness.tasks.done / Math.max(1, d.active_plan.readiness.tasks.total)) * 100} />
              </div>
            </div>
          </Card>
        )}

        <Card title={t('recommended')} icon={Sparkles}>
          {d.recommendations.length === 0 ? <p className="muted">{t('Importe un cours pour recevoir des recommandations.')}</p> : (
            <div className="list">
              {d.recommendations.map((r, i) => (
                <Link key={i} to={r.link} className="list-item">
                  <div className="icon-tile soft" style={{ width: 34, height: 34 }}>{{ revision: <Siren size={16} />, flashcards: <Layers size={16} />, weak: <AlertTriangle size={16} />, exam: <CalendarClock size={16} />, lesson: <BookOpen size={16} /> }[r.kind]}</div>
                  <div className="grow" style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }} className="truncate">{r.title}</div><div className="subtle truncate">{r.detail}</div></div>
                  <ArrowRight size={16} className="subtle" />
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card title={t('upcoming_exams')} icon={CalendarClock} action={<Link className="btn sm ghost" to="/modules">{t('modules')}</Link>}>
          {d.upcoming_exams.length === 0 ? <p className="muted">{t('Ajoute la date d’examen de tes modules pour voir le compte à rebours.')}</p> : (
            <div className="list">
              {d.upcoming_exams.map((x) => (
                <Link key={x.module_id} to={`/modules/${x.module_id}`} className="list-item">
                  <span className="mod-swatch" style={{ background: x.color }} />
                  <div className="grow"><div style={{ fontWeight: 600 }}>{x.name}</div><div className="subtle">{fmtDate(x.exam_date, locale)}</div></div>
                  <span className={`badge ${x.days_left <= 3 ? 'bad' : x.days_left <= 7 ? 'warn' : ''}`}>{t('J-{n}', { n: x.days_left })}</span>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card title={t('study_time')} icon={Clock} action={<span className="subtle">{t('this_week')} : {d.totals.minutes_week} {t('minutes')}</span>}>
          <BarChart data={days} valueLabel={(v) => t('{n} min', { n: v })} />
        </Card>

        <Card title={t('modules')} icon={BookOpen} className="span-2" action={<Link className="btn sm ghost" to="/modules">{t('all')}</Link>}>
          {d.modules.length === 0 ? <Empty title={t('no_data')} action={<Link className="btn primary" to="/modules">{t('new_module')}</Link>} /> : (
            <div className="grid g3">
              {d.modules.map((m) => (
                <Link key={m.id} to={`/modules/${m.id}`} className="card hover pad-sm mod-card" style={{ '--mc': m.color }}>
                  <div className="row between"><b className="truncate">{m.name}</b><span className="subtle">{m.stats.progress}%</span></div>
                  <div className="subtle" style={{ margin: '4px 0 10px' }}>{t('{n} docs', { n: m.stats.documents })} · {t('{n} leçons', { n: m.stats.lessons })}{m.stats.quiz_average != null ? ` · ${t('quiz {n}%', { n: m.stats.quiz_average })}` : ''}</div>
                  <Progress value={m.stats.progress} />
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card title={t('recent_lessons')} icon={PlayCircle}>
          {d.recent_lessons.length === 0 ? <p className="muted">{t('no_data')}</p> : (
            <div className="list">{d.recent_lessons.map((l) => (
              <Link key={l.lesson_id} to={`/lessons/${l.lesson_id}`} className="list-item"><span className="mod-swatch" style={{ background: l.color }} /><div className="grow" style={{ minWidth: 0 }}><div className="truncate" style={{ fontWeight: 600 }}>{l.label}</div><div className="subtle">{l.module_name}</div></div></Link>
            ))}</div>
          )}
        </Card>

        <Card title={t('recent_documents')} icon={FileText}>
          {d.recent_documents.length === 0 ? <p className="muted">{t('no_data')}</p> : (
            <div className="list">{d.recent_documents.map((x) => (
              <Link key={x.id} to={`/documents/${x.id}`} className="list-item"><FileText size={16} className="subtle" /><div className="grow" style={{ minWidth: 0 }}><div className="truncate" style={{ fontWeight: 600 }}>{x.title}</div><div className="subtle">{x.module_name} · {t(KIND_LABEL[x.kind])} · {x.pages} p.</div></div>{x.status !== 'ready' && <span className="badge warn">{t(STATUS_LABEL[x.status] || x.status)}</span>}</Link>
            ))}</div>
          )}
        </Card>

        <Card title={t('weak_points')} icon={Target}>
          {d.weak_concepts.length === 0 ? <p className="muted">{t('Fais des quiz : tes points faibles apparaîtront ici.')}</p> : (
            <div className="list">{d.weak_concepts.map((w) => (
              <Link key={w.concept + w.module_id} to={`/modules/${w.module_id}?tab=chat&ask=${encodeURIComponent(t('Réexplique-moi autrement : {x}', { x: w.concept }))}`} className="list-item">
                <AlertTriangle size={16} color="var(--warn)" /><div className="grow"><div style={{ fontWeight: 600 }}>{w.concept}</div><div className="subtle">{w.module_name} · {w.wrong} ✗ / {w.correct} ✓</div></div>
              </Link>
            ))}</div>
          )}
          {!!d.weak_modules.length && <p className="subtle" style={{ marginTop: 10 }}>{t('Modules à renforcer : {x}', { x: d.weak_modules.map((m) => `${m.name} (${m.quiz_average}%)`).join(', ') })}</p>}
        </Card>

        <Card title={t('usage')} icon={Target}>
          {Object.entries(d.usage.limits).map(([k, v]) => (
            <div key={k} style={{ marginBottom: 10 }}>
              <div className="row between subtle"><span>{t(LIMIT_LABEL[k] || k)}</span><span>{v.used} / {v.limit}</span></div>
              <Progress value={(v.used / Math.max(1, v.limit)) * 100} height={6} />
            </div>
          ))}
          <Link to="/settings?tab=plan" className="subtle" style={{ color: 'var(--brand)' }}>{t('plan')} : {d.usage.label}</Link>
        </Card>
      </div>
    </div>
  );
}
