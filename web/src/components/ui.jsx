import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Inbox, AlertTriangle, Sparkles } from 'lucide-react';
import { useApp } from '../store.jsx';

export function Card({ title, icon: Icon, action, children, className = '', ...rest }) {
  return (
    <section className={`card ${className}`} {...rest}>
      {(title || action) && (
        <div className="card-title">
          <h3>{Icon && <Icon size={18} />}{title}</h3>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Progress({ value = 0, height }) {
  return <div className="progress" style={height ? { height } : undefined} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}

export function Ring({ value = 0, size = 72, stroke = 7, label, color }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(v)}%`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color || 'url(#ringGrad)'} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} style={{ transition: 'stroke-dashoffset .6s' }} />
        <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6366f1" /><stop offset="1" stopColor="#0ea5e9" /></linearGradient></defs>
      </svg>
      <span className="v" style={{ fontSize: size / 4.2 }}>{label ?? `${Math.round(v)}%`}</span>
    </div>
  );
}

export function Modal({ open, onClose, title, children, size, footer }) {
  const { t } = useApp();
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  // Portal to <body>: an animated (transformed) ancestor would otherwise trap position:fixed.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${size || ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost icon sm" onClick={onClose} aria-label={t('close')}><X size={18} /></button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Empty({ icon: Icon = Inbox, title, children, action }) {
  return (
    <div className="empty fade-in">
      <Icon size={40} strokeWidth={1.5} />
      {title && <h3>{title}</h3>}
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Spinner({ lg }) { return <span className={`spinner ${lg ? 'lg' : ''}`} role="status" aria-label="…" />; }

export function Loading({ label }) {
  return <div className="empty"><Spinner lg /><p style={{ marginTop: 12 }}>{label}</p></div>;
}

export function ErrorState({ error, onRetry }) {
  const { t } = useApp();
  return (
    <div className="empty">
      <AlertTriangle size={36} />
      <h3>{error?.message || 'Error'}</h3>
      {onRetry && <button className="btn" onClick={onRetry}>{t('retry')}</button>}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tb) => (
        <button key={tb.value} role="tab" aria-selected={value === tb.value} className={`tab ${value === tb.value ? 'active' : ''}`} onClick={() => onChange(tb.value)}>
          {tb.icon && <tb.icon size={16} />}{tb.label}{tb.count != null && <span className="subtle">{tb.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map((o) => <button key={o.value} type="button" className={value === o.value ? 'active' : ''} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

/** The administrator learns what to set; students only see a plain sentence, where AI is the point of the page. */
export function AiOffNotice({ adminOnly = false }) {
  const { aiEnabled, user, t } = useApp();
  const admin = user?.role === 'admin';
  if (aiEnabled !== false || (adminOnly && !admin)) return null;
  return <div className="notice warn" style={{ marginBottom: 16 }}><AlertTriangle size={18} /><span>{t(admin ? 'ai_off' : AI_OFF)}</span></div>;
}

export function PlanLocked({ children }) {
  const { t } = useApp();
  return <div className="notice"><Sparkles size={18} /><span>{children} <a href="/settings?tab=plan" style={{ color: 'var(--brand)', fontWeight: 650 }}>{t('Voir les abonnements →')}</a></span></div>;
}

export function BarChart({ data, valueLabel = (v) => v, height = 140 }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bars" style={{ height }} role="img" aria-label={data.map((d) => `${d.label}: ${valueLabel(d.value)}`).join(', ')}>
      {data.map((d) => (
        <div className="bar-col" key={d.key || d.label}>
          <span className="tip">{d.tip || `${d.label}: ${valueLabel(d.value)}`}</span>
          <div className={`bar ${d.muted ? 'muted' : ''}`} style={{ height: `${(d.value / max) * 100}%` }} />
          <span className="bar-label">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export function fmtDate(s, locale = 'fr') {
  if (!s) return '';
  const d = new Date(s.length <= 10 ? s + 'T00:00:00' : s.replace(' ', 'T') + (s.includes('Z') || s.includes('+') ? '' : 'Z'));
  return d.toLocaleDateString(locale === 'ar' ? 'ar-MA' : locale, { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}
export function timeAgo(s, locale = 'fr') {
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  const diff = (Date.now() - d.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale === 'ar' ? 'ar' : locale, { numeric: 'auto' });
  if (diff < 60) return rtf.format(-Math.round(diff), 'second');
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  return rtf.format(-Math.round(diff / 86400), 'day');
}

// French keys for t(): document kinds, extracted items, notes, processing states, plan limits and features.
export const ITEM_LABEL = { definition: 'Définition', formula: 'Formule', concept: 'Concept', example: 'Exemple', exercise: 'Exercice', question: 'Question', note: 'Note', highlight: 'Surlignage', bookmark: 'Signet', explanation: 'Explication', favorite_exercise: 'Exercice favori' };
export const STATUS_LABEL = { queued: 'En file', extracting: 'Extraction', ocr: 'OCR', indexing: 'Indexation', structuring: 'Analyse IA', ready: 'Prêt', error: 'Erreur' };
export const LIMIT_LABEL = { uploads_per_month: 'Imports / mois', ai_messages_per_day: 'Messages IA / jour', quizzes_per_month: 'Quiz / mois', max_file_mb: 'Taille max. par fichier (Mo)' };
export const FEATURE_LABEL = { solver: 'Solveur d’exercices', exams: 'Simulations d’examen', flashcards: 'Flashcards', revision: 'Mode Rattrapage', audio: 'Explications audio', explanations: 'Explications', ai_structuring: 'Analyse IA', analytics: 'Statistiques' };
export const AI_OFF = 'Les explications par IA ne sont pas encore activées sur ce serveur. La lecture, la recherche, les cartes et les plans de révision fonctionnent.';
export const KIND_LABEL = { course: 'Cours', td: 'TD / Série', tp: 'TP', exam: 'Examen', notes: 'Mémo', other: 'Autre' };
