import { Link, useParams, useNavigate } from 'react-router-dom';
import { CheckCircle2, XCircle, MinusCircle, HelpCircle, FileText, RotateCcw, BookOpen, Target, MessageSquare } from 'lucide-react';
import { useApp, useFetch } from '../store.jsx';
import { Card, Ring, Loading, ErrorState } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';

const ICON = { correct: [CheckCircle2, 'var(--good)', 'Correct'], wrong: [XCircle, 'var(--bad)', 'Faux'], partial: [MinusCircle, 'var(--warn)', 'Partiel'], needs_review: [HelpCircle, 'var(--text-3)', 'À auto-évaluer'] };

function fmtAnswer(q, t) {
  const a = q.your_answer;
  if (a == null || a === '' || (Array.isArray(a) && !a.length)) return `_${t('(pas de réponse)')}_`;
  if (Array.isArray(a)) return a.map((i) => `**${String.fromCharCode(65 + i)}.** ${q.options[i]}`).join('\n\n');
  if (q.type === 'code') return '```\n' + a + '\n```';
  return String(a);
}

export default function QuizReview() {
  const { aid } = useParams();
  const nav = useNavigate();
  const { t } = useApp();
  const { data, error, loading, reload } = useFetch(`/quizzes/attempts/${aid}/review`);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const pct = Math.round((data.attempt.score / Math.max(1, data.attempt.max_score)) * 100);
  const official = data.quiz.origin === 'official';
  const counts = data.questions.reduce((a, q) => ({ ...a, [q.result.status]: (a[q.result.status] || 0) + 1 }), {});
  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row wrap" style={{ gap: 24 }}>
          <Ring value={pct} size={110} stroke={10} />
          <div className="grow">
            <div className="subtle">{t('review')} · {official ? t('official') : t('ai_generated')}</div>
            <h1>{data.quiz.title}</h1>
            <p className="muted" style={{ margin: '4px 0 10px' }}>{t('score')} : <b>{data.attempt.score} / {data.attempt.max_score}</b>{counts.needs_review ? ` ${t('(sans les {n} question(s) à auto-évaluer)', { n: counts.needs_review })}` : ''}</p>
            <div className="row wrap" style={{ gap: 6 }}>
              {Object.entries(counts).map(([k, n]) => { const [I, c, l] = ICON[k]; return <span key={k} className="badge"><I size={13} color={c} /> {n} {t(l)}</span>; })}
            </div>
          </div>
          <div className="col" style={{ gap: 6 }}>
            <button className="btn" onClick={() => nav(`/quizzes/${data.quiz.id}/take?mode=test`)}><RotateCcw size={16} /> {t('Refaire')}</button>
            <Link className="btn ghost" to={`/modules/${data.quiz.module_id}`}><BookOpen size={16} /> {t('Module')}</Link>
          </div>
        </div>
      </div>

      {(!!data.weak_concepts.length) && (
        <Card title={t('weak_concepts')} icon={Target} style={{ marginBottom: 16 }}>
          <div className="list">
            {data.recommendations.map((r) => (
              <div key={r.concept} className="list-item">
                <span className="grow"><b>{r.concept}</b></span>
                {r.lesson && <Link className="btn sm" to={`/lessons/${r.lesson.id}`}><BookOpen size={14} /> {r.lesson.title}</Link>}
                <Link className="btn sm ghost" to={`/modules/${data.quiz.module_id}?tab=chat&ask=${encodeURIComponent(t('J’ai fait des erreurs sur « {x} ». Réexplique-le autrement, plus simplement, puis donne-moi un exercice facile.', { x: r.concept }))}`}><MessageSquare size={14} /> {t('Réexpliquer')}</Link>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="col" style={{ gap: 12 }}>
        {data.questions.map((q, i) => {
          const [I, c, l] = ICON[q.result.status];
          return (
            <div key={i} className="card">
              <div className="row between" style={{ marginBottom: 8 }}>
                <span className="row" style={{ gap: 8 }}><I size={20} color={c} /><b>{t('Question {n}', { n: i + 1 })}</b><span className="subtle">{t(l)} · {q.result.earned}/{q.result.points} pt</span></span>
                <span className="row" style={{ gap: 6 }}>{q.concept && <span className="badge">{q.concept}</span>}{q.source_document_id && <Link className="source-chip" to={`/documents/${q.source_document_id}?page=${q.source_page}`}><FileText size={12} /> p.{q.source_page}</Link>}</span>
              </div>
              <Markdown text={q.prompt} />
              {(q.type === 'mcq' || q.type === 'true_false') ? (
                <div className="col" style={{ gap: 6, marginTop: 10 }}>
                  {q.options.map((o, j) => {
                    const sel = (q.your_answer || []).includes(j);
                    const ok = (q.correct_indices || []).includes(j);
                    return <div key={j} className={`opt ${ok ? 'correct' : sel ? 'wrong' : ''}`} style={{ cursor: 'default' }}><span className="key">{String.fromCharCode(65 + j)}</span><span className="grow"><Markdown text={o} /></span>{sel && <span className="subtle">{t('ton choix')}</span>}</div>;
                  })}
                </div>
              ) : (
                <div className="grid g2" style={{ marginTop: 10, gap: 10 }}>
                  <div className="term"><b>{t('Ta réponse')}</b><Markdown text={fmtAnswer(q, t)} /></div>
                  {!official && <div className="term"><b>{t('Réponse attendue')}</b><Markdown text={q.answer || '—'} /></div>}
                </div>
              )}
              {q.result.feedback && <div className={`feedback ${q.result.status === 'correct' ? 'good' : 'bad'}`}><b>{t('Correction :')}</b> <Markdown text={q.result.feedback} /></div>}
              {q.explanation && <div className="feedback" style={{ background: 'var(--surface-2)' }}><Markdown text={q.explanation} /></div>}
              {official && q.result.status === 'needs_review' && <p className="subtle" style={{ marginTop: 8 }}>{t('Examen officiel : pas de corrigé enregistré.')} <Link style={{ color: 'var(--brand)' }} to={`/solver?document=${q.source_document_id}&page=${q.source_page}`}>{t('Demander une correction détaillée au solveur →')}</Link></p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
