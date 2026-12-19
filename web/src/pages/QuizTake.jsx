import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { Flag, ChevronLeft, ChevronRight, Send, Clock, Eye, FileText } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../store.jsx';
import { Loading, ErrorState, Modal, Spinner } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';

function Timer({ deadline, offset, onExpire }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const left = Math.max(0, new Date(deadline.replace(' ', 'T') + 'Z').getTime() - (now + offset));
  useEffect(() => { if (left <= 0) onExpire(); }, [left, onExpire]);
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
  return <span className={`timer ${left < 5 * 60000 ? 'low' : ''}`}><Clock size={14} style={{ verticalAlign: -2 }} /> {String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}</span>;
}

export default function QuizTake() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const mode = params.get('mode') === 'study' ? 'study' : 'test';
  const nav = useNavigate();
  const { t, toast } = useApp();
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [answers, setAnswers] = useState({});
  const [cur, setCur] = useState(0);
  const [flags, setFlags] = useState(new Set());
  const [revealed, setRevealed] = useState(new Set());
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const saveTimer = useRef(null);
  const offset = useRef(0);

  useEffect(() => {
    api.post(`/quizzes/${id}/start`, { mode }).then((r) => {
      offset.current = new Date(r.attempt.server_now).getTime() - Date.now();
      setState(r); setAnswers(r.attempt.answers || {});
    }).catch(setError);
  }, [id, mode]);

  const setAnswer = (i, v) => {
    setAnswers((a) => {
      const next = { ...a, [i]: v };
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => api.patch(`/quizzes/attempts/${state.attempt.id}`, { answers: next }).catch(() => {}), 600);
      return next;
    });
  };
  const submit = useCallback(async () => {
    if (submitting || !state) return;
    setSubmitting(true);
    try { await api.post(`/quizzes/attempts/${state.attempt.id}/submit`, { answers }); nav(`/attempts/${state.attempt.id}`, { replace: true }); }
    catch (e) { toast(e.message, 'error'); setSubmitting(false); }
  }, [answers, state, submitting, nav, toast]);
  const expire = useCallback(() => { toast(t('Temps écoulé — copie envoyée automatiquement'), 'info'); submit(); }, [submit, toast, t]);

  if (error) return <ErrorState error={error} />;
  if (!state) return <Loading />;
  const qs = state.questions;
  const q = qs[cur];
  const answered = (i) => { const a = answers[i]; return a != null && a !== '' && !(Array.isArray(a) && !a.length); };
  const nAnswered = qs.filter((_, i) => answered(i)).length;
  const isRevealed = mode === 'study' && revealed.has(cur);

  return (
    <div style={{ maxWidth: 880, margin: '0 auto' }}>
      <div className="exam-bar">
        <div className="grow" style={{ minWidth: 0 }}>
          <b className="truncate" style={{ display: 'block' }}>{state.quiz.title}</b>
          <span className="subtle">{state.quiz.origin === 'official' ? t('official') : t('ai_generated')} · {mode === 'study' ? t('study_mode') : t('test_mode')} · {nAnswered}/{qs.length}</span>
        </div>
        {state.attempt.deadline_at && <Timer deadline={state.attempt.deadline_at} offset={offset.current} onExpire={expire} />}
        <button className="btn primary sm" onClick={() => setConfirm(true)}><Send size={14} /> {t('submit')}</button>
      </div>

      <div className="qnav" style={{ marginBottom: 16 }}>
        {qs.map((_, i) => <button key={i} className={`${answered(i) ? 'answered' : ''} ${i === cur ? 'current' : ''} ${flags.has(i) ? 'flag' : ''}`} onClick={() => setCur(i)} aria-label={t('Question {n}', { n: i + 1 })}>{i + 1}</button>)}
      </div>

      <div className="card fade-in" key={cur}>
        <div className="row between" style={{ marginBottom: 10 }}>
          <span className="badge brand">{t('Question {n} · {p} pt', { n: cur + 1, p: q.points })}</span>
          <div className="row" style={{ gap: 6 }}>
            {q.difficulty && <span className="badge">{t({ easy: 'Facile', medium: 'Moyen', hard: 'Difficile' }[q.difficulty] || q.difficulty)}</span>}
            <button className={`btn sm ${flags.has(cur) ? '' : 'ghost'}`} onClick={() => setFlags((f) => { const n = new Set(f); n.has(cur) ? n.delete(cur) : n.add(cur); return n; })}><Flag size={14} /> {t('À revoir')}</button>
          </div>
        </div>
        <Markdown text={q.prompt} />
        <div style={{ marginTop: 14 }}>
          {(q.type === 'mcq' || q.type === 'true_false') && (
            <div className="col" style={{ gap: 8 }}>
              {q.options.map((o, i) => {
                const sel = (answers[cur] || []).includes(i);
                const cls = isRevealed ? (q.correct_indices.includes(i) ? 'correct' : sel ? 'wrong' : '') : sel ? 'selected' : '';
                return <button key={i} type="button" className={`opt ${cls}`} onClick={() => setAnswer(cur, sel ? (answers[cur] || []).filter((x) => x !== i) : q.type === 'true_false' ? [i] : [...(answers[cur] || []), i])}><span className="key">{String.fromCharCode(65 + i)}</span><span className="grow"><Markdown text={o} /></span></button>;
              })}
              {q.type === 'mcq' && <span className="subtle">{t('Coche toutes les bonnes réponses.')}</span>}
            </div>
          )}
          {q.type === 'numeric' && <input className="input" style={{ maxWidth: 260 }} inputMode="decimal" placeholder={t('Valeur numérique')} value={answers[cur] ?? ''} onChange={(e) => setAnswer(cur, e.target.value)} />}
          {(q.type === 'short' || q.type === 'written') && <textarea className="textarea" rows={q.type === 'written' ? 9 : 3} dir="auto" placeholder={t('Ta réponse…')} value={answers[cur] ?? ''} onChange={(e) => setAnswer(cur, e.target.value)} />}
          {q.type === 'code' && <textarea className="textarea mono" rows={12} spellCheck={false} style={{ direction: 'ltr', textAlign: 'left' }} placeholder={t('# Ton code')} value={answers[cur] ?? ''} onChange={(e) => setAnswer(cur, e.target.value)} onKeyDown={(e) => { if (e.key === 'Tab') { e.preventDefault(); const el = e.target; const s = el.selectionStart; const v = el.value.slice(0, s) + '    ' + el.value.slice(el.selectionEnd); setAnswer(cur, v); requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 4; }); } }} />}
        </div>
        {mode === 'study' && (
          <div style={{ marginTop: 14 }}>
            {!isRevealed ? <button className="btn sm" onClick={() => setRevealed((r) => new Set(r).add(cur))}><Eye size={14} /> {t('show_answer')}</button> : (
              <div className="feedback" style={{ background: 'var(--surface-2)' }}>
                {q.answer && <div><b>{t('Réponse :')}</b> <Markdown text={q.answer} /></div>}
                <Markdown text={q.explanation} />
                {q.source_document_id && <Link className="source-chip" to={`/documents/${q.source_document_id}?page=${q.source_page}`}><FileText size={12} /> p.{q.source_page}</Link>}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="row between" style={{ marginTop: 16 }}>
        <button className="btn" disabled={cur === 0} onClick={() => setCur(cur - 1)}><ChevronLeft size={16} /> {t('previous')}</button>
        {cur < qs.length - 1 ? <button className="btn primary" onClick={() => setCur(cur + 1)}>{t('next')} <ChevronRight size={16} /></button> : <button className="btn primary" onClick={() => setConfirm(true)}><Send size={16} /> {t('submit')}</button>}
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title={t('Rendre la copie ?')} footer={<>
        <button className="btn" onClick={() => setConfirm(false)}>{t('cancel')}</button>
        <button className="btn primary" disabled={submitting} onClick={submit}>{submitting ? <><Spinner /> {t('Correction…')}</> : t('submit')}</button>
      </>}>
        <p>{t('{a}/{n} questions répondues', { a: nAnswered, n: qs.length })}{flags.size ? ` · ${t('{n} marquée(s) « à revoir »', { n: flags.size })}` : ''}.</p>
        {nAnswered < qs.length && <p className="subtle">{t('Les questions sans réponse compteront 0.')}</p>}
        <p className="subtle">{t('QCM, vrai/faux et problèmes numériques sont corrigés automatiquement ; les réponses rédigées sont évaluées par l’IA selon un barème.')}</p>
      </Modal>
    </div>
  );
}
