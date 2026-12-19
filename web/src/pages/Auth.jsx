import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpenCheck, Brain, Siren, Layers, FileSearch } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../store.jsx';
import { LOCALES } from '../i18n.js';
import { Spinner } from '../components/ui.jsx';

export default function Auth({ mode }) {
  const { t, setUser, refreshMe, toast, locale, setLocale } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if (mode === 'login') { const r = await api.post('/auth/login', { email: form.email, password: form.password }); setUser(r.user); await refreshMe(); nav('/'); }
      else if (mode === 'register') { const r = await api.post('/auth/register', { ...form, locale }); setUser(r.user); await refreshMe(); nav('/modules?welcome=1'); }
      else if (mode === 'forgot') { const r = await api.post('/auth/forgot', { email: form.email }); setSent(r.delivery); }
      else if (mode === 'reset') { await api.post('/auth/reset', { token: params.get('token'), password: form.password }); toast(t('Mot de passe modifié. Connecte-toi.'), 'success'); nav('/login'); }
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };

  const titles = { login: t('sign_in'), register: t('sign_up'), forgot: t('reset_password'), reset: t('reset_password') };
  return (
    <div className="auth-wrap">
      <div className="auth-art">
        <div className="brand" style={{ color: '#fff', padding: 0, fontSize: '1.2rem' }}><img src="/icon.svg" alt="" style={{ background: '#fff2', borderRadius: 9 }} /> StudyFlow AI</div>
        <div style={{ position: 'relative', zIndex: 1, maxWidth: 520 }}>
          <h1 style={{ fontSize: '2.6rem', lineHeight: 1.1, marginBottom: 16 }}>{t('Ton professeur d’université personnel, basé sur tes propres cours.')}</h1>
          <p style={{ color: 'rgba(255,255,255,.85)', fontSize: '1.05rem' }}>{t('Importe tes PDF : StudyFlow les organise, les explique pas à pas, crée quiz, flashcards et un plan de révision — en citant toujours les pages d’origine.')}</p>
          <div className="feature-li"><FileSearch size={20} /> {t('Lecture intelligente des PDF et des scans (OCR)')}</div>
          <div className="feature-li"><Brain size={20} /> {t('Professeur IA interactif, du niveau débutant au niveau examen')}</div>
          <div className="feature-li"><Layers size={20} /> {t('Quiz, examens blancs et répétition espacée')}</div>
          <div className="feature-li"><Siren size={20} /> {t('Mode Rattrapage : plan de révision en 3 jours')}</div>
        </div>
        <div style={{ position: 'relative', zIndex: 1, opacity: .8, fontSize: '.85rem' }}>Français · English · العربية · الدارجة</div>
      </div>
      <div className="auth-form">
        <div className="auth-card fade-in">
          <div className="row between" style={{ marginBottom: 28 }}>
            <div className="brand" style={{ padding: 0 }}><BookOpenCheck color="var(--brand)" /> <span className="grad-text">StudyFlow</span></div>
            <select className="select" style={{ width: 'auto', height: 34 }} value={locale} onChange={(e) => setLocale(e.target.value)}>{LOCALES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>
          </div>
          <h1 style={{ marginBottom: 6 }}>{titles[mode]}</h1>
          <p className="muted" style={{ marginBottom: 24 }}>{mode === 'register' ? t('Gratuit, sans carte bancaire.') : mode === 'forgot' ? t('Nous t’envoyons un lien de réinitialisation.') : mode === 'reset' ? t('Choisis un nouveau mot de passe.') : t('Content de te revoir.')}</p>
          {sent ? (
            <div className="notice">
              <span>{sent === 'email' ? t('Si un compte existe pour cette adresse, un lien valable 1 heure a été envoyé par e-mail.') : t('Si un compte existe pour cette adresse, un lien valable 1 heure a été créé. Ce serveur n’envoie pas d’e-mails : demande le lien à l’administrateur.')}</span>
            </div>
          ) : (
            <form onSubmit={submit}>
              {mode === 'register' && <div className="field"><label className="label" htmlFor="name">{t('name')}</label><input id="name" className="input" required value={form.name} onChange={set('name')} autoComplete="name" /></div>}
              {mode !== 'reset' && <div className="field"><label className="label" htmlFor="email">{t('email')}</label><input id="email" className="input" type="email" required value={form.email} onChange={set('email')} autoComplete="email" /></div>}
              {mode !== 'forgot' && <div className="field"><label className="label" htmlFor="pw">{t('password')}</label><input id="pw" className="input" type="password" required minLength={mode === 'login' ? 1 : 8} value={form.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />{mode !== 'login' && <span className="subtle">{t('8 caractères minimum')}</span>}</div>}
              {err && <div className="feedback bad" style={{ marginBottom: 12 }}>{err}</div>}
              <button className="btn primary lg block" disabled={busy}>{busy && <Spinner />} {titles[mode]}</button>
            </form>
          )}
          <div className="row between" style={{ marginTop: 20, fontSize: '.9rem' }}>
            {mode === 'login' && <><Link to="/register" style={{ color: 'var(--brand)', fontWeight: 600 }}>{t('sign_up')}</Link><Link to="/forgot" className="muted">{t('forgot')}</Link></>}
            {mode !== 'login' && <Link to="/login" style={{ color: 'var(--brand)', fontWeight: 600 }}>← {t('sign_in')}</Link>}
          </div>
        </div>
      </div>
    </div>
  );
}
