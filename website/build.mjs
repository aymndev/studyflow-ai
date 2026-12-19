// Builds the website into website/dist: one page per language, plus the videos. Run: npm run website
import fs from 'node:fs';
import path from 'node:path';
import { LANGS, T, VIDEOS } from './content.mjs';
import { APP, REPO, SITE } from './config.mjs';

const here = import.meta.dirname, dist = path.join(here, 'dist');
const steps = JSON.parse(fs.readFileSync(path.join(here, 'media', 'videos.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.2v17.6a1 1 0 0 0 1.5.9l15-8.8a1 1 0 0 0 0-1.8l-15-8.8A1 1 0 0 0 5 3.2z" fill="#17153b"/></svg>';

function page([lang, , dir, sub]) {
  const t = T[lang], up = sub ? '../' : '', v = steps[lang];
  const secs = (n) => `${Math.round(v[n].duration)} s`.replace(' s', lang === 'ar' ? ' ثانية' : ' s');
  const player = (n, label) => `<div class="player"><video preload="none" playsinline muted poster="${up}media/${n}-${lang}.webp" aria-label="${esc(label)}"><source src="${up}media/${n}-${lang}.mp4" type="video/mp4"></video><button class="go" type="button"><span><i>${PLAY}</i><b>${esc(label)}<small>${secs(n)}, ${t.silent}</small></b></span></button></div>`;
  const main = APP ? `<a class="btn mark" href="${APP}">${t.open}</a>` : `<a class="btn mark" href="#install">${t.install_btn}</a>`;
  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.desc)}">
<link rel="canonical" href="${SITE}${sub}">
${LANGS.map(([l, , , s]) => `<link rel="alternate" hreflang="${l}" href="${SITE}${s}">`).join('')}<link rel="alternate" hreflang="x-default" href="${SITE}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(t.title)}"><meta property="og:description" content="${esc(t.desc)}"><meta property="og:url" content="${SITE}${sub}"><meta property="og:image" content="${SITE}media/tour-${lang}.webp"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#4338ca">
<link rel="icon" href="${up}assets/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="${up}assets/icon-192.png">
<link rel="preload" href="${up}assets/ubuntu-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}style.css">
</head>
<body>
<a class="skip" href="#main">${t.skip}</a>
<header class="top"><div class="wrap">
<a class="logo" href="#main" dir="ltr"><img src="${up}assets/icon.svg" alt="" width="34" height="34">StudyFlow AI</a>
<nav>${Object.entries(t.nav).map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}</nav>
<div class="langs" role="navigation" aria-label="${t.lang}">${LANGS.map(([l, name, , s]) => `<a href="${up}${s || (up ? '' : './')}" lang="${l}" hreflang="${l}" aria-label="${name}"${l === lang ? ' aria-current="page"' : ''}>${l === 'ar' ? 'ع' : l.toUpperCase()}</a>`).join('')}</div>
</div></header>
<main id="main">
<section class="hero"><div class="wrap">
<div><h1>${t.h1}</h1><p class="lead">${t.lead}</p><div class="acts">${main}<a class="btn line" href="#how">${t.how_btn}</a></div><ul class="facts">${t.facts.map((f) => `<li>${f}</li>`).join('')}</ul></div>
${player('tour', t.tour)}
</div></section>

<section class="band"><div class="wrap">
<h2>${t.trace_h}</h2><p class="intro">${t.trace_p}</p>
<div class="trace">
<figure class="sheet" lang="${lang === 'en' ? 'en' : 'fr'}"><small><span>${t.sheet.course}</span><span>${t.sheet.file}</span></small><b>${t.sheet.title}</b><p><mark>${t.sheet.hl}</mark></p><table><tr>${t.sheet.cols.map((c) => `<th>${c}</th>`).join('')}</tr><tr><td>1</td><td>Salma</td><td>10</td></tr><tr><td>2</td><td>Yassine</td><td>20</td></tr></table><span class="no">${t.sheet.page}</span></figure>
<ul class="links">${t.links.map(([k, w, d]) => `<li><span>${k}</span><strong>${w}<em>${t.p}</em></strong><p>${d}</p></li>`).join('')}</ul>
</div></div></section>

<section class="band how" id="how"><div class="wrap">
<h2>${t.how_h}</h2><p class="intro">${t.how_p}</p>
<div class="tabs" role="tablist">${VIDEOS.map((n, i) => `<button type="button" role="tab" id="tab-${n}" aria-controls="v-${n}" aria-selected="${!i}" tabindex="${i ? -1 : 0}"><b>${t.v[n][0]}</b><span>${t.v[n][1]}</span></button>`).join('')}</div>
${VIDEOS.map((n, i) => `<div class="show" id="v-${n}" role="tabpanel" aria-labelledby="tab-${n}"${i ? ' hidden' : ''}>${player(n, t.v[n][0])}<div class="steps"><h3>${t.steps}</h3><ol>${v[n].steps.map((s, k) => `<li><button type="button" data-t="${s.t}"><i>${k + 1}</i>${esc(s.text)}</button></li>`).join('')}</ol></div></div>`).join('\n')}
</div></section>

<section class="band" id="ai"><div class="wrap">
<h2>${t.ai_h}</h2>
<div class="two"><div><h3>${t.base_h}</h3><ul>${t.base.map((x) => `<li>${x}</li>`).join('')}</ul></div><div><h3>${t.plus_h}</h3><ul>${t.plus.map((x) => `<li>${x}</li>`).join('')}</ul><p>${t.plus_p}</p></div></div>
</div></section>

<section class="band install" id="install"><div class="wrap">
<div><h2>${t.in_h}</h2><p class="intro">${t.in_p}</p><div class="more"><a class="btn ink" href="${REPO}#quick-start">${t.guide}</a>${APP ? `<div class="online"><h3>${t.online_h}</h3><p>${t.online_p}</p><a class="btn ink" href="${APP}">${t.open}</a></div>` : ''}</div></div>
<div><ol>${t.in_steps.map(([l, c]) => `<li><div><b>${l}</b><button class="copy" type="button" data-copy="${t.copy}" data-copied="${t.copied}">${t.copy}</button></div><pre class="cmd" tabindex="0" dir="ltr">${esc(c.replace('{repo}', REPO))}</pre></li>`).join('')}</ol><p style="margin-top:20px">${t.in_end}</p></div>
</div></section>

<section class="band faq" id="faq"><div class="wrap">
<h2>${t.faq_h}</h2><div>${t.faq.map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
</div></section>
</main>
<footer><div class="wrap"><a class="logo" href="#main" dir="ltr"><img src="${up}assets/icon.svg" alt="" width="34" height="34">StudyFlow AI</a><p>${t.foot}</p><a href="${REPO}">${t.code}</a><a href="${REPO}/blob/main/LICENSE">${t.licence}</a><a href="${REPO}/issues">${t.bug}</a></div></footer>
<script src="${up}site.js"></script>
</body>
</html>
`;
}

fs.rmSync(dist, { recursive: true, force: true });
for (const l of LANGS) { fs.mkdirSync(path.join(dist, l[3]), { recursive: true }); fs.writeFileSync(path.join(dist, l[3], 'index.html'), page(l).replace(/« /g, '«\u00a0').replace(/ (»|\?|:(?= )|;(?= ))/g, (m, c) => (l[0] === 'fr' ? '\u00a0' + c : m))); }
for (const f of ['style.css', 'site.js', 'assets', 'media']) fs.cpSync(path.join(here, f), path.join(dist, f), { recursive: true });
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
fs.writeFileSync(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${LANGS.map((l) => `<url><loc>${SITE}${l[3]}</loc></url>`).join('')}</urlset>\n`);
const size = fs.readdirSync(path.join(dist, 'media')).reduce((s, f) => s + fs.statSync(path.join(dist, 'media', f)).size, 0);
console.log(`website/dist ready: ${LANGS.length} languages, ${(size / 1048576).toFixed(1)} MB of videos`);
