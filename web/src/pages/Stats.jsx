import { Link } from 'react-router-dom';
import { BarChart3, Target, TrendingUp, Award, Clock, BookOpen } from 'lucide-react';
import { useApp, useFetch } from '../store.jsx';
import { Card, Loading, Progress, BarChart, Empty } from '../components/ui.jsx';

export default function Stats() {
  const { t } = useApp();
  const { data } = useFetch('/study/stats');
  if (!data) return <Loading />;
  const days = Array.from({ length: 28 }, (_, i) => {
    const day = new Date(Date.now() - (27 - i) * 86400000).toISOString().slice(0, 10);
    const r = data.daily.find((x) => x.day === day);
    return { key: day, label: i % 7 === 6 ? day.slice(5) : '', value: Math.round(r?.minutes || 0), tip: `${day}: ${t('{n} min', { n: Math.round(r?.minutes || 0) })}`, muted: i !== 27 };
  });
  const maxMod = Math.max(1, ...data.by_module.map((m) => m.minutes));
  return (
    <div>
      <div className="page-head"><div><h1>{t('stats')}</h1><p>{t('Temps d’étude, résultats, matières fortes et faibles, erreurs répétées.')}</p></div></div>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card pad-sm stat"><span className="v">{data.streak}</span><span className="l">{t('streak')}</span></div>
        <div className="card pad-sm stat"><span className="v">{data.active_days}</span><span className="l">{t('Jours actifs')}</span></div>
        <div className="card pad-sm stat"><span className="v">{Math.round(data.daily.reduce((s, d) => s + d.minutes, 0) / 60 * 10) / 10} {t('h')}</span><span className="l">{t('28 derniers jours')}</span></div>
        <div className="card pad-sm stat"><span className="v">{data.scores.length ? Math.round(data.scores.reduce((s, x) => s + (x.pct || 0), 0) / data.scores.length) + '%' : '—'}</span><span className="l">{t('Moyenne quiz')}</span></div>
      </div>
      <div className="grid g2">
        <Card title={t('{x} (28 j)', { x: t('study_time') })} icon={Clock} className="span-2"><BarChart data={days} valueLabel={(v) => t('{n} min', { n: v })} height={160} /></Card>
        <Card title={t('Résultats des quiz')} icon={TrendingUp}>
          {data.scores.length === 0 ? <p className="muted">{t('no_data')}</p> : <BarChart data={data.scores.map((s, i) => ({ key: i, label: '', value: s.pct || 0, tip: `${s.day} · ${s.module} · ${s.pct}% (${s.kind})`, muted: i !== data.scores.length - 1 }))} valueLabel={(v) => `${v}%`} />}
        </Card>
        <Card title={t('Temps par module (7 j)')} icon={BarChart3}>
          {data.by_module.map((m) => (
            <div key={m.id} className="hbar"><span className="truncate row" style={{ gap: 6 }}><span className="mod-swatch" style={{ background: m.color }} />{m.name}</span><div className="track"><div className="fill" style={{ width: `${(m.minutes / maxMod) * 100}%` }} /></div><span className="subtle">{t('{n} min', { n: Math.round(m.minutes) })}</span></div>
          ))}
        </Card>
        <Card title={t('Progression par module')} icon={BookOpen}>
          {data.modules.map((m) => (
            <Link key={m.id} to={`/modules/${m.id}`} style={{ display: 'block', marginBottom: 10 }}>
              <div className="row between" style={{ fontSize: '.88rem' }}><span className="row" style={{ gap: 6 }}><span className="mod-swatch" style={{ background: m.color }} />{m.name}</span><span className="subtle">{t('{d}/{n} leçons', { d: m.stats.lessons_studied, n: m.stats.lessons })}{m.stats.quiz_average != null ? ` · ${t('quiz {n}%', { n: m.stats.quiz_average })}` : ''}</span></div>
              <Progress value={m.stats.progress} height={6} />
            </Link>
          ))}
        </Card>
        <Card title={t('Concepts à retravailler')} icon={Target}>
          {data.weak_concepts.length === 0 ? <Empty title={t('Rien à signaler')}>{t('Les erreurs répétées aux quiz, flashcards et questions de leçon apparaîtront ici.')}</Empty> : (
            <div className="list">{data.weak_concepts.map((c) => (
              <div key={c.concept + c.module} className="list-item"><div className="grow"><b>{c.concept}</b><div className="subtle">{c.module}</div></div><span className="badge bad">{c.wrong} ✗</span><span className="badge good">{c.correct} ✓</span>{c.streak_wrong >= 2 && <span className="badge warn">{t('{n} de suite', { n: c.streak_wrong })}</span>}</div>
            ))}</div>
          )}
        </Card>
        <Card title={t('Points forts')} icon={Award}>
          {data.strong_concepts.length === 0 ? <p className="muted">{t('no_data')}</p> : <div className="row wrap" style={{ gap: 6 }}>{data.strong_concepts.map((c) => <span key={c.concept + c.module} className="badge good">{c.concept} · {c.correct}✓</span>)}</div>}
        </Card>
      </div>
    </div>
  );
}
