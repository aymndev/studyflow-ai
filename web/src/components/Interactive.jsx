// Interactive learning components: Mermaid diagrams, live formulas, parameter plots, and check questions.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X, GripVertical, RotateCcw, Lightbulb } from 'lucide-react';
import { Markdown } from './Markdown.jsx';
import { useApp } from '../store.jsx';

// ------------------------------------------------------------------ math.js (lazy-loaded, sandboxed evaluation — no eval)
let mathPromise;
function useMath() {
  const [math, setMath] = useState(null);
  useEffect(() => {
    mathPromise ||= import('mathjs').then((m) => m.create(m.all));
    mathPromise.then(setMath);
  }, []);
  return math;
}

// ------------------------------------------------------------------ Mermaid
let mermaidPromise;
export function Mermaid({ code, caption }) {
  const ref = useRef(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    mermaidPromise ||= import('mermaid').then((m) => m.default);
    mermaidPromise.then(async (mermaid) => {
      const dark = document.documentElement.dataset.theme === 'dark';
      mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', securityLevel: 'strict', fontFamily: 'inherit' });
      try {
        const { svg } = await mermaid.render(`mmd-${Math.random().toString(36).slice(2)}`, code);
        if (!cancelled && ref.current) ref.current.innerHTML = svg;
      } catch (e) { if (!cancelled) setError(e.message || 'Diagram error'); }
    });
    return () => { cancelled = true; };
  }, [code]);
  return (
    <figure style={{ margin: 0 }}>
      {error ? <pre className="subtle" style={{ whiteSpace: 'pre-wrap' }}>{code}</pre> : <div className="mermaid-box" ref={ref}><span className="spinner" /></div>}
      {caption && <figcaption className="subtle" style={{ marginTop: 6, textAlign: 'center' }}>{caption}</figcaption>}
    </figure>
  );
}

// ------------------------------------------------------------------ live formula
export function FormulaPlayground({ formula }) {
  const { t } = useApp();
  const math = useMath();
  const [vals, setVals] = useState(() => Object.fromEntries((formula.variables || []).map((v) => [v.symbol, v.default_value])));
  const compiled = useMemo(() => { if (!math || !formula.expression) return null; try { return math.compile(formula.expression); } catch { return null; } }, [math, formula.expression]);
  let result = null, err = null;
  if (compiled) { try { const r = compiled.evaluate({ ...vals }); result = typeof r === 'number' ? r : Number(r?.valueOf?.()); } catch (e) { err = e.message; } }
  return (
    <div className="formula-box">
      <Markdown text={`$$${formula.latex}$$`} />
      {(formula.variables || []).map((v) => (
        <div className="var-row" key={v.symbol}>
          <div><Markdown text={`$${v.latex || v.symbol}$`} /></div>
          <div>
            <input type="range" min={v.min} max={v.max} step={v.step || (v.max - v.min) / 100 || 0.1} value={vals[v.symbol] ?? 0} onChange={(e) => setVals({ ...vals, [v.symbol]: Number(e.target.value) })} aria-label={v.meaning} />
            <div className="subtle">{v.meaning}</div>
          </div>
          <input className="input" type="number" step={v.step || 'any'} value={vals[v.symbol] ?? 0} onChange={(e) => setVals({ ...vals, [v.symbol]: Number(e.target.value) })} aria-label={v.symbol} />
        </div>
      ))}
      {formula.expression && (
        <div className="row between" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <span className="muted">{formula.result_label || t('Résultat')}</span>
          <span className="result">{!math ? '…' : err || result == null || Number.isNaN(result) ? '—' : Number.isInteger(result) ? result : result.toPrecision(6).replace(/\.?0+$/, '')}</span>
        </div>
      )}
      <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => setVals(Object.fromEntries((formula.variables || []).map((v) => [v.symbol, v.default_value])))}><RotateCcw size={14} /> {t('Réinitialiser')}</button>
    </div>
  );
}

// ------------------------------------------------------------------ function plot with adjustable parameters
export function GraphPlot({ graph }) {
  const { t } = useApp();
  const math = useMath();
  const [params, setParams] = useState(() => Object.fromEntries((graph.params || []).map((p) => [p.name, p.default_value])));
  const [hover, setHover] = useState(null);
  const W = 560, H = 300, P = 36;
  const compiled = useMemo(() => { if (!math) return null; try { return math.compile(graph.expression); } catch { return null; } }, [math, graph.expression]);
  const pts = useMemo(() => {
    if (!compiled) return [];
    const out = [];
    const n = 200;
    for (let i = 0; i <= n; i++) {
      const x = graph.x_min + ((graph.x_max - graph.x_min) * i) / n;
      try { const y = Number(compiled.evaluate({ ...params, x })); if (Number.isFinite(y)) out.push([x, y]); } catch { /* skip */ }
    }
    return out;
  }, [compiled, params, graph.x_min, graph.x_max]);
  if (!math) return <div className="skeleton" style={{ height: 200 }} />;
  if (!compiled) return <p className="subtle">{t('Expression invalide : {x}', { x: graph.expression })}</p>;
  const ys = pts.map((p) => p[1]);
  let yMin = Math.min(...ys, 0), yMax = Math.max(...ys, 1);
  if (yMax - yMin < 1e-9) { yMax += 1; yMin -= 1; }
  const sx = (x) => P + ((x - graph.x_min) / (graph.x_max - graph.x_min)) * (W - 2 * P);
  const sy = (y) => H - P - ((y - yMin) / (yMax - yMin)) * (H - 2 * P);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
  const ticks = (a, b) => Array.from({ length: 5 }, (_, i) => a + ((b - a) * i) / 4);
  const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(2));
  return (
    <div className="formula-box">
      <svg className="plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Plot of ${graph.expression}`}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = graph.x_min + (((e.clientX - r.left) / r.width) * W - P) / (W - 2 * P) * (graph.x_max - graph.x_min);
          if (x < graph.x_min || x > graph.x_max) return setHover(null);
          try { setHover([x, Number(compiled.evaluate({ ...params, x }))]); } catch { setHover(null); }
        }} onMouseLeave={() => setHover(null)}>
        {ticks(yMin, yMax).map((v) => <g key={'y' + v}><line className="grid-line" x1={P} x2={W - P} y1={sy(v)} y2={sy(v)} /><text x={P - 6} y={sy(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
        {ticks(graph.x_min, graph.x_max).map((v) => <text key={'x' + v} x={sx(v)} y={H - P + 16} textAnchor="middle">{fmt(v)}</text>)}
        {yMin < 0 && yMax > 0 && <line className="axis" x1={P} x2={W - P} y1={sy(0)} y2={sy(0)} />}
        {graph.x_min < 0 && graph.x_max > 0 && <line className="axis" x1={sx(0)} x2={sx(0)} y1={P} y2={H - P} />}
        <path className="curve" d={path} />
        {hover && Number.isFinite(hover[1]) && (
          <g>
            <line className="axis" x1={sx(hover[0])} x2={sx(hover[0])} y1={P} y2={H - P} strokeDasharray="3 3" />
            <circle cx={sx(hover[0])} cy={sy(hover[1])} r="5" fill="var(--chart)" stroke="var(--surface-solid)" strokeWidth="2" />
            <text x={sx(hover[0]) + 8} y={sy(hover[1]) - 8} style={{ fill: 'var(--text)', fontWeight: 600 }}>x={fmt(hover[0])}, {graph.y_label || 'y'}={fmt(hover[1])}</text>
          </g>
        )}
      </svg>
      <div className="subtle mono" style={{ textAlign: 'center' }}>{graph.y_label || 'y'} = {graph.expression}</div>
      {(graph.params || []).map((p) => (
        <div className="var-row" key={p.name}>
          <b className="mono">{p.name} = {params[p.name]}</b>
          <div><input type="range" min={p.min} max={p.max} step={p.step || 0.1} value={params[p.name]} onChange={(e) => setParams({ ...params, [p.name]: Number(e.target.value) })} aria-label={p.meaning} /><div className="subtle">{p.meaning}</div></div>
          <span />
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ check questions
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}.,-]+/gu, ' ').trim();
function shuffle(a, seed = 1) { const r = [...a]; let s = seed; for (let i = r.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }

/** Drag-and-drop list with pointer events (works with mouse and touch). */
function DragList({ items, onChange, disabled }) {
  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);
  const refs = useRef([]);
  const move = (from, to) => { const c = [...items]; const [x] = c.splice(from, 1); c.splice(to, 0, x); onChange(c); };
  const onPointerMove = (e) => {
    if (dragIdx == null) return;
    const y = e.clientY;
    const idx = refs.current.findIndex((el) => { if (!el) return false; const r = el.getBoundingClientRect(); return y >= r.top && y <= r.bottom; });
    if (idx >= 0) setOverIdx(idx);
  };
  const end = () => { if (dragIdx != null && overIdx != null && overIdx !== dragIdx) move(dragIdx, overIdx); setDragIdx(null); setOverIdx(null); };
  return (
    <div className="col" style={{ gap: 6 }} onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end}>
      {items.map((it, i) => (
        <div key={it} ref={(el) => { refs.current[i] = el; }} className={`dnd-item ${dragIdx === i ? 'dragging' : ''} ${overIdx === i && dragIdx !== i ? 'over' : ''}`}
          onPointerDown={(e) => { if (disabled) return; e.currentTarget.setPointerCapture?.(e.pointerId); setDragIdx(i); }}
          tabIndex={0} onKeyDown={(e) => { if (disabled) return; if (e.key === 'ArrowUp' && i > 0) move(i, i - 1); if (e.key === 'ArrowDown' && i < items.length - 1) move(i, i + 1); }}>
          <GripVertical size={16} className="subtle" /><span className="grow">{it}</span>
        </div>
      ))}
    </div>
  );
}

export function CheckQuestion({ check, onAnswered, conceptLabel }) {
  const { t } = useApp();
  const seed = check.question.length;
  const [sel, setSel] = useState([]);
  const [text, setText] = useState('');
  const [order, setOrder] = useState(() => shuffle(check.order || [], seed));
  const rights = useMemo(() => shuffle((check.pairs || []).map((p) => p.right), seed + 3), [check.pairs, seed]);
  const [match, setMatch] = useState({});
  const [result, setResult] = useState(null);
  const [reveal, setReveal] = useState(false);

  const evaluate = () => {
    let ok = false;
    switch (check.kind) {
      case 'mcq': case 'true_false': {
        const want = new Set(check.correct_indices);
        ok = sel.length === want.size && sel.every((i) => want.has(i));
        break;
      }
      case 'fill_blank': ok = (check.accepted_answers || []).some((a) => norm(a) === norm(text)); break;
      case 'numeric': {
        const want = parseFloat(String(check.accepted_answers?.[0] ?? '').replace(',', '.'));
        const got = parseFloat(text.replace(',', '.'));
        ok = Number.isFinite(got) && Math.abs(got - want) <= Math.max(check.tolerance || 0, Math.abs(want) * 1e-6);
        break;
      }
      case 'ordering': ok = order.every((x, i) => x === check.order[i]); break;
      case 'matching': ok = (check.pairs || []).every((p, i) => match[i] === p.right); break;
      default: ok = false;
    }
    setResult(ok);
    onAnswered?.(ok);
  };
  const reset = () => { setResult(null); setSel([]); setText(''); setMatch({}); setReveal(false); setOrder(shuffle(check.order || [], seed + 7)); };
  const answered = check.kind === 'mcq' || check.kind === 'true_false' ? sel.length > 0 : check.kind === 'matching' ? Object.keys(match).length === (check.pairs || []).length : check.kind === 'ordering' ? true : text.trim() !== '';
  const multi = check.kind === 'mcq' && (check.correct_indices || []).length > 1;

  return (
    <div className="col" style={{ gap: 10 }}>
      <Markdown text={check.question} />
      {multi && <span className="subtle">{t('Plusieurs réponses possibles')}</span>}
      {(check.kind === 'mcq' || check.kind === 'true_false') && (
        <div className="col" style={{ gap: 8 }}>
          {check.options.map((o, i) => {
            const state = result == null && !reveal ? (sel.includes(i) ? 'selected' : '') : check.correct_indices.includes(i) ? 'correct' : sel.includes(i) ? 'wrong' : '';
            return (
              <button key={i} type="button" className={`opt ${state}`} disabled={result != null} onClick={() => setSel(multi ? (sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]) : [i])}>
                <span className="key">{String.fromCharCode(65 + i)}</span><span className="grow"><Markdown text={o} /></span>
                {state === 'correct' && <Check size={18} color="var(--good)" />}{state === 'wrong' && <X size={18} color="var(--bad)" />}
              </button>
            );
          })}
        </div>
      )}
      {(check.kind === 'fill_blank' || check.kind === 'numeric') && (
        <input className="input" style={{ maxWidth: 320 }} inputMode={check.kind === 'numeric' ? 'decimal' : 'text'} value={text} disabled={result != null} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && answered && evaluate()} placeholder={check.kind === 'numeric' ? '0.0' : '…'} />
      )}
      {check.kind === 'ordering' && <DragList items={order} onChange={setOrder} disabled={result != null} />}
      {check.kind === 'matching' && (
        <div className="col" style={{ gap: 8 }}>
          {(check.pairs || []).map((p, i) => (
            <div key={i} className="row wrap" style={{ gap: 8 }}>
              <div className="dnd-item grow" style={{ cursor: 'default', minWidth: 160 }}>{p.left}</div>
              <span className="subtle">→</span>
              <select className="select grow" style={{ minWidth: 160, borderColor: result == null ? undefined : match[i] === p.right ? 'var(--good)' : 'var(--bad)' }} value={match[i] || ''} disabled={result != null} onChange={(e) => setMatch({ ...match, [i]: e.target.value })}>
                <option value="">—</option>
                {rights.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="row wrap">
        {result == null ? (
          <>
            <button className="btn primary sm" disabled={!answered} onClick={evaluate}>{t('check_answer')}</button>
            <button className="btn ghost sm" onClick={() => setReveal(true)}><Lightbulb size={14} /> {t('show_answer')}</button>
          </>
        ) : <button className="btn sm" onClick={reset}><RotateCcw size={14} /> {t('try_again')}</button>}
        {conceptLabel && <span className="badge">{conceptLabel}</span>}
      </div>
      {(result != null || reveal) && (
        <div className={`feedback ${result ? 'good' : result === false ? 'bad' : ''}`} style={result == null ? { background: 'var(--surface-2)' } : undefined}>
          {result != null && <b>{result ? t('correct') + ' ✓' : t('incorrect')}</b>}
          {(reveal || result === false) && check.kind === 'ordering' && <ol style={{ margin: '6px 0' }}>{check.order.map((o) => <li key={o}>{o}</li>)}</ol>}
          {(reveal || result === false) && check.kind === 'matching' && <ul style={{ margin: '6px 0' }}>{check.pairs.map((p) => <li key={p.left}>{p.left} → {p.right}</li>)}</ul>}
          {(reveal || result === false) && (check.kind === 'fill_blank' || check.kind === 'numeric') && <div>{t('Réponse :')} <b>{check.accepted_answers?.join(' / ')}</b></div>}
          <Markdown text={check.explanation} />
        </div>
      )}
    </div>
  );
}
