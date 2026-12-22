# Running the POS builder locally

The visual builder is behind a feature flag and is **off by default**. The legacy
customizer stays the default until Phase 8.

## Enable the flag

1. Add this line to `frontend/.env.local` (create the file if it does not exist):

   ```
   VITE_POS_BUILDER_V1=true
   ```

2. Restart the Vite dev server — `npm run dev` from `frontend/`. A restart is
   required: the flag is read once at module load, so a hot reload will not pick
   it up.

3. Open the generator page (`/pos/generator`) and go to the customization step
   (step 2.5). The builder shell replaces the legacy customizer at both call
   sites.

Only `true`, `1`, `yes` and `on` enable it; anything else (including a typo such
as `ture`) leaves the legacy customizer in place. Set it to `false` or delete the
line to go back.

No backend change is needed to view the shell. The builder starts from a blank
single-page document and its Save button currently calls the same handler the
legacy customizer used, because `layoutDocument` is not persisted yet — see
`BACKEND_DEPENDENCIES.md`.

## Widget gallery (dev only)

`gallery.html` renders all sixteen widgets side by side, in both palettes and at
their minimum, default and maximum sizes. It exists so widget work can be reviewed
without walking through a layout, and it is **not part of the production build** —
Vite's default build only takes `index.html`. `widgets/galleryExcluded.test.ts`
fails if that ever changes.

```
npm run dev:gallery     # opens http://localhost:5173/gallery.html
```

It runs against its own blank document, so it needs no flag and no saved layout.
Two caveats worth knowing before reading anything into what it shows:

- **Container queries need real width.** Each cell gets a real width in the grid, so
  the min/default/max columns are honest. The *root* has no width constraint, so a
  widget at `minSize` still has the full page width available to its internal
  layout; the degradation is driven by the frame, not by the window.
- **Mock data, not licence data.** Module gating is forced on for every widget, so a
  gated widget such as `order-queue` renders as enabled. The canvas is where gating
  is shown honestly.

## Verifying the work

```
npm run verify:builder        # typecheck:builder, lint:builder, vitest,
                              # then the PB_BUILD_CHECK=1 widget-gallery build
```

That covers all four gates in order and stops at the first failure. If you need
them individually:

```
npm run typecheck:builder      # tsc against tsconfig.pos-builder.json
npm run lint:builder           # eslint, --max-warnings 0
npx vitest run src/features/pos-builder
```

Real-browser specs (Playwright, from `frontend/`; screenshots go to the untracked
`frontend/e2e-artifacts/`, resolved from each spec file's own location):

```
npm run test:e2e:builder                                  # every builder e2e
npm run test:e2e:drag                                     # e2e/builder-drag.spec.ts
npx playwright test e2e-builder/dark.e2e.spec.ts          # dark contrast, 5 designs
npx playwright test e2e-builder/uxWalkthrough.e2e.spec.ts # first-time owner walk
```

The builder suite must stay at zero failures on its own; the repository-wide
`npm run typecheck` and `npm run lint` have pre-existing failures outside
`src/features/pos-builder` and are tracked separately.

## The editor at a glance

The layout is canvas-first: the live POS preview fills most of the window and the
panels get out of its way.

- **Top bar (44px).** Left: back, the project name (the business name, edited in
  place — Enter or blur commits, Escape reverts) and the save status ("Saved" /
  "Unsaved changes"). Centre: undo, redo and zoom (- / % / + / Fit). Right: the
  command palette (search icon, `Ctrl/Cmd+K`), **Try it** (toggles Preview; reads
  "Back to editing" while previewing), **Publish** (the save action) and "…" for
  History, Export and Import.
- **Left rail (56px).** **Look** (themes, brand, colours, style, and the page's
  settings under *Advanced*), **Elements** (the widget library), **Pages** (page
  list with the active page's layers underneath) and **Templates**. The panel
  beside it is 288px and opens on Look. Clicking the active item collapses it;
  `\` hides both side panels (focus mode) and brings them back.
- **Inspector (280px).** Hidden until something is selected; it slides in on a
  selection and leaves on deselect, in preview and in focus mode. From 1440px it
  sits beside the canvas; between 1280 and 1440px it floats over the canvas
  (absolute, soft shadow), so opening it never shrinks the canvas or re-runs Fit.
- **Below 1280px** both side panels become overlay drawers
  (`builder-left-drawer` / `builder-right-drawer`): opening one never shrinks the
  canvas. With the panels collapsed (`\`) the device frame keeps at least 55% of the
  window at 1100 and 1280px (`e2e/builder-drag.spec.ts`).
- **Floating pill** at the bottom of the canvas: device (compact / standard /
  wide) and the drag & drop switch (`D`).
- **Floating selection toolbar** over the selected widget (below it when there is
  no room): type label, duplicate, lock, hide in the editor, delete and "…" (bring
  to front / send to back). Hidden while a pointer gesture is in progress and in
  preview. It dispatches exactly what the shortcuts and the Layers panel dispatch.
- **Command palette** (`Ctrl/Cmd+K`): undo, redo, Try / Back, devices, zoom to
  fit, toggle panels, publish, add any available element, go to a page, apply a
  theme.
- **Welcome card** on a project with no saved layout: choose a theme, add a logo,
  Try it. Dismissal is remembered per project in localStorage
  (`pb:welcome-dismissed:<projectKey>`).
- **Zoom** runs from 25% to 150%. Fit picks the zoom that shows the whole terminal
  with a 24px margin (and room for the pill below), even when that is under 50%.

### Look panel

- **Themes**: twelve looks as miniature POS cards. Hover or focus previews the
  theme on the canvas (UI-only `ui/setPreviewTokens`: not undoable, never dirty,
  cleared on leave, blur and Escape). Click or Enter applies it as ONE undo entry;
  the applied card shows a check. Arrow keys move between cards.
- **Brand**: name, app title, logo, and **Use my logo colour**, which samples the
  logo on a canvas, takes its dominant non-white / non-grey colour
  (`utils/logoColor.ts`, pure and unit-tested) and sets it as the primary colour
  in one undo entry — or says kindly that the logo has no clear colour. Contact,
  currency and tax are folded underneath.
- **Colours**: primary / secondary / accent swatches. A swatch opens a popover
  with a hex field and twelve suggestions; changes preview live and are applied
  as ONE undo entry when it closes. Escape closes without applying. Every colour
  role (and the contrast checks) remains under "All colours".
- **Style**: corners (Square / Rounded / Very rounded → the radius token), density
  (Compact / Comfortable → `shell.compactMode`) and Light / Dark. Light / Dark is
  NOT a token: dark stays a canvas-only preview, as below. Font, breadcrumbs,
  effects and reset sit under "More settings".
- **Sidebar colour** ("Couleur de la barre", beside Navigation): Brand / Light, one
  `shell/set` (one undo entry) per change. Brand is stored as no tone
  (`contract/shell.ts` `nextShell`), so Light then Brand gives back the design's own
  shell and the design card stays "applied". Navigation keeps the tone and the tone
  keeps the navigation (before, Navigation wrote `{ sidebar }` only and silently dropped
  Analytique's light tone, and `shell/set` ignored a tone-only change).
- **Advanced**: the page settings (name, space between blocks, background, module
  requirement), with the allowed-pages checklist and the screen sizes folded under
  "Technical settings".

### Editor language (not the POS language)

Two different languages, labelled so they cannot be confused:

- **Editor language** (top bar "…" → *Langue de l'éditeur*, or `Ctrl+K` → "Éditeur en
  English"): the language of this editor's own interface, French or English. It switches
  instantly (`i18n/editorLanguage.ts` → `i18next.changeLanguage`; every
  `useTranslation('posBuilder')` re-renders) and is remembered per browser in
  localStorage (`pb:editor-language`, read in a try/catch, applied when the editor
  opens). It is never saved in the document, never undoable and never marks it dirty.
  The editor shares the portal's i18next instance, so the portal around it follows.
- **Language of the generated POS** (Look → Brand): `tokens.locale.language`, saved in the
  document, read by the delivered POS (fr / en / es / de). Changing it never changes the
  editor, and changing the editor never changes it.

Why it "did nothing" before: the editor had no control of its own (the portal's
switcher lives in the dashboard header, which the full-screen editor covers), and a few
strings bypassed the translations: the stock table's Elements tile showed raw keys
(`palette.stockTable.*` did not exist), the inspector's shadow levels showed their raw
values, and the template page names stayed French in English. A storage failure in the
portal's language detector also aborted the switch; it is now best-effort.
`components/shell/editorLanguage.test.tsx` flips the language both ways and fails on any
raw key, or any string left identical in both languages outside a short allow-list of
words that are genuinely the same (Accent, Navigation, Stock, codes and proper nouns).

Page names are document content (they ship to the POS). In an English editor a page that
still has its template's French default name is DISPLAYED in English
(`panels/pageDisplayName.ts`); a renamed page shows its own name.

**Arabic (right-to-left) would still need:** an `ar.json` bundle and `ar` in
`EDITOR_LANGUAGES`; `dir="rtl"` on the editor root (`EDITOR_ROOT_CLASS`) and on its Radix
portals (menus, dialogs, popovers render outside the root); an audit of the remaining
physical CSS (`left`/`right`, `ml-`/`mr-`, `pl-`/`pr-`, `text-left`, translate-x
animations and the drawers' slide direction) — new code uses logical properties
(`ms-`/`me-`, `inset-inline`, `text-start`); mirrored icons (arrows, chevrons, undo/redo);
the canvas is a picture of the POS and follows the POS's own direction, so the device frame
must keep `dir="ltr"` unless the generated POS itself is set to Arabic; and number, date
and currency formatting (`Intl`) by locale.

### Every template has a Users page

Every sector template and the default document (the hydration fallback seeds the default
template) end with a **Users** page after Settings, as every design does: one
`users-table` filling the grid area (12x22 desktop, 8x22 tablet, 4x22 mobile), gated by
the user-management permission, no module. In Preview the sidebar's Users entry is a real
link in every template x design (`templates/usersEverywhere.test.tsx`).

### UX review

`EDITOR_UX_REVIEW.md` (this folder) is a first-time shop owner's walk through the editor
at 1366x768, one screenshot per step (`e2e-builder/uxWalkthrough.e2e.spec.ts`), with the
frictions found, the small fixes made (pressed-button hover, publish banner wording,
two-line descriptions, "Rechercher un élément", "Comme le thème", the drag switch
tooltip) and the larger ones left as proposals.

## Editing directly on the canvas

The editor is the RGL canvas, and the preview is a plain CSS grid — deliberately two
renderers, so the preview cannot grow a drag handle or a dispatch.

| To do this | Do this |
| --- | --- |
| Move or resize a widget | Drag its handle, or drag a resize corner (`se`, `e`, `s`) |
| Select several | Click, then `Shift`-click. `Shift`-click an already-selected box to drop it |
| Select a widget behind another | Open **Pages** — the layers under the page list show the stack front-most first |
| Nudge | Arrow keys; hold `Shift` for the larger step |
| Delete the selection | `Delete` or `Backspace`, confirmed when several widgets go at once |
| Duplicate | `Ctrl+D` (`Cmd+D` on macOS). Refused on a singleton |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z`, the top bar buttons, or the command palette |
| Align two or more | The toolbar over the canvas: left / centre / right, top / centre / bottom |
| Add a widget | Click its tile in **Elements**, drag it onto the canvas, or `Ctrl+K` → "Add: …" |
| Add a widget from the keyboard | `Tab` to an entry, then `Enter` or `Space` |
| Drop a widget | A red ghost and a reason appear while you hold it over a cell it cannot use |
| Rename, lock, hide, reorder or delete from the list | The layers under **Pages** |
| Duplicate, lock, hide or delete the selection with the mouse | The floating toolbar over the selection |
| See what the client sees | **Try it** in the top bar (Escape comes back) |
| Hide or show both side panels | `\` |
| Open the command palette | `Ctrl+K` / `Cmd+K` |

**What is refused, and why you are told.** Overlaps, out-of-bounds moves, sizes
outside a widget's own minimum and maximum, deleting a required widget, and
duplicating a singleton are all refused by the reducer. The refusal is announced in
the toast and, for a drag, as a red ghost. The same refusal twice in a row is not
repeated — you already have it on screen.

**A refused drag puts the widget back.** RGL proposes a position, the reducer decides.
When it says no, the canvas re-renders from the store, so what you see is always the
layout that will be saved.

**Zoom is not the device.** The device presets (compact / standard / wide) choose the
terminal being laid out; the zoom buttons only scale the same layout on screen and are
not undoable. The save status next to the project name reads "Unsaved changes" when the
document changed — zoom alone never sets it.

## Designs, themes and widget variants (three layers)

1. **Design** (`designs/`): the shell (sidebar style), how each widget is drawn
   (variants) and the page layouts, plus a starting look. Validated data
   (`designTypes.ts`) plus a `pages()` builder reusing `templates/posPages.ts`.
   Shipped: **Classique** (exactly today's POS) and **Tuiles** (touch-first: labelled
   sidebar, coloured product tiles, chip categories, side ticket with a 56px charge
   button, action tiles, bold KPIs).
2. **Theme** (Apparence → Thèmes): colours and font only, on top of any design; it
   never changes shell, variants or layouts.
3. **Individual edits** afterwards: everything stays editable.

- The gallery is at the top of **Modèles**. Hover / focus previews the whole design
  over the canvas from an isolated provider (UI-only: not undoable, never dirty,
  cleared on leave, blur and Escape). Click → confirmation → ONE undo entry
  (`document/replace`) replacing the design's pages, the shell and the visual
  tokens, keeping the business name, logo, currency, modules and any other page.
  The applied design shows a check until its structure diverges ("Personnalisé").
- **Shell**: optional `document.shell = { sidebar: 'rail' | 'labeled' | 'top' }`
  (`contract/shell.ts`); absent = `rail`, so old documents are unchanged (no schema
  bump). `gridAreaSize(w, h, sidebar)` follows it: `labeled` is 184px wide, `top`
  gives the width back and takes a 44px bar under the header. The frame's outer
  size, and so Fit, never change.
- **Widget variants**: `widgets/variants/catalog.ts` lists them; an instance picks
  one with its `variant` prop (inspector: "Apparence du bloc"). Missing or unknown =
  `classic`, rendered exactly as before. `key-value-card`'s older `variant` prop is
  its own content layout and is not a drawing variant.

## Where a dragged widget lands (one convention)

**The widget's top-left goes to the grid cell whose top-left is NEAREST to the pointer
minus the grab offset, in logical (unzoomed) pixels.** A widget dragged from Elements is
held by its centre, so its grab offset is half its own size; a widget moved on the canvas
is held wherever it was grabbed. The same rule drives the landing outline, the committed
cell and the e2e assertions, at every zoom:

- `components/canvas/gridGeometry.ts` `dropCandidateFor` computes the cell for a
  library drop (divide out the zoom FIRST, then subtract the half widget) and
  `dropDragOffset` is returned from RGL's drop `onDragOver` so the library's own
  dropping item follows the same rule. `onDrop` commits `dropCandidateFor`'s answer for
  the drop pointer, and during a library drag RGL's own placeholder is hidden: the
  landing outline (`canvas-landing-preview`) is the cell that will be committed.
- A move of an existing widget keeps react-grid-layout's own rounding
  (`landingPreview.ts` `snapToCell` mirrors `calcXY`, `Math.round` on both), with the
  offset-corrected drag start from `scaledDragPosition.ts`.
- Nothing may move the canvas under a held pointer: the inspector keeps its state while a
  press on a canvas box is held and follows the selection on release
  (`useCanvasGesture`).

What was wrong before (measured in a real browser with real mouse events, see the
before/after table in the commit): react-grid-layout@2.2.4 subtracts the LOGICAL half
width from the VISUAL pointer offset before dividing by the zoom, so below 100% every
library drop landed `halfWidth × (1/zoom − 1)` to the left of the centred spot (a 3-column
widget: one column at 66%, up to 160px at 50%); its first-dragover placement ran `calcXY`
on unscaled pixels; a `dragover` arriving before React re-rendered created the dropping
item under the library's fallback id, so the drop was silently lost; and at 1440px and
wider, grabbing an unselected widget slid the docked inspector in mid-drag, re-centring
the canvas under the cursor.

### Touch

A finger moves and resizes a widget exactly as the mouse does: the box (or the resized
edge) stays within 2px of the finger, the landing outline is shown and the committed cell
follows the convention above, at 100, 66 and 50% (`e2e/builder-drag.spec.ts` › touch,
real touch events through CDP `Input.dispatchTouchEvent`). react-grid-layout@2.2.4 reads
`e.clientX` / `e.clientY` at drag start and a `TouchEvent` has none, so a touch drag used
to start from `NaN`; `components/canvas/touchClientPoint.ts` adds them in a capture-phase
listener on the canvas plane, before react-draggable sees the event. The drag and resize
handles carry `touch-action: none` so the browser never takes the finger for panning.

## Checking scale

`components/canvas/canvasScale.test.tsx` builds a 40-widget page — denser than any
template — and asserts what only misbehaves at size:

- every box fits its breakpoint, so no guardrail is masking a layout problem;
- a selection re-renders a bounded number of times, not all 40 boxes;
- a commit does not set `dirty`, and a commit that changes no geometry is not pushed
  onto the undo stack at all;
- the preview stays free of drag handles, resize handles and selection outlines.

Render counts are asserted rather than milliseconds: jsdom's costs are an order of
magnitude from Chromium's and vary by machine, whereas the number of renders for a
given dispatch is deterministic. Frame rate, scroll smoothness and paint cost need a
real browser — see below.

## Dev diagnostics: `window.__pbDiag()`

With `npm run dev` the builder exposes a function on `window` (development only — it
is compiled out of a production build). It answers "is what I see the geometry I
asked for?" without reading the canvas by eye.

```
__pbDiag()                       # viewport, element rects, and widgetRects
copy(JSON.stringify(__pbDiag().widgetRects, null, 2))
```

`widgetRects` walks every `canvas-box-*` on the page and reports, per widget:

- `id` / `type` / `placement` (`{x,y,w,h}`);
- `expected` — the box the shared geometry predicts, at zoom 1, from `gridGeometry`
  and the frame's grid area (`frameSize.gridAreaSize`);
- `item` — the measured box of the grid cell the widget sits in;
- `root` — the measured box of the widget's own root element;
- `fills` — `true` when `root` matches `item` within 1px on both axes.

A `root` narrower than its `item` (with `fills: false`) means a widget is rendering at
its content width instead of filling its cell. Both canvases render widgets through
the same frame, so this is the check that catches a fill regression in either.

## Inspector (Phases 6a + 6b)

> Since the redesign the inspector is three tabs — **Design** (the Content form and
> the Style override together; Style only with several widgets selected),
> **Position** and **Visibility** — and only exists while something is selected.
> Page settings moved to **Look → Advanced**. The behaviour notes below still apply
> to each form.

The forms below were five tabs: **Content**, **Layout**, **Style**,
**Visibility** and **Page**. The Content form is generated from each widget's
schema in `widgets/registry.ts` — adding a prop there adds a row here.

- Text and textarea fields commit on blur or Enter; each blur is one undo entry.
- Number fields pair a slider with a number input. A drag is one undo entry (all the
  intermediate values share a gesture id); typing a number and blurring is another.
  The slider flushes on pointer-up so the canvas does not keep a stale number.
- Toggles, selects, colour roles, icon buttons and list rows commit at once.
- Invalid input never reaches the store. The reason appears under the field and is
  announced (`role="alert"`); the draft stays so nothing is lost.
- Layout x/y/w/h target the active breakpoint and are clamped to the grid. If the
  reducer CORRECTS a value (a box pushed down by an overlap) the field snaps to the
  stored number and the status announces "Adjusted to N". If it REFUSES, the status
  explains why. Either way the canvas and the field cannot disagree.
- Layout numbers use the INTERSECTION of the widget schema's limits and the limits
  stamped on the placement; a placement pinning `maxW` narrows the field.
- Lock toggles the switch; a required widget stays locked.
- **Style targets one OR MANY widgets** (6b). Every field inherits the theme by
  default. A colour is a theme ROLE or a STRICT hex (`#rgb/#rgba/#rrggbb/#rrggbbaa`);
  anything else — `url(...)`, `var(--x)`, a bare name, braces or spaces — is refused
  and the document stays untouched. With several widgets selected, a field the
  selection disagrees on reads "mixed" and is only written when you pick a value.
  Changing anything commits the WHOLE selection in one undoable gesture, so
  "make four KPI tiles bold" is one `Ctrl+Z`.
- **Visibility is the declarative rule list that ships to the POS** (6b). One rule
  per kind: role(s), order type(s), a module, or a time window (`[from, to)` on
  minutes, and `from` > `to` crosses midnight). All kinds present must pass; within
  a kind any one value passes. Editing commits the whole array in one step.
- Page settings: name (commit on blur/Enter, 1-80 chars, empty refused), grid gap
  (0-48, integer, stored on the page), background (colour + hex, a PER-PAGE
  override — absent falls back to the theme token, with a Reset button),
  module requirement (one canonical POS page/module from the 23 ids, or none),
  allowed pages (checkboxes; empty = all), and the three breakpoints read-only.
- Tab navigation: the strip is one tablist; arrow keys, Home and End move through
  the ENABLED tabs. Content/Layout/Style/Visibility are `aria-disabled` while
  nothing is selected (Style becomes enabled again with a multi-select), and the
  panel falls back to Page settings so it never renders empty.

## Preview-as (Phase 6b)

The Preview toggle is what the generated POS will render, so it can also be pinned
to a ROLE, an ORDER TYPE and a TIME of day. Pinning is preview-only UI state: it is
not undoable and it never marks the document dirty or persists.

- A widget whose visibility rules fail is ABSENT from the preview — not dimmed —
  exactly as the floor would see it. In EDIT mode the same widget is dimmed and
  badged "Hidden", because the operator who wrote the rule still needs to drag it.
- Role and order-type rules fail while unpinned (conservative: "unknown" must not
  expose a manager-only widget). A time rule falls back to the local clock when the
  time is unpinned.

## Brand & Theme panels (Phase 6c)

The **Brand** and **Theme** forms (now embedded in the **Look** panel) edit the
identity and the look, both as real `tokens.*` so the canvas
updates live and every committed change is a normal undo step.

Brand panel:

- **Business name / App title** commit on blur or Enter (1–80 chars, empty or
  81+ is refused and the field reverts with a translated reason). Values land in
  `tokens.business.name` / `tokens.business.appTitle`, which the header-bar and
  logo-image widgets paint immediately.
- **Logo upload** is a hostile-input pipe (`utils/brandUpload.ts`): the declared
  MIME must be in the allowlist (`png | jpeg | webp | svg+xml`) AND match magic
  bytes (a renamed HTML file is refused), the file is capped at 600 KB, and the
  stored value is ALWAYS an image `data:` URI rendered via `<img>` — never inline
  markup. Errors surface as translated codes; a bad upload never touches the
  document. "Remove" clears back to the blank default.
- **Currency and language** offer EXACTLY the five (`TND EUR USD GBP CHF`) and
  four (`fr en es de`) values the generated POS actually reads
  (`pos-template/src/pages/Settings.jsx`). Anything else would be saved but
  never read, so it is not offered.

Theme panel — two views of the palette:

- The **form edits** `useDesignTokens()` (the real document); the **canvas shows**
  `useEffectiveTokens()`. A hovered preset therefore previews on the canvas while
  the form still reads the real values.
- **Light/Dark** is a canvas-preview-only switch (`ui/setPreviewMode`): it never
  marks the document dirty, is not undoable and is not persisted. **Dark mode is a
  derived preview, not an authored palette**: there is no `tokens.mode` field —
  `withDarkPalette()` (`widgets/tokens.ts`) copies the current tokens and overlays
  the fixed `DARK_PRESET_OVERRIDES` constants for the canvas frame only. The
  document's stored palette is always the light one the user edits.
- **Dark is measured in a real browser** (`e2e-builder/dark.e2e.spec.ts`): every
  design, Dashboard / Sales / Stock in the editor and Sales in Preview (empty ticket,
  then a sale), at 1920x1080 and 1366x768, WCAG ratios computed from the painted
  colours (text 4.5:1; large text, chart lines and rail icons 3:1). The dark palette:
  status colours `DARK_STATUS_COLORS` (success `#4ADE80`, danger `#FCA5A5`, info
  `#60A5FA`, warning `#FBBF24`), primary `#4F46E5` (white on it 6.3:1), and three
  variables for colours used as TEXT: `--pb-primary-text`, `--pb-secondary-text`
  (prices, KPI values, chart lines, quick-action labels) and `--pb-on-danger` (the
  keypad C). `widgets/darkContrast.test.ts` pins the pairs. Exemptions, listed by
  selector in the spec: inactive (disabled) controls only, per WCAG 1.4.3 —
  `product-card-*` when not sellable, `order-send` / `order-split` / `order-pay` and
  `minimal-pay` with an empty ticket — and `pos-header-avatar` (white on the client's
  own primary, already reported by the contrast checks).
- The **8 colour roles** (`primary secondary accent background text muted
  cardBackground cardBorder`) mirror exactly the roles the POS reads. Roles the
  spec mentions but the POS does not read (`surface`, `mutedText`, `border`,
  `success`, `warning`, `danger`) do not exist and must not be invented.
  Colour edits are strict hex (`#rgb/#rrggbb`), a swatch drag is ONE undo entry
  (300ms debounce + pointer-up flush), invalid hex reverts to the committed value,
  and each role has a reset-to-default.
- **Contrast warnings are non-blocking**: four pairs (text-on-background,
  muted-on-background, white-on-primary, text-on-surface) are measured over the
  palette the canvas actually paints (dark-adjusted when Dark is previewed) and
  reported with the computed ratio. A failing pair is flagged but never refused —
  a client may legitimately accept low contrast for decorative surfaces. The six
  built-in preset palettes ARE AA-passed (pinned in `templates/themePresets.test.ts`).
- **Sector looks**: six palettes preview on hover/focus (`ui/setPreviewTokens`,
  cleared on leave/blur/Escape); APPLYING one writes every affected group with a
  single shared gesture id — the whole look is ONE `Ctrl+Z` step. Reset-to-default
  behaves the same. Both actions go through the shared confirm dialog and pull the
  canvas preview back to the real document.

## Persistence (Phase 7)

Everything here runs in the **browser** and only mirrors what the portal already
owns; no backend change is involved (see `BACKEND_DEPENDENCIES.md`).

### What is stored where

- Draft: `pb:draft:<schemaVersion>:<projectKey>` — replaced on every autosave,
  **deleted on publish** (a surviving draft is therefore newer than the stored
  configuration, which is what makes the Restore/Discard prompt honest).
- Published history: `pb:history:<schemaVersion>:<projectKey>` — one newest-first
  list per project.
- Keys are namespaced by **schema version then project key**. A v2 draft can never
  be read as a v1 draft, and project keys come from the page props (`license` /
  client id), never invented by the builder.
- Byte accounting uses `Blob().size` (UTF-8), so a base64 logo's draft is not
  over-counted as UTF-16 units.

### Draft autosave

- A dirty document is written after `DRAFT_DEBOUNCE_MS` (800 ms) of quiet; each
  new edit restarts the debounce.
- A failed write (private mode, storage full) never crashes the session: a
  translated quota toast appears once, and edits keep working from memory.
- Autosave also holds the mount-time decision: hydration prefers draft →
  `configuration.layoutDocument` → legacy flat config → empty document, and a
  **corrupt** source is reported (translated dialog, with a "download original"
  fallback) instead of crashing the builder.

**Caps (Phase 7.1C):** a draft whose serialized form exceeds `DRAFT_MAX_BYTES`
(4 MB, `persistence/draft.ts`) is refused as `too-large` — nothing is written and
a single translated warning (`persistence.draftTooLarge`) is shown; the edits stay
in memory. A refused/quota write clears the warning latch only after a later clean
write, so the toast never floods.

### Publish (Save)

`publish` validates the document, builds the legacy payload with
`buildLegacyPayload` (merge, never replace), calls the page's `onPublish` with
`layoutDocument` merged in, then marks clean, clears the draft and snapshots
history. If the page only wired `onSave`, publish degrades to that. A refusal
leaves the document untouched.

### Version history

- Successful publishes append a snapshot; Restore applies it as ONE undoable
  `document/replace`; Delete removes it.
- Caps (constants in `persistence/history.ts`): newest `HISTORY_MAX_ENTRIES`
  (20) snapshots, and oldest-first eviction until the stored list fits
  `HISTORY_MAX_BYTES` (6 MB). A document whose placeholder form alone exceeds the
  cap is refused (`too-large`); when the write hits a full origin, the OLDEST
  snapshots are evicted one at a time and the write retried — only when even the
  newest batch cannot be written does every published version "fall back to
  memory": the just-published version stays restorable for the session, the
  publish reports `lostToQuota`, and a single translated warning
  (`persistence.historyQuota`) appears. The next successful push supersedes the
  in-memory batch.

### Asset-once (Phase 7.1D)

A logo is an image data URI. Drafts and history snapshots never embed it: the
URI is content-hashed (`persistence/assets.ts`, FNV-1a 64-bit) and stored once in
a shared `pb:assets:<schemaVersion>` bucket; the stored doc carries a
`pb:asset:<hash>` placeholder. Consequently 20 snapshots of a layout with one
600 KB logo cost one 600 KB entry, and a draft that embeds the logo stays far
under the draft cap. On load the placeholder re-expands into the URI; a
placeholder whose hash is gone (bucket evicted/corrupt) stays a placeholder and
the widget renders its initials chip rather than crashing. The bucket is shared
across projects of the same schema version and is NOT garbage-collected in this
phase (a still-referenced asset must never be evicted; an orphaned one only
occupies its own bytes). Export/Import deliberately skip hoisting so the exported
file stays fully portable.

### Export / Import

- Export writes a pretty-printed envelope
  `{ format: 'pos-builder-document', schemaVersion, exportedAt, document }`.
- Import never trusts the file: it is measured in UTF-8 bytes BEFORE parsing
  (`IMPORT_MAX_BYTES`, 10 MB), then sent through the same parse + migrate +
  validate path that hardens drafts, so a hostile file cannot reach state without
  validation. Unknown keys (`__proto__`, `constructor`, …) are stripped, and the
  stripped paths are reported to the operator. An imported file replaces the
  whole document as one undo step after an explicit confirmation.

### Known limitation

- The unsaved-changes guard is the `beforeunload` prompt only: the portal's
  react-router setup offers no navigation interception hook for the builder to
  hook into, so leaving the page via an in-app link does not prompt. The draft
  (above) is the backstop.

### The layout-pending banner

After a publish, a dismissible, translated banner says, in a shop owner's words:
"Mise en page enregistrée. Elle s'affichera sur votre caisse à sa prochaine mise à
jour." Behind it: the layout is saved in the portal configuration and **delivery to
the generated POS app is pending a backend update** (see `BACKEND_DEPENDENCIES.md`);
the banner no longer says "backend" (`EDITOR_UX_REVIEW.md`, U2). The banner is non-blocking and is dismissed by the
operator; it exists so the "it saved, why is nothing different in my build?"
hand-off is explicit rather than silent.

## Manual browser checklist

jsdom has no layout engine, no `DragEvent` and no `ResizeObserver` behaviour worth the
name, so these cannot be automated and must be walked once per release:

- [ ] Drag a widget with the mouse and with a touch drag on a REAL touchscreen; the
      frame must not scroll under the pointer (touch events are automated through CDP
      in `e2e/builder-drag.spec.ts`, not on hardware)
- [ ] Drag a widget to the edge of the grid and confirm it clamps
- [ ] Drag a widget over an occupied cell and confirm a red ghost and a reason appear,
      and that releasing there puts it back
- [ ] Zoom to 25%, 50% and 150%, then drag from Elements and move a widget: the landing
      outline sits under the cursor (centred for a library drag) and the widget lands in
      exactly that cell (automated at 100/66/50% in `e2e/builder-drag.spec.ts`)
- [ ] Zoom to 50% and 150% and switch to Preview: the layout must be pixel-identical to
      100%, only smaller or larger. Every box keeps its grid position
- [ ] Resize the browser window across 1280px: the panels become drawers and come back
- [ ] Switch device preset, then **Preview** and back: no scroll jump, no layout shift
- [ ] Select 40 widgets (longest template, then add) and confirm dragging stays smooth
- [ ] Keyboard only: reach every topbar, palette, layers and align control; the focus
      ring must be visible on all of them
- [ ] Screen reader: the refusals are announced, and the align buttons name their axis
- [ ] Undo a refused drag: nothing to undo, because nothing changed
- [ ] Inspector: select a widget, drag its width slider to the end and release — one
      undo step, the number on the canvas matches the field
- [ ] Inspector: type a width larger than the grid, blur — the status explains the
      refusal, the canvas and field show the same stored number
- [ ] Look → Advanced: change "Space between blocks" and switch to Try it — the editor and the
      preview keep the boxes pixel-aligned at the new density
- [ ] Inspector (keyboard): arrow keys move Content ↔ Layout ↔ Style ↔ Visibility ↔
      Page; nothing is selected and Content is focusable-but-announced-disabled
- [ ] Inspector (screen reader): slider label says "Slider for <prop>", the colour
      roles name the theme role, and a field-level error is announced where it lives
- [ ] Style: select several KPI tiles, make them bold — the canvas updates and ONE
      `Ctrl+Z` undoes the whole burst
- [ ] Style: pick a field the selection disagrees on, confirm it reads "mixed", then
      set it and confirm every tile takes the value
- [ ] Style: try an hostile hex (`url(javascript:alert(1))`) in a colour box — the
      reason appears under the field and the document is unchanged
- [ ] Style: set a colour role and flip the theme palette — widgets with NO override
      follow the theme; the overridden tile keeps its override
- [ ] Visibility: add a "manager" role rule to a widget, switch to Preview and pin the
      role select to "Cashier" — the widget disappears; pin "Manager" and it returns
- [ ] Visibility: add a time window and pin the preview time to just before and just
      after the window edge — the widget matches the rules exactly (from inclusive,
      to exclusive)
- [ ] Visibility: with the same rule failing in EDIT mode, confirm the widget is
      dimmed and badged "Hidden" but still draggable
- [ ] Preview-as: pin an order type and confirm `preview-as` is ignored by Undo/Redo
      and never marks the document dirty
- [ ] Brand: type a new business name and blur — the header-bar/logo initials and the
      field agree; one `Ctrl+Z` undoes it
- [ ] Brand: blank the name and blur — the field reverts to the stored name and the
      reason is announced; the document is unchanged
- [ ] Brand: upload a real PNG, then rename an `.html` to `.png` and upload it — the
      real one paints via `<img>`, the fake one shows a translated error and the
      document keeps the previous logo
- [ ] Brand: pick each currency/language value in the selects and confirm the POS
      settings page is the only consumer that matters (TND/EUR/USD/GBP/CHF, fr/en/es/de)
- [ ] Theme: drag a colour swatch to the end and release — ONE undo step, the hex
      field shows the committed value
- [ ] Theme: type invalid hex and blur — the field reverts; type valid hex and blur —
      the canvas repaints
- [ ] Theme: hover a sector look — the canvas previews it while the form still reads
      the real values; press Escape / leave and the preview clears without an undo step
- [ ] Theme: apply a sector look via the dialog — every group changes and ONE `Ctrl+Z`
      restores everything; the hover preview is gone
- [ ] Theme: click Reset and confirm — colours/fonts/shapes/motion/shell return to
      defaults as one step
- [ ] Theme: switch Light/Dark — the canvas repaints but Undo/Redo stays disabled and
      the title/address never marks the document dirty; contrast numbers change to the
      dark palette's measured ratios
- [ ] Theme (screen reader): the 8 colour roles name the theme role, hex fields name
      the role they edit, and each preset button announces its name and description
- [ ] Persistence: edit, then reload the page — the Restore/Discard prompt appears
      with the draft; Discard lands on the saved configuration, Restore keeps the draft
- [ ] Persistence: publish — the draft key is gone, the history dialog lists a version,
      and the layout-pending banner appears; dismiss it and confirm the dialog/state
      still work
- [ ] Persistence: publish a second time, open History, Restore the older snapshot —
      the canvas reverts and ONE `Ctrl+Z` returns to the newer layout
- [ ] Persistence: export, clear the project, import the same file — the confirm
      dialog appears, Replace lands on the exported layout as one undo step
- [ ] Persistence: import a text file renamed to `.json` and a 10 MB+ file — the
      translated failure dialog explains the reason without touching the document
- [ ] Persistence: with unsaved changes, close the tab — the browser's leave prompt
      appears; after publish it does not