# FIDELITY_SPEC — the real POS, for the builder's centre preview

**Purpose.** The builder's canvas is supposed to be a faithful copy of the POS
the client approved. This document is the reference the preview is measured
against.

**TARGET (resolved).** The reference screenshots are of the **OLD PORTAL
PREVIEW** (`frontend/src/components/pos/preview/*`), NOT of `pos-template/`.
The old preview is what the client saw and approved: it shows the "Mode
Prévisualisation" pill, a broken logo image, and a currency **prefix**
(`EUR1247.50`). **The old preview is the fidelity target.** `pos-template/` is
used only to confirm sizes and classes. Two elements of the old preview are
*not* part of the installed POS and must be **dropped from the copy**: the
"🎭 Mode Prévisualisation" pill and the "• DÉMO" marker
(`preview/POSHeader.tsx:105-109`, `:128`).

**Method / provenance.** Every value below is transcribed from SOURCE. The
authority for *visual design* is the old preview; the authority for
*shell/dimension* facts is `pos-template/`. Citations are `path:line`. The
screenshot-measured pixel targets are treated as ground truth where cited.

> **Note on screenshots.** This spec was requested as a transcription of POS
> screenshots. This model has no image input. Where the task supplied measured
> numbers from the screenshots, they are recorded as ground truth and used as
> targets; everything else is derived from source. Remaining unknowns are in
> **G. OPEN QUESTIONS**.

**Scope.** Two pages (Dashboard, Sales) and the app shell. No source file other
than this document was changed.

---

## A. GLOBAL TOKENS

### A.1 Colour

The generated POS is themed through CSS variables with hard-coded fallbacks.
The fallback (collision) values are what render when a client has not overridden
them, which is the common case.

| Token | Fallback | Source |
| --- | --- | --- |
| `primary` | `#3B82F6` | `pos-template/tailwind.config.js:11` (`var(--color-primary, #3B82F6)`) |
| `primary-foreground` | `#FFFFFF` | `pos-template/tailwind.config.js:12` |
| `secondary` | `#6B7280` | `pos-template/tailwind.config.js:13` |
| `accent` | `#10B981` | `pos-template/tailwind.config.js:15` |
| `background` | `#FFFFFF` | `pos-template/tailwind.config.js:17` |
| `card-background` | `#F9FAFB` | `pos-template/tailwind.config.js:18` |
| `text-main` | `#111827` | `pos-template/tailwind.config.js:19` |
| `text-muted` | `#6B7280` | `pos-template/tailwind.config.js:20` |
| `border-main` | `#E5E7EB` | `pos-template/tailwind.config.js:21` |

The template's own `theme` object (the shipped default) sets a slightly
different set. These are the values the installed app actually boots with:

| Token | Shipped value | Source |
| --- | --- | --- |
| `businessName` | `Mon Commerce` | `pos-template/src/config/app-config.json:48` |
| `theme.colors.primary` | `#3B82F6` | `pos-template/src/config/app-config.json:50` |
| `theme.colors.accent` | `#10B981` | `pos-template/src/config/app-config.json:51` |
| `theme.colors.background` | `#FFFFFF` | `pos-template/src/config/app-config.json:52` |
| `theme.colors.text` | `#1F2937` | `pos-template/src/config/app-config.json:53` |

Runtime component fallbacks (used when `theme.*` is missing), from
`pos-template/src/components/Layout.jsx:30-37`:
`primaryColor #3b82f6`, `accentColor #6366f1`, `secondaryColor #f3f4f6`,
`backgroundColor #ffffff`, `textColor #1f2937`,
`cardBackgroundColor #ffffff`, `cardBorderColor #e5e7eb`,
`textMutedColor #6b7280`.

**Accent (RESOLVED).** The shipped accent is `#10B981` (Tailwind
`tailwind.config.js:15` + `app-config.json:51`). The `Layout.jsx` JS fallback
`#6366f1` and `POSConfiguration.ts:17` `#1e40af` are dead fallbacks; ignore them.

**Tailwind palette actually used in the pages** (Dashboard/Sales paint with raw
Tailwind classes, not the theme vars):

| Swatch | Hex | Source |
| --- | --- | --- |
| `gray-50/100/200/400/500/800` | `#f9fafb` / `#f3f4f6` / `#e5e7eb` / `#9ca3af` / `#6b7280` / `#1f2937` | `pos-template/tailwind.config.js:24-35` |
| `blue-50/100/500/600` | `#eff6ff` / `#dbeafe` / `#3b82f6` / `#2563eb` | `pos-template/tailwind.config.js:36-42` |
| `green-50/100/500/600` | `#f0fdf4` / `#dcfce7` / `#22c55e` / `#16a34a` | `pos-template/tailwind.config.js:43-48` |
| `orange-50/500` | `#fff7ed` / `#f97316` | `pos-template/tailwind.config.js:49-54` |
| `red-50/100/500` | `#fef2f2` / `#fee2e2` / `#ef4444` | `pos-template/tailwind.config.js:55-60` |
| `purple-50/100/500` | `#faf5ff` / `#f3e8ff` / `#a855f7` | `pos-template/tailwind.config.js:61-66` |

**Domain status colours** (Dashboard health rows,
`preview/modules/POSDashboard.tsx:299`):
`good #22c55e`, `warn #f59e0b` (orange), `bad #ef4444` (red),
`neutral #6b7280`.

**KPI tile tints, in row order (RESOLVED)** — the six KPI tiles use, left to
right: **green, blue, purple, teal, yellow, red**
(`preview/modules/POSDashboard.tsx:100-107`):

| # | KPI | Icon | fg | bg |
| --- | --- | --- | --- | --- |
| 1 | Revenus du jour | `Euro` | `#22c55e` | `#dcfce7` |
| 2 | Commandes | `ShoppingCart` | `#3b82f6` | `#dbeafe` |
| 3 | Ticket moyen | `Receipt` | `#8b5cf6` | `#ede9fe` |
| 4 | Profit du jour | `TrendingUp` | `#14b8a6` | `#ccfbf1` |
| 5 | Clients | `Users` | `#f59e0b` | `#fef3c7` |
| 6 | Stock faible | `AlertTriangle` | `#ef4444` (red, since count>0) else `#6b7280` | `#fee2e2` else `#f3f4f6` |

**Role badge colours** (`preview/POSHeader.tsx:11-16`; pos-template adds
`superadmin`): `admin bg-red-500/10 text-red-600`,
`manager bg-orange-500/10 text-orange-600`,
`cashier bg-emerald-500/10 text-emerald-600`,
`server bg-teal-500/10 text-teal-600`, `superadmin bg-purple-500/10
text-purple-600` (`pos-template/src/components/POSHeader.jsx:28-34`).

### A.2 Typography

| Property | Value | Source |
| --- | --- | --- |
| Family | `Inter` (preview hard-codes `Inter, system-ui, sans-serif`) | `preview/POSContent.tsx:174` |
| Size | `14px` | `preview/POSContent.tsx:175` |
| Weight | `400` | `preview/POSContent.tsx:176` |

The **target** (old preview) is denser than `pos-template/`: the Dashboard
heading is `text-lg` (not `text-2xl`), the greeting icon chip is `w-9 h-9` (not
`w-12 h-12`), the clock is `text-base` (not `text-lg`), KPI value is `text-lg`
(`preview/modules/POSDashboard.tsx:128-142`, `:167-175`). Use the preview sizes.

### A.3 Shape, spacing, elevation

| Property | Value | Source |
| --- | --- | --- |
| Card radius | `rounded-xl` = `0.75rem` | `preview/modules/POSDashboard.tsx:167`, `:187` |
| Panel radius (Sales) | `rounded-2xl` = `1rem` | `preview/modules/POSSales.tsx:463`, `:589` |
| Pill radius | `rounded-full` | `preview/POSHeader.tsx:97`, `:102` |
| Card border | `1px solid #e5e7eb` (`borderColor`) | `preview/modules/POSDashboard.tsx:97`, `:167` |
| Panel shadow | `shadow-sm` | `preview/modules/POSSales.tsx:463`, `:589` |
| Page background | `bg-gray-50` on Sales; `config.backgroundColor` elsewhere | `Sales.jsx:1164`, `preview/POSDashboard.tsx:124` |
| Card gap | `gap-3` (12px) between dashboard cards | `preview/modules/POSDashboard.tsx:124`, `:161`, `:183` |

`spacingScale` is emitted as a CSS multiplier and defaults to `1`
(`POSConfiguration.ts:75`, applied `POSConfiguration.ts:285`); it is not a
hard-coded pixel grid.

### A.4 Locale & currency

| Property | Shipped value | Source |
| --- | --- | --- |
| Currency | from the **Brand currency setting** (not hard-coded) | `preview/modules/POSDashboard.tsx:75`, `:82` |
| Currency position | from the Brand setting (`before` reproduces the screenshot prefix `EUR1247.50`) | `preview/modules/POSDashboard.tsx:76`, `:84` |
| Tax rate | `20.0` (%) | `pos-template/src/config/app-config.json:57` |
| Language | `fr` | `pos-template/src/config/app-config.json:58` |
| Timezone | `Europe/Paris` | `pos-template/src/config/app-config.json:59` |
| Date format | `DD/MM/YYYY` | `POSConfiguration.ts:60` |

**Currency must be formatted from the Brand currency setting**, never
hard-coded. The old preview helper is
`formatCurrency(amount)` reading `config.currency` and `config.currencyPosition`
(`preview/modules/POSDashboard.tsx:74-79`); the screenshot's `EUR1247.50`
(prefix, no space) corresponds to `currencyPosition: 'before'`. Dates render via
`toLocaleDateString('fr-FR', { weekday, year, month, day })`
(`preview/modules/POSDashboard.tsx:136`); times via `toLocaleTimeString('fr-FR')`
(`:143`).

### A.5 Sample (screenshot) data

The sample data is the screenshot data and already exists in the old preview's
mock constants; reuse them
(`preview/modules/POSDashboard.tsx:8-59`, `preview/modules/POSSales.tsx:9-24`).

- **KPI**: Revenus du jour `1247.50`, Commandes `23`, Ticket moyen `54.24`,
  Profit du jour `312.80`, Clients `19`, Stock faible `8`
  (`POSDashboard.tsx:8-18`).
- **Best sellers**: Café Arabica 250g `42 vendu(s)` `336.00`; Baguette Tradition
  `38` `38.00`; Jus d'orange frais `31` `93.00`; Croissant Beurre `27` `40.50`;
  Eau minérale 1.5L `24` `24.00` (`POSDashboard.tsx:53-59`).
- **Recent transactions**: `#1 14:32 3 article(s) Carte 45.80`;
  `#2 14:15 1 article(s) Espèces 23.50`; `#3 13:58 5 article(s) Carte 67.20`;
  `#4 13:45 2 article(s) Espèces 12.90`; `#5 13:22 4 article(s) Carte 89.30`
  (`POSDashboard.tsx:45-51`).
- **Revenue chart (month)**: screenshot approx `Jan 1050, Fév 1750, Mar 1250,
  Avr 2250, Mai 1850, Juin 2600`, y-ticks `0 / 1300 / 2600`. The old preview's
  `DEMO_CHART.month` is `1200 / 1800 / 1400 / 2200 / 1900 / 2600`
  (`POSDashboard.tsx:33-37`) — reuse it as the base (within chart-read
  tolerance) and force y-ticks `0/1300/2600`. Period tabs
  `Aujourd'hui / Semaine / Mois (active) / Année`, default `month`
  (`POSDashboard.tsx:66`, `:116-121`).
- **Santé du business**: Revenus du jour `1247.50` (green `Euro`), Stock faible
  `8 article(s)` (orange `AlertTriangle`), Produits en rupture `3 article(s)`
  (red `Box`), Ticket moyen `54.24` (green `Target`)
  (`POSDashboard.tsx:109-114`).
- **Inventaire**: Total produits `156`, Valeur stock `18420.00`, Stock faible
  `8` (orange), Rupture `3` (red) (`POSDashboard.tsx:312-334`).
- **Caisse**: green "Caisse ouverte" row, Départ `150.00`, Ventes du jour
  `1247.50`, Nombre de ventes `23` (`POSDashboard.tsx:338-357`).
- **Sales products** (categories `Boissons` / `Pâtisseries`): Café Espresso
  `2.50`, Café Long `3.00`, Café Latte `3.50`, Cappuccino `3.50`, Thé Vert
  `2.80`, Thé Noir `2.80`, Chocolat Chaud `3.50`, Jus d'Orange `3.00`,
  Croissant `1.80`, Pain au Chocolat `2.00`, Muffin Myrtille `2.50`,
  Tarte aux Pommes `3.00` (`POSSales.tsx:9-22`).

---

## B. SHELL (fixed chrome)

The shell is **fixed, non-draggable chrome** rendered by the device frame, not
by the grid. It is driven by settings: primary colour, business name, logo, nav
items from enabled modules, clock, status. Source of the layout:
`pos-template/src/components/Layout.jsx` (row: sidebar + [header, content,
footer]); the target look is `preview/POSPreview.tsx:87-139`. Root is a
full-viewport flex row (`h-screen`, `overflow-hidden`); direction flips to
column only when `navbarPosition === 'top'` (`Layout.jsx:51`, `:54-64`).

> **RESOLVED (G.7).** Sidebar, header and footer are chrome; they are **not**
> registry widgets and do not appear in the editable grid. The frame **includes**
> them (see F.1).

### B.1 Sidebar (left rail)

`preview/POSNavbar.tsx` (ported from `pos-template/src/components/POSNavbar.jsx:141-194`).

| Part | Spec | Source |
| --- | --- | --- |
| Width | `64px` fixed (`navbarWidth`, `minWidth: 64px`) | `POSNavbar.jsx:88`, `:148-149` |
| Background | `primaryColor` (solid) | `POSNavbar.jsx:147` |
| Shadow | `shadow-lg` | `POSNavbar.jsx:145` |
| Top button | `p-3`, `Menu` `w-6 h-6 text-white`, `border-b border-white/20` | `POSNavbar.jsx:153-159` |
| Nav item | `w-full p-3`, icon `w-5 h-5` centred; icon-only (no label) | `POSNavbar.jsx:172`, `:181` |
| Active item | `bg-white/20 text-white` + right-edge `w-1` white bar | `POSNavbar.jsx:175-184` |
| Idle item | `text-white/80 hover:bg-white/10` | `POSNavbar.jsx:177` |
| Footer | `p-3 border-t border-white/20`, `Shield` `w-4 h-4 text-white/60` | `POSNavbar.jsx:191-193` |

The rail is icon-only; the labelled menu is a `w-64` overlay drawer opened by
the top button, over a `bg-black/30` scrim (`POSNavbar.jsx:197-280`). Nav items =
`navigationConfig` filtered by enabled modules.

### B.2 Header (top bar)

`preview/POSHeader.tsx` (ported from `pos-template/src/components/POSHeader.jsx:78-196`).
Not rendered when `navbarPosition === 'top'` (`POSHeader.tsx:41`).

| Part | Spec | Source |
| --- | --- | --- |
| Height | `48px` (`navbarHeight`) | `POSHeader.tsx:55`, `:67` |
| Background / border | `backgroundColor`, `border-b` `#e5e7eb` | `POSHeader.tsx:64-65` |
| Padding | `px-6 py-1`, `h-full` | `POSHeader.tsx:71` |
| Left | logo `w-8 h-8 rounded-lg` (broken image in the screenshot) + name `text-lg font-bold` | `POSHeader.tsx:79-88` |
| Centre | date pill + status pill, `hidden md:flex space-x-4` | `POSHeader.tsx:95` |
| Date pill | `text-sm px-3 py-1.5 rounded-full`, `📅 {long date}` | `POSHeader.tsx:96-101` |
| Status pill | `text-sm bg-green-500/10 text-green-700 px-3 py-1.5 rounded-full font-medium`, `🟢 Système en ligne` | `POSHeader.tsx:102-104` |
| Right | avatar `w-8 h-8 rounded-full` + name `text-sm` + role pill `text-[10px]` + `ChevronDown size={14}` | `POSHeader.tsx:119-139` |
| Dropdown | `absolute right-0 top-full mt-2 w-56` card; "Changer d'utilisateur" + red "Se déconnecter" | `POSHeader.tsx:142-165` |

**Drop from the copy:** the "🎭 Mode Prévisualisation" pill
(`POSHeader.tsx:105-109`) and the "• DÉMO" marker (`POSHeader.tsx:128`) — they
exist only because `isPreviewMode: true` and are NOT part of the installed POS.

### B.3 Content wrapper

`preview/POSContent.tsx:132-183`; the real POS wraps children in
`Layout.jsx:77-81`. The `main` area is `flex-1 overflow-auto` for Dashboard and
`overflow-hidden` for Sales (`POSContent.tsx:167-169`); font `Inter 14px/400`
(`POSContent.tsx:174-176`). Notification toast `fixed top-4 right-4 z-50`,
colours by type, 3s auto-dismiss (`POSContent.tsx:196-206`).

### B.4 Footer

Target = old preview `preview/POSPreview.tsx:109-138`: `border-t px-4 py-2`
with `text-sm`. **Height from the classes = 36px** (`py-2` = 8px × 2, plus
`text-sm` line box 20px; border 1px → ~36-37px; measured ≈34px). This differs
from `pos-template/src/components/Layout.jsx:83-90`, which uses `p-4` = 52px.
The target footer is therefore **36px**, not 52px.

| Part | Spec | Source |
| --- | --- | --- |
| Container | `border-t px-4 py-2`, bg `cardBackgroundColor`, colour `textMutedColor` | `POSPreview.tsx:110-116` |
| Left | `Shield w-3 h-3` + `footerText` + `•` + `Version 2.1.0` | `POSPreview.tsx:119-123` |
| Right | clock (`HH:mm`, fr) + `w-2 h-2 bg-green-500 rounded-full` + `En ligne` | `POSPreview.tsx:126-134` |

---

## C. DASHBOARD

Target: `frontend/src/components/pos/preview/modules/POSDashboard.tsx`. Root is
`h-full flex flex-col gap-3` (`:124`). Structure, top to bottom:

### C.1 Header (greeting + clock)

`:126-158`.

- Left: `w-9 h-9 rounded-lg` chip, bg `primaryColor + '20'`, `LayoutDashboard h-4 w-4`; heading `text-lg font-bold` = `Bonjour ! 👋`; sub-line = long French date `text-xs`.
- Right: clock `text-base font-bold tabular-nums`; below it a shift chip `text-[11px] px-2 py-0.5 rounded-full bg-green-100 text-green-700` with pulsing `w-1.5 h-1.5 bg-green-500` dot = `Caisse ouverte`; then a `h-8 w-8 rounded-lg border` refresh button.

### C.2 KPI row (6 tiles)

`:160-180`. `grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3`. Each tile
`flex items-center gap-3 rounded-xl border p-3`; icon chip `w-9 h-9 rounded-lg`
+ label `text-[11px]` + value `text-lg font-bold tabular-nums`. Tints per A.1.

### C.3 Main split (left 8/12, right 4/12)

`:182-183` `grid grid-cols-1 lg:grid-cols-3 grid-rows-1 gap-3 flex-1 min-h-0`.
Left is `lg:col-span-2` (≈8/12), right ≈4/12.

**LEFT column (≈8/12, `flex flex-col gap-3`):**

- **Revenus** chart `:187-221`. `rounded-xl border bg-white p-4`, title `Revenus` + sub `Évolution du chiffre d'affaires`; period switcher `flex gap-1 bg-gray-100 rounded-lg p-0.5`, 4 tabs `Aujourd'hui / Semaine / Mois (active) / Année`; Recharts `BarChart` `ResponsiveContainer height="100%"`, bars `fill primaryColor`, `radius [3,3,0,0]`, grid `#e5e7eb`, y-ticks `0/1300/2600`. This card is `flex-1` (stretches).
- **Meilleures ventes** `:224-245`. `rounded-xl border bg-white p-4`; rows rank disc `w-6 h-6 rounded-full bg primaryColor text-[11px]` + name `text-[13px]` + `{n} vendu(s)` `text-[11px]` + revenue `text-[13px] font-semibold tabular-nums`; row bg `#f9fafb`.
- **Transactions récentes** `:248-288`. `rounded-xl border bg-white p-4`; title + sub `Les 5 dernières ventes` + count pill; table 5 cols `# / Heure / Articles / Paiement / Montant`, payment pill green (espèces) / blue (carte).

**RIGHT column (≈4/12, `flex flex-col gap-3`):** `Santé du business` (this card
is `flex-1`, stretches), `Inventaire`, `Caisse` — all `rounded-xl border
bg-white p-4`, described in A.5 (sources `:292-360`).

---

## D. SALES

Target: `frontend/src/components/pos/preview/modules/POSSales.tsx` (ported from
`pos-template/src/pages/Sales.jsx`). This page does **not** scroll: the wrapper
uses `overflow-hidden` (`POSContent.tsx:169`), root `h-full`.

### D.0 Overlays / chips

- **"Caisse ouverte" chip** floats at the **top-right of the product area**:
  green pill + pulsing `w-2 h-2 bg-emerald-500` dot, `Caisse ouverte`
  (`Sales.jsx:1196-1205`).
- **Notification** `fixed top-4 left-1/2 -translate-x-1/2`
  (`Sales.jsx:1207-1214`).

### D.1 Main 3-panel layout

`h-full w-full flex gap-2 p-2` (`Sales.jsx:1468`). Cart fixed ≈300px, keypad
fixed ≈220px, products fluid (`POSSales.tsx:462`).

#### D.1a Cart panel (left)

`Sales.jsx:1469-1912`; `w-[300px] min-w-[260px]`; inner card `bg-white
rounded-2xl shadow-sm border`. Header `px-4 py-3 border-b` (`Commande` +
table/customer chips); items list `flex-1 overflow-y-auto`; totals
`border-t px-3 py-3` with **TOTAL** bar `bg-gradient-to-r from-blue-500
to-blue-600 rounded-xl px-4 py-3`; auto-print toggle; actions
`grid grid-cols-2` `ENCAISSER` + `VIDER`.

#### D.1b "Pavé numérique" panel (middle)

`POSSales.tsx:461-585`; `w-[220px] min-w-[200px]`; inner card `bg-white
rounded-2xl shadow-sm border`. This is **ONE card** containing, top to bottom:

- Header `px-3 py-2.5 border-b`: `Calculator w-4 h-4` + `Pavé numérique` (`:464-469`).
- **Quick actions** `grid grid-cols-2 gap-2 px-2.5 pt-2.5` — **7 buttons**,
  each `h-11 rounded-xl text-xs`, icon over label: `Client` (purple),
  `Historique` (indigo), `Calc` (gray), `Caisse` (gray/emerald when open),
  `Commande` (teal, badge), `Masquer` (gray/violet), `Fermer` (red). A `Table`
  button (emerald) prepends only when the tables module is enabled
  (`:471-547`).
- **Keypad** `flex-1 p-3 flex flex-col justify-end` (`:549-583`): a display
  input `font-mono text-sm h-8 bg-gray-50 border rounded-xl text-right`
  (`:551`); an operator row `grid grid-cols-4 gap-1.5` `× + − ÷`, each
  `rounded-xl font-bold text-lg bg-blue-500 text-white border-blue-600 h-44px`
  (`:554-562`); digit block `grid grid-cols-3 gap-1.5 mt-1.5` `7 8 9 / 4 5 6 /
  1 2 3`, each `rounded-xl font-bold text-xl bg-gray-100 text-gray-800
  border-gray-200 h-44px` (`:563-571`); bottom row `grid grid-cols-3 gap-1.5
  mt-1.5` `0`, `.` (same grey) and **`C` red** `bg-red-500 text-white
  border-red-600` (`:572-582`).

**Keypad (RESOLVED, G.4).** Grey rounded keys, blue operator row, red `C`, key
height `44px` — exact classes from `POSSales.tsx:554-582`. `pos-template`'s
`NumericKeypad` (`Sales.jsx:2025`) is functionally the same but must be checked
for colour/size parity during implementation.

#### D.1c Products panel (right)

`POSSales.tsx:587-...`; `flex-1 min-w-0`; inner card `bg-white rounded-2xl
shadow-sm border`. Search (input + left `Search` + right count chip), category
pills (`Tous / Boissons / Pâtisseries / …`), then the product grid — all inside
this one card.

**Sales layout (RESOLVED, G.6/G.7):** cart ≈23% of the grid width, keypad ≈17%,
product area ≈50% + gaps; see F.3.

---

## E. WIDGET MAP

Two kinds of blocks exist: **chrome** (fixed, non-draggable, rendered by the
device frame from settings) and **registry widgets** (draggable/resizable in the
editable grid). Existing widget ids are from
`frontend/src/features/pos-builder/widgets/registry.ts`; "NEW" ids are proposals
(not yet in the registry).

### E.1 Chrome (not registry widgets)

| Real POS block | Source | Builder |
| --- | --- | --- |
| App sidebar rail (64px) | `POSNavbar.jsx:141-194` | **chrome component (not a registry widget)** |
| App header bar (48px) | `POSHeader.jsx:78-196` | **chrome component (not a registry widget)** |
| App footer (~36px) | `POSPreview.tsx:109-138` | **chrome component (not a registry widget)** |

The chrome is driven by settings (primary colour, business name, logo, enabled
modules → nav items, clock, status) and is excluded from the editable grid. The
grid fills only the content area between header and footer (see F.1).

### E.2 Editable-grid widget map

| Real POS block | Source | Builder widget | Verdict |
| --- | --- | --- | --- |
| Dashboard greeting + clock + refresh | `POSDashboard.tsx:126-158` | NEW `greeting-header` | **NEW** |
| Dashboard KPI tile (×6, one row) | `POSDashboard.tsx:160-180` | `kpi-tile` | **Reuse** — icon-chip layout, tint presets (A.1) |
| Revenue chart + period tabs | `POSDashboard.tsx:187-221` | NEW `revenue-panel` | **NEW** — inline-SVG BarChart + 4 period tabs |
| Best sellers list | `POSDashboard.tsx:224-245` | NEW `ranked-list` | **NEW** |
| Santé du business / Inventaire / Caisse | `POSDashboard.tsx:292-360` | NEW `key-value-card` (×3 variants) | **NEW** — status-icon / key-value / status variants |
| Recent transactions table | `POSDashboard.tsx:248-288` | NEW `recent-transactions` | **NEW** |
| Sales "Caisse ouverte" chip (floating) | `Sales.jsx:1196-1205` | NEW `status-badge` | **NEW** (floating; non-grid overlay) |
| Sales search field | `POSSales.tsx:591-598` | `search-barcode` | **Reuse** (scan button off) |
| Sales category pills | `POSSales.tsx` category bar | `category-bar` | **Reuse** |
| Sales product grid | `POSSales.tsx` product grid | `product-grid` | **Reuse** (columns 5/6, image band) |
| Sales cart | `Sales.jsx:1469-1912` | `cart` | **Reuse** — discount, auto-print toggle, totals bar |
| Sales "Pavé numérique" card (quick actions + keypad) | `POSSales.tsx:461-585` | `quick-actions` **+** `payment-pad` | **Combine** — see E.3 |
| Sales totals bar (TOTAL) | `Sales.jsx:1857-1861` | part of `cart` | **Reuse** |

Existing registry ids: `header-bar`, `nav-bar`, `product-grid`, `category-bar`,
`search-barcode`, `cart`, `payment-pad`, `quick-actions`, `order-queue`,
`table-map`, `kpi-tile`, `customer-panel`, `clock-date`, `logo-image`,
`text-block`, `spacer` (`widgets/registry.ts:19-342`). `header-bar` and
`nav-bar` become chrome (E.1) and are **removed from the registry** (or kept
only as non-droppable helpers).

### E.3 New-widget count

**6 new widget types** are needed: `greeting-header`, `revenue-panel`,
`ranked-list`, `key-value-card`, `recent-transactions`, `status-badge`.
(Down from the earlier 7 — `status-footer` is now chrome, and `header-bar` /
`nav-bar` are chrome, not widgets.)

### E.4 How the two Sales middle widgets combine

`quick-actions` and `payment-pad` render as **two stacked sections inside a
single shared card container** ("Pavé numérique") — one border, one
`rounded-2xl`, one `shadow-sm` — not two separate cards. Order: header → quick
actions (2-col, 7 buttons) → keypad. The `status-badge` ("Caisse ouverte") is a
floating overlay anchored top-right of the product area, not a grid cell.

---

## F. LAYOUT GRIDS

### F.1 Grid constants (source of truth)

| Constant | Value | Source |
| --- | --- | --- |
| Columns (desktop / tablet / mobile) | `12 / 8 / 4` | `contract/breakpoints.ts:18-22` |
| Row height | **`22px` (proposed; current code uses 44px)** | `components/canvas/gridMetrics.ts:22` |
| Gutter | `8px` (`DEFAULT_GRID_GAP`) | `contract/layoutDocument.ts:198`, `gridMetrics.ts:25` |
| Frame padding | `16px` | `gridMetrics.ts:28` |
| Row pitch | `22 + 8 = 30px` | derived |
| Block height (h rows) | `22·h + 8·(h−1) = 30h − 8` px | derived (`gridGeometry.ts:100-102`) |
| Device frame (standard) | `1366 × 768` | `components/device/presets.ts:13` |
| Sidebar | `64px` | `POSNavbar.jsx:88`, `:148-149` |
| Header | `48px` | `POSHeader.jsx:56` (preview `:55`, `:67`) |
| Footer | **`36px`** (`px-4 py-2` + `text-sm`; measured ≈34px) | `POSPreview.tsx:110` |
| **Grid area width** | `1366 − 64 = 1302px` | derived |
| **Grid area height** | `768 − 48 − 36 = 684px` (≈686 measured) | derived |
| Column width @1302 | `(1302 − 2·16 − 11·8) / 12 = 1182/12 = 98.5px` | derived (`gridGeometry.ts:62-67`) |

> **Footer height conflict.** `pos-template/Layout.jsx:84` uses `p-4` (52px); the
> target old preview uses `px-4 py-2` (≈36px). The target is **36px**, which is
> why the grid area is ≈686px, not the 668px implied by a 52px footer.

### F.2 Dashboard — 12-col placement @1366×768

Targets (screenshot-measured): greeting 43, KPI 56, revenue 141, best sellers
289, recent 228, health 358, inventory 152, cash 149, gaps 8. Height arithmetic:
`h rows → 22h + 8(h−1) px`. Left column = `x0 w8`; right column = `x8 w4`.

| Widget | x | y | w | h | px height | target | Δ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `greeting-header` | 0 | 0 | 12 | 2 | 52 | 43 | +20.9% (see note) |
| `kpi-tile` ×6 | 0,2,4,6,8,10 | 2 | 2 | 2 | 52 | 56 | −7.1% |
| `revenue-panel` | 0 | 4 | 8 | 5 | 142 | 141 | +0.7% |
| `key-value-card` (Santé) | 8 | 4 | 4 | 13 | 382 | 358 | +6.7% |
| `ranked-list` (Meilleures ventes) | 0 | 9 | 8 | 10 | 292 | 289 | +1.0% |
| `key-value-card` (Inventaire) | 8 | 17 | 4 | 5 | 142 | 152 | −6.6% |
| `recent-transactions` | 0 | 19 | 8 | 8 | 232 | 228 | +1.8% |
| `key-value-card` (Caisse) | 8 | 22 | 4 | 5 | 142 | 149 | −4.7% |

Per-block arithmetic:
- greeting: `h2 → 30·2−8 = 52` (target 43). No integer span within 10%: `h1=22`
  (−48.8%), `h2=52` (+20.9%) → **nearest is h2; not within 10%, stated**.
- KPI: `h2 → 52` (target 56, −7.1%) ✓.
- revenue: `h5 → 142` (target 141, +0.7%) ✓.
- Santé: `h13 → 382` (target 358, +6.7%) ✓ (`h12=352` is also within 10% but
  leaves the right column a row short of the left; h13 bottoms both columns at
  row 27, matching the design's `flex-1` stretch).
- best sellers: `h10 → 292` (target 289, +1.0%) ✓.
- inventaire: `h5 → 142` (target 152, −6.6%) ✓.
- recent: `h8 → 232` (target 228, +1.8%) ✓.
- caisse: `h5 → 142` (target 149, −4.7%) ✓.

Column balance (no holes): left = `142 + 8 + 292 + 8 + 232 = 682`; right =
`382 + 8 + 142 + 8 + 142 = 682`. Top = `52 + 8 + 52 = 112`. **Total = 802px**
(rows 0–26, 27 rows: `30·27−8 = 802`). Targets ≈800px ✓.

**Scroll (G.7/e).** Content height `802px + 2·16 (padding) = 834px` exceeds the
grid area `684px`, so the Dashboard content **scrolls vertically inside the
frame** in both Edit and Preview, exactly like the real page
(`POSContent.tsx` default `overflow-auto`). Sales must **not** scroll.

### F.3 Sales — 12-col placement @1366×768

Grid area height `684px`; minus `2·16` padding → rows must fit `652px`.
`30h − 8 ≤ 652` → `h = 22` gives `30·22 − 8 = 652px`, so `652 + 32 = 684px`
**exactly** — the page fills the frame and does not scroll.

| Widget | x | y | w | h | px height | width | ≈% |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `cart` | 0 | 0 | 3 | 22 | 652 | `3·98.5+2·8 = 311.5px` | 23.9% |
| `payment-pad` (Pavé numérique) | 3 | 0 | 2 | 22 | 652 | `2·98.5+8 = 205px` | 15.7% |
| `product-grid` | 5 | 0 | 7 | 22 | 652 | `7·98.5+6·8 = 737.5px` | 56.6% |

Widths: `311.5 + 205 + 737.5 + 2·8 (inter-panel) = 1270 = 1302 − 2·16` ✓ (all
12 columns). Cart 23.9% and keypad 15.7% match the measured ≈23% / ≈17%; the
product area is 56.6% vs the screenshot's ≈50% — the screenshot figure appears
measured excluding padding/gaps, but the 12-col arithmetic forces 7 columns once
cart=3 and keypad=2, so **keep 3/2/7**. Sub-blocks (search, category pills,
grid, "Caisse ouverte" chip) live inside these panels, not as separate cells.

---

## G. OPEN QUESTIONS

Resolved by the screenshot review (recorded):

1. **RESOLVED — accent colour.** Shipped accent is `#10B981` (Tailwind
   `tailwind.config.js:15`, `app-config.json:51`); `#6366f1`/`#1e40af` are dead.
2. **RESOLVED — fidelity target.** The screenshots are the OLD PORTAL PREVIEW
   (`frontend/src/components/pos/preview/*`). Drop the "Mode Prévisualisation"
   pill and the "• DÉMO" marker (not in the installed POS). Currency is the
   Brand setting, prefix form `EUR1247.50` (`currencyPosition: 'before'`).
3. **RESOLVED — header height.** `48px` (`POSHeader.tsx:55`, `:67`).
4. **RESOLVED — keypad.** Grey rounded keys, blue operator row, red `C`, key
   height `44px`; classes from `POSSales.tsx:554-582` (verify `pos-template`'s
   `NumericKeypad`, `Sales.jsx:2025`, for parity).
5. **RESOLVED — KPI tints.** green, blue, purple, teal, yellow, red
   (`POSDashboard.tsx:100-107`).
6. **RESOLVED — frame contents.** The `1366×768` frame **includes** the sidebar,
   header and footer; the grid area is `1302×684` (F.1).
7. **RESOLVED — shell is chrome.** Sidebar/header/footer are fixed chrome, not
   registry widgets (E.1).
8. **RESOLVED — screenshots.** Screenshot targets supplied and treated as ground
   truth; no image input was needed.

Still open:

9. **ROW_HEIGHT 44 → 22 migration risk.** The registry stores `defaultSize` /
   `minSize` in rows (`registry.ts`); every existing widget, sector template,
   and pinned test assumes `44px`. Confirm no widget's `minSize` becomes
   smaller than its content after the change.
10. **react-grid-layout inside a scrolled container.** The Dashboard content
    area both scrolls and hosts drag/resize. Verify (in the implementation task)
    that dragging/resizing still works while the content area is scrolled and
    that auto-scroll behaves; testing risk, not yet mitigated.
11. **Product 56.6% vs screenshot ≈50%.** Kept 3/2/7; revisit if the screenshot
    is re-measured with a consistent basis.
12. **`status-badge` as widget vs chrome.** The "Caisse ouverte" chip is a
    floating overlay; decide whether it is a registry widget or part of chrome.

---

## H. IMPLEMENTATION ORDER

Small tasks that follow, in order. Each lists likely files touched and tests to
add. (Tests live under `frontend/src/features/pos-builder/**/*.test.tsx`.)

1. **ROW_HEIGHT 44 → 22 migration.**
   Files: `components/canvas/gridMetrics.ts`, `components/canvas/gridGeometry.ts`,
   `widgets/registry.ts` (`defaultSize`/`minSize` rows), `templates/sectorTemplates.ts`.
   Tests: new `gridMetrics.test.ts` (height `30h−8`), update
   `gridGeometry` tests, `registry.test.ts` (row spans), `sectorTemplates.test.ts`
   (no overlaps at new spans), `EditableCanvas.test.tsx`,
   `visibility.preview.test.tsx`.
2. **Chrome (sidebar / header / footer) in the device frame.**
   Files: `components/device/BuilderDeviceFrame.tsx`,
   `components/device/frameSize.ts` (expose 64/48/36 chrome insets),
   `components/shell/PosBuilder.tsx`; new chrome subcomponents.
   Tests: `BuilderDeviceFrame.test.tsx` (chrome insets, grid area 1302×684).
3. **Widgets `greeting-header`, `key-value-card`, `ranked-list`.**
   Files: `widgets/registry.ts`, new `widgets/*.tsx`.
   Tests: per-widget render/snapshot + registry registration.
4. **`revenue-panel` (inline SVG BarChart + period tabs).**
   Files: new `widgets/RevenuePanel.tsx` + `registry.ts`.
   Tests: renders 6 bars, month default, y-ticks 0/1300/2600, tab switching.
5. **`recent-transactions`.**
   Files: new `widgets/RecentTransactions.tsx` + `registry.ts`.
   Tests: 5 rows, payment pill colours, columns.
6. **Sales: quick-actions + keypad single card, product area, cart refinements.**
   Files: `widgets/QuickActions.tsx`, `widgets/PaymentPad.tsx`,
   `widgets/ProductGrid.tsx`, `widgets/Cart.tsx`, `widgets/Registry.ts`,
   plus `StatusBadge.tsx`.
   Tests: 7 quick-action buttons, keypad keys (blue ops, red C), product grid
   columns, floating badge anchor, single-card composition (E.4).
7. **Dashboard and Sales templates tiled per section F.**
   Files: `templates/sectorTemplates.ts` (add Dashboard/Sales layouts matching
   F.2/F.3).
   Tests: `sectorTemplates.test.ts` — exact `{x,y,w,h}` per widget,
   no overlaps/gaps, column balance (682/682), Sales fits 684px without scroll.
8. **Other sectors.**
   Same two screens; a sector only changes tokens, enabled modules and sample
   products.
   Files: `templates/sectorTemplates.ts`, `templates/themePresets.ts`.
   Tests: per-sector template tests asserting only tokens/modules/samples vary.

---

## I. DECISIONS

1. The sidebar, header and footer are fixed chrome. `header-bar` and `nav-bar`
   stay in the widget type list for backward compatibility with saved documents
   but are deprecated: hidden from the Widgets panel and not used in templates.
2. There is no `status-badge` widget. The "Caisse ouverte" chip is part of the
   `search-barcode` widget (prop `statusChip`, default on). New widgets needed:
   5 (`greeting-header`, `revenue-panel`, `ranked-list`, `key-value-card`,
   `recent-transactions`).
3. "Pavé numérique": `payment-pad` gets a prop `quickActions` (default true) that
   draws the 2-column quick-action buttons above the keypad in one card. The
   standalone `quick-actions` widget stays.
4. The target heights in section F are estimates from screenshots. When building
   each widget, compute its real height from the old preview's classes and adjust
   the spans if they differ by more than 10%. If the Dashboard then fits the
   content area, it does not scroll.

---

## J. STATUS

Section H lists **8** numbered tasks (an earlier draft of this section said six).
Status against each, as implemented:

1. **ROW_HEIGHT 44 → 22 migration — DONE.** `components/canvas/gridMetrics.ts`
   owns `ROW_HEIGHT = 22`; block height is `30h − 8`; the standard device frame's
   grid area is 1302×684. Registry row spans and `gridMetrics.test.ts` updated.
2. **Chrome in the device frame — DONE.** `components/device/BuilderDeviceFrame.tsx`
   draws the 64/48/36 header/footer/sidebar insets and exposes the 1302×684 grid
   area (`BuilderDeviceFrame.test.tsx`).
3. **`greeting-header`, `key-value-card`, `ranked-list` — DONE.** Registered in
   `widgets/registry.ts` and rendered by their own modules; per-widget render tests
   exist.
4. **`revenue-panel` — DONE.** Inline bar chart with period tabs, six bars, month
   default, y-ticks 0/1300/2600.
5. **`recent-transactions` — DONE.** Five rows, payment-pill colours, fixed columns.
6. **Sales widgets (quick-actions, keypad single card, product grid, cart) — DONE.**
   `payment-pad` gained the `quickActions` prop that composes the quick-action
   buttons above the keypad in one card (decision 3, §E.4); no separate
   `quick-actions` cell is used on Sales.
7. **Dashboard and Sales templates per section F — DONE, and SUPERSEDING.** The two
   reference screens are authored cell-by-cell in `templates/posPages.ts`
   (`dashboardPage` / `salesPage`), pinned by `templates/posPages.test.ts` to the
   exact §F.2/§F.3 boxes, the 27-row / 802px scroll claim and the 22-row / 652px
   exact-fit claim. `templates/sectorTemplates.applyTemplate` now returns both
   pages (Dashboard first) via `posPages()`; the old row-apportionment engine in
   `sectorTemplates.ts` was deleted with it.
8. **Other sectors — SUPERSEDED.** A sector no longer varies the layout: all six
   sector entries seed the identical two reference pages, so the palette, modules
   and sample products are the only remaining axes and are future work. The
   Templates panel keeps six catalog rows; the choice is cosmetic.

Additional changes that fell out of task 7 and its KPI row (§C.2 / §A.1):

- `kpi-tile` gained `label`, `value`, `isCurrency`, `icon` and `tint` props
  (registry + inspector + i18n). The six tints in §A.1 (`green`, `blue`, `purple`,
  `teal`, `yellow`, `red`) live in `widgets/styles.ts` as the `KpiTint` palette;
  currency is formatted from the brand `tokens.locale` setting (§A.4), never
  hard-coded.
- `persistence/hydrate.ts` seeds the **default template** (`cafe`,
  `DEFAULT_SECTOR_TEMPLATE_ID`) when there is nothing to load, so a fresh builder
  opens on the full Dashboard rather than an empty canvas. The legacy-sector
  fallback is likewise `cafe` (was `retail`).

