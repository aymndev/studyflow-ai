// Browser speech: text-to-speech (speechSynthesis) and speech-to-text (Web Speech recognition, where supported).
import { useEffect, useRef, useState } from 'react';
import { plainText } from './Markdown.jsx';

const VOICE_LANG = { fr: 'fr-FR', en: 'en-US', ar: 'ar-SA', darija: 'ar-MA' };

export function useSpeaker() {
  const [speaking, setSpeaking] = useState(false);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  useEffect(() => () => supported && window.speechSynthesis.cancel(), [supported]);
  const speak = (markdown, lang = 'fr') => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const text = plainText(markdown);
    // Chunk long text: some engines stop after ~15s of a single utterance.
    const parts = text.match(/[^.!?؟]+[.!?؟]*/g) || [text];
    const want = VOICE_LANG[lang] || 'fr-FR';
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang === want) || window.speechSynthesis.getVoices().find((v) => v.lang.startsWith(want.slice(0, 2)));
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p.trim());
      u.lang = want;
      if (voice) u.voice = voice;
      u.rate = 1;
      if (i === 0) u.onstart = () => setSpeaking(true);
      if (i === parts.length - 1) { u.onend = () => setSpeaking(false); u.onerror = () => setSpeaking(false); }
      window.speechSynthesis.speak(u);
    });
  };
  const stop = () => { if (supported) window.speechSynthesis.cancel(); setSpeaking(false); };
  return { speak, stop, speaking, supported };
}

export function useDictation(onText, lang = 'fr') {
  const Rec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const [listening, setListening] = useState(false);
  const rec = useRef(null);
  const start = () => {
    if (!Rec) return;
    const r = new Rec();
    r.lang = VOICE_LANG[lang] || 'fr-FR';
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(' '));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  };
  const stop = () => { rec.current?.stop(); setListening(false); };
  return { start, stop, listening, supported: !!Rec };
}
