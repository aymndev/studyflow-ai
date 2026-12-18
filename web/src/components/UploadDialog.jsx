import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UploadCloud, FileText, X } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../store.jsx';
import { Modal, Spinner } from './ui.jsx';

export default function UploadDialog({ open, onClose, moduleId, onUploaded }) {
  const { t, toast, refreshMe } = useApp();
  const nav = useNavigate();
  const [modules, setModules] = useState([]);
  const [mod, setMod] = useState(moduleId || '');
  const [kind, setKind] = useState('auto');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setMod(moduleId || '');
    api.get('/modules').then((r) => { setModules(r.modules); if (!moduleId && r.modules[0]) setMod(String(r.modules[0].id)); });
  }, [open, moduleId]);

  const add = (list) => setFiles((f) => [...f, ...Array.from(list).filter((x) => /pdf|image|text/.test(x.type))]);

  const submit = async () => {
    if (!files.length || !mod) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('module_id', mod);
      if (kind !== 'auto') fd.append('kind', kind);
      files.forEach((f) => fd.append('files', f));
      const r = await api.form('/documents/upload', fd);
      const dup = r.documents.filter((d) => d.duplicate).length;
      toast(`${r.documents.length - dup} document(s) en traitement${dup ? `, ${dup} déjà présent(s)` : ''}`, 'success');
      refreshMe();
      onUploaded?.(r.documents);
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
        <p className="muted">Crée d’abord un module (ex. « Data Mining ») pour y ranger tes documents.</p>
      ) : (
        <>
          <div className="grid g2" style={{ gap: 12 }}>
            <div className="field"><label className="label">Module</label>
              <select className="select" value={mod} onChange={(e) => setMod(e.target.value)}>{modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
            <div className="field"><label className="label">Type</label>
              <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="auto">Détection automatique</option><option value="course">Cours</option><option value="td">TD / Série d’exercices</option><option value="tp">TP</option><option value="exam">Examen passé</option><option value="notes">Notes / mémo</option>
              </select></div>
          </div>
          <div
            className="card" role="button" tabIndex={0}
            style={{ borderStyle: 'dashed', borderWidth: 2, textAlign: 'center', cursor: 'pointer', borderColor: drag ? 'var(--brand)' : undefined, background: drag ? 'var(--grad-soft)' : undefined }}
            onClick={() => input.current?.click()} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
            <UploadCloud size={36} color="var(--brand)" />
            <p style={{ margin: '8px 0 2px', fontWeight: 650 }}>Glisse tes PDF, scans ou photos ici</p>
            <p className="subtle">PDF de cours, TD, TP, examens, documents scannés (OCR), images · plusieurs fichiers</p>
            <input ref={input} type="file" multiple hidden accept="application/pdf,image/png,image/jpeg,image/webp,text/plain,text/markdown" capture={undefined} onChange={(e) => add(e.target.files)} />
          </div>
          {!!files.length && (
            <div className="list" style={{ marginTop: 12 }}>
              {files.map((f, i) => (
                <div key={i} className="list-item"><FileText size={16} /><span className="grow truncate">{f.name}</span><span className="subtle">{(f.size / 1048576).toFixed(1)} Mo</span>
                  <button className="btn ghost icon sm" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={14} /></button></div>
              ))}
            </div>
          )}
          <p className="subtle" style={{ marginTop: 12 }}>Chaque document est analysé : extraction du texte (OCR si scanné), chapitres, définitions, formules, exemples et exercices, avec les numéros de page d’origine.</p>
        </>
      )}
    </Modal>
  );
}
