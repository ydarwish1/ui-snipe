// UISnipe end-to-end test in real Chromium (Playwright).
//
// It loads the extension, starts the picker the way a toolbar click does, snipes
// three parts of test/fixture.html with the mouse and the arrow keys, presses Copy,
// reads the clipboard back and checks the JSON. Then it rebuilds each snipe from
// styledHTML alone on a blank page and checks that the text sits in the same place.
// Screenshots go to test/out/.
//
// Run:  cd test && npm install && npx playwright install chromium && npm test
// Or, with a Playwright you already have:
//       PLAYWRIGHT_PATH=/path/to/playwright-core node test/e2e.cjs
// Exit code 0 means every check passed.
//
// The extension under test is a temporary copy with host_permissions <all_urls>
// added. activeTab only opens a tab after a real click on the toolbar icon, and a
// script cannot make that click. So the test makes the same call that
// background.js makes on a toolbar click (chrome.scripting.executeScript with
// files ['content.js']) from the extension's service worker. The copy is deleted
// at the end. The shipped manifest has no host permissions.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const HOST = '#__uiSnipeHost';
const SECRET = 'SPRING25'; // typed into the promo field; it must never reach the paste
const FIELDS = ['id', 'selector', 'label', 'tag', 'url', 'title', 'timestamp', 'innerText', 'outerHTML', 'rect',
  'computedStyles', 'cssRules', 'styledHTML'];
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#6841c2"/></svg>';
const BLANK = '<!doctype html><html><head><meta charset="utf-8"><title>blank</title></head><body style="margin:0"></body></html>';

let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (!ok && detail !== undefined ? '\n        ' + String(detail).slice(0, 600) : ''));
  if (!ok) failures++;
}

function serve() {
  const files = {
    '/': ['text/html; charset=utf-8', fs.readFileSync(path.join(__dirname, 'fixture.html'))],
    '/logo.svg': ['image/svg+xml', LOGO],
    '/blank': ['text/html; charset=utf-8', BLANK],
  };
  const srv = http.createServer((req, res) => {
    const f = files[req.url.split('?')[0]];
    if (!f) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': f[0] });
    res.end(f[1]);
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve(srv)));
}

// The extension folder, without the test and the repo files, plus host permissions.
function testCopy(dst) {
  for (const f of fs.readdirSync(ROOT)) {
    if (['test', 'docs', 'node_modules', '.git', '.gitignore', 'README.md', 'AGENTS.md', 'LICENSE'].includes(f)) continue;
    fs.cpSync(path.join(ROOT, f), path.join(dst, f), { recursive: true });
  }
  const mf = JSON.parse(fs.readFileSync(path.join(dst, 'manifest.json'), 'utf8'));
  mf.host_permissions = ['<all_urls>'];
  fs.writeFileSync(path.join(dst, 'manifest.json'), JSON.stringify(mf, null, 2));
}

// In the page: each text node of root, with its box relative to root's border box.
// Text inside a 0-size box that clips (a closed menu) is not on screen, so it is skipped.
// So is the text of a ::before / ::after that styledHTML wrote out as a span.
function textRuns(root) {
  const R = root.getBoundingClientRect();
  const runs = [];
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const t = n.nodeValue.trim();
    if (!t || n.parentElement.closest('[data-uis-pseudo]')) continue;
    let hidden = false;
    for (let a = n.parentElement; a && a !== root.parentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.display !== 'inline' && ((a.clientHeight === 0 && s.overflowY !== 'visible') || (a.clientWidth === 0 && s.overflowX !== 'visible'))) { hidden = true; break; }
    }
    if (hidden) continue;
    const rg = document.createRange();
    rg.selectNodeContents(n);
    const b = rg.getBoundingClientRect();
    runs.push({ t, x: b.x - R.x, y: b.y - R.y, w: b.width, h: b.height });
  }
  return { w: R.width, h: R.height, runs };
}
const runsIn = (page, sel) => page.evaluate(([src, sel]) => (new Function('return ' + src))()(document.querySelector(sel)), [textRuns.toString(), sel]);

// The box the highlight is moving to (its inline style, not the animated box) and its label.
const hlNow = (page) => page.evaluate((host) => {
  const r = document.querySelector(host).shadowRoot;
  const hl = r.querySelector('.hl');
  if (hl.style.display !== 'block') return null;
  return { x: parseFloat(hl.style.left), y: parseFloat(hl.style.top), w: parseFloat(hl.style.width), h: parseFloat(hl.style.height), label: r.querySelector('.hl-label').textContent };
}, HOST);
const rectOf = (page, sel) => page.evaluate((sel) => {
  const r = document.querySelector(sel).getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}, sel);
async function boxIs(page, sel) {
  const a = await hlNow(page), b = await rectOf(page, sel);
  return !!a && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) < 0.5);
}
async function centerOf(page, sel) {
  const r = await rectOf(page, sel);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}
const panel = (page) => page.evaluate((host) => {
  const h = document.querySelector(host);
  if (!h) return null;
  const r = h.shadowRoot;
  const mark = r.querySelector('.mark');
  return {
    hosts: document.querySelectorAll(host).length,
    live: mark.classList.contains('live'),
    anim: getComputedStyle(mark).animationName,
    pick: r.querySelector('.btn.wide').textContent,
    mode: r.querySelector('.wrap').dataset.mode,
    rows: [...r.querySelectorAll('.row')].map((x) => x.querySelector('.chip').textContent),
    empty: !!r.querySelector('.empty'),
  };
}, HOST);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uisnipe-e2e-'));
  const ext = path.join(tmp, 'ext');
  testCopy(ext);
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port;
  const ctx = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
    channel: 'chromium',
    headless: !process.env.HEADED,
    viewport: { width: 1280, height: 800 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  });
  try {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const mf = await sw.evaluate(() => chrome.runtime.getManifest());
    check('the extension loads: ' + mf.name + ' ' + mf.version, mf.name === 'UISnipe');

    // The same call background.js makes when the toolbar icon is clicked.
    const toolbarClick = (page) => sw.evaluate(async (url) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    }, page.url());

    const page = await ctx.newPage();
    await page.goto(base + '/');
    await page.fill('input[name=code]', SECRET);
    // Count the clicks that reach the page (not the panel), to see when the picker takes them.
    await page.evaluate(() => {
      window.__pageClicks = 0;
      addEventListener('click', (e) => { if (e.target.id !== '__uiSnipeHost') window.__pageClicks++; });
    });

    await toolbarClick(page);
    await page.waitForSelector(HOST, { state: 'attached', timeout: 10000 });
    let st = await panel(page);
    check('toolbar click: the panel opens and the reticle pulses', st.live && st.anim === 'uis-pulse' && st.pick === 'Stop sniping' && st.empty, JSON.stringify(st));

    // 1. The header. Its inner box covers it, so only the up arrow can reach it.
    let p = await centerOf(page, 'a[href="/docs"]');
    await page.mouse.move(p.x - 4, p.y - 4);
    await page.mouse.move(p.x, p.y);
    check('hover: the box is on the link under the mouse', await boxIs(page, 'a[href="/docs"]'), JSON.stringify(await hlNow(page)));
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    check('up arrow x3: the box is on the header', await boxIs(page, 'header.nav') && (await hlNow(page)).label === 'header.nav', JSON.stringify(await hlNow(page)));
    await page.keyboard.press('ArrowDown');
    check('down arrow: the box goes back one step', await boxIs(page, 'div.inner'), JSON.stringify(await hlNow(page)));
    await page.keyboard.press('ArrowUp');
    await page.mouse.click(p.x, p.y);
    await page.waitForFunction((h) => document.querySelector(h).shadowRoot.querySelectorAll('.row').length === 1, HOST, { timeout: 15000 });

    // 2. The card: hover its heading, up arrow once.
    p = await centerOf(page, '#pro h3');
    await page.mouse.move(p.x, p.y);
    await page.keyboard.press('ArrowUp');
    check('up arrow on the card heading: the box is on the card', await boxIs(page, '#pro'), JSON.stringify(await hlNow(page)));
    const cardRect = await rectOf(page, '#pro');
    await page.mouse.click(p.x, p.y);
    await page.waitForFunction((h) => document.querySelector(h).shadowRoot.querySelectorAll('.row').length === 2, HOST, { timeout: 15000 });

    // 3. The h1: a plain click.
    p = await centerOf(page, 'h1');
    await page.mouse.move(p.x, p.y);
    await page.mouse.click(p.x, p.y);
    await page.waitForFunction((h) => document.querySelector(h).shadowRoot.querySelectorAll('.row').length === 3, HOST, { timeout: 15000 });
    st = await panel(page);
    check('three snipes, one row each: ' + st.rows.join(', '), st.rows.join() === 'header,div,h1', JSON.stringify(st.rows));
    check('the picker took the page clicks (no link or handler ran)', await page.evaluate(() => window.__pageClicks) === 0);

    // Screenshots: the page while sniping, then the panel in dark and light.
    p = await centerOf(page, '#pro h3');
    await page.mouse.move(p.x, p.y);
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, 'picking.png') });
    // With the mouse on the panel the highlight hides, and no button shows its hover style.
    const panelBox = page.locator(HOST + ' .panel');
    await page.locator(HOST + ' .title').hover();
    await page.waitForTimeout(300);
    await panelBox.screenshot({ path: path.join(OUT, 'panel.png') });
    await page.click(HOST + ' .icon-btn[title="Toggle dark / light"]');
    check('the half-moon button switches to light', (await panel(page)).mode === 'light');
    await page.locator(HOST + ' .title').hover();
    await page.waitForTimeout(300);
    await panelBox.screenshot({ path: path.join(OUT, 'panel-light.png') });

    // Copy, then read the clipboard back.
    await page.click(HOST + ' .btn.primary');
    await page.waitForFunction((h) => document.querySelector(h).shadowRoot.querySelector('.btn.primary').textContent === 'Copied!', HOST, { timeout: 5000 });
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    const m = /^<web-capture>([\s\S]*)<\/web-capture>$/.exec(clip);
    check('Copy: the clipboard holds one <web-capture> block (' + (Buffer.byteLength(clip) / 1024).toFixed(1) + ' KB)', !!m, clip.slice(0, 120));
    let caps = [];
    try { caps = JSON.parse(m[1]); } catch (e) { check('the block is valid JSON', false, e.message); }
    check('the JSON is a list of 3 snipes in pick order', caps.map((c) => c.tag).join() === 'header,div,h1', caps.map((c) => c.tag).join());
    check('each snipe has the base fields, in order, plus styledHTML at the end',
      caps.length === 3 && caps.every((c) => Object.keys(c).join() === FIELDS.join()), caps[0] && Object.keys(caps[0]).join());
    check('the text typed in the input is nowhere in the paste', !clip.includes(SECRET));
    for (const c of caps) if (typeof c.styledHTML !== 'string') c.styledHTML = ''; // report, do not crash
    const [hd, card, h1] = caps;
    if (hd && card && h1) {
      for (const c of caps) console.log('        ' + c.tag + ': styledHTML ' + (c.styledHTML.length / 1024).toFixed(1) + ' KB, outerHTML ' + (c.outerHTML.length / 1024).toFixed(1) + ' KB, ' + c.cssRules.length + ' cssRules');
      check('header: outerHTML still has the closed menu', hd.outerHTML.includes('Hidden product one'));
      check('header: styledHTML leaves the closed menu out', !hd.styledHTML.includes('Hidden product one') && hd.styledHTML.includes('Pricing'));
      check('card: rect is the card on the page', card.rect.width === Math.round(cardRect.w) && card.rect.height === Math.round(cardRect.h), JSON.stringify([card.rect, cardRect]));
      check('card: styledHTML has no class, id, inline handler or page data- attribute',
        !/\s(class|id|onclick)=|\sdata-(?!uis-pseudo=)/.test(card.styledHTML), card.styledHTML.slice(0, 300));
      check('card: image and link URLs are absolute',
        card.styledHTML.includes('src="' + base + '/logo.svg"') && card.styledHTML.includes('href="' + base + '/buy?plan=pro"'));
      check('card: the ::after "/mo" is written out as a span', /<span data-uis-pseudo="after"[^>]*>\/mo<\/span>/.test(card.styledHTML));
      check('card: the input has no value attribute', !/<input[^>]*\svalue=/.test(card.styledHTML));
      const cardRule = card.cssRules.find((r) => r.selector === '.card');
      check('card: cssRules drops custom properties nothing uses, keeps the used one',
        !!cardRule && cardRule.css.includes('--radius') && !cardRule.css.includes('--unused-a') && !cardRule.css.includes('--unused-b'), cardRule && cardRule.css);

      // Rebuild each snipe from styledHTML alone, on a blank page with no CSS.
      const orig = { header: await runsIn(page, 'header.nav'), div: await runsIn(page, '#pro'), h1: await runsIn(page, 'h1') };
      const blank = await ctx.newPage();
      await blank.goto(base + '/blank');
      for (const c of caps) {
        if (!orig[c.tag] || !c.styledHTML) {
          check('rebuild ' + c.tag + ' from styledHTML alone', false, !orig[c.tag] ? 'not one of the three targets' : 'no styledHTML');
          continue;
        }
        await blank.evaluate((html) => {
          document.body.innerHTML = '';
          const w = document.createElement('div');
          w.id = 'replay';
          w.style.width = '1280px';
          w.innerHTML = html;
          document.body.appendChild(w);
          return document.fonts.ready.then(() => null);
        }, c.styledHTML);
        const a = orig[c.tag], b = await runsIn(blank, '#replay > *');
        const off = a.runs.filter((r, i) => { const q = b.runs[i]; return !q || q.t !== r.t || ['x', 'y', 'w', 'h'].some((k) => Math.abs(q[k] - r[k]) > 1); });
        check('rebuild ' + c.tag + ' from styledHTML alone: same size (' + Math.round(a.w) + 'x' + Math.round(a.h) + ')',
          Math.abs(a.w - b.w) <= 1 && Math.abs(a.h - b.h) <= 1, JSON.stringify({ page: [a.w, a.h], rebuilt: [b.w, b.h] }));
        check('rebuild ' + c.tag + ': all ' + a.runs.length + ' text runs in the same place (within 1 px)',
          a.runs.length > 0 && a.runs.length === b.runs.length && !off.length, JSON.stringify({ off, rebuilt: b.runs.length }));
        if (c.tag === 'div') await blank.screenshot({ path: path.join(OUT, 'card-rebuilt.png'), clip: { x: 0, y: 0, width: 420, height: Math.ceil(b.h) + 10 } });
      }
      await blank.close();
      await page.bringToFront();
      const cr = await rectOf(page, '#pro');
      await page.screenshot({ path: path.join(OUT, 'card-page.png'), clip: { x: 0, y: Math.max(0, cr.y - 10), width: 420, height: Math.ceil(cr.h) + 20 } });
    }

    // Esc gives the page back. A toolbar click starts sniping again in the same panel.
    await page.keyboard.press('Escape');
    st = await panel(page);
    check('Esc: sniping stops, the reticle is still, the button says Snipe more', !st.live && st.anim === 'none' && st.pick === 'Snipe more', JSON.stringify(st));
    p = await centerOf(page, 'h1');
    await page.mouse.click(p.x, p.y);
    check('Esc: page clicks work again', await page.evaluate(() => window.__pageClicks) === 1);
    await toolbarClick(page);
    st = await panel(page);
    check('toolbar click again: sniping restarts in the same panel, rows kept', st.hosts === 1 && st.live && st.pick === 'Stop sniping' && st.rows.length === 3, JSON.stringify(st));

    // Close removes the panel. The next toolbar click opens a fresh one.
    await page.click(HOST + ' .icon-btn[title="Close"]');
    await page.waitForSelector(HOST, { state: 'detached', timeout: 5000 });
    check('Close removes the panel', (await panel(page)) === null);
    await toolbarClick(page);
    await page.waitForSelector(HOST, { state: 'attached', timeout: 10000 });
    await page.waitForFunction((h) => document.querySelector(h).shadowRoot.querySelector('.wrap').dataset.mode === 'light', HOST, { timeout: 3000 }).catch(() => {});
    st = await panel(page);
    check('toolbar click after Close: a new empty panel, sniping', st.hosts === 1 && st.live && st.empty && st.rows.length === 0, JSON.stringify(st));
    check('the light / dark choice is remembered', st.mode === 'light', st.mode);
  } catch (e) {
    check('the test ran to the end', false, e && e.stack || e);
  } finally {
    await ctx.close();
    srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(failures ? '\n' + failures + ' check(s) FAILED' : '\nAll checks passed. Screenshots: ' + OUT);
  process.exit(failures ? 1 : 0);
})();
