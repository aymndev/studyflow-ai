import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { User, Languages, Palette, KeyRound, CreditCard, Check, Info, Smartphone } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Tabs, Seg, Progress, LIMIT_LABEL, FEATURE_LABEL } from '../components/ui.jsx';
import { LOCALES, EXPLAIN_LANGS } from '../i18n.js';

export default function SettingsPage() {
  const { t, user, updateUser, theme, setTheme, locale, setLocale, toast, usage, refreshMe } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'profile';
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: '', next: '' });
  const plans = useFetch('/plans');

  return (
    <div style={{ maxWidth: 960 }}>
      <div className="page-head"><div><h1>{t('settings')}</h1></div></div>
      <Tabs value={tab} onChange={(v) => setParams({ tab: v })} tabs={[{ value: 'profile', label: t('profile'), icon: User }, { value: 'plan', label: t('plan'), icon: CreditCard }, { value: 'app', label: t('Application'), icon: Smartphone }]} />
      <div style={{ marginTop: 16 }}>
        {tab === 'profile' && (
          <div className="grid g2">
            <Card title={t('profile')} icon={User}>
              <div className="field"><label className="label">{t('name')}</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="field"><label className="label">{t('email')}</label><input className="input" value={user.email} disabled /></div>
              <button className="btn primary" onClick={async () => { await updateUser({ name }); toast(t('Profil enregistré'), 'success'); }}>{t('save')}</button>
            </Card>
            <Card title={t('Langues')} icon={Languages}>
              <div className="field"><label className="label">{t('interface_language')}</label><Seg value={locale} onChange={setLocale} options={LOCALES.map((l) => ({ value: l.code, label: l.label }))} /></div>
              <div className="field"><label className="label">{t('{x} (par défaut)', { x: t('explanation_language') })}</label>
                <select className="select" value={user.explain_lang} onChange={(e) => updateUser({ explain_lang: e.target.value })}>{EXPLAIN_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>
                <p className="subtle" style={{ marginTop: 6 }}>{t('Indépendante de la langue du cours. Les termes scientifiques sont conservés dans la langue d’origine, avec traduction et explication.')}</p></div>
            </Card>
            <Card title={t('theme')} icon={Palette}>
              <Seg value={theme} onChange={setTheme} options={[{ value: 'light', label: t('light') }, { value: 'dark', label: t('dark') }, { value: 'system', label: t('system') }]} />
            </Card>
            <Card title={t('password')} icon={KeyRound}>
              <form onSubmit={async (e) => { e.preventDefault(); try { await api.post('/auth/change-password', pw); setPw({ current: '', next: '' }); toast(t('Mot de passe modifié. Tes autres appareils ont été déconnectés.'), 'success'); } catch (err) { toast(err.message, 'error'); } }}>
                <div className="field"><label className="label">{t('Actuel')}</label><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
                <div className="field"><label className="label">{t('Nouveau (8+)')}</label><input className="input" type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
                <button className="btn">{t('save')}</button>
              </form>
            </Card>
          </div>
        )}
        {tab === 'plan' && (
          <div>
            {usage && (
              <Card title={`${t('usage')} — ${usage.label}`} icon={Info} style={{ marginBottom: 16 }}>
                <div className="grid g3">{Object.entries(usage.limits).map(([k, v]) => (
                  <div key={k}><div className="row between subtle"><span>{t(LIMIT_LABEL[k] || k)}</span><span>{v.used}/{v.limit}</span></div><Progress value={(v.used / Math.max(1, v.limit)) * 100} height={6} /></div>
                ))}</div>
                <p className="subtle" style={{ marginTop: 10 }}>{t('Taille max. par fichier : {n} Mo.', { n: usage.max_file_mb })}{user.role === 'admin' ? ` ${t('En tant qu’administrateur, tu as accès à toutes les fonctions Premium.')}` : ''}</p>
              </Card>
            )}
            <div className="grid g3">
              {plans.data && Object.entries(plans.data.plans).map(([key, p]) => (
                <div key={key} className="card" style={key === 'pro' ? { borderColor: 'var(--brand)', boxShadow: 'var(--shadow)' } : undefined}>
                  <div className="row between"><h2>{p.label}</h2>{user.plan === key && <span className="badge brand">{t('Actuel')}</span>}</div>
                  <div style={{ margin: '10px 0 14px' }}><span style={{ fontSize: '2rem', fontWeight: 800 }}>{p.price_monthly}</span> <span className="muted">{t('{c}/mois', { c: p.currency })}</span></div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 16px', fontSize: '.9rem' }}>
                    <li><Check size={14} color="var(--good)" /> {t('{n} imports / mois', { n: p.limits.uploads_per_month })}</li>
                    <li><Check size={14} color="var(--good)" /> {t('{n} messages IA / jour', { n: p.limits.ai_messages_per_day })}</li>
                    <li><Check size={14} color="var(--good)" /> {t('{n} quiz / mois', { n: p.limits.quizzes_per_month })}</li>
                    <li><Check size={14} color="var(--good)" /> {t(p.features.explanations === 'advanced' ? 'Explications avancées (4 niveaux)' : 'Explications de base')}</li>
                    {['solver', 'exams', 'flashcards', 'revision', 'audio'].map((f) => <li key={f} style={{ opacity: p.features[f] ? 1 : 0.45 }}>{p.features[f] ? <Check size={14} color="var(--good)" /> : '—'} {t(FEATURE_LABEL[f])}</li>)}
                    <li><Check size={14} color="var(--good)" /> {t({ basic: 'Statistiques de base', standard: 'Statistiques standard', advanced: 'Statistiques avancées' }[p.features.analytics] || 'Statistiques')}</li>
                  </ul>
                  {user.plan !== key && <button className="btn block" disabled title={t('Paiement non configuré')}>{t('upgrade')}</button>}
                </div>
              ))}
            </div>
            <div className="notice" style={{ marginTop: 16 }}><Info size={18} /><span>{t('Le paiement en ligne n’est pas encore configuré sur ce serveur : aucun paiement ne peut être effectué ici. Un administrateur peut attribuer un abonnement depuis la page Administration.')}</span></div>
          </div>
        )}
        {tab === 'app' && (
          <div className="grid g2">
            <Card title={t('Installer sur ton téléphone')} icon={Smartphone}>
              <p className="muted">{t('StudyFlow est une application web installable (PWA) :')}</p>
              <ul className="muted" style={{ paddingInlineStart: 18 }}>
                <li><b>Android (Chrome)</b> : {t('menu ⋮ → « Installer l’application ».')}</li>
                <li><b>iPhone (Safari)</b> : {t('bouton Partager → « Sur l’écran d’accueil ».')}</li>
              </ul>
              <p className="subtle">{t('Les cours et pages déjà ouverts restent consultables hors ligne ; ta progression se synchronise sur tous tes appareils via ton compte.')}</p>
            </Card>
            <Card title={t('Données')} icon={Info}>
              <p className="muted">{t('Tes documents sont stockés sur ce serveur et les autres comptes ne peuvent pas les ouvrir. Les extraits nécessaires sont envoyés au fournisseur d’IA uniquement pour répondre à tes demandes.')}</p>
              <button className="btn" onClick={async () => { const r = await api.get('/study/sync'); const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'studyflow-export.json'; a.click(); refreshMe(); }}>{t('Exporter mes notes et cartes (JSON)')}</button>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
