# UISnipe

Snipe any part of a web page and copy its real HTML and CSS, ready to paste into Claude.

![UISnipe sniping a pricing card on a demo page](docs/images/sniping.png)

## What it is

UISnipe is a Chrome extension. Click its icon, then click a part of any web page: a nav bar, a pricing card, a heading. UISnipe copies that part as one `<web-capture>` block of JSON. Paste the block into Claude and ask it to rebuild that part.

A snipe holds the part's HTML and text, its size, the CSS rules that style it, its computed styles, and `styledHTML`: a clean copy where every element carries its own style inline. With `styledHTML`, an AI can rebuild the part without guessing.

UISnipe does nothing until you click its icon. It asks for no site access. It sends nothing anywhere: a snipe goes only to your clipboard, when you press Copy.

## Pictures

| The panel, dark | The panel, light |
|---|---|
| ![The UISnipe panel in dark mode with three snipes](docs/images/panel-dark.png) | ![The UISnipe panel in light mode with three snipes](docs/images/panel-light.png) |

The card snipe, rebuilt on a blank page from `styledHTML` alone, with no page CSS:

| On the page | Rebuilt from the snipe |
|---|---|
| ![The pricing card on the demo page](docs/images/card-on-page.png) | ![The same card rebuilt from styledHTML](docs/images/card-rebuilt.png) |

The promo code typed on the page (SPRING25) is not in the snipe, so the rebuilt card shows an empty field.

Every picture comes from the end-to-end test in `test/`, on the demo page `test/fixture.html`.

## Install

1. Download or clone this repo.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick this folder.
5. Optional: click the puzzle icon in the toolbar and pin UISnipe.

## Use

- Click the **toolbar icon** (the scope). The panel opens at the bottom right and sniping starts. The reticle in the panel pulses while you snipe.
- Point at the page. A violet box shows what a click will snipe. Its label shows the tag and the id or first class.
- Press **↑** to select the bigger box around it. Press **↓** to go back toward the part under the mouse. Use **↑** when the parts inside a box cover all of it, as in most nav bars and cards. A click alone cannot reach that box.
- **Click** to snipe. Each snipe shows as a row: tag, label, size. Remove a row with its **✕**.
- Press **Esc** or **Stop sniping** to use the page again. Click the toolbar icon or **Snipe more** to go on.
- **Copy** puts all your snipes on the clipboard as one `<web-capture>` block. Paste it into Claude.
- **◐** switches dark and light, and remembers it. **✕** at the top closes the panel and clears the snipes.

## What each snipe contains

| Field | What it is |
|---|---|
| `selector`, `tag`, `label` | an approximate selector, the tag name, a short label |
| `outerHTML`, `innerText` | the element's markup and text, as they are on the page |
| `computedStyles` | 44 layout, type and colour properties of the sniped element; default values are left out |
| `cssRules` | the stylesheet rules that match the sniped element, with their `@media` or `@supports` condition |
| `rect` | position and size when you sniped it |
| `url`, `title`, `timestamp` | page context |
| `styledHTML` | the element and everything inside it, each part with its own computed style inline |

### styledHTML

`computedStyles` and `cssRules` describe the sniped element only. In a card or a nav bar, most of the look is on the parts inside it. A rebuild from those two fields has to guess the rest.

`styledHTML` is a clean copy of the element. Every part carries its own computed style in a `style` attribute. An inherited value is written only where it changes. Other values are written only where they are not the browser default for that tag.

- It shows what is on screen now. Closed menus, hidden popups and `display: none` parts are left out. `outerHTML` still has them.
- `::before` and `::after` become `<span data-uis-pseudo="before">` and `<span data-uis-pseudo="after">`.
- Link and image addresses are full URLs.
- It has no classes, no `data-*` attributes from the page, no inline event handlers and no `<script>` or `<style>` tags. Outside SVG, it keeps only a short list of attributes, such as `href`, `src`, `alt` and `aria-label`.
- It never has text that someone typed into a form field.
- It stops at 1,500 elements or 250,000 characters, and says so in a comment.
- It holds one state at one window width. If the mouse was over a button, it holds the hover look. It has no media queries; `cssRules` has those.

### Smaller cssRules

Custom properties (`--name: value`) that nothing in the snipe uses are dropped from `cssRules`. A rule that held only unused custom properties is dropped. All other rules and declarations stay as they were.

## For AI agents

Read [AGENTS.md](AGENTS.md). It explains the layout, how to load, run and test the extension, and the rules for a change.

## Files

- `manifest.json`: Manifest V3. It does nothing until you click its icon (`activeTab` + `scripting`), and it asks for no site access. `storage` keeps the dark / light choice.
- `background.js`: a toolbar click injects the content script, or turns sniping on and off when it is already there.
- `content.js`: the whole tool. The panel and the highlight box sit in a shadow root, so page CSS cannot change them.
- `fonts/`: Outfit and Doto (Latin subsets), served through `web_accessible_resources`. Pages with a strict Content Security Policy can block them. The panel then uses system fonts.
- `icon16.png`, `icon32.png`, `icon48.png`, `icon128.png`: the toolbar icon, a scope reticle on a dot grid.
- `test/`: the end-to-end test and its demo page.
- `docs/images/`: the pictures on this page, from the test.
- `AGENTS.md`: the guide for AI agents.

## Gotchas

- It does not run on `chrome://` pages or the Chrome Web Store. Chrome blocks scripts there.
- Rules in cross-origin stylesheets cannot be read, so `cssRules` skips them. `computedStyles` and `styledHTML` still have the real values, because they read the computed style.
- While you snipe, the picker takes your clicks. Press Esc to use the page.
- While you snipe, ↑ and ↓ move the box. They do not scroll the page. Scroll with the mouse or trackpad.
- `styledHTML` names the fonts but does not carry the font files. A page that loads its fonts from a script (the FontFace API) has no `@font-face` rule to copy, so a rebuild can show another font.
- `cssRules` can list a rule from inside an `@scope` block that does not apply to the element.

## Test

The test loads the extension in real Chromium. It starts the picker the way a toolbar click does. It snipes 3 parts of `test/fixture.html` with the mouse and the arrow keys, presses Copy, reads the clipboard and checks the JSON. Then it rebuilds each snipe from `styledHTML` alone and checks that the text is in the same place. Screenshots go to `test/out/`.

```bash
cd test
npm install
npx playwright install chromium
npm test
```

Or with a Playwright you already have:

```bash
PLAYWRIGHT_PATH=/path/to/playwright-core node test/e2e.cjs
```

A script cannot click the toolbar icon, and `activeTab` gives access to a page only after that click. So the test loads a temporary copy of the extension with host permissions added, and deletes it at the end. The extension in this folder has no host permissions.

## License

The code is licensed under CC BY 4.0 (`LICENSE`). The fonts in `fonts/` are licensed under the SIL Open Font License 1.1 (`fonts/OFL.txt`).
