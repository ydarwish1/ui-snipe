# AGENTS.md: guide for AI agents

Read this before you change anything in this repo.

## What this repo is

UISnipe is a Chrome extension (Manifest V3, plain JavaScript, no build step). A person clicks its toolbar icon, clicks parts of a web page, and presses Copy. The clipboard then holds one `<web-capture>[...]</web-capture>` block: a JSON list with one object per snipe. The person pastes that block into an AI chat to rebuild the part. `README.md` is the guide for people.

## Layout

| Path | What it is |
|---|---|
| `manifest.json` | MV3 manifest. Permissions: `activeTab`, `scripting`, `storage`. No host permissions. |
| `background.js` | Service worker. A toolbar click runs `content.js` in the active tab. |
| `content.js` | The whole tool, in one function that runs itself. If `window.__uiSnipe` is set, it toggles sniping and returns. |
| `fonts/` | Outfit and Doto, Latin subsets (`.woff2`), with their license `fonts/OFL.txt`. |
| `icon16.png` to `icon128.png` | Toolbar icons (16, 32, 48, 128 px). |
| `test/e2e.cjs` | End-to-end test in real Chromium (Playwright). |
| `test/fixture.html` | The neutral demo page the test snipes ("ACME", "Simple pricing"). |
| `test/package.json` | Test dependency: `playwright` 1.58.2. |
| `test/out/` | Screenshots the test writes. Git ignores this folder. |
| `docs/images/` | The pictures in `README.md`, copied from `test/out/`. |
| `LICENSE` | CC BY 4.0, the license of the code. |

### Inside content.js

The sections, in order. All but the first start with a `// --- Name ---` comment.

1. Font setup and state: `@font-face` rules for the bundled fonts go on the page, because a shadow root cannot own them. Then the list of snipes and the picker state.
2. Shadow host: the `#__uiSnipeHost` element with `all:initial`, and an open shadow root. The panel and the highlight box live in it, so page CSS cannot touch them.
3. Highlight box and Panel: the violet box with its label, and the panel UI. The dark / light choice is kept in `chrome.storage.local` under the key `uisnipe-theme`: read when the panel opens, written by the ◐ button.
4. CSS rule extraction: `walkRules()`, `getRules()` and `pruneVars()`. They collect the stylesheet rules that match the element (inside `@media`, `@supports`, `@import` and nested rules too), and drop custom properties that nothing in the snipe uses.
5. Computed styles: `PROPS` (44 properties), `DEFAULTS` and `getComputed()`.
6. Styled HTML: `styledHTML(top)` and its helpers. Limits: `MAX_ELEMENTS` (1,500) and `MAX_CHARS` (250,000).
7. Capture: `selApprox()`, `mkLabel()`, `uid()` and `capture()`, which builds one snipe object.
8. Render: `render()` draws the rows and fills the copy box.
9. Picker mode: `show()`, `onMove()`, `onClick()`, `onKey()` (↑, ↓, Esc), `start()`, `stop()`, `destroy()`.
10. Wire up: button handlers and Copy, which uses `navigator.clipboard.writeText` with a fallback.

## The output contract

Each snipe object has these keys, in this order:

`id`, `selector`, `label`, `tag`, `url`, `title`, `timestamp`, `innerText`, `outerHTML`, `rect`, `computedStyles`, `cssRules`, `styledHTML`

The test checks the order (`FIELDS` in `test/e2e.cjs`). If you add, remove or rename a key, change `FIELDS`, the field table in `README.md` and this list in the same change.

## Install and run

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the repo root.
3. After you edit a file, click the reload arrow on the UISnipe card in `chrome://extensions`, then reload the page you test on.

A script cannot click the toolbar icon. To start UISnipe from code, do what the test does: from the extension's service worker, call `chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] })`. A temporary copy of the extension with `host_permissions: ["<all_urls>"]` is needed for that. Never add host permissions to the real `manifest.json`.

## Test

Quick syntax check (no browser):

```bash
node --check content.js && node --check background.js && node --check test/e2e.cjs
```

Full test (6 seconds on a Mac, 2026-12-03):

```bash
cd test
npm install
npx playwright install chromium
npm test
```

Or with a Playwright that is already installed (its Chromium must match its version):

```bash
PLAYWRIGHT_PATH=/path/to/playwright-core node test/e2e.cjs
```

- Exit code 0 means every check passed. The last line says "All checks passed".
- Set `HEADED=1` to watch the browser.
- The test serves `test/fixture.html` on 127.0.0.1, snipes the header (with ↑), the card and the heading, presses Copy, reads the clipboard, checks the JSON, and rebuilds each snipe from `styledHTML` on a blank page. Then it checks Esc, a second toolbar click, Close, and the saved theme.

## Rules

1. Run the full test before every commit. Do not commit if a check fails.
2. Keep the permissions as they are: `activeTab`, `scripting`, `storage`, and no host permissions. The extension must do nothing until its icon is clicked.
3. Nothing leaves the page except the Copy to the clipboard. Do not add network calls (`fetch`, `XMLHttpRequest`, beacons, sockets) or analytics.
4. Never put text that someone typed into a form field into a snipe. Read attributes, not the `.value` of inputs. The test checks this with the promo code `SPRING25`.
5. Keep all UI inside the shadow root. Do not add global CSS to the page, except the `@font-face` rules.
6. Keep the output contract above. Update the test and `README.md` with any change to it.
7. Pictures in `README.md` come from the test on `test/fixture.html` or another neutral demo page. Do not show another company's site, brand or logo. To update them, run the test and copy the files from `test/out/` to `docs/images/`.
8. Keep `LICENSE` and `fonts/OFL.txt`.
9. Small changes in the style of the code around them. No build step, no framework, no new dependencies in the extension.
10. Commits name the person who owns the change. Do not add AI co-author lines.
