import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UploadCloud, FileText, X } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../store.jsx';
import { Modal, Spinner } from './ui.jsx';

const ACCEPT = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/markdown'];

export default function UploadDialog({ open, onClose, moduleId, onUploaded }) {
  const { t, toast, refreshMe } = useApp();
  const nav = useNavigate();
  const [modules, setModules] = useState([]);
  const [mod, setMod] = useState(moduleId || '');
  const [kind, setKind] = useState('auto');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [newName, setNewName] = useState('');
  const input = useRef(null);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setMod(moduleId || '');
    api.get('/modules').then((r) => { setModules(r.modules); if (!moduleId && r.modules[0]) setMod(String(r.modules[0].id)); });
  }, [open, moduleId]);

  const add = (list) => {
    const all = Array.from(list), ok = all.filter((x) => ACCEPT.includes(x.type)), bad = all.filter((x) => !ok.includes(x));
    if (bad.length) toast(t('Format non pris en charge : {x}. Utilise des PDF, images ou fichiers texte (exporte les PowerPoint et Word en PDF).', { x: bad.map((x) => x.name).join(', ') }), 'error');
    setFiles((f) => [...f, ...ok]);
  };
  const createModule = async (e) => {
    e.preventDefault();
    try { const r = await api.post('/modules', { name: newName.trim() }); setModules([r.module]); setMod(String(r.module.id)); setNewName(''); }
    catch (err) { toast(err.message, 'error'); }
  };

  const submit = async () => {
    if (!files.length || !mod) return;
    setBusy(true);
    try {
      // The server takes 10 files per request: send a bigger selection in several goes.
      const docs = [];
      for (let i = 0; i < files.length; i += 10) {
        const fd = new FormData();
        fd.append('module_id', mod);
        if (kind !== 'auto') fd.append('kind', kind);
        files.slice(i, i + 10).forEach((f) => fd.append('files', f));
        docs.push(...(await api.form('/documents/upload', fd)).documents);
      }
      const dup = docs.filter((d) => d.duplicate).length;
      toast([t('{n} document(s) en traitement', { n: docs.length - dup }), dup && t('{n} déjà présent(s)', { n: dup })].filter(Boolean).join(' · '), 'success');
      refreshMe();
      onUploaded?.(docs);
      onClose();
      if (!onUploaded) nav(`/modules/${mod}?tab=documents`);
    } catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('upload_documents')} footer={<>
      <button className="btn" onClick={onClose}>{t('cancel')}</button>
      <button className="btn primary" onClick={submit} disabled={busy || !files.length || !mod}>{busy ? <Spinner /> : <UploadCloud size={16} />} {t('upload')}</button>
    </>}>
      {modules.length === 0 ? (
        <form onSubmit={createModule}>
          <p className="muted">{t('Crée d’abord un module pour ranger tes documents. Tu peux changer son nom plus tard.')}</p>
          <div className="field"><label className="label" htmlFor="new-module">{t('Nom du module')}</label><input id="new-module" className="input" autoFocus required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('ex. Data Mining')} /></div>
          <button className="btn primary" disabled={!newName.trim()}>{t('Créer et continuer')}</button>
        </form>
      ) : (
        <>
          <div className="grid g2" style={{ gap: 12 }}>
            <div className="field"><label className="label">{t('Module')}</label>
              <select className="select" value={mod} onChange={(e) => setMod(e.target.value)}>{modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
            <div className="field"><label className="label">{t('Type')}</label>
              <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="auto">{t('Détection automatique')}</option><option value="course">{t('Cours')}</option><option value="td">{t('TD / Série d’exercices')}</option><option value="tp">{t('TP')}</option><option value="exam">{t('Examen passé')}</option><option value="notes">{t('Notes / mémo')}</option>
              </select></div>
          </div>
          <div
            className="card" role="button" tabIndex={0}
            style={{ borderStyle: 'dashed', borderWidth: 2, textAlign: 'center', cursor: 'pointer', borderColor: drag ? 'var(--brand)' : undefined, background: drag ? 'var(--grad-soft)' : undefined }}
            onClick={() => input.current?.click()} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
            <UploadCloud size={36} color="var(--brand)" />
            <p style={{ margin: '8px 0 2px', fontWeight: 650 }}>{t('Glisse tes PDF, scans ou photos ici')}</p>
            <p className="subtle">{t('PDF de cours, TD, TP, examens, documents scannés (OCR), images · plusieurs fichiers')}</p>
            <input ref={input} type="file" multiple hidden accept={ACCEPT.join(',')} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          </div>
          {!!files.length && (
            <div className="list" style={{ marginTop: 12 }}>
              {files.map((f, i) => (
                <div key={i} className="list-item"><FileText size={16} /><span className="grow truncate">{f.name}</span><span className="subtle">{t('{n} Mo', { n: (f.size / 1048576).toFixed(1) })}</span>
                  <button className="btn ghost icon sm" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={14} /></button></div>
              ))}
            </div>
          )}
          <p className="subtle" style={{ marginTop: 12 }}>{t('Chaque document est analysé : extraction du texte (OCR si scanné), chapitres, définitions, formules, exemples et exercices, avec les numéros de page d’origine.')}</p>
        </>
      )}
    </Modal>
  );
}
