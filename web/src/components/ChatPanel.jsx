import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Send, Square, Mic, MicOff, Volume2, VolumeX, Bookmark, FileText, Sparkles, Plus, History, Copy } from 'lucide-react';
import { api, stream } from '../api.js';
import { useApp } from '../store.jsx';
import { Markdown } from './Markdown.jsx';
import { AI_OFF } from './ui.jsx';
import { useSpeaker, useDictation } from './speech.js';
import { EXPLAIN_LANGS } from '../i18n.js';

const SUGGESTIONS = {
  fr: ['Explique ce chapitre simplement', 'Donne-moi un exemple plus facile', 'Que dois-je mémoriser ?', 'Pose-moi des questions sur cette leçon', 'Donne-moi un exercice difficile', 'Résume ce chapitre', 'Explique-le en darija'],
  en: ['Explain this chapter simply', 'Give me an easier example', 'What should I memorize?', 'Quiz me on this lesson', 'Give me a hard exercise', 'Summarize this chapter', 'Explain it in Darija'],
  ar: ['اشرح هذا الفصل ببساطة', 'أعطني مثالًا أسهل', 'ماذا يجب أن أحفظ؟', 'اطرح علي أسئلة حول هذا الدرس', 'أعطني تمرينًا صعبًا', 'لخص هذا الفصل', 'اشرحه بالدارجة'],
};

/**
 * Grounded AI chat. Context props scope retrieval: moduleId, documentId, pageNo, lessonId.
 * kind: 'chat' | 'professor'. initialQuestion is sent once when provided.
 */
export default function ChatPanel({ moduleId, documentId, pageNo, lessonId, kind = 'chat', initialQuestion, compact, onOpenSource, title }) {
  const { t, user, toast, locale, aiEnabled } = useApp();
  const nav = useNavigate();
  const [convId, setConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [lang, setLang] = useState(user?.explain_lang || 'fr');
  const [history, setHistory] = useState(null);
  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const sentInitial = useRef(false);
  const speaker = useSpeaker();
  const dictation = useDictation((txt) => setInput((v) => (v ? v + ' ' : '') + txt), lang);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages]);
  useEffect(() => () => abortRef.current?.(), []);
  useEffect(() => {
    if (initialQuestion && !sentInitial.current && aiEnabled) { sentInitial.current = true; send(initialQuestion); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion, aiEnabled]);

  const openSource = (s) => {
    if (onOpenSource) onOpenSource(s);
    else nav(`/documents/${s.document_id}?page=${s.page_no}`);
  };

  function send(text) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setInput('');
    setBusy(true);
    setMessages((m) => [...m, { role: 'user', content: q }, { role: 'assistant', content: '', sources: [], pending: true }]);
    abortRef.current = stream('/ai/chat', { message: q, conversation_id: convId ?? undefined, module_id: moduleId ?? undefined, document_id: documentId ?? undefined, page_no: pageNo ?? undefined, lesson_id: lessonId ?? undefined, kind, lang }, {
      meta: (d) => { setConvId(d.conversation_id); setMessages((m) => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], sources: d.sources }; return c; }); },
      delta: (d) => setMessages((m) => { const c = [...m]; const last = c[c.length - 1]; c[c.length - 1] = { ...last, content: last.content + d.t }; return c; }),
      done: () => setMessages((m) => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], pending: false }; return c; }),
      error: (e) => {
        toast(e.message, 'error');
        setMessages((m) => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], pending: false, error: e.message, content: c[c.length - 1].content || '' }; return c; });
      },
      finally: () => setBusy(false),
    });
  }

  const stop = () => { abortRef.current?.(); setBusy(false); setMessages((m) => { const c = [...m]; if (c.length) c[c.length - 1] = { ...c[c.length - 1], pending: false }; return c; }); };

  const saveAnswer = async (m) => {
    await api.post('/study/notes', { kind: 'explanation', title: messages[messages.indexOf(m) - 1]?.content?.slice(0, 120) || t('Explication'), content: m.content, module_id: moduleId ?? null, document_id: documentId ?? null, page_no: pageNo ?? null });
    toast(t('Explication enregistrée dans ton espace'), 'success');
  };

  const loadHistory = async () => {
    const r = await api.get(`/ai/conversations?kind=${kind}${moduleId ? `&module_id=${moduleId}` : ''}`);
    setHistory(r.conversations);
  };
  const openConversation = async (id) => {
    const r = await api.get(`/ai/conversations/${id}`);
    setConvId(id); setMessages(r.messages.map((m) => ({ role: m.role, content: m.content, sources: m.sources }))); setHistory(null);
  };

  const sugg = SUGGESTIONS[locale] || SUGGESTIONS.fr;

  return (
    <div className="chat card flush" style={{ height: '100%' }}>
      <div className="row between" style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
        <div className="row" style={{ gap: 8 }}><Sparkles size={16} color="var(--brand)" /><b style={{ fontSize: '.92rem' }}>{title || t('chat')}</b></div>
        <div className="row" style={{ gap: 4 }}>
          <select className="select" style={{ height: 30, width: 'auto', fontSize: '.78rem', padding: '0 8px' }} value={lang} onChange={(e) => setLang(e.target.value)} aria-label={t('explanation_language')}>
            {EXPLAIN_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          <button className="btn ghost icon sm" title={t('history')} aria-label={t('history')} onClick={loadHistory}><History size={16} /></button>
          <button className="btn ghost icon sm" title={t('Nouvelle conversation')} aria-label={t('Nouvelle conversation')} onClick={() => { setConvId(null); setMessages([]); }}><Plus size={16} /></button>
        </div>
      </div>

      {history ? (
        <div className="chat-scroll">
          <button className="btn sm" onClick={() => setHistory(null)}>← {t('back')}</button>
          {history.length === 0 && <p className="subtle">{t('no_data')}</p>}
          <div className="list">
            {history.map((c) => <button key={c.id} className="list-item" onClick={() => openConversation(c.id)}><span className="grow truncate">{c.title}</span><span className="subtle">{c.updated_at.slice(0, 10)}</span></button>)}
          </div>
        </div>
      ) : (
        <div className="chat-scroll" ref={scrollRef}>
          {messages.length === 0 && (
            <div className="empty" style={{ padding: compact ? 16 : 32 }}>
              <Sparkles size={32} />
              <p style={{ maxWidth: 320, margin: '8px auto 0' }}>{aiEnabled === false ? t(AI_OFF) : t('Je réponds à partir de tes documents, avec les pages sources. Interromps-moi à tout moment.')}</p>
            </div>
          )}
          {messages.map((m, i) => m.role === 'user' ? (
            <div key={i} className="msg user">{m.content}</div>
          ) : (
            <div key={i} className="msg assistant fade-in">
              {m.pending && !m.content && <div className="typing" aria-label={t('thinking')}><span /><span /><span /></div>}
              {m.content && <Markdown text={m.content} onCite={(id) => { const s = m.sources?.find((x) => x.id === id); if (s) openSource(s); }} />}
              {m.error && <div className="feedback bad">{m.error}</div>}
              {!!m.sources?.length && !m.pending && (
                <div className="sources">
                  {m.sources.map((s) => (
                    <button key={s.id} className="source-chip" onClick={() => openSource(s)} title={s.excerpt}>
                      <b>{s.id}</b><FileText size={12} /><span className="truncate">{s.title}</span><span>p.{s.page_no}</span>
                    </button>
                  ))}
                </div>
              )}
              {!m.pending && m.content && (
                <div className="msg-tools">
                  {speaker.supported && <button className="btn ghost icon sm" title={t('listen')} onClick={() => (speaker.speaking ? speaker.stop() : speaker.speak(m.content, lang))}>{speaker.speaking ? <VolumeX size={15} /> : <Volume2 size={15} />}</button>}
                  <button className="btn ghost icon sm" title={t('save_explanation')} onClick={() => saveAnswer(m)}><Bookmark size={15} /></button>
                  <button className="btn ghost icon sm" title={t('Copier')} aria-label={t('Copier')} onClick={() => { navigator.clipboard?.writeText(m.content); toast(t('Copié'), 'success'); }}><Copy size={15} /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="composer">
        {!compact && messages.length === 0 && (
          <div className="chips">{sugg.map((s) => <button key={s} className="chip" onClick={() => send(s)} disabled={!aiEnabled}>{s}</button>)}</div>
        )}
        <div className="composer-box">
          <textarea
            rows={1} value={input} placeholder={t('ask_anything')} aria-label={t('ask_anything')}
            onChange={(e) => { setInput(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(180, e.target.scrollHeight) + 'px'; }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            disabled={aiEnabled === false}
          />
          {dictation.supported && (
            <button className={`btn icon sm ${dictation.listening ? 'primary' : 'ghost'}`} title={t('Dictée')} onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}>
              {dictation.listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
          )}
          {busy
            ? <button className="btn icon sm" onClick={stop} title={t('stop')}><Square size={14} /></button>
            : <button className="btn primary icon sm" onClick={() => send()} disabled={!input.trim() || aiEnabled === false} title={t('Envoyer')} aria-label={t('Envoyer')}><Send size={15} /></button>}
        </div>
      </div>
    </div>
  );
}
