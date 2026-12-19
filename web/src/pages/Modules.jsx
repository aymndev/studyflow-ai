import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, BookOpen, Building2, ChevronRight, Trash2, FolderTree } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Modal, Progress, Empty, Loading, fmtDate } from '../components/ui.jsx';

const COLORS = ['#6366f1', '#8b5cf6', '#0ea5e9', '#10b981', '#f97316', '#ec4899', '#eab308', '#ef4444', '#14b8a6', '#64748b'];
const KINDS = [['university', 'Université'], ['faculty', 'Faculté / École'], ['department', 'Département / Filière'], ['year', 'Année universitaire'], ['semester', 'Semestre']];

export function ModuleForm({ initial, units, onSaved, onCancel }) {
  const { t, toast } = useApp();
  const [f, setF] = useState({ name: '', code: '', professor: '', color: COLORS[0], exam_date: '', semester_id: '', description: '', ...initial });
  const save = async (e) => {
    e.preventDefault();
    const body = { name: f.name, code: f.code || null, professor: f.professor || null, color: f.color, exam_date: f.exam_date || null, semester_id: f.semester_id ? Number(f.semester_id) : null, description: f.description || null };
    try {
      const r = initial?.id ? await api.patch(`/modules/${initial.id}`, body) : await api.post('/modules', body);
      onSaved(r.module);
    } catch (err) { toast(err.message, 'error'); }
  };
  return (
    <form onSubmit={save}>
      <div className="field"><label className="label">{t('Nom du module')}</label><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('ex. Data Mining')} /></div>
      <div className="grid g2" style={{ gap: 12 }}>
        <div className="field"><label className="label">{t('Code')}</label><input className="input" value={f.code || ''} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
        <div className="field"><label className="label">{t('Professeur')}</label><input className="input" value={f.professor || ''} onChange={(e) => setF({ ...f, professor: e.target.value })} /></div>
        <div className="field"><label className="label">{t('exam_date')}</label><input className="input" type="date" value={f.exam_date || ''} onChange={(e) => setF({ ...f, exam_date: e.target.value })} /></div>
        <div className="field"><label className="label">{t('Semestre')}</label>
          <select className="select" value={f.semester_id || ''} onChange={(e) => setF({ ...f, semester_id: e.target.value })}>
            <option value="">—</option>{units.filter((u) => u.kind === 'semester').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select></div>
      </div>
      <div className="field"><label className="label">{t('Couleur')}</label>
        <div className="row wrap" style={{ gap: 8 }}>{COLORS.map((c) => <button type="button" key={c} onClick={() => setF({ ...f, color: c })} aria-label={c} style={{ width: 30, height: 30, borderRadius: 10, background: c, border: f.color === c ? '3px solid var(--text)' : '2px solid transparent', cursor: 'pointer' }} />)}</div></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={onCancel}>{t('cancel')}</button><button className="btn primary">{t('save')}</button></div>
    </form>
  );
}

function OrgTree({ units, reload }) {
  const { t, toast } = useApp();
  const [f, setF] = useState({ kind: 'university', name: '', parent_id: '' });
  const add = async (e) => {
    e.preventDefault();
    try { await api.post('/org', { kind: f.kind, name: f.name, parent_id: f.parent_id ? Number(f.parent_id) : null }); setF({ ...f, name: '' }); reload(); }
    catch (err) { toast(err.message, 'error'); }
  };
  const children = (pid) => units.filter((u) => (u.parent_id || null) === pid);
  const Node = ({ u, depth }) => (
    <>
      <div className="list-item" style={{ paddingInlineStart: 8 + depth * 20 }}>
        <ChevronRight size={14} className="subtle" /><span className="badge">{t(KINDS.find((k) => k[0] === u.kind)?.[1])}</span><span className="grow">{u.name}</span>
        <button className="btn ghost icon sm" onClick={async () => { if (confirm(t('Supprimer « {x} » et ses sous-éléments ?', { x: u.name }))) { await api.del(`/org/${u.id}`); reload(); } }}><Trash2 size={14} /></button>
      </div>
      {children(u.id).map((c) => <Node key={c.id} u={c} depth={depth + 1} />)}
    </>
  );
  return (
    <div>
      {units.length === 0 ? <p className="muted">{t('Organise tes études : université → faculté → département → année → semestre.')}</p> : <div className="list" style={{ marginBottom: 16 }}>{children(null).map((u) => <Node key={u.id} u={u} depth={0} />)}</div>}
      <form onSubmit={add} className="row wrap" style={{ gap: 8 }}>
        <select className="select" style={{ width: 'auto' }} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} value={f.parent_id} onChange={(e) => setF({ ...f, parent_id: e.target.value })}>
          <option value="">{t('(niveau racine)')}</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <input className="input grow" style={{ minWidth: 160 }} required placeholder={t('Nom')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <button className="btn"><Plus size={16} /> {t('Ajouter')}</button>
      </form>
    </div>
  );
}

export default function Modules() {
  const { t, locale, user, updateUser } = useApp();
  const [params] = useSearchParams();
  const { data, loading, reload } = useFetch('/modules');
  const org = useFetch('/org');
  const [creating, setCreating] = useState(params.get('welcome') === '1');
  const [orgOpen, setOrgOpen] = useState(false);
  if (loading && !data) return <Loading />;
  const units = org.data?.units || [];
  const semesters = units.filter((u) => u.kind === 'semester');
  const bySem = {};
  for (const m of data.modules) (bySem[m.semester_id || 0] ||= []).push(m);

  return (
    <div>
      <div className="page-head">
        <div><h1>{t('modules')}</h1><p>{t('Chaque module a son propre espace : cours, PDF, explications, exercices, quiz, flashcards, notes.')}</p></div>
        <div className="row wrap">
          {semesters.length > 0 && (
            <select className="select" style={{ width: 'auto' }} value={user.current_semester_id || ''} onChange={(e) => updateUser({ current_semester_id: e.target.value ? Number(e.target.value) : null })} aria-label={t('Semestre actuel')}>
              <option value="">{t('Tous les semestres')}</option>{semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          <button className="btn" onClick={() => setOrgOpen(true)}><FolderTree size={16} /> {t('Structure')}</button>
          <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> {t('new_module')}</button>
        </div>
      </div>
      {data.modules.length === 0 ? (
        <Card><Empty icon={BookOpen} title={t('Crée ton premier module')} action={<button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> {t('new_module')}</button>}>{t('Ex. « Data Mining », « NLP », « Big Data ». Tu y importeras ensuite tes PDF de cours, TD et examens.')}</Empty></Card>
      ) : (
        Object.entries(bySem).filter(([sid]) => !user.current_semester_id || Number(sid) === user.current_semester_id).map(([sid, mods]) => (
          <section key={sid} style={{ marginBottom: 28 }}>
            <h3 className="row" style={{ marginBottom: 12, gap: 8 }}><Building2 size={16} color="var(--brand)" /> {units.find((u) => u.id === Number(sid))?.name || t('Sans semestre')}</h3>
            <div className="grid g3">
              {mods.map((m) => (
                <Link key={m.id} to={`/modules/${m.id}`} className="card hover mod-card" style={{ '--mc': m.color }}>
                  <div className="row" style={{ marginBottom: 12 }}>
                    <div className="icon-tile" style={{ background: m.color }}><BookOpen size={20} /></div>
                    <div className="grow" style={{ minWidth: 0 }}><h3 className="truncate">{m.name}</h3><div className="subtle truncate">{m.professor || m.code || '—'}</div></div>
                  </div>
                  <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
                    <span className="badge">{t('{n} docs', { n: m.stats.documents })}</span><span className="badge">{t('{n} ch.', { n: m.stats.chapters })}</span><span className="badge">{t('{n} leçons', { n: m.stats.lessons })}</span>
                    {m.stats.flashcards_due > 0 && <span className="badge brand">{t('{n} cartes', { n: m.stats.flashcards_due })}</span>}
                    {m.exam_date && <span className="badge warn">{fmtDate(m.exam_date, locale)}</span>}
                  </div>
                  <div className="row between subtle" style={{ marginBottom: 6 }}><span>{t('progress')}</span><span>{m.stats.progress}%</span></div>
                  <Progress value={m.stats.progress} />
                </Link>
              ))}
            </div>
          </section>
        ))
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title={t('new_module')}>
        <ModuleForm units={units} onCancel={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />
      </Modal>
      <Modal open={orgOpen} onClose={() => setOrgOpen(false)} title={t('Structure académique')} size="lg">
        <OrgTree units={units} reload={org.reload} />
      </Modal>
    </div>
  );
}
