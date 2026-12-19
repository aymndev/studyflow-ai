import { useEffect, useState } from 'react';
import { Shield, Users, CreditCard, ScrollText, FileText, Activity, Search, Save } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { serverMessage } from '../i18n-text.js';
import { Card, Tabs, Loading, fmtDate, LIMIT_LABEL, FEATURE_LABEL, STATUS_LABEL } from '../components/ui.jsx';

function Overview() {
  const { t } = useApp();
  const { data } = useFetch('/admin/overview');
  if (!data) return <Loading />;
  const docs = data.documents;
  return (
    <div className="grid g2">
      <div className="grid g4 span-2">
        {[[t('Utilisateurs'), data.users.n], [t('Documents'), docs.n], [t('Pages indexées'), docs.pages], [t('Stockage'), t('{n} Mo', { n: Math.round(docs.bytes / 1048576) })]].map(([l, v]) => <div key={l} className="card pad-sm stat"><span className="v">{v}</span><span className="l">{l}</span></div>)}
      </div>
      <Card title={t('IA')} icon={Activity}>
        <p>{data.ai.enabled ? <span className="badge good">{t('Activée · {x}', { x: data.ai.model })}</span> : <span className="badge bad">{t('Désactivée (ANTHROPIC_API_KEY manquante)')}</span>}</p>
        <table className="table"><thead><tr><th>{t('Fonction (30 j)')}</th><th>{t('Appels')}</th><th>{t('Tokens (entrée / sortie)')}</th></tr></thead>
          <tbody>{data.ai.usage_30d.map((u) => <tr key={u.feature}><td>{u.feature}</td><td>{u.calls}</td><td>{u.input?.toLocaleString()} / {u.output?.toLocaleString()}</td></tr>)}</tbody></table>
      </Card>
      <Card title={t('Traitement des documents')} icon={FileText}>
        <p>{t('{n} prêts · {e} en erreur', { n: docs.ready, e: docs.errors || 0 })}</p>
        <p className="subtle">{t('File : {x}', { x: data.jobs.map((j) => `${j.status} ${j.n}`).join(' · ') || t('vide') })}</p>
        <p className="subtle">{t('Abonnements : {x}', { x: data.plans.map((p) => `${p.plan} ${p.n}`).join(' · ') })}</p>
      </Card>
    </div>
  );
}

function UsersTab() {
  const { t, toast, locale } = useApp();
  const [q, setQ] = useState('');
  const { data, reload } = useFetch(`/admin/users?q=${encodeURIComponent(q)}`);
  const plans = useFetch('/admin/plans');
  const update = async (u, patch) => { try { await api.patch(`/admin/users/${u.id}`, patch); toast(t('Mis à jour'), 'success'); reload(); } catch (e) { toast(e.message, 'error'); } };
  return (
    <Card className="flush">
      <div style={{ padding: 12 }}><div className="search" style={{ maxWidth: 360 }}><Search size={16} /><input className="input" placeholder={t('Rechercher un utilisateur')} value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>{t('Utilisateur')}</th><th>{t('Rôle')}</th><th>{t('Abonnement')}</th><th className="hide-mobile">{t('Docs')}</th><th className="hide-mobile">{t('Activité')}</th><th>{t('Statut')}</th></tr></thead>
        <tbody>{data?.users.map((u) => (
          <tr key={u.id}>
            <td><b>{u.name}</b><div className="subtle">{u.email}</div></td>
            <td><select className="select" style={{ height: 32, width: 'auto' }} value={u.role} onChange={(e) => update(u, { role: e.target.value })}><option value="student">{t('étudiant')}</option><option value="admin">{t('administrateur')}</option></select></td>
            <td><select className="select" style={{ height: 32, width: 'auto' }} value={u.plan} onChange={(e) => update(u, { plan: e.target.value })}>{Object.keys(plans.data?.plans || {}).map((p) => <option key={p}>{p}</option>)}</select></td>
            <td className="hide-mobile">{u.documents}</td>
            <td className="hide-mobile subtle">{u.last_active ? fmtDate(u.last_active, locale) : '—'}</td>
            <td><button className={`btn sm ${u.disabled ? 'danger' : ''}`} onClick={() => update(u, { disabled: !u.disabled })}>{t(u.disabled ? 'Désactivé' : 'Actif')}</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </Card>
  );
}

function PlansTab() {
  const { t, toast } = useApp();
  const { data } = useFetch('/admin/plans');
  const [plans, setPlans] = useState(null);
  useEffect(() => { if (data) setPlans(structuredClone(data.plans)); }, [data]);
  if (!plans) return <Loading />;
  const set = (k, path, v) => { const c = structuredClone(plans); let o = c[k]; for (const p of path.slice(0, -1)) o = o[p]; o[path.at(-1)] = v; setPlans(c); };
  return (
    <div>
      <div className="grid g3">
        {Object.entries(plans).map(([k, p]) => (
          <Card key={k} title={k}>
            <div className="field"><label className="label">{t('Nom')}</label><input className="input" value={p.label} onChange={(e) => set(k, ['label'], e.target.value)} /></div>
            <div className="grid" style={{ gridTemplateColumns: '1fr 90px', gap: 8 }}>
              <div className="field"><label className="label">{t('Prix / mois')}</label><input className="input" type="number" min="0" value={p.price_monthly} onChange={(e) => set(k, ['price_monthly'], Number(e.target.value))} /></div>
              <div className="field"><label className="label">{t('Devise')}</label><input className="input" value={p.currency} onChange={(e) => set(k, ['currency'], e.target.value)} /></div>
            </div>
            {Object.entries(p.limits).map(([lk, lv]) => <div className="field" key={lk}><label className="label">{t(LIMIT_LABEL[lk] || lk)}</label><input className="input" type="number" min="0" value={lv} onChange={(e) => set(k, ['limits', lk], Number(e.target.value))} /></div>)}
            {Object.entries(p.features).map(([fk, fv]) => (
              <div key={fk} className="row between" style={{ padding: '4px 0' }}><span className="subtle">{t(FEATURE_LABEL[fk] || fk)}</span>
                {typeof fv === 'boolean' ? <input type="checkbox" checked={fv} onChange={(e) => set(k, ['features', fk], e.target.checked)} /> : <input className="input" style={{ width: 120, height: 30 }} value={fv} onChange={(e) => set(k, ['features', fk], e.target.value)} />}
              </div>
            ))}
          </Card>
        ))}
      </div>
      <button className="btn primary" style={{ marginTop: 16 }} onClick={async () => { try { await api.put('/admin/plans', { plans }); toast(t('Abonnements enregistrés'), 'success'); } catch (e) { toast(e.message, 'error'); } }}><Save size={16} /> {t('Enregistrer')}</button>
    </div>
  );
}

function AuditTab() {
  const { t } = useApp();
  const { data } = useFetch('/admin/audit');
  if (!data) return <Loading />;
  return (
    <Card className="flush"><div className="table-wrap"><table className="table">
      <thead><tr><th>{t('Date')}</th><th>{t('Acteur')}</th><th>{t('Action')}</th><th>{t('Cible')}</th><th className="hide-mobile">{t('Détails')}</th></tr></thead>
      <tbody>{data.entries.map((e) => <tr key={e.id}><td className="subtle">{e.created_at}</td><td>{e.actor_email || '—'}</td><td><span className="badge">{e.action}</span></td><td>{e.target}</td><td className="hide-mobile mono" style={{ fontSize: '.75rem', maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.meta ? JSON.stringify(e.meta) : ''}</td></tr>)}</tbody>
    </table></div></Card>
  );
}

function DocsTab() {
  const { t, locale } = useApp();
  const { data } = useFetch('/admin/documents');
  if (!data) return <Loading />;
  return (
    <Card className="flush"><div className="table-wrap"><table className="table">
      <thead><tr><th>{t('Document')}</th><th>{t('Propriétaire')}</th><th>{t('Statut')}</th><th>{t('Pages')}</th><th className="hide-mobile">{t('Moteur')}</th></tr></thead>
      <tbody>{data.documents.map((d) => <tr key={d.id}><td>{d.title}</td><td className="subtle">{d.email}</td><td><span className={`badge ${d.status === 'ready' ? 'good' : d.status === 'error' ? 'bad' : 'warn'}`}>{t(STATUS_LABEL[d.status] || d.status)}</span>{d.error && <div className="subtle">{serverMessage(d.error, locale)}</div>}</td><td>{d.pages}</td><td className="hide-mobile">{d.structured_by}</td></tr>)}</tbody>
    </table></div></Card>
  );
}

export default function Admin() {
  const { t } = useApp();
  const [tab, setTab] = useState('overview');
  return (
    <div>
      <div className="page-head"><div><h1 className="row" style={{ gap: 10 }}><Shield color="var(--brand)" /> {t('Administration')}</h1><p>{t('Utilisateurs, abonnements et limites, documents, journal d’audit.')}</p></div></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: t('Vue d’ensemble'), icon: Activity }, { value: 'users', label: t('Utilisateurs'), icon: Users }, { value: 'plans', label: t('Abonnements & limites'), icon: CreditCard }, { value: 'docs', label: t('Documents'), icon: FileText }, { value: 'audit', label: t('Journal d’audit'), icon: ScrollText }]} />
      <div style={{ marginTop: 16 }}>
        {tab === 'overview' && <Overview />}{tab === 'users' && <UsersTab />}{tab === 'plans' && <PlansTab />}{tab === 'docs' && <DocsTab />}{tab === 'audit' && <AuditTab />}
      </div>
    </div>
  );
}
