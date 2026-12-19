import { useMemo, memo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';

marked.setOptions({ gfm: true, breaks: false });

function renderMath(tex, display) {
  try { return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'html' }); }
  catch { return `<code>${tex.replace(/</g, '&lt;')}</code>`; }
}

/**
 * Markdown + LaTeX ($…$, $$…$$, \(…\), \[…\]) with sanitized output.
 * Citations like [S1] become clickable chips (onCite(id)).
 */
export function renderMarkdown(src) {
  if (!src) return '';
  const math = [];
  const stash = (html) => `@@MATH${math.push(html) - 1}@@`;
  // Protect code first so $ inside code is untouched.
  const code = [];
  let s = src.replace(/```[\s\S]*?```|`[^`\n]+`/g, (m) => `@@CODE${code.push(m) - 1}@@`);
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => stash(renderMath(t.trim(), true)))
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => stash(renderMath(t.trim(), true)))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => stash(renderMath(t.trim(), false)))
    .replace(/(^|[^\\$\w])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (_, pre, t) => pre + stash(renderMath(t, false)));
  s = s.replace(/@@CODE(\d+)@@/g, (_, i) => code[i]);
  let html = marked.parse(s);
  html = html.replace(/@@MATH(\d+)@@/g, (_, i) => math[i]);
  html = html.replace(/\[(S\d{1,2})\]/g, '<button type="button" class="cite" data-cite="$1">$1</button>');
  return DOMPurify.sanitize(html, { ADD_ATTR: ['data-cite', 'target'], ADD_TAGS: ['details', 'summary'] });
}

/** Course text keeps its own direction: French inside the Arabic interface reads left to right, and the reverse. */
export const textDir = (s) => (/[\u0600-\u06FF]/.test(s || '') ? 'rtl' : /[A-Za-zÀ-ÿ]{3}/.test(s || '') ? 'ltr' : undefined);

export const Markdown = memo(function Markdown({ text, onCite, className = '' }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  return (
    <div
      className={`md ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => {
        const id = e.target?.dataset?.cite;
        if (id && onCite) onCite(id);
      }}
    />
  );
});

/** Strip Markdown/LaTeX for text-to-speech. */
export function plainText(md) {
  return (md || '').replace(/```[\s\S]*?```/g, ' ').replace(/\$\$?[^$]*\$\$?/g, ' formule ').replace(/[#*_>`|[\]()-]/g, ' ').replace(/\s+/g, ' ').trim();
}
