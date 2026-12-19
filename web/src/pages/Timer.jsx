import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Play, Pause, RotateCcw, Maximize2, Minimize2, Coffee, Brain, Flame } from 'lucide-react';
import { api } from '../api.js';
import { notify } from '../notify.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Seg, Ring, BarChart } from '../components/ui.jsx';

const PRESETS = { pomodoro: [25, 5], long: [50, 10], short: [15, 3] };

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination); o.frequency.value = 880; g.gain.value = 0.08;
    o.start(); setTimeout(() => { o.stop(); ctx.close(); }, 350);
  } catch { /* audio not available */ }
}

export default function TimerPage() {
  const { t, toast, user, updateUser, locale } = useApp();
  const [params] = useSearchParams();
  const mods = useFetch('/modules');
  const stats = useFetch('/study/stats');
  const dash = useFetch('/study/dashboard');
  const [preset, setPreset] = useState('pomodoro');
  const [phase, setPhase] = useState('focus');
  const [moduleId, setModuleId] = useState('');
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(PRESETS.pomodoro[0] * 60);
  const [focusMode, setFocusMode] = useState(params.get('mode') === 'focus');
  const [cycles, setCycles] = useState(0);
  const endAt = useRef(null);
  const startedAt = useRef(null);
  const total = (phase === 'focus' ? PRESETS[preset][0] : PRESETS[preset][1]) * 60;

  useEffect(() => { if (!running) setLeft(total); }, [preset, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const l = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(l);
      if (l === 0) { clearInterval(id); finish(); }
    }, 250);
    return () => clearInterval(id);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.title = running ? `${fmt(left)} · ${phase === 'focus' ? t('focus') : t('break')}` : 'StudyFlow AI'; return () => { document.title = 'StudyFlow AI'; }; }, [left, running, phase, t]);

  const start = () => { endAt.current = Date.now() + left * 1000; if (!startedAt.current) startedAt.current = new Date(); setRunning(true); };
  const pause = () => setRunning(false);
  const reset = () => { setRunning(false); setLeft(total); startedAt.current = null; };
  async function finish() {
    setRunning(false);
    beep();
    if (phase === 'focus') {
      const minutes = PRESETS[preset][0];
      try { await api.post('/study/sessions', { minutes, module_id: moduleId ? Number(moduleId) : null, kind: 'pomodoro', started_at: startedAt.current?.toISOString() }); } catch (e) { toast(e.message, 'error'); }
      setCycles((c) => c + 1);
      toast(t('Session terminée — fais une pause !'), 'success');
      notify('StudyFlow', t('Pause de {n} min', { n: PRESETS[preset][1] }));
      setPhase('break');
      stats.reload(); dash.reload();
    } else {
      toast(t('Pause terminée — on reprend ?'), 'info');
      setPhase('focus');
    }
    startedAt.current = null;
  }
  const saveFree = async () => {
    // Log the elapsed part of an interrupted focus session.
    const done = (total - left) / 60;
    if (phase !== 'focus' || done < 1) return reset();
    await api.post('/study/sessions', { minutes: Math.round(done * 10) / 10, module_id: moduleId ? Number(moduleId) : null, kind: 'focus', started_at: startedAt.current?.toISOString() });
    toast(t('{n} min enregistrées', { n: Math.round(done) }), 'success'); reset(); stats.reload(); dash.reload();
  };

  const clock = (
    <div className="col" style={{ alignItems: 'center', gap: 18 }}>
      <span className={`badge ${phase === 'focus' ? 'brand' : 'good'}`}>{phase === 'focus' ? <><Brain size={13} /> {t('focus')}</> : <><Coffee size={13} /> {t('break')}</>}</span>
      <div className="big-clock">{fmt(left)}</div>
      <div style={{ width: 'min(420px, 80vw)' }}><div className="progress" style={{ height: 6 }}><span style={{ width: `${((total - left) / total) * 100}%` }} /></div></div>
      <div className="row">
        {running ? <button className="btn lg" onClick={pause}><Pause size={18} /> {t('Pause')}</button> : <button className="btn primary lg" onClick={start}><Play size={18} /> {t('start')}</button>}
        <button className="btn lg icon" onClick={reset} title={t('Réinitialiser')} aria-label={t('Réinitialiser')}><RotateCcw size={18} /></button>
        {(total - left) > 60 && !running && phase === 'focus' && <button className="btn lg" onClick={saveFree}>{t('Enregistrer {n} min', { n: Math.round((total - left) / 60) })}</button>}
        <button className="btn lg icon" onClick={() => setFocusMode(!focusMode)} title={t('Mode plein écran')} aria-label={t('Mode plein écran')}>{focusMode ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
      </div>
      <span className="subtle">{t('Cycles : {n}', { n: cycles })}</span>
    </div>
  );
  if (focusMode) return <div className="focus-mode">{clock}</div>;

  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
    const r = stats.data?.daily.find((x) => x.day === day);
    return { key: day, label: new Date(day).toLocaleDateString(locale === 'ar' ? 'ar' : locale, { weekday: 'short' }), value: Math.round(r?.minutes || 0), muted: i !== 6 };
  });
  const today = dash.data?.today;
  return (
    <div>
      <div className="page-head"><div><h1>{t('timer')}</h1><p>{t('Pomodoro, sessions de focus, objectifs quotidiens et séries.')}</p></div></div>
      <div className="grid g2">
        <Card className="span-2" style={{ padding: '40px 24px' }}>
          <div className="row wrap" style={{ justifyContent: 'center', gap: 10, marginBottom: 24 }}>
            <Seg value={preset} onChange={(v) => { if (!running) setPreset(v); }} options={[{ value: 'short', label: '15 / 3' }, { value: 'pomodoro', label: '25 / 5' }, { value: 'long', label: '50 / 10' }]} />
            <select className="select" style={{ width: 'auto' }} value={moduleId} onChange={(e) => setModuleId(e.target.value)}><option value="">{t('Module (facultatif)')}</option>{mods.data?.modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          </div>
          {clock}
        </Card>
        <Card title={t('daily_goal')} icon={Flame}>
          <div className="row" style={{ gap: 18 }}>
            <Ring value={today ? (today.minutes / Math.max(1, today.goal)) * 100 : 0} size={96} label={`${today?.minutes || 0}′`} />
            <div>
              <div><b>{dash.data?.streak || 0}</b> {t('streak')}</div>
              <label className="label" style={{ marginTop: 10 }}>{t('Objectif (min/jour)')}</label>
              <input className="input" type="number" min="5" max="720" style={{ width: 110 }} defaultValue={user.daily_goal_min} onBlur={(e) => updateUser({ daily_goal_min: Number(e.target.value) }).then(() => dash.reload())} />
            </div>
          </div>
        </Card>
        <Card title={t('this_week')} icon={Brain}><BarChart data={days} valueLabel={(v) => t('{n} min', { n: v })} /></Card>
      </div>
    </div>
  );
}
function fmt(s) { return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
