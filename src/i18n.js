// The code behind the translations. The texts are in i18n.js in the main folder; tools/build.mjs puts LANGS, LOCALES,
// SECTIONS, DIRECTIVES and EN (the English plurals) in front of this file and wraps it in a function.
const browserLang = () => {
  for (const l of navigator.languages || [navigator.language || 'en']) { const k = String(l).slice(0, 2).toLowerCase(); if (LANGS[k]) return k; }
  return 'en';
};
let lang = 'en';
try { const v = JSON.parse(localStorage.getItem('pp.lang')); lang = LANGS[v] ? v : browserLang(); } catch { lang = browserLang(); }
// The texts of that language, { 'English text': 'Deutsch' }, are a file of their own (lang/de.js), made by the build. Written
// into the page here, it runs before anything after this script, so tx() can answer right away. Without it: English.
if (lang !== 'en' && !window.PP_TEXTS?.[lang]) document.write(`<script src="lang/${lang}.js"></script>`);
const texts = () => window.PP_TEXTS?.[lang] || {};
// The user's own locale when it matches the language (en-US keeps US dates), else a default for the language.
const nav = navigator.language || '';
const locale = nav.slice(0, 2).toLowerCase() === lang ? nav : LOCALES[lang];
let rules; try { rules = new Intl.PluralRules(locale); } catch { rules = { select: n => n === 1 ? 'one' : 'other' }; }
const enRules = { select: n => n === 1 ? 'one' : 'other' };
const num = v => typeof v === 'number' && !Number.isInteger(v) ? v.toLocaleString(locale) : v;
const fill = (s, vars) => vars ? s.replace(/\{(\w+)\}/g, (m, k) => k in vars ? num(vars[k]) : m) : s;

// tx('English text', { name: … }) → the text in the chosen language.
function tx(key, vars) {
  const s = texts()[key];
  return fill(typeof s === 'string' ? s : String(key), vars);
}
// txn('{n} songs', n, { … }) → the plural form for n.
function txn(key, n, vars) {
  const en = EN[key] || {};
  let forms = texts()[key], r = rules;
  if (!forms || typeof forms !== 'object') { forms = en; r = enRules; }
  const c = r.select(n);
  const s = forms[c] || forms.other || (c === 'one' && en.one) || key;
  return fill(String(s), { n, ...vars });
}
// Date and time in the chosen language.
function date(ms, opts) {
  const d = ms instanceof Date ? ms : new Date(ms);
  try { return d.toLocaleString(locale, opts || { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return d.toLocaleString(); }
}
// Static page text: text nodes and aria-label / title / placeholder / alt that match a key.
function dom(root) {
  if (lang === 'en' || !root) return;
  const T = texts();
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const t = n.nodeValue.trim();
    if (t && T[t]) n.nodeValue = n.nodeValue.replace(t, tx(t));
  }
  for (const el of root.querySelectorAll('[aria-label],[title],[placeholder],[alt]'))
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) { const v = el.getAttribute(a); if (v && T[v]) el.setAttribute(a, tx(v)); }
}

document.documentElement.lang = lang;
window.tx = tx; window.txn = txn;
window.PPI = { lang, locale, langs: LANGS, browserLang, date, dom, sections: SECTIONS, directives: DIRECTIVES };
