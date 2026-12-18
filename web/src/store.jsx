import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, setUnauthorizedHandler } from './api.js';
import { translator, isRTL } from './i18n.js';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);
export const useT = () => useContext(Ctx).t;

function initialTheme() { return localStorage.getItem('sf_theme') || 'system'; }

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [usage, setUsage] = useState(null);
  const [ready, setReady] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(null);
  const [theme, setThemeState] = useState(initialTheme);
  const [guestLocale, setGuestLocale] = useState(localStorage.getItem('sf_locale') || 'fr');
  const [toasts, setToasts] = useState([]);
  const [online, setOnline] = useState(navigator.onLine);
  const toastId = useRef(0);

  const locale = ['fr', 'en', 'ar'].includes(user?.locale || guestLocale) ? (user?.locale || guestLocale) : 'fr';
  const t = useMemo(() => translator(locale), [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRTL(locale) ? 'rtl' : 'ltr';
  }, [locale]);

  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const toast = useCallback((message, type = 'info') => {
    const id = ++toastId.current;
    setToasts((ts) => [...ts, { id, message, type }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), type === 'error' ? 6000 : 3500);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const r = await api.get('/auth/me');
      setUser(r.user); setUsage(r.usage);
    } catch { setUser(null); }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    Promise.all([refreshMe(), api.get('/health').then((h) => setAiEnabled(h.ai)).catch(() => setAiEnabled(false))]).finally(() => setReady(true));
  }, [refreshMe]);

  const setTheme = (v) => { localStorage.setItem('sf_theme', v); setThemeState(v); };
  const setLocale = async (code) => {
    localStorage.setItem('sf_locale', code);
    setGuestLocale(code);
    if (user) { const r = await api.patch('/auth/me', { locale: code }); setUser(r.user); }
  };
  const updateUser = async (patch) => { const r = await api.patch('/auth/me', patch); setUser(r.user); return r.user; };
  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    // Course data cached for offline use belongs to this account: drop it on a shared device.
    if (window.caches) await Promise.all(['sf-data-v1', 'sf-pages-v1'].map((k) => caches.delete(k))).catch(() => {});
    setUser(null);
  };

  const value = { user, setUser, usage, refreshMe, ready, aiEnabled, theme, setTheme, locale, setLocale, t, toast, logout, updateUser, online };
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className={`toast ${x.type}`}>
            {x.type === 'error' ? <AlertCircle size={18} /> : x.type === 'success' ? <CheckCircle2 size={18} /> : <Info size={18} />}
            <span>{x.message}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/** Fetch helper hook: { data, error, loading, reload, setData } */
export function useFetch(url, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: !!url });
  const load = useCallback(async () => {
    if (!url) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try { const data = await api.get(url); setState({ data, error: null, loading: false }); }
    catch (error) { setState({ data: null, error, loading: false }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}
