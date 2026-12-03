(() => {
  // Re-invoke (toolbar click): toggle picker instead of re-injecting.
  if (window.__uiSnipe) { window.__uiSnipe.toggle(); return; }

  // Register the bundled fonts on the host document (shadow DOM can't own
  // @font-face; the document must). CSP may block on strict pages - the
  // fallback stack keeps the panel readable.
  try {
    const u = (f) => chrome.runtime.getURL('fonts/' + f);
    const fcss = document.createElement('style');
    fcss.textContent =
      "@font-face{font-family:'UISnipe Outfit';src:url('" + u('outfit-400.woff2') + "') format('woff2');font-weight:400;font-style:normal;font-display:swap}" +
      "@font-face{font-family:'UISnipe Outfit';src:url('" + u('outfit-500.woff2') + "') format('woff2');font-weight:500;font-style:normal;font-display:swap}" +
      "@font-face{font-family:'UISnipe Doto';src:url('" + u('doto-900.woff2') + "') format('woff2');font-weight:900;font-style:normal;font-display:swap}";
    document.head.appendChild(fcss);
  } catch (e) {}

  const captures = [];
  let picking = false;
  let hoverEl = null; // the element a click will snipe
  let baseEl = null;  // the element under the mouse (hoverEl or one of its children)
  let theme = 'dark'; // Darwish is dark first

  // --- Shadow host ----------------------------------------------------------
  const host = document.createElement('div');
  host.id = '__uiSnipeHost';
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  root.appendChild(style);

  // Darwish design system (dar): raw --ds-* colours, a compact --r-* scale for
  // a 340px panel, and the --c-* role map for dark and light. Every rule below
  // the role map uses only var(--c-*) and var(--r-*).
  style.textContent = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap {
  display: contents;
  --ds-bg: #000000; --ds-surface: #0a0a0c; --ds-raised: #111113;
  --ds-border: #242426; --ds-control-border: #737d91;
  --ds-text: #eceef2; --ds-muted: #a5aab5;
  --ds-accent: #c6adff; --ds-accent-solid: #6841c2; --ds-on-accent: #ffffff;
  --ds-focus: #d5c5ff;
  --r-font: 'UISnipe Outfit','Outfit',-apple-system,'Segoe UI',sans-serif;
  --r-font-pixel: 'UISnipe Doto','Doto',ui-monospace,Menlo,monospace;
  --r-w-body: 400; --r-w-head: 500; --r-w-pixel: 900;
  --r-border: 2px; --r-hair: 1px; --r-radius-soft: 8px;
  --r-sh-frame: 6px 6px 0; --r-sh-cta: 3px 3px 0; --r-sh-btn-hover: 5px 5px 0;
  --r-sh-rest: 0 0 0; --r-sh-focus: 4px 4px 0; --r-ring: 0 0 0 1px;
  --r-mv-btn-hover: translate(-2px,-2px); --r-mv-press: translate(2px,2px);
  --r-t-btn: .15s; --r-t-press: .06s; --r-t-hl: 40ms; --r-t-pulse: 1.2s;
  --r-doto-margin: 0 .18em;
  --r-panel-w: 340px; --r-panel-off: 20px; --r-mark: 24px; --r-icon-btn: 26px;
  --r-fs-panel: 12px; --r-fs-brand: 14px; --r-ls-brand: 2px; --r-fs-hint: 11px;
  --r-fs-chip: 10px; --r-ls-chip: 1px; --r-fs-label: 11px;
  --r-pad-hd: 12px 14px; --r-pad-body: 14px; --r-gap-body: 12px; --r-gap-hd: 10px;
  --r-gap-row: 8px; --r-gap-list: 6px; --r-pad-row: 6px 8px; --r-pad-chip: 2px 6px;
  --r-pad-empty: 18px; --r-pad-btn: 9px 16px; --r-pad-input: 8px 10px;
  --r-pad-label: 3px 7px; --r-label-y: -24px; --r-list-max: 180px; --r-x: 18px;
}
.wrap[data-mode="dark"] {
  --c-bg: var(--ds-bg); --c-surface: var(--ds-surface); --c-elevated: var(--ds-raised);
  --c-text: var(--ds-text); --c-muted: var(--ds-muted);
  --c-accent-fill: var(--ds-accent-solid); --c-accent-ink: var(--ds-accent);
  --c-on-accent: var(--ds-on-accent); --c-line: var(--ds-border); --c-frame: var(--ds-text);
  --c-edge: var(--ds-control-border); --c-focus: var(--ds-focus);
  --c-shadow-soft: color-mix(in srgb, var(--ds-text) 35%, transparent);
}
.wrap[data-mode="light"] {
  --c-bg: var(--ds-text); --c-surface: var(--ds-on-accent); --c-elevated: var(--ds-on-accent);
  --c-text: var(--ds-raised); --c-muted: var(--ds-control-border);
  --c-accent-fill: var(--ds-accent-solid); --c-accent-ink: var(--ds-accent-solid);
  --c-on-accent: var(--ds-on-accent); --c-line: var(--ds-muted); --c-frame: var(--ds-raised);
  --c-edge: var(--ds-raised); --c-focus: var(--ds-accent-solid);
  --c-shadow-soft: color-mix(in srgb, var(--ds-raised) 90%, transparent);
}
.panel {
  position: fixed; bottom: var(--r-panel-off); right: var(--r-panel-off); width: var(--r-panel-w);
  background: var(--c-surface); color: var(--c-text);
  border: var(--r-border) solid var(--c-frame);
  box-shadow: var(--r-sh-frame) var(--c-shadow-soft);
  font: var(--r-w-body) var(--r-fs-panel)/1.45 var(--r-font);
}
.hd {
  display: flex; align-items: center; gap: var(--r-gap-hd);
  padding: var(--r-pad-hd); border-bottom: var(--r-border) solid var(--c-line);
}
.mark { width: var(--r-mark); height: var(--r-mark); color: var(--c-accent-ink); flex-shrink: 0; display: block; }
.mark.live { animation: uis-pulse var(--r-t-pulse) ease-in-out infinite; }
@keyframes uis-pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.35;transform:scale(.82)} }
@media (prefers-reduced-motion: reduce) { .mark.live { animation: none; } }
.title {
  flex: 1; font-weight: var(--r-w-head); font-size: var(--r-fs-brand);
  letter-spacing: var(--r-ls-brand); text-transform: uppercase;
}
.doto {
  font-family: var(--r-font-pixel); font-weight: var(--r-w-pixel);
  color: var(--c-accent-ink); margin: var(--r-doto-margin); letter-spacing: 0;
}
.icon-btn {
  width: var(--r-icon-btn); height: var(--r-icon-btn); padding: 0; flex-shrink: 0;
  border: var(--r-border) solid var(--c-line); border-radius: var(--r-radius-soft);
  background: transparent; color: var(--c-muted); cursor: pointer;
  font: var(--r-fs-panel)/1 var(--r-font);
}
.icon-btn:hover { border-color: var(--c-text); color: var(--c-text); }
.body { padding: var(--r-pad-body); display: flex; flex-direction: column; gap: var(--r-gap-body); }
.hint { font-size: var(--r-fs-hint); color: var(--c-muted); line-height: 1.5; }
.list { display: flex; flex-direction: column; gap: var(--r-gap-list); max-height: var(--r-list-max); overflow-y: auto; }
.empty {
  padding: var(--r-pad-empty); text-align: center; font-size: var(--r-fs-hint); color: var(--c-muted);
  background: var(--c-bg); border: var(--r-border) solid var(--c-line);
}
.row {
  display: flex; align-items: center; gap: var(--r-gap-row); padding: var(--r-pad-row);
  background: var(--c-elevated); border: var(--r-hair) solid var(--c-line); font-size: var(--r-fs-hint);
}
.chip {
  padding: var(--r-pad-chip); background: var(--c-accent-fill); color: var(--c-on-accent);
  font: var(--r-w-pixel) var(--r-fs-chip)/1.4 var(--r-font-pixel);
  letter-spacing: var(--r-ls-chip); text-transform: uppercase; flex-shrink: 0;
}
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim { color: var(--c-muted); flex-shrink: 0; font-variant-numeric: tabular-nums; }
.x {
  width: var(--r-x); height: var(--r-x); border: 0; background: transparent; padding: 0;
  color: var(--c-muted); cursor: pointer; font: var(--r-fs-panel)/1 var(--r-font); flex-shrink: 0;
}
.x:hover { color: var(--c-accent-ink); }
.outrow { display: flex; gap: var(--r-gap-row); align-items: stretch; }
.out {
  flex: 1; min-width: 0; padding: var(--r-pad-input);
  border: var(--r-border) solid var(--c-line); border-radius: var(--r-radius-soft);
  background: var(--c-bg); color: var(--c-muted);
  font: var(--r-fs-hint) var(--r-font); outline: none;
}
.out::placeholder { color: var(--c-muted); }
.out:focus { border-color: var(--c-focus); }
.btn {
  padding: var(--r-pad-btn); border-radius: var(--r-radius-soft);
  font: var(--r-w-head) var(--r-fs-panel)/1 var(--r-font); cursor: pointer;
  border: var(--r-border) solid var(--c-edge); background: var(--c-elevated); color: var(--c-text);
  box-shadow: var(--r-sh-rest) transparent;
  transition: transform var(--r-t-btn) ease, box-shadow var(--r-t-btn) ease;
}
.btn:hover { transform: var(--r-mv-btn-hover); box-shadow: var(--r-sh-btn-hover) var(--c-shadow-soft); }
.btn:active { transform: var(--r-mv-press); box-shadow: var(--r-sh-rest) transparent; transition-duration: var(--r-t-press); }
.btn.primary {
  background: var(--c-accent-fill); border-color: var(--c-accent-fill); color: var(--c-on-accent);
  box-shadow: var(--r-sh-cta) var(--c-shadow-soft);
}
.btn.primary:hover { box-shadow: var(--r-sh-btn-hover) var(--c-shadow-soft); }
.btn.primary:active { box-shadow: var(--r-sh-rest) transparent; }
.btn.wide { width: 100%; }
.btn:focus-visible, .icon-btn:focus-visible, .x:focus-visible { outline: none; box-shadow: var(--r-sh-focus) var(--c-focus); }
.paste { font-size: var(--r-fs-hint); color: var(--c-muted); display: flex; align-items: center; gap: var(--r-gap-list); }
.paste svg { color: var(--c-accent-ink); flex-shrink: 0; }
.hl {
  position: fixed; pointer-events: none; z-index: 2147483646; display: none;
  border: var(--r-border) solid var(--c-accent-fill);
  background: color-mix(in srgb, var(--c-accent-fill) 14%, transparent);
  box-shadow: var(--r-ring) var(--c-on-accent);
  transition: all var(--r-t-hl) linear;
}
.hl-label {
  position: absolute; top: var(--r-label-y); left: calc(var(--r-border) * -1); padding: var(--r-pad-label);
  background: var(--c-accent-fill); color: var(--c-on-accent); white-space: nowrap;
  font: var(--r-w-head) var(--r-fs-label)/1.4 var(--r-font);
}`;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  root.appendChild(wrap);

  const el = (tag, cls, txt) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  };

  // --- Highlight box ---------------------------------------------------------
  const hl = el('div', 'hl');
  const hlLabel = el('div', 'hl-label');
  hl.appendChild(hlLabel);
  wrap.appendChild(hl);

  // --- Panel ------------------------------------------------------------------
  const panel = el('div', 'panel');

  const header = el('div', 'hd');
  // The UISnipe mark: a scope reticle on a 12 x 12 dot grid (the toolbar icon's grid).
  const mark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  mark.setAttribute('viewBox', '0 0 12 12');
  mark.setAttribute('class', 'mark');
  mark.setAttribute('shape-rendering', 'crispEdges');
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', 'UISnipe');
  mark.innerHTML = '<path fill="currentColor" d="M4 0h4v1h-4zM2 1h2v1h-2zM5 1h2v1h-2zM8 1h2v1h-2zM1 2h1v1h-1zM5 2h2v1h-2zM10 2h1v1h-1zM1 3h1v1h-1zM10 3h1v1h-1zM0 4h1v1h-1zM11 4h1v1h-1zM0 5h3v1h-3zM5 5h2v1h-2zM9 5h3v1h-3zM0 6h3v1h-3zM5 6h2v1h-2zM9 6h3v1h-3zM0 7h1v1h-1zM11 7h1v1h-1zM1 8h1v1h-1zM10 8h1v1h-1zM1 9h1v1h-1zM5 9h2v1h-2zM10 9h1v1h-1zM2 10h2v1h-2zM5 10h2v1h-2zM8 10h2v1h-2zM4 11h4v1h-4z"/>';
  const title = el('div', 'title');
  title.append('UI');
  title.appendChild(el('span', 'doto', 'SNIPE'));
  const themeBtn = el('button', 'icon-btn', '◐');
  themeBtn.title = 'Toggle dark / light';
  const closeBtn = el('button', 'icon-btn', '✕');
  closeBtn.title = 'Close';
  header.append(mark, title, themeBtn, closeBtn);

  const body = el('div', 'body');
  const hint = el('div', 'hint', 'Click the parts of the page you want. Press ↑ to select the bigger box around it, ↓ to go back. Press Esc to stop.');

  const list = el('div', 'list');
  const empty = el('div', 'empty', 'Nothing sniped yet');
  list.appendChild(empty);

  const outRow = el('div', 'outrow');
  const out = document.createElement('input');
  out.className = 'out';
  out.readOnly = true;
  out.placeholder = 'Your snipe will appear here';
  out.onclick = () => out.select();
  const copyBtn = el('button', 'btn primary', 'Copy');
  copyBtn.style.flexShrink = '0';
  outRow.append(out, copyBtn);

  const pasteHint = el('div', 'paste');
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrow.setAttribute('width', '12'); arrow.setAttribute('height', '12');
  arrow.setAttribute('viewBox', '0 0 16 16'); arrow.setAttribute('fill', 'currentColor');
  arrow.innerHTML = '<path d="M8 1L3 6h3v6h4V6h3L8 1z" transform="rotate(180 8 8)"/>';
  pasteHint.append(arrow, 'Paste it into Claude');

  const pickBtn = el('button', 'btn wide', 'Stop sniping');

  body.append(hint, list, outRow, pasteHint, pickBtn);
  panel.append(header, body);
  wrap.appendChild(panel);

  function applyTheme() {
    wrap.dataset.mode = theme;
  }
  applyTheme();
  try {
    chrome.storage.local.get('uisnipe-theme', (v) => {
      if (v && v['uisnipe-theme'] === 'light') { theme = 'light'; applyTheme(); }
    });
  } catch (e) {}
  themeBtn.onclick = () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    try { chrome.storage.local.set({ 'uisnipe-theme': theme }); } catch (e) {}
  };

  // --- CSS rule extraction -----------------------------------------------------
  function walkRules(rules, target, acc, media) {
    for (const r of rules) {
      try {
        if (r.selectorText) {
          if (target.matches(r.selectorText)) {
            const entry = { selector: r.selectorText, css: r.style.cssText };
            if (media) entry.media = media;
            acc.push(entry);
          }
        }
        if (r.styleSheet) {
          // CSSImportRule - imported sheets only reachable via .styleSheet,
          // not via document.styleSheets nor .cssRules.
          walkRules(r.styleSheet.cssRules, target, acc, (r.media && r.media.mediaText) || media);
        } else if (r.cssRules) {
          // CSSMediaRule / CSSSupportsRule, and also CSSStyleRule with native
          // CSS nesting - hence not an `else` off the selectorText branch.
          walkRules(r.cssRules, target, acc, r.conditionText || (r.media && r.media.mediaText) || media);
        }
      } catch (e) {}
    }
  }
  function getRules(target) {
    const acc = [];
    for (const sh of document.styleSheets) {
      let rules;
      try { rules = sh.cssRules; } catch (e) { continue; } // CORS
      // <link media="print"> / <style media="..."> - same semantics as
      // @import's media, which walkRules already handles at the rule level.
      walkRules(rules, target, acc, (sh.media && sh.media.mediaText) || undefined);
    }
    return pruneVars(acc, target);
  }

  // Custom properties that nothing in the snipe uses are dropped (for example
  // Tailwind's --tw-* reset block on `*`, or a design system's token sets).
  // A custom property is kept when a normal declaration in these rules, or the
  // sniped HTML, uses it through var(), directly or through another kept one.
  // Entries with nothing dropped stay byte for byte as they were.
  function pruneVars(entries, target) {
    const VAR = /var\(\s*(--[\w-]+)/g;
    const refs = (text, into) => { let m; VAR.lastIndex = 0; while ((m = VAR.exec(text))) into.push(m[1]); return into; };
    const parsed = entries.map((en) => {
      const st = document.createElement('div').style;
      st.cssText = en.css;
      const vars = [];
      for (let i = 0; i < st.length; i++) if (st[i].startsWith('--')) vars.push(st[i]);
      return { st, vars };
    });
    if (!parsed.some((p) => p.vars.length)) return entries;
    const roots = refs(target.outerHTML, []);
    const defs = new Map();
    parsed.forEach((p, i) => {
      if (!p.vars.length) { refs(entries[i].css, roots); return; }
      const rest = document.createElement('div').style;
      rest.cssText = entries[i].css;
      for (const n of p.vars) {
        if (!defs.has(n)) defs.set(n, []);
        defs.get(n).push(p.st.getPropertyValue(n));
        rest.removeProperty(n);
      }
      refs(rest.cssText, roots);
    });
    const keep = new Set();
    while (roots.length) {
      const n = roots.pop();
      if (keep.has(n)) continue;
      keep.add(n);
      for (const v of defs.get(n) || []) refs(v, roots);
    }
    const out = [];
    parsed.forEach((p, i) => {
      const drop = p.vars.filter((n) => !keep.has(n));
      if (!drop.length) { out.push(entries[i]); return; }
      for (const n of drop) p.st.removeProperty(n);
      if (p.st.length) out.push(Object.assign({}, entries[i], { css: p.st.cssText }));
    });
    return out;
  }

  // --- Computed styles (curated) -------------------------------------------------
  const PROPS = [
    'display','position','top','right','bottom','left','width','height',
    'margin','padding','border','border-radius','box-sizing','box-shadow',
    'background','color','opacity',
    'font-family','font-size','font-weight','font-style','line-height',
    'letter-spacing','text-align','text-decoration','text-transform','white-space',
    'flex','flex-direction','flex-wrap','justify-content','align-items','align-self','gap',
    'grid-template-columns','grid-template-rows','grid-column','grid-row',
    'overflow','z-index','transform','transition','cursor','object-fit',
  ];
  // Value-based skip is lossy: '0px' is default for margin but meaningful for
  // top/left on positioned elements; 'auto' is default for top/left but
  // meaningful for overflow. Use a per-property default map instead.
  const DEFAULTS = {
    'display':'inline','position':'static','top':'auto','right':'auto','bottom':'auto','left':'auto',
    'width':'auto','height':'auto','margin':'0px','padding':'0px','border':'0px none rgb(0, 0, 0)',
    'border-radius':'0px','box-sizing':'content-box','box-shadow':'none',
    'color':'rgb(0, 0, 0)','opacity':'1','font-style':'normal','font-weight':'400',
    'letter-spacing':'normal','text-align':'start','text-decoration':'none solid rgb(0, 0, 0)',
    'text-transform':'none','white-space':'normal','flex':'0 1 auto','flex-direction':'row',
    'flex-wrap':'nowrap','justify-content':'normal','align-items':'normal','align-self':'auto',
    'gap':'normal','grid-template-columns':'none','grid-template-rows':'none',
    'grid-column':'auto','grid-row':'auto','overflow':'visible','z-index':'auto',
    'transform':'none','transition':'all 0s ease 0s','cursor':'auto','object-fit':'fill',
  };
  const SKIP = new Set(['none','normal','rgba(0, 0, 0, 0)']);
  function getComputed(target) {
    const cs = getComputedStyle(target);
    const m = {};
    for (const p of PROPS) {
      const v = cs.getPropertyValue(p);
      if (!v) continue;
      if (DEFAULTS[p] === v) continue;
      if (!(p in DEFAULTS) && SKIP.has(v)) continue;
      m[p] = v;
    }
    return m;
  }

  // --- Styled HTML ------------------------------------------------------------------
  // cssRules only holds the rules that match the sniped element itself, so the
  // elements inside it arrive with class names and no styles. styledHTML is a clean
  // copy of the sniped element in which every element carries its own computed
  // styles inline: inherited properties where they change, the others where they
  // differ from the browser default for that tag (read from an empty sandbox).
  // Sizes and spacing keep their computed form (auto, %, calc, fr) where Chrome
  // reports it, so the copy stays responsive. ::before and ::after become
  // <span data-uis-pseudo>. Classes, ids, data-* and event attributes are left out
  // (outerHTML still has them); links and images get absolute URLs.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const MARGIN = SIDES.map((d) => 'margin-' + d);
  const PADDING = SIDES.map((d) => 'padding-' + d);
  const BORDER = [].concat(...SIDES.map((d) => ['border-' + d + '-width', 'border-' + d + '-style', 'border-' + d + '-color']));
  const RADIUS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => 'border-' + c + '-radius');
  const INH = [
    'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'line-height',
    'letter-spacing', 'word-spacing', 'text-align', 'text-indent', 'text-transform', 'text-shadow',
    'white-space', 'text-wrap-style', 'word-break', 'overflow-wrap', 'hyphens',
    'font-variant-numeric', 'font-feature-settings', '-webkit-font-smoothing',
    '-webkit-text-fill-color', '-webkit-text-stroke-width', '-webkit-text-stroke-color',
    'list-style-type', 'list-style-position', 'visibility', 'border-collapse', 'border-spacing',
    'text-underline-offset', 'caption-side', 'text-box-edge',
  ];
  // One unusual value per property in INH, set on a parent in the sandbox. A tag that
  // does not take a value over from it has a browser default of its own for that
  // property (a link's colour, a list's marker, a button's line height).
  const SENTINEL = "color:rgb(1, 2, 3);font-family:uis-sentinel;font-size:13.5px;font-weight:300;" +
    'font-style:oblique 13deg;font-stretch:75%;line-height:3.25;letter-spacing:3.5px;word-spacing:3.5px;' +
    'text-align:right;text-indent:3.5px;text-transform:lowercase;text-shadow:rgb(1, 2, 3) 1px 1px 0px;' +
    'white-space:pre-line;text-wrap-style:balance;word-break:break-all;overflow-wrap:anywhere;hyphens:none;' +
    "font-variant-numeric:tabular-nums;font-feature-settings:'liga' 0;-webkit-font-smoothing:none;" +
    '-webkit-text-fill-color:rgb(4, 5, 6);-webkit-text-stroke-width:1.5px;-webkit-text-stroke-color:rgb(7, 8, 9);' +
    'list-style-type:lower-greek;list-style-position:inside;visibility:collapse;border-collapse:collapse;' +
    'border-spacing:3px 4px;text-underline-offset:3px;caption-side:bottom;text-box-edge:cap alphabetic';
  const CORE = new Set(['color', 'font-family', 'font-size', 'font-weight', 'line-height']);
  const OWN = [
    'display', 'position', 'float', 'clear', 'box-sizing', 'z-index',
    'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'aspect-ratio',
    'background-color', 'box-shadow', 'opacity', 'transform', 'translate', 'rotate', 'scale',
    'filter', 'backdrop-filter', 'mix-blend-mode', 'clip-path', 'isolation',
    'text-overflow', '-webkit-line-clamp', '-webkit-box-orient', 'vertical-align', 'table-layout',
    'text-box-trim', 'appearance',
    'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'align-self',
    'justify-items', 'justify-self', 'order',
    'grid-template-columns', 'grid-template-rows', 'grid-template-areas', 'grid-auto-flow',
    'grid-auto-columns', 'grid-auto-rows', 'object-fit', 'object-position',
  ];
  const GROUPED = [].concat(SIDES, MARGIN, PADDING, BORDER, RADIUS, [
    'row-gap', 'column-gap', 'overflow-x', 'overflow-y', 'flex-grow', 'flex-shrink', 'flex-basis',
    'grid-column-start', 'grid-column-end', 'grid-row-start', 'grid-row-end',
    'background-image', 'background-size', 'background-position', 'background-repeat', 'background-clip',
    'text-decoration-line', 'text-decoration-style', 'text-decoration-color', 'text-decoration-thickness',
    'mask-image', 'mask-size', 'mask-position', 'mask-repeat',
  ]);
  const SVG_INH = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin'];
  const SVG_OWN = ['opacity', 'stop-color', 'stop-opacity'];
  const HTML_PROPS = INH.concat(OWN, GROUPED);
  const OUTER_SVG_PROPS = HTML_PROPS.concat(SVG_INH);
  const INNER_SVG_PROPS = ['color'].concat(SVG_INH, SVG_OWN);
  // Read through Typed OM: computed values (auto, %, calc, 1.5, repeat(...)), not used px.
  const TYPED = new Set([
    'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
    'top', 'right', 'bottom', 'left', 'flex-basis', 'line-height', 'transform', 'row-gap', 'column-gap',
    'grid-template-columns', 'grid-template-rows', 'grid-auto-columns', 'grid-auto-rows',
  ].concat(MARGIN, PADDING));
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'link', 'meta', 'base', 'source', 'track']);
  const VOID = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'wbr']);
  const NO_PSEUDO = new Set(['img', 'input', 'br', 'hr', 'wbr', 'video', 'audio', 'iframe', 'canvas', 'select', 'textarea', 'object', 'embed']);
  const KEEP_ATTR = new Set([
    'href', 'src', 'alt', 'title', 'type', 'name', 'value', 'placeholder', 'role', 'aria-label', 'aria-hidden',
    'colspan', 'rowspan', 'span', 'disabled', 'checked', 'selected', 'for', 'target', 'width', 'height',
    'poster', 'controls', 'loop', 'muted', 'playsinline', 'open', 'datetime', 'start', 'reversed', 'label',
    'min', 'max', 'step', 'rows', 'cols', 'readonly', 'required', 'multiple', 'dir', 'lang',
  ]);
  const URL_ATTR = new Set(['href', 'src', 'poster', 'action']);
  const MAX_ELEMENTS = 1500;
  const MAX_CHARS = 250000;

  function readStyles(e, props, pseudo) {
    const cs = getComputedStyle(e, pseudo || null);
    let tm = null;
    if (!pseudo && e.computedStyleMap) { try { tm = e.computedStyleMap(); } catch (x) {} }
    const o = {};
    for (const p of props) {
      let v = '';
      if (tm && TYPED.has(p)) { try { const t = tm.get(p); if (t != null) v = String(t); } catch (x) {} }
      o[p] = v || cs.getPropertyValue(p);
    }
    return o;
  }

  // Browser defaults per tag, read from elements in an empty, isolated sandbox.
  // A link (a with href), each input type and abbr with title get their own entry,
  // because the browser styles them differently. b.ua lists the inherited properties
  // the browser sets on the tag itself; the copy always states those.
  let sandbox = null, sentinel = null, sentinelVals = null;
  const baseCache = new Map();
  function baseline(tag, svg, real) {
    const href = !svg && (tag === 'a' || tag === 'area') && !!real && real.hasAttribute('href');
    const type = !svg && tag === 'input' && real ? (real.getAttribute('type') || '').toLowerCase() : '';
    const title = !svg && (tag === 'abbr' || tag === 'acronym') && !!real && real.hasAttribute('title');
    const key = (svg ? 'svg:' : '') + tag + (href ? '[href]' : '') + (type ? '[type=' + type + ']' : '') + (title ? '[title]' : '');
    if (baseCache.has(key)) return baseCache.get(key);
    if (!sandbox) {
      const h = document.createElement('div');
      h.style.cssText = 'all:initial!important;position:fixed!important;left:-30000px!important;top:0!important;width:1200px!important;pointer-events:none!important';
      root.appendChild(h);
      sandbox = h.attachShadow({ mode: 'open' });
      sentinel = document.createElement('div');
      sentinel.style.cssText = SENTINEL;
      sandbox.appendChild(sentinel);
      sentinelVals = readStyles(sentinel, INH);
    }
    const make = () => {
      if (svg) {
        const holder = document.createElementNS(SVG_NS, 'svg');
        return [tag === 'svg' ? holder : holder.appendChild(document.createElementNS(SVG_NS, tag)), holder];
      }
      const e = document.createElement(tag);
      if (href) e.setAttribute('href', '#');
      if (type) e.setAttribute('type', type);
      if (title) e.setAttribute('title', 'x');
      return [e, e];
    };
    let e, holder;
    try { [e, holder] = make(); } catch (x) { return baseline('span', false); }
    sandbox.appendChild(holder);
    const b = readStyles(e, svg && tag !== 'svg' ? INNER_SVG_PROPS : (svg ? OUTER_SVG_PROPS : HTML_PROPS));
    holder.remove();
    b.ua = new Set();
    if (!svg) {
      sentinel.appendChild(holder);
      const t = readStyles(e, INH);
      holder.remove();
      for (const p of INH) if (t[p] !== sentinelVals[p]) b.ua.add(p);
    }
    baseCache.set(key, b);
    return b;
  }

  function q4(a) {
    if (a[0] === a[1] && a[0] === a[2] && a[0] === a[3]) return a[0];
    if (a[0] === a[2] && a[1] === a[3]) return a[0] + ' ' + a[1];
    if (a[1] === a[3]) return a[0] + ' ' + a[1] + ' ' + a[2];
    return a.join(' ');
  }
  function borderSide(s, d) {
    const st = s['border-' + d + '-style'];
    if (!st || st === 'none' || st === 'hidden') return 'none';
    const c = s['border-' + d + '-color'];
    return s['border-' + d + '-width'] + ' ' + st + (c === s.color ? '' : ' ' + c);
  }
  // s: this element, b: browser default for its tag, ps: its parent, span: plain default.
  function htmlDecls(s, b, ps, isRoot, span) {
    const o = [];
    const add = (k, v) => o.push(k + ':' + v);
    for (const p of INH) {
      const v = s[p];
      if (!v) continue;
      if ((p === '-webkit-text-fill-color' || p === '-webkit-text-stroke-color') && v === s.color && (isRoot || ps[p] === ps.color)) continue;
      if (isRoot ? (CORE.has(p) || b.ua.has(p) || v !== span[p]) : (v !== ps[p] || b.ua.has(p))) add(p, v);
    }
    for (const p of OWN) if (s[p] && s[p] !== b[p]) add(p, s[p]);
    if (s.position && s.position !== 'static') for (const d of SIDES) if (s[d] && s[d] !== 'auto') add(d, s[d]);
    for (const [names, short] of [[MARGIN, 'margin'], [PADDING, 'padding']]) {
      if (names.some((n) => s[n] !== b[n])) add(short, q4(names.map((n) => s[n])));
    }
    const bs = SIDES.map((d) => borderSide(s, d));
    const bb = SIDES.map((d) => borderSide(b, d));
    if (bs.some((v, i) => v !== bb[i])) {
      if (bs.every((v) => v === bs[0])) add('border', bs[0]);
      else SIDES.forEach((d, i) => { if (bs[i] !== bb[i]) add('border-' + d, bs[i]); });
    }
    const rv = RADIUS.map((n) => s[n]);
    if (RADIUS.some((n, i) => rv[i] !== b[n])) {
      if (rv.some((v) => v.indexOf(' ') >= 0)) RADIUS.forEach((n, i) => { if (rv[i] !== b[n]) add(n, rv[i]); });
      else add('border-radius', q4(rv));
    }
    if (s['row-gap'] !== b['row-gap'] || s['column-gap'] !== b['column-gap']) {
      add('gap', s['row-gap'] === s['column-gap'] ? s['row-gap'] : s['row-gap'] + ' ' + s['column-gap']);
    }
    if (s['overflow-x'] !== b['overflow-x'] || s['overflow-y'] !== b['overflow-y']) {
      add('overflow', s['overflow-x'] === s['overflow-y'] ? s['overflow-x'] : s['overflow-x'] + ' ' + s['overflow-y']);
    }
    if (['flex-grow', 'flex-shrink', 'flex-basis'].some((n) => s[n] !== b[n])) {
      add('flex', s['flex-grow'] + ' ' + s['flex-shrink'] + ' ' + s['flex-basis']);
    }
    for (const g of ['column', 'row']) {
      const a = s['grid-' + g + '-start'], z = s['grid-' + g + '-end'];
      if (a !== b['grid-' + g + '-start'] || z !== b['grid-' + g + '-end']) add('grid-' + g, a + ' / ' + z);
    }
    if (s['background-image'] && s['background-image'] !== 'none') {
      add('background-image', s['background-image']);
      for (const n of ['background-size', 'background-position', 'background-repeat']) if (s[n] !== b[n]) add(n, s[n]);
    }
    if (s['background-clip'] !== b['background-clip']) add('background-clip', s['background-clip']);
    const tdl = s['text-decoration-line'];
    if (tdl !== b['text-decoration-line']) add('text-decoration-line', tdl);
    if (tdl && tdl !== 'none') {
      if (s['text-decoration-style'] !== 'solid') add('text-decoration-style', s['text-decoration-style']);
      if (s['text-decoration-color'] !== s.color) add('text-decoration-color', s['text-decoration-color']);
      if (s['text-decoration-thickness'] !== 'auto') add('text-decoration-thickness', s['text-decoration-thickness']);
    }
    if (s['mask-image'] && s['mask-image'] !== 'none') {
      add('mask-image', s['mask-image']);
      for (const n of ['mask-size', 'mask-position', 'mask-repeat']) if (s[n] !== b[n]) add(n, s[n]);
    }
    return o;
  }

  const hex2 = (x) => (+x).toString(16).padStart(2, '0');
  const escT = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escA = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  function styleAttr(decls) {
    if (!decls.length) return '';
    let t = decls.join(';').replace(/rgb\((\d+), (\d+), (\d+)\)/g, (m, r, g, b) => {
      let h = hex2(r) + hex2(g) + hex2(b);
      if (h[0] === h[1] && h[2] === h[3] && h[4] === h[5]) h = h[0] + h[2] + h[4];
      return '#' + h;
    });
    t = t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    t = t.indexOf("'") < 0 ? t.replace(/"/g, "'") : t.replace(/"/g, '&quot;');
    return ' style="' + t + '"';
  }
  function attrs(e, svg, tag) {
    let a = '';
    for (const at of e.attributes) {
      const n = at.name;
      if (n === 'class' || n === 'style' || n.startsWith('data-') || n.startsWith('on')) continue;
      if (!svg && !KEEP_ATTR.has(n)) continue;
      let v = at.value;
      if (!svg && URL_ATTR.has(n)) {
        if (n === 'src' && (tag === 'img' || tag === 'video') && e.currentSrc) v = e.currentSrc;
        else { try { v = new URL(v, document.baseURI).href; } catch (x) {} }
      }
      a += ' ' + n + '="' + escA(v) + '"';
    }
    if (!svg && (tag === 'img' || tag === 'video') && !e.hasAttribute('src') && e.currentSrc) a += ' src="' + escA(e.currentSrc) + '"';
    return a;
  }
  function pseudoHTML(e, which, s, span) {
    let cs;
    try { cs = getComputedStyle(e, which); } catch (x) { return ''; }
    const c = cs.getPropertyValue('content');
    if (!c || c === 'none' || c === 'normal' || cs.getPropertyValue('display') === 'none') return '';
    const ps = readStyles(e, HTML_PROPS, which);
    let inner = '';
    const str = /^"((?:[^"\\]|\\.)*)"$/.exec(c);
    const atr = /^attr\(([\w-]+)\)$/.exec(c);
    const url = /^url\("?([^")]+)"?\)$/.exec(c);
    if (str) inner = escT(str[1].replace(/\\(.)/g, '$1'));
    else if (atr) inner = escT(e.getAttribute(atr[1]) || '');
    else if (url) inner = '<img src="' + escA(url[1]) + '" alt="">';
    return '<span data-uis-pseudo="' + which.slice(2) + '"' + styleAttr(htmlDecls(ps, span, s, false, span)) + '>' + inner + '</span>';
  }
  // A box that clips (overflow not visible) and is 0 wide or 0 high inside paints
  // nothing of what it holds, for example a closed mega menu. The box itself stays;
  // what it holds is left out, unless something in it can escape the clip
  // (position: fixed, or absolute to a box outside it) or is an svg symbol or defs
  // that a visible icon may point to.
  function clipsAll(e, s) {
    if (s.display === 'inline' || s.display === 'contents') return false;
    if (!((e.clientWidth === 0 && s['overflow-x'] !== 'visible') || (e.clientHeight === 0 && s['overflow-y'] !== 'visible'))) return false;
    const holds = s.position !== 'static' || s.transform !== 'none';
    for (const d of e.getElementsByTagName('*')) {
      if (d.localName === 'symbol' || d.localName === 'defs') return false;
      const p = getComputedStyle(d).position;
      if (p === 'fixed' || (p === 'absolute' && !holds)) return false;
    }
    return true;
  }
  function styledHTML(top) {
    const span = baseline('span', false);
    let count = 0, chars = 0, cut = false;
    function walk(e, ps, isRoot, inSvg) {
      const svg = e.namespaceURI === SVG_NS;
      if (!svg && e.namespaceURI !== 'http://www.w3.org/1999/xhtml') return '';
      const tag = svg ? e.tagName : e.tagName.toLowerCase();
      if (!svg && SKIP_TAGS.has(tag)) return '';
      if (count >= MAX_ELEMENTS || chars > MAX_CHARS) { cut = true; return ''; }
      let s, decls;
      if (svg && inSvg) {
        s = readStyles(e, INNER_SVG_PROPS);
        const b = baseline(tag, true);
        decls = [];
        for (const p of INNER_SVG_PROPS) {
          if (SVG_OWN.indexOf(p) >= 0 ? s[p] !== b[p] : s[p] !== ps[p]) decls.push(p + ':' + s[p]);
        }
      } else {
        s = readStyles(e, svg ? OUTER_SVG_PROPS : HTML_PROPS);
        if (!isRoot && s.display === 'none') return '';
        // Closed menus and popups: out of the flow and not visible now. Leaving them
        // out changes nothing on screen and can halve a nav bar's styledHTML.
        if (!isRoot && (s.position === 'absolute' || s.position === 'fixed') && e.checkVisibility &&
            !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return '';
        const b = svg ? baseline('svg', true) : baseline(tag.indexOf('-') >= 0 ? 'span' : tag, false, e);
        decls = htmlDecls(s, b, ps, isRoot, span);
        if (svg) for (const p of SVG_INH) if (s[p] !== b[p]) decls.push(p + ':' + s[p]);
      }
      count++;
      const open = '<' + tag + attrs(e, svg, tag) + styleAttr(decls);
      chars += open.length;
      if (!svg && VOID.has(tag)) return open + '>';
      if (!svg && !isRoot && clipsAll(e, s)) return open + '></' + tag + '>';
      let body = '';
      const pseudo = !svg && !NO_PSEUDO.has(tag);
      if (pseudo) body += pseudoHTML(e, '::before', s, span);
      const collapse = !svg && (s['white-space'] === 'normal' || s['white-space'] === 'nowrap');
      for (const c of e.childNodes) {
        if (c.nodeType === 1) body += walk(c, s, false, svg);
        else if (c.nodeType === 3) {
          const t = escT(collapse ? c.nodeValue.replace(/[ \t\n\r\f]+/g, ' ') : c.nodeValue);
          chars += t.length;
          body += t;
        }
      }
      if (pseudo) body += pseudoHTML(e, '::after', s, span);
      if (svg && !body) return open + '/>';
      return open + '>' + body + '</' + tag + '>';
    }
    let html = '';
    try { html = walk(top, null, true, false); } catch (x) { return ''; }
    if (cut) html += '<!-- UISnipe stopped at ' + MAX_ELEMENTS + ' elements or ' + MAX_CHARS + ' characters -->';
    return html;
  }

  // --- Capture ---------------------------------------------------------------------
  function selApprox(target) {
    const tag = target.tagName.toLowerCase();
    if (target.id) return tag + '#' + target.id;
    const cls = (target.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean)[0];
    return cls ? tag + '.' + cls : tag;
  }
  function mkLabel(target) {
    const txt = (target.innerText || '').trim().replace(/\s+/g, ' ');
    if (txt) return txt.length > 40 ? txt.slice(0, 40) + '…' : txt;
    return selApprox(target);
  }
  function uid() {
    return 'cap_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }
  function capture(target) {
    const r = target.getBoundingClientRect();
    captures.push({
      id: uid(),
      selector: selApprox(target),
      label: mkLabel(target),
      tag: target.tagName.toLowerCase(),
      url: location.href,
      title: document.title,
      timestamp: new Date().toISOString(),
      innerText: target.innerText || '',
      outerHTML: target.outerHTML,
      rect: {
        x: Math.round(r.x), y: Math.round(r.y),
        width: Math.round(r.width), height: Math.round(r.height),
      },
      computedStyles: getComputed(target),
      cssRules: getRules(target),
      styledHTML: styledHTML(target),
    });
    render();
  }

  // --- Render -----------------------------------------------------------------------
  function render() {
    const json = JSON.stringify(captures);
    out.value = captures.length ? '<web-capture>' + json + '</web-capture>' : '';

    list.replaceChildren();
    if (!captures.length) { list.appendChild(empty); return; }
    captures.forEach((cap, i) => {
      const row = el('div', 'row');
      const chip = el('span', 'chip', cap.tag);
      const name = el('span', 'name', cap.label);
      const dim = el('span', 'dim', cap.rect.width + '×' + cap.rect.height);
      const x = el('button', 'x', '✕');
      x.onclick = () => { captures.splice(i, 1); render(); };
      row.append(chip, name, dim, x);
      list.appendChild(row);
    });
  }

  // --- Picker mode ----------------------------------------------------------------------
  // Shadow retargeting: any hit inside the panel reports e.target === host.
  function show(t) {
    const r = t.getBoundingClientRect();
    hl.style.display = 'block';
    hl.style.top = r.top + 'px';
    hl.style.left = r.left + 'px';
    hl.style.width = r.width + 'px';
    hl.style.height = r.height + 'px';
    hlLabel.textContent = selApprox(t);
    hoverEl = t;
  }
  function onMove(e) {
    const t = e.target;
    if (t === host || host.contains(t)) { hl.style.display = 'none'; hoverEl = baseEl = null; return; }
    // While the mouse stays on the same element, keep the box chosen with the arrow keys.
    if (t === baseEl && hoverEl) { show(hoverEl); return; }
    baseEl = t;
    show(t);
  }
  function onClick(e) {
    if (e.target === host || host.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (hoverEl) capture(hoverEl);
  }
  // Up arrow: the box around the current one. Down arrow: back toward the mouse.
  // Children often cover their whole parent (a nav, a card), so a click alone
  // cannot reach it.
  function onKey(e) {
    if (e.key === 'Escape') { stop(); return; }
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !hoverEl || e.target === host) return;
    let next = null;
    if (e.key === 'ArrowUp') {
      const p = hoverEl.parentElement;
      if (p && p !== document.documentElement) next = p;
    } else if (baseEl && hoverEl !== baseEl) {
      next = baseEl;
      while (next.parentElement && next.parentElement !== hoverEl) next = next.parentElement;
    }
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (next) show(next);
  }

  function start() {
    picking = true;
    pickBtn.textContent = 'Stop sniping';
    mark.classList.add('live');
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
  }
  function stop() {
    picking = false;
    pickBtn.textContent = 'Snipe more';
    mark.classList.remove('live');
    hl.style.display = 'none';
    hoverEl = baseEl = null;
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
  }
  function destroy() {
    stop();
    host.remove();
    delete window.__uiSnipe;
  }

  // --- Wire up -------------------------------------------------------------------------
  pickBtn.onclick = () => picking ? stop() : start();
  copyBtn.onclick = () => {
    if (!out.value) return;
    const done = () => {
      copyBtn.textContent = 'Copied!';
      setTimeout(() => copyBtn.textContent = 'Copy', 1200);
    };
    const fallback = () => { out.select(); document.execCommand('copy'); done(); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(out.value).then(done, fallback);
    } else fallback();
  };
  closeBtn.onclick = destroy;

  document.documentElement.appendChild(host);
  window.__uiSnipe = { toggle: () => picking ? stop() : start(), destroy };
  start();
})();
