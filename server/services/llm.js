// Single gateway to Claude. The API key lives only on the server.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { config, aiEnabled } from '../config.js';
import { db } from '../db.js';

let client = null;
function getClient() {
  if (!aiEnabled()) throw new AIUnavailableError();
  if (!client) client = new Anthropic({ apiKey: config.anthropicKey, baseURL: config.anthropicBaseURL });
  return client;
}

export class AIUnavailableError extends Error {
  constructor() {
    super('AI is not configured on this server. Set ANTHROPIC_API_KEY in .env and restart.');
    this.status = 503;
    this.code = 'ai_unavailable';
  }
}
export class AIRefusalError extends Error {
  constructor(details) {
    super('The AI declined this request.' + (details?.explanation ? ` ${details.explanation}` : ''));
    this.status = 422;
    this.code = 'ai_refusal';
  }
}

/** Upstream API failures must never look like the student's own auth errors (401/403) to the browser. */
function wrapUpstream(err) {
  if (err instanceof AIUnavailableError || err instanceof AIRefusalError) return err;
  if (err instanceof Anthropic.APIError) {
    const e = new Error(
      err instanceof Anthropic.RateLimitError ? 'The AI service is busy right now. Please retry in a minute.'
        : err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError ? 'The server\'s AI credentials were rejected. The administrator must check ANTHROPIC_API_KEY.'
          : err instanceof Anthropic.BadRequestError ? `The AI request was rejected: ${err.message}`
            : 'The AI service returned an error. Please retry.');
    e.status = err instanceof Anthropic.RateLimitError ? 503 : 502;
    e.code = 'ai_upstream';
    e.expose = true;
    console.error('[ai]', err.status, err.message);
    return e;
  }
  return err;
}
const guarded = (fn) => async (...args) => { try { return await fn(...args); } catch (e) { throw wrapUpstream(e); } };

// Server-side fallback on refusal (opt-in beta). Routing by refusal category, no model list to maintain.
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };

function recordUsage(userId, feature, message) {
  const u = message?.usage || {};
  try {
    db.prepare('INSERT INTO ai_usage(user_id, feature, model, input_tokens, output_tokens, cache_read_tokens) VALUES (?,?,?,?,?,?)')
      .run(userId ?? null, feature, message?.model || config.model, u.input_tokens || 0, u.output_tokens || 0, u.cache_read_input_tokens || 0);
  } catch { /* usage logging must never break a request */ }
}

function textOf(message) {
  return (message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}

/**
 * Stream a text answer. Calls onText(delta) as tokens arrive. Returns { text, message }.
 * `tools` may include server tools (e.g. code execution) — their results are reported via onEvent.
 */
export const streamText = guarded(async function streamText({ system, messages, feature, userId, onText, onEvent, effort = 'medium', maxTokens = 32000, tools, signal }) {
  const c = getClient();
  const params = {
    model: config.model,
    max_tokens: maxTokens,
    system,
    messages,
    thinking: { type: 'adaptive' },
    output_config: { effort },
    cache_control: { type: 'ephemeral' },
    ...FALLBACK,
  };
  if (tools?.length) params.tools = tools;

  let current = messages;
  let fullText = '';
  // Server tools can return pause_turn; resume by sending the partial turn back (bounded).
  for (let round = 0; round < 4; round++) {
    const stream = c.beta.messages.stream({ ...params, messages: current }, { signal });
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        fullText += event.delta.text;
        onText?.(event.delta.text);
      } else if (event.type === 'content_block_start' && onEvent) {
        const b = event.content_block;
        if (b.type === 'server_tool_use') onEvent({ type: 'tool_start', name: b.name });
      }
    }
    const message = await stream.finalMessage();
    recordUsage(userId, feature, message);
    if (onEvent) {
      for (const b of message.content) {
        if (b.type === 'bash_code_execution_tool_result' || b.type === 'code_execution_tool_result') {
          const r = b.content || {};
          onEvent({ type: 'tool_result', stdout: String(r.stdout || '').slice(0, 4000), stderr: String(r.stderr || '').slice(0, 2000), return_code: r.return_code });
        }
        if (b.type === 'server_tool_use' && b.input) {
          onEvent({ type: 'tool_input', name: b.name, input: b.input });
        }
      }
    }
    if (message.stop_reason === 'refusal') throw new AIRefusalError(message.stop_details);
    if (message.stop_reason === 'pause_turn') {
      current = [...current, { role: 'assistant', content: message.content }];
      continue;
    }
    return { text: fullText || textOf(message), message };
  }
  return { text: fullText, message: null };
});

/** Structured output validated against a zod schema. Returns the parsed object. */
export const parseStructured = guarded(async function parseStructured({ system, messages, schema, feature, userId, effort = 'medium', maxTokens = 32000 }) {
  const c = getClient();
  // Stream to stay clear of HTTP timeouts on long outputs, then parse the final text against the schema.
  const stream = c.beta.messages.stream({
    model: config.model,
    max_tokens: maxTokens,
    system,
    messages,
    thinking: { type: 'adaptive' },
    output_config: { effort, format: betaZodOutputFormat(schema) },
    ...FALLBACK,
  });
  const message = await stream.finalMessage();
  recordUsage(userId, feature, message);
  if (message.stop_reason === 'refusal') throw new AIRefusalError(message.stop_details);
  if (message.stop_reason === 'max_tokens') {
    const err = new Error('The AI response was too long and got cut off. Try a smaller selection.');
    err.status = 502;
    throw err;
  }
  const raw = textOf(message);
  let data;
  try { data = JSON.parse(raw); } catch {
    const err = new Error('The AI returned malformed output. Please retry.');
    err.status = 502;
    throw err;
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const err = new Error('The AI output did not match the expected format. Please retry.');
    err.status = 502;
    throw err;
  }
  return parsed.data;
});

/** OCR one page image (PNG buffer) with vision. Returns plain transcription. */
export const ocrImage = guarded(async function ocrImage({ png, userId, hint = '' }) {
  const c = getClient();
  const message = await c.beta.messages.create({
    model: config.model,
    max_tokens: 8000,
    output_config: { effort: 'low' },
    system: 'You are an OCR engine for university course material. Transcribe the page exactly as written, preserving the original language, line breaks, numbering, and mathematical notation (write formulas in LaTeX between $...$). Do not translate, summarize, correct, or add anything. If a region is unreadable write [illegible]. If the page is blank output nothing.',
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } },
        { type: 'text', text: `Transcribe this page.${hint ? ' Context: ' + hint : ''}` },
      ],
    }],
    ...FALLBACK,
  });
  recordUsage(userId, 'ocr', message);
  if (message.stop_reason === 'refusal') throw new AIRefusalError(message.stop_details);
  return textOf(message).trim();
});

export const LANG_NAMES = {
  fr: 'French',
  en: 'English',
  ar: 'Modern Standard Arabic (natural, grammatically correct)',
  darija: 'Moroccan Darija (written in Arabic script, natural spoken style)',
};
export function languageInstruction(lang) {
  const name = LANG_NAMES[lang] || LANG_NAMES.fr;
  return `Write your explanation in ${name}. Keep scientific and technical terms in the course's original terminology (usually French or English) and give the translation in parentheses the first time, e.g. "arbre de décision (decision tree)". Never mistranslate a technical term; when unsure, keep the original term and explain it.`;
}
