import { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Layers, Play, FileText, Plus, PartyPopper, Volume2 } from 'lucide-react';
import { api } from '../api.js';
import { useApp, useFetch } from '../store.jsx';
import { Card, Empty, Loading, Modal, Progress, BarChart, ITEM_LABEL } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { useSpeaker } from '../components/speech.js';

function Review({ moduleId, onExit }) {
  const { t, toast, user } = useApp();
  const [cards, setCards] = useState(null);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState({ know: 0, dont: 0 });
  const speaker = useSpeaker();
  useEffect(() => { api.get(`/flashcards?due=1&limit=60${moduleId ? `&module_id=${moduleId}` : ''}`).then((r) => setCards(r.cards)); }, [moduleId]);
  const grade = useCallback(async (g) => {
    const c = cards[i];
    try { await api.post(`/flashcards/${c.id}/review`, { grade: g }); } catch (e) { toast(e.message, 'error'); return; }
    setDone((d) => ({ know: d.know + (g >= 2 ? 1 : 0), dont: d.dont + (g < 2 ? 1 : 0) }));
    // "Again" cards come back at the end of this session.
    if (g === 0) setCards((cs) => [...cs, c]);
    setFlipped(false);
    setI((x) => x + 1);
  }, [cards, i, toast]);
  useEffect(() => {
    const onKey = (e) => {
      if (!cards || i >= cards.length) return;
      if (e.key === ' ') { e.preventDefault(); setFlipped((f) => !f); }
      if (flipped && ['1', '2', '3', '4'].includes(e.key)) grade(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cards, i, flipped, grade]);

  if (!cards) return <Loading />;
  if (i >= cards.length) return (
    <Card><Empty icon={PartyPopper} title={t(cards.length ? 'Séance terminée !' : 'Aucune carte à réviser maintenant')} action={<button className="btn primary" onClick={onExit}>{t('back')}</button>}>
      {cards.length ? t('{k} sues · {d} à revoir. Les cartes reviendront au bon moment (répétition espacée).', { k: done.know, d: done.dont }) : t('Reviens plus tard : les intervalles s’allongent à chaque bonne réponse.')}
    </Empty></Card>
  );
  const c = cards[i];
  return (
    <div>
      <div className="row between" style={{ maxWidth: 640, margin: '0 auto 12px' }}>
        <button className="btn ghost sm" onClick={onExit}>← {t('back')}</button>
        <span className="subtle">{i + 1} / {cards.length}</span>
      </div>
      <div style={{ maxWidth: 640, margin: '0 auto 14px' }}><Progress value={(i / cards.length) * 100} height={5} /></div>
      <div className={`flip ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(!flipped)} role="button" tabIndex={0} aria-label={t('Retourner la carte')}>
        <div className="flip-inner">
          <div className="flip-face front">
            <span className="badge" style={{ marginBottom: 14 }}>{t(ITEM_LABEL[c.kind] || c.kind)}</span>
            <div className="front-text"><Markdown text={c.front} /></div>
            <span className="subtle" style={{ marginTop: 18 }}>{t('Touche pour voir la réponse · Espace')}</span>
          </div>
          <div className="flip-face back">
            <div style={{ width: '100%', textAlign: 'start' }}><Markdown text={c.back} /></div>
            <div className="row" style={{ marginTop: 14, gap: 6 }} onClick={(e) => e.stopPropagation()}>
              {c.document_id && c.page_no && <Link className="source-chip" to={`/documents/${c.document_id}?page=${c.page_no}`}><FileText size={12} /> p.{c.page_no}</Link>}
              {speaker.supported && <button className="btn ghost icon sm" onClick={() => speaker.speak(`${c.front}. ${c.back}`, user.explain_lang)}><Volume2 size={14} /></button>}
            </div>
          </div>
        </div>
      </div>
      {flipped ? (
        <div className="grade-row">
          <button className="btn" onClick={() => grade(0)} style={{ color: 'var(--bad)' }}>{t('dont_know')}<small>1 · {t('{n} min', { n: 10 })}</small></button>
          <button className="btn" onClick={() => grade(1)}>{t('hard')}<small>2</small></button>
          <button className="btn" onClick={() => grade(2)} style={{ color: 'var(--good)' }}>{t('know')}<small>3</small></button>
          <button className="btn" onClick={() => grade(3)}>{t('easy')}<small>4</small></button>
        </div>
      ) : <div style={{ maxWidth: 640, margin: '16px auto 0' }}><button className="btn primary lg block" onClick={() => setFlipped(true)}>{t('show_answer')}</button></div>}
    </div>
  );
}

export default function Flashcards() {
  const { t, toast } = useApp();
  const [params, setParams] = useSearchParams();
  const reviewing = params.get('review') != null || params.get('module') != null;
  const decks = useFetch('/flashcards/decks', [reviewing]);
  const stats = useFetch('/flashcards/stats', [reviewing]);
  const [adding, setAdding] = useState(null);
  const [f, setF] = useState({ front: '', back: '' });
  if (reviewing) return <Review moduleId={params.get('module') || null} onExit={() => setParams({})} />;
  if (!decks.data) return <Loading />;
  const s = stats.data?.totals || {};
  const days = Array.from({ length: 14 }, (_, k) => {
    const day = new Date(Date.now() - (13 - k) * 86400000).toISOString().slice(0, 10);
    const r = stats.data?.days.find((x) => x.day === day);
    return { key: day, label: day.slice(8), value: r?.n || 0, tip: t('{d} : {n} révisions, {k} sues', { d: day, n: r?.n || 0, k: r?.good || 0 }), muted: k !== 13 };
  });
  const totalDue = decks.data.decks.reduce((a, d) => a + (d.due || 0), 0);
  return (
    <div>
      <div className="page-head">
        <div><h1>{t('flashcards')}</h1><p>{t('Définitions, formules et concepts tirés de tes cours, révisés par répétition espacée.')}</p></div>
        <button className="btn primary lg" disabled={!totalDue} onClick={() => setParams({ review: '1' })}><Play size={18} /> {t('Réviser tout ({n})', { n: totalDue })}</button>
      </div>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        {[[t('Total'), s.total], [t('Apprises'), s.learned], [t('Maîtrisées (≥21 j)'), s.mature], [t('due_cards'), s.due]].map(([l, v]) => <div key={l} className="card pad-sm stat"><span className="v">{v || 0}</span><span className="l">{l}</span></div>)}
      </div>
      <div className="grid g2">
        <Card title={t('Paquets par module')} icon={Layers}>
          {decks.data.decks.length === 0 ? <Empty title={t('no_data')} /> : (
            <div className="list">{decks.data.decks.map((d) => (
              <div key={d.module_id} className="list-item">
                <span className="mod-swatch" style={{ background: d.color }} />
                <div className="grow" style={{ minWidth: 0 }}><b className="truncate" style={{ display: 'block' }}>{d.name}</b><span className="subtle">{t('{n} cartes · {a} nouvelles · {m} maîtrisées', { n: d.total, a: d.new || 0, m: d.mature || 0 })}</span></div>
                {d.due > 0 && <span className="badge brand">{d.due}</span>}
                <button className="btn ghost icon sm" title={t('Ajouter une carte')} onClick={() => setAdding(d.module_id)}><Plus size={15} /></button>
                <button className="btn sm" disabled={!d.due} onClick={() => setParams({ module: String(d.module_id) })}><Play size={14} /></button>
              </div>
            ))}</div>
          )}
        </Card>
        <Card title={t('Révisions (14 jours)')} icon={Layers}>
          <BarChart data={days} valueLabel={(v) => t('{n} cartes', { n: v })} />
          {!!stats.data?.upcoming.length && <p className="subtle" style={{ marginTop: 10 }}>{t('À venir : {x}', { x: stats.data.upcoming.map((u) => `${u.day.slice(5)} (${u.n})`).join(' · ') })}</p>}
        </Card>
      </div>
      <Modal open={!!adding} onClose={() => setAdding(null)} title={t('Nouvelle carte')} footer={<>
        <button className="btn" onClick={() => setAdding(null)}>{t('cancel')}</button>
        <button className="btn primary" disabled={!f.front || !f.back} onClick={async () => { try { await api.post('/flashcards', { module_id: adding, ...f }); setF({ front: '', back: '' }); setAdding(null); decks.reload(); toast(t('Carte ajoutée'), 'success'); } catch (e) { toast(e.message, 'error'); } }}>{t('save')}</button>
      </>}>
        <div className="field"><label className="label">{t('Recto (question / terme)')}</label><input className="input" value={f.front} onChange={(e) => setF({ ...f, front: e.target.value })} /></div>
        <div className="field"><label className="label">{t('Verso (réponse, Markdown/LaTeX)')}</label><textarea className="textarea" value={f.back} onChange={(e) => setF({ ...f, back: e.target.value })} /></div>
      </Modal>
    </div>
  );
}
