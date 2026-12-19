// Thin client for the StudyFlow API (cookie session) + server-sent-events reader.
import { serverMessage } from './i18n-text.js';

const localize = (message) => serverMessage(message, document.documentElement.lang);
const call = (url, init) => fetch(url, { credentials: 'same-origin', ...init }).catch((e) => { throw new ApiError(0, localize('Failed to fetch'), e.name); }).then(handle);

export class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

async function handle(res) {
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) onUnauthorized();
    throw new ApiError(res.status, localize(data.error) || `Request failed (${res.status})`, data.code);
  }
  return data;
}

export const api = {
  get: (url) => call(`/api${url}`),
  del: (url) => call(`/api${url}`, { method: 'DELETE' }),
  post: (url, body) => call(`/api${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
  patch: (url, body) => call(`/api${url}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
  put: (url, body) => call(`/api${url}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
  form: (url, formData) => call(`/api${url}`, { method: 'POST', body: formData }),
};

/**
 * POST and consume a server-sent-events stream.
 * handlers: { meta, delta, tool, done, error } — each receives the parsed JSON payload.
 * Returns an abort function.
 */
export function stream(url, body, handlers, { form = false } = {}) {
  const controller = new AbortController();
  (async () => {
    try {
      const res = await fetch(`/api${url}`, {
        method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: form ? undefined : { 'Content-Type': 'application/json' },
        body: form ? body : JSON.stringify(body),
      });
      const type = res.headers.get('content-type') || '';
      if (!type.includes('text/event-stream')) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) onUnauthorized();
        handlers.error?.({ message: localize(data.error) || `Request failed (${res.status})`, code: data.code, status: res.status });
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          let event = 'message', data = '';
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event: ')) event = line.slice(7);
            else if (line.startsWith('data: ')) data += line.slice(6);
          }
          if (!data) continue;
          try { const d = JSON.parse(data); if (event === 'error') d.message = localize(d.message); handlers[event]?.(d); } catch (e) { console.error(e); }
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') handlers.error?.({ message: localize(navigator.onLine ? e.message : 'You are offline. AI features need a connection.') });
    } finally {
      handlers.finally?.();
    }
  })();
  return () => controller.abort();
}
