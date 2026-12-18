import { useEffect, useState } from 'react';
import { Shield, Users, CreditCard, ScrollText, FileText, Activity, Search, Save } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Tabs, Loading, fmtDate } from '../components/ui.jsx';

function Overview() {
  const { data } = useFetch('/admin/overview');
  if (!data) return <Loading />;
  const docs = data.documents;
  return (
    <div className="grid g2">
      <div className="grid g4 span-2">
        {[['Utilisateurs', data.users.n], ['Documents', docs.n], ['Pages indexées', docs.pages], ['Stockage', `${Math.round(docs.bytes / 1048576)} Mo`]].map(([l, v]) => <div key={l} className="card pad-sm stat"><span className="v">{v}</span><span className="l">{l}</span></div>)}
      </div>
      <Card title="IA" icon={Activity}>
        <p>{data.ai.enabled ? <span className="badge good">Activée · {data.ai.model}</span> : <span className="badge bad">Désactivée (ANTHROPIC_API_KEY manquante)</span>}</p>
        <table className="table"><thead><tr><th>Fonction (30 j)</th><th>Appels</th><th>Tokens in/out</th></tr></thead>
          <tbody>{data.ai.usage_30d.map((u) => <tr key={u.feature}><td>{u.feature}</td><td>{u.calls}</td><td>{u.input?.toLocaleString()} / {u.output?.toLocaleString()}</td></tr>)}</tbody></table>
      </Card>
      <Card title="Traitement des documents" icon={FileText}>
        <p>{docs.ready} prêts · {docs.errors || 0} en erreur</p>
        <p className="subtle">File : {data.jobs.map((j) => `${j.status} ${j.n}`).join(' · ') || 'vide'}</p>
        <p className="subtle">Abonnements : {data.plans.map((p) => `${p.plan} ${p.n}`).join(' · ')}</p>
      </Card>
    </div>
  );
}

function UsersTab() {
  const { toast } = useApp();
  const [q, setQ] = useState('');
  const { data, reload } = useFetch(`/admin/users?q=${encodeURIComponent(q)}`);
  const plans = useFetch('/admin/plans');
  const update = async (u, patch) => { try { await api.patch(`/admin/users/${u.id}`, patch); toast('Mis à jour', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } };
  return (
    <Card className="flush">
      <div style={{ padding: 12 }}><div className="search" style={{ maxWidth: 360 }}><Search size={16} /><input className="input" placeholder="Rechercher un utilisateur" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Abonnement</th><th className="hide-mobile">Docs</th><th className="hide-mobile">Activité</th><th>Statut</th></tr></thead>
        <tbody>{data?.users.map((u) => (
          <tr key={u.id}>
            <td><b>{u.name}</b><div className="subtle">{u.email}</div></td>
            <td><select className="select" style={{ height: 32, width: 'auto' }} value={u.role} onChange={(e) => update(u, { role: e.target.value })}><option value="student">student</option><option value="admin">admin</option></select></td>
            <td><select className="select" style={{ height: 32, width: 'auto' }} value={u.plan} onChange={(e) => update(u, { plan: e.target.value })}>{Object.keys(plans.data?.plans || {}).map((p) => <option key={p}>{p}</option>)}</select></td>
            <td className="hide-mobile">{u.documents}</td>
            <td className="hide-mobile subtle">{u.last_active ? fmtDate(u.last_active) : '—'}</td>
            <td><button className={`btn sm ${u.disabled ? 'danger' : ''}`} onClick={() => update(u, { disabled: !u.disabled })}>{u.disabled ? 'Désactivé' : 'Actif'}</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </Card>
  );
}

function PlansTab() {
  const { toast } = useApp();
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
            <div className="field"><label className="label">Nom</label><input className="input" value={p.label} onChange={(e) => set(k, ['label'], e.target.value)} /></div>
            <div className="grid" style={{ gridTemplateColumns: '1fr 90px', gap: 8 }}>
              <div className="field"><label className="label">Prix / mois</label><input className="input" type="number" min="0" value={p.price_monthly} onChange={(e) => set(k, ['price_monthly'], Number(e.target.value))} /></div>
              <div className="field"><label className="label">Devise</label><input className="input" value={p.currency} onChange={(e) => set(k, ['currency'], e.target.value)} /></div>
            </div>
            {Object.entries(p.limits).map(([lk, lv]) => <div className="field" key={lk}><label className="label">{lk}</label><input className="input" type="number" min="0" value={lv} onChange={(e) => set(k, ['limits', lk], Number(e.target.value))} /></div>)}
            {Object.entries(p.features).map(([fk, fv]) => (
              <div key={fk} className="row between" style={{ padding: '4px 0' }}><span className="subtle">{fk}</span>
                {typeof fv === 'boolean' ? <input type="checkbox" checked={fv} onChange={(e) => set(k, ['features', fk], e.target.checked)} /> : <input className="input" style={{ width: 120, height: 30 }} value={fv} onChange={(e) => set(k, ['features', fk], e.target.value)} />}
              </div>
            ))}
          </Card>
        ))}
      </div>
      <button className="btn primary" style={{ marginTop: 16 }} onClick={async () => { try { await api.put('/admin/plans', { plans }); toast('Abonnements enregistrés', 'success'); } catch (e) { toast(e.message, 'error'); } }}><Save size={16} /> Enregistrer</button>
    </div>
  );
}

function AuditTab() {
  const { data } = useFetch('/admin/audit');
  if (!data) return <Loading />;
  return (
    <Card className="flush"><div className="table-wrap"><table className="table">
      <thead><tr><th>Date</th><th>Acteur</th><th>Action</th><th>Cible</th><th className="hide-mobile">Détails</th></tr></thead>
      <tbody>{data.entries.map((e) => <tr key={e.id}><td className="subtle">{e.created_at}</td><td>{e.actor_email || '—'}</td><td><span className="badge">{e.action}</span></td><td>{e.target}</td><td className="hide-mobile mono" style={{ fontSize: '.75rem', maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.meta ? JSON.stringify(e.meta) : ''}</td></tr>)}</tbody>
    </table></div></Card>
  );
}

function DocsTab() {
  const { data } = useFetch('/admin/documents');
  if (!data) return <Loading />;
  return (
    <Card className="flush"><div className="table-wrap"><table className="table">
      <thead><tr><th>Document</th><th>Propriétaire</th><th>Statut</th><th>Pages</th><th className="hide-mobile">Moteur</th></tr></thead>
      <tbody>{data.documents.map((d) => <tr key={d.id}><td>{d.title}</td><td className="subtle">{d.email}</td><td><span className={`badge ${d.status === 'ready' ? 'good' : d.status === 'error' ? 'bad' : 'warn'}`}>{d.status}</span>{d.error && <div className="subtle">{d.error}</div>}</td><td>{d.pages}</td><td className="hide-mobile">{d.structured_by}</td></tr>)}</tbody>
    </table></div></Card>
  );
}

export default function Admin() {
  const [tab, setTab] = useState('overview');
  return (
    <div>
      <div className="page-head"><div><h1 className="row" style={{ gap: 10 }}><Shield color="var(--brand)" /> Administration</h1><p>Utilisateurs, abonnements et limites, documents, journal d’audit.</p></div></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Vue d’ensemble', icon: Activity }, { value: 'users', label: 'Utilisateurs', icon: Users }, { value: 'plans', label: 'Abonnements & limites', icon: CreditCard }, { value: 'docs', label: 'Documents', icon: FileText }, { value: 'audit', label: 'Journal d’audit', icon: ScrollText }]} />
      <div style={{ marginTop: 16 }}>
        {tab === 'overview' && <Overview />}{tab === 'users' && <UsersTab />}{tab === 'plans' && <PlansTab />}{tab === 'docs' && <DocsTab />}{tab === 'audit' && <AuditTab />}
      </div>
    </div>
  );
}
