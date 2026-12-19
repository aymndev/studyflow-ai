// Videos load only when asked for; steps follow the video and jump to their moment; commands can be copied.
{
  const players = [...document.querySelectorAll('.player')];
  const start = (p, at) => {
    const v = p.querySelector('video'); players.forEach((o) => o !== p && o.querySelector('video').pause());
    p.classList.add('on'); v.controls = true;
    if (at != null) { if (v.readyState) v.currentTime = at; else v.addEventListener('loadedmetadata', () => { v.currentTime = at; }, { once: true }); }
    v.play().catch(() => {});
  };
  for (const p of players) {
    const v = p.querySelector('video'), steps = [...(p.closest('.show')?.querySelectorAll('.steps button') || [])];
    p.querySelector('.go').addEventListener('click', () => { start(p); v.focus(); });
    v.addEventListener('timeupdate', () => { let on = null; for (const s of steps) if (+s.dataset.t <= v.currentTime + .05) on = s; steps.forEach((s) => (s === on ? s.setAttribute('aria-current', 'step') : s.removeAttribute('aria-current'))); });
    steps.forEach((s) => s.addEventListener('click', () => start(p, +s.dataset.t)));
  }
  const tabs = [...document.querySelectorAll('[role=tab]')];
  const pick = (t) => tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; const panel = document.getElementById(x.getAttribute('aria-controls')); panel.hidden = !on; if (!on) panel.querySelector('video').pause(); });
  tabs.forEach((t, i) => { t.addEventListener('click', () => pick(t)); t.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = tabs[(i + d * (document.dir === 'rtl' ? -1 : 1) + tabs.length) % tabs.length]; pick(n); n.focus(); }); });
  for (const b of document.querySelectorAll('.copy')) b.addEventListener('click', async () => { const cmd = b.closest('li').querySelector('.cmd'), code = cmd.textContent, label = b.dataset.copy; try { await navigator.clipboard.writeText(code); b.textContent = b.dataset.copied; setTimeout(() => { b.textContent = label; }, 1800); } catch { getSelection().selectAllChildren(cmd); } });
}
