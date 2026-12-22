# Backend dependencies — what must change before builder output reaches a generated POS

Phase 3 scope is frontend-only. This file records every blocker found while tracing
`formData.configuration` → generated POS, with `file:line` evidence. **No code outside
`src/features/pos-builder/` was changed to address any of these.**

Each item is written as: what breaks, the evidence, the required change, and the risk of
making it.

---

## Summary

| # | Blocker | Severity | Fix lives in |
| --- | --- | --- | --- |
| (a) | `layoutDocument` is dropped before it reaches the generator | **Delivered, not rendered** — written to `app-config.json` `layout` since `66f369b`; the template does not read it yet (SHIP_PLAN.md M2). See "Ship step M0 + M1" | `ThemeCustomizer.js`, `utils/config/layout-document-validator.js` |
| (b) | Business/receipt values land in `businessInfo.*` / `receipt.*`; POS reads flat `theme.*` | **FIXED** (Phase 8, committed `122f3c0`) | `ThemeCustomizer.js` |
| (c) | Portal key names drift from POS key names (`contentMaxWidth`/`spacing` vs `maxWidth`/`spacingScale`) | Resolved — both sides already write/read `maxWidth`/`spacingScale` | portal save handler |
| (d) | `rawConfig` merge order is fragile; it is the only thing carrying rich keys | **FIXED at the ThemeCustomizer read site** (Phase 8) — same fragility still applies to `posRepository.js`'s own copy of this merge | `posRepository.js`, `ThemeCustomizer.js` |
| (e) | `CONFIG_MODEL_FIELDS` allowlist drops every token the builder adds | Mitigated (Phase 8) — the generator now reads through `rawConfig`, so a missing column no longer loses the value; the allowlist itself is still hand-maintained | `licenseRepository.js` |
| (f) | License signature covers `configuration`, so any builder write invalidates it | **Claim corrected** — the signature covers six config fields, not `configuration` or `layoutDocument` (see (f)) | `licenseService.js` |

---

## (a) `layoutDocument` is discarded — the whole builder output is dropped

The builder's entire output is one field: `formData.configuration.layoutDocument`
(`src/features/pos-builder/contract/layoutDocument.ts`, `layoutDocumentSchema`).

It never arrives. Two independent drops:

1. **`backend/src/repositories/licenseRepository.js:195-206`** — the persisted
   configuration is rebuilt from an explicit allowlist, `CONFIG_MODEL_FIELDS`
   (`:135-...`), and only then is the original attached:

   ```js
   for (const field of type !== undefined && Object.entries(CONFIG_MODEL_FIELDS)) { ... }
   result.rawConfig = JSON.parse(JSON.stringify(configData));   // :205
   return result;
   ```

   `layoutDocument` is not in `CONFIG_MODEL_FIELDS`, so it is absent from `result` itself.

2. **`backend/src/repositories/licenseRepository.js:205`** preserves it in `rawConfig`,
   but `rawConfig` is a Postgres `Json` column. A `layoutDocument` for a realistic
   restaurant page easily exceeds what the production POS write path accepts once the
   **signed license payload** is added (see (f)); the payload is re-signed on every write.

3. **`grep -rn "layoutDocument" backend/` returns nothing** outside this builder — no
   backend code path reads it today.

**Required change:** add `layoutDocument` handling to the license configuration write
path and read it in the generator. **Risk: high.** It changes the signed license
payload; see (f).

> **Corrected (ship step M1, `66f369b`):** points 1 and 2 overstated the drop. `rawConfig`
> keeps the document unchanged (`tests/unit/publishPayload.test.js` proves it through the
> real write path), and the signed payload does not include it (see (f)), so nothing
> about its size interacts with signing. The generator now writes it to
> `app-config.json` `layout`; point 3 no longer holds.

---

## (b) Business and receipt values are routed to sections the POS never reads

The POS reads these **flat off `theme`**:

- `pos-template/src/lib/POSConfiguration.js:59-61` → `theme.receiptHeader`,
  `theme.receiptFooter`, `theme.printReceiptAuto`
- `pos-template/src/lib/mapThemeForApplier.js:43+` → `theme.businessName`,
  `theme.businessAddress`, `theme.businessTaxId`, …

The generator writes them **into sections**:

- `backend/utils/generators/ThemeCustomizer.js:198-206` → `appConfig.businessInfo.{name,address,phone,email,website,taxId,logo}`
- `backend/utils/generators/ThemeCustomizer.js:207-217` → `appConfig.receipt.{header,footer,autoPrint,paperWidth,showLogo,showBusinessInfo,showQR,qrContent,copies}`

`appConfig.theme` (`ThemeCustomizer.js:~100-196`) contains **no** `businessAddress`,
`businessPhone`, `businessTaxId`, `receiptHeader`, `receiptFooter`, `printReceiptAuto`,
`receiptPaperWidth`, `receiptShowLogo`, `receiptShowQRCode`, `receiptQRContent`,
`receiptCopies`, or `receiptShowBusinessInfo`.

So the adapter emits the correct POS spelling and the generator still routes it
somewhere the POS does not read. **The mismatch is not fixed by the builder.**

Two extra mismatches inside the receipt block:

- generator writes `receipt.showQR` (`:213`) but the portal key is `receiptShowQRCode`
- generator writes `receipt.autoPrint` (`:210`) but the POS reads `theme.printReceiptAuto`

**Required change:** either duplicate the flat keys into `appConfig.theme` in
`ThemeCustomizer.js`, or teach `POSConfiguration.js` to read the sections. Duplicating
into `theme` is lower-risk because it preserves the existing section consumers.
**Risk: medium.**

---

## (c) Portal key names drift from POS key names

Two confirmed name mismatches, both of which the builder's mapping table repairs
(`frontend/src/features/pos-builder/contract/legacyMapping.ts`):

| Portal persists | POS reads | Evidence |
| --- | --- | --- |
| `contentMaxWidth` | `maxWidth` (falls back to literal `"1200px"`) | `pos-template/src/components/POSContent.jsx:21` |
| `spacing` (`compact\|medium\|spacious`) | `spacingScale` (**number**) | `pos-template/src/lib/mapThemeForApplier.js:39`, applied at `useThemeApplier.js:189` |

`ThemeCustomizer.js:173` reads `config.maxWidth` and `:171` reads `config.spacingScale`,
but the portal has never written either — so every generated POS to date shipped the
hard-coded fallback.

**Required change:** the portal save handler must write the POS spellings. The builder's
`legacyAdapter` already produces them, but only once the pipeline in (a) delivers the
payload. **Risk: low** for the names; the real risk is that existing clients' stored
`contentMaxWidth` values are dropped until they re-save.

---

## (d) `rawConfig` merge order is fragile

`backend/src/repositories/posRepository.js:27-34`:

```js
license.configuration = {
  ...license.configuration.rawConfig,   // full wizard payload
  ...license.configuration              // flat allowlist wins
};
```

Rich keys (`forcePortableMode`, `footerText`, `currencyPosition`) survive **only**
because `rawConfig` is merged first. Any new builder key not in
`CONFIG_MODEL_FIELDS` therefore depends on this merge, and any future flip of the spread
order silently drops them.

**Required change:** stop relying on spread-order luck; persist the builder payload as a
first-class field. **Risk: low** if done as an additive change, high if the merge order
changes.

---

## (e) `CONFIG_MODEL_FIELDS` drops every token the builder adds

`backend/src/repositories/licenseRepository.js:135-...` is a hand-maintained allowlist of
~40 scalar fields. The builder emits ~70 keys, of which the ones **absent** from the
allowlist include `maxWidth`, `spacingScale`, `animationType`, `animationSpeed`,
`cardAnimations`, `cardAnimationType`, `cardAnimationSpeed`, `shadowIntensity`,
`businessAddress`, `businessTaxId`, `businessPhone`, `businessEmail`, `businessWebsite`,
`businessLogo`, `receiptHeader`, `receiptFooter`, `printReceiptAuto`, and all the
`showProductImages` / `enableBarcode` family.

They reach the generator only via the `rawConfig` merge in (d).

**Required change:** derive the allowlist from the builder's mapping table instead of
hand-maintaining it, or explicitly allowlist the builder's key set. **Risk: medium** —
widening the allowlist changes what gets type-coerced through
`String(value)` / `Number(value)` (`licenseRepository.js:196-203`), and `String()` on a
boolean or an object would corrupt it.

---

## (f) The license signature covers `configuration`, so builder writes need re-signing

`backend/src/services/licenseService.js` signs the license payload; `configuration` is
part of it. Writing `layoutDocument` changes the payload, so the **re-sign path must run
on every builder publish**, or the generated POS fails Ed25519 verification at first
launch. `backend/utils/generators/ThemeCustomizer.js:229-234` embeds the signed file as
`appConfig.licenseFile`, so a stale signature surfaces as a POS that will not activate —
not as a build error.

**Required change:** ensure the publish flow re-signs after writing builder output.
**Risk: high.** This is the item most likely to produce a POS that installs and then
fails at activation, and it is invisible until the client runs the app.

> **Corrected:** `configuration` is NOT part of the signed payload.
> `licenseService.buildSignedPayload` (`licenseService.js:276-313`) signs identity,
> binding, modules and six config fields only: `businessName`, `logo`, `currency`,
> `language`, `timezone`, `taxRate`. `layoutDocument`, the theme and the pages are
> unsigned, so writing them needs no re-sign — and they are also unauthenticated in the
> generated POS (SHIP_PLAN.md §1.4, §6 Q3).

---

## Not blockers, recorded for completeness

- **`ThemeCustomizer.js` reads `this.license.configuration`, not `formData.configuration`.**
  Constructed at `backend/utils/generators/index.js:128` with `validatedLicense`. The
  `formData` → license handoff happens elsewhere and was not traced in this phase; the
  full chain is still unverified end-to-end.
  **Since `d3a9af2`/`3636e2d`:** traced and tested up to `app-config.json`, without an
  Electron build — `tests/unit/publishPayload.test.js` and
  `backend/scripts/e2e-layout-generation.js`.
- **`customCSS` / `customJS`** are copied out of `theme` by
  `pos-template/src/lib/POSConfiguration.js:146-147` but never applied by any code path.
  The builder deliberately never emits them.
- **`components.*`** is forbidden by approved scope. The POS does read
  `theme.components?.buttons?.hoverEffects` (`POSConfiguration.js:123`, applied at
  `:413-415`), so hover effects cannot be switched off from the builder. Flagged, not
  overridden.
- **FIXED in `833f9e3`:** `theme.fontFamily` is now `fontFamily || customFont || 'Inter'`
  (`customFont` is always `'Inter'` after `processConfiguration`'s defaults, so it had
  to lose). The font allowlist reasoning below still stands: the generated POS does not
  download web fonts either. Original note:
- **`customFont` (generator) vs `fontFamily` (portal) — the builder's chosen font is
  never read.** `ThemeCustomizer.js` reads `config.customFont` when it writes the
  generated `theme` block, but the portal writes the selected family to
  `configuration.fontFamily` (`usePOSConfiguration.ts`). Nothing maps one to the
  other, so a client picks a font in the builder and the generated POS silently keeps
  the legacy default. Not fixed here: both sides are outside the builder's approved
  scope, and the generator cannot be edited this phase.
  Until it is fixed, the builder's font allowlist is deliberately limited to
  families that actually render in the preview (`widgets/tokens.ts` → `FONT_OPTIONS`:
  `Inter`, plus `system-ui` / `Segoe UI` / `Helvetica` / `Georgia` / `Courier New`,
  which the host OS is guaranteed to have) so the preview never shows a font the
  generated app will not have. Poppins / Montserrat / Open Sans, which the legacy
  customizer offered, are NOT in the list precisely because the portal never
  downloads them and the preview would lie.

---

## Phase 5: what the refused-drop note asked for, and where it landed

The note this section replaces asked for a visible invalid-drop indicator and a
translated message for a drop RGL refuses. Both exist now, and the reasoning changed
along the way:

| Asked for | Implemented as | Where |
| --- | --- | --- |
| An indicator on the refused cell | A red ghost drawn at the refused cell, plus a refusal-reason style distinct from the valid affordance | `canvas/dropValidation.ts`, `canvas/canvasStyles.ts`, `EditableCanvas` |
| A translated message | `canvas.invalidDrop.*`, one key per code, both locales in the same commit | `i18n/{en,fr}.json`, pinned by `register.test.ts` |
| — | Reason also announced in a `role="status"` live region, so it reaches a screen reader rather than only being coloured | `EditableCanvas` |
| — | Reducer refusals (moves, resizes, deletes, duplicates) get a translated toast, de-duplicated by consecutive repeat | `components/shell/GuardrailToaster.tsx`, `problems.*` |

Three things the note got wrong, now settled:

1. **The reducer does not need to see the rejected placement, and must not.** Drop
   refusal is computed in `dropValidation.evaluateDrop` from the drag-over state and
   the occupied cells; the palette's dragged type travels on `paletteDragBus.ts`,
   because `dataTransfer` is unreadable during `dragover`.
2. **`preventCollision` means RGL's own refusal and the guardrails disagree**, exactly
   as the note warned. RGL refuses the *interaction*; `guardrails.ts` only ever sees
   placements the reducer receives, and its push-down fixes those. Neither path is a
   substitute for the other.
3. **A refused drag must visibly put the widget back.** RGL keeps its own copy of the
   layout and only re-reads the `layout` prop when its identity changes — and a refusal
   changes nothing in the store, since refusing to change it *is* the refusal. Without
   an explicit re-sync the canvas kept painting the proposal: a box at a position the
   store, the preview, the layers list and the next undo all disagreed with. The canvas
   now bumps the grid's `key` when a refusal lands. See `EditableCanvas`'s
   `proposalEpoch`.

**No new backend dependency.** Refusal is entirely a front-end concern: a guardrail
that already had a machine code, translated at the point of display. Nothing here needs
a backend change, and nothing here writes anything the backend would have to accept.

## Still blocked on the backend

Unchanged by Phase 5, and listed in full above:

- (a) the generator discards `layoutDocument`, so builder output never reaches a POS;
- (f) the license signature covers `configuration`, so builder writes need re-signing;
- (c) portal key names drift from POS key names, and the `customFont` / `fontFamily`
  mismatch in particular means the chosen font is silently dropped.

---

## Phase 6c: the Brand panel writes the very keys (b) routes to `businessInfo.*`

The Brand panel is the first UI that edits `tokens.business.*` and `tokens.locale.*`
seriously, and every one of its writes passes through the SAME pipeline that (b) and
(e) already broken. The panel is backend-agnostic — it only produces an
`emitted-configuration` payload — but each of its token groups resolves to flat keys
the generator does not place where the POS reads them:

| Panel value | Builder token | Emitted flat key | Generator routes to | POS reads |
| --- | --- | --- | --- | --- |
| Business name / App title | `tokens.business.{name,appTitle}` | `theme.businessName` / `theme.appTitle` (via `legacyMapping.ts`) | `appConfig.businessInfo.name` (`ThemeCustomizer.js:198-206`) | `theme.businessName` (`mapThemeForApplier.js:43+`) and the window/launcher title |
| Logo | `tokens.business.logo` (data URI) | `theme.businessLogo` | `appConfig.businessInfo.logo` | `theme.businessLogo` |
| Currency / Language | `tokens.locale.{currency,language}` | `theme.currency` / `theme.language` | `appConfig.theme.currency` / `theme.language` (legacy wizard keys) | `pos-template/src/pages/Settings.jsx:27-37` reads `config.currency` / `config.language` |

So the two pairs (`business.*` → `businessInfo.*`, `locale.*` → `theme.*`) already
show the drift from (b): `businessName`/`businessLogo` land in `businessInfo.*` where
`mapThemeForApplier` will not read them, exactly as documented. `currency` / `language`
are the notable GOOD news — the legacy wizard already carried them as flat `theme.*`
keys and `Settings.jsx` reads them, so those two round-trip without a backend change.

**Required change:** unchanged from (b) and (e) — teach `ThemeCustomizer.js` (or the
publish path) to write the flat `theme.business*` keys the POS reads, and make sure the
signed-payload path (f) runs once these writes land. **Risk: unchanged, medium/high.**
No backend code was modified for Phase 6c; this file records the dependency, it does
not deliver it.

---

## Phase 7: the builder now WRITES `layoutDocument`, and still cannot reach the generator

Phase 7 delivers the persistence seam — draft autosave, publish, version history,
export/import — entirely in the browser. It changes three things from the blocker chart
above, and no backend dependency any other way:

1. **The frontend can now actually put `configuration.layoutDocument` in the portal
   payload.** `PersistenceProvider.publish` merges the validated document into the
   outgoing configuration (`persistence/PersistenceProvider.tsx`, `OnPublish(payload)`
   with `layoutDocument` set), and `POSGeneratorPage.publishFromBuilder` stores it via
   `configHook.setConfiguration`. So the portal-side producer of (a) exists. The BACK of
   (a) is unchanged: `licenseRepository.js`'s `CONFIG_MODEL_FIELDS` allowlist and the
   generator still drop `layoutDocument` before it reaches a build. Blocker (a) stands.
2. **Hydration rebuilds `layoutDocument` from a legacy flat config** (`contract/legacyHydration.ts`),
   so a Phase 7 builder session can OPEN an old free-format client without the backend
   ever having been involved. This is a front-end only reconstruction; the stored
   `configuration` is untouched until the operator publishes.
3. **The published configuration is still signed by the backend**, so every Phase 7
   publish from a client with an existing license must re-sign (f) before the generated
   POS will activate. Nothing here performs that; the page's publish handler only stores
   the configuration. The layout-pending banner in the builder says exactly this, so the
   "saved here, not yet delivered" state is explicit.

**Storage-size caps are wired and tested in code (Phase 7.1C):** draft bytes
(`persistence/draft.ts` `DRAFT_MAX_BYTES = 4 MB`, enforced in `saveDraft`), version
history (`persistence/history.ts` `HISTORY_MAX_ENTRIES = 20`, `HISTORY_MAX_BYTES = 6 MB`,
enforced in `pushHistorySnapshot`), import bytes (`persistence/exportImport.ts`
`IMPORT_MAX_BYTES = 10 MB`), and brand-logo bytes (`utils/brandUpload.ts`
`MAX_BRAND_LOGO_BYTES = 600 KB`). A draft or snapshot that exceeds its cap is refused
(`too-large`) without touching storage; a full origin surfaces `quota, the newest
version stays restorable from memory, and a single translated warning is shown once per
stuck reason. None of these touches the backend or the signed payload; the page's
publish handler stores the configuration as before.

**No backend code was modified for Phase 7.** The deliverable that still blocks end-to-end
delivery is unchanged and is items (a) + (f): the generator dropping `layoutDocument`
and the signature covering `configuration`.

---

## Phase 8: (b) fixed, and it was worse than documented — (f) re-examined and found not live

Phase 8 is the first phase to change backend code. Both changes are additive (new flat
keys written alongside the existing ones; a read-site merge, not a schema change) and
are covered by `tests/unit/ThemeCustomizer.test.js`.

**(b) is fixed.** `ThemeCustomizer.js` now also writes `theme.businessAddress`,
`theme.businessPhone`, `theme.businessEmail`, `theme.businessWebsite`,
`theme.businessTaxId`, `theme.receiptHeader`, `theme.receiptFooter` and
`theme.printReceiptAuto` — the flat spellings `POSConfiguration.createConfig()` reads on
every page. The `businessInfo.*` / `receipt.*` sections are untouched (still written,
still the only thing `POSWithAuth.jsx`'s licence screen reads).

**(d)/(e) were worse than this file previously said.** Tracing the ACTUAL production path
(`backend/routes/pos.js`'s `/generate` route) found it fetches the license with a **raw
Prisma query**, not through `posRepository.js` — so the `rawConfig`-merge that file
performs for a *different* read path never ran here at all. The practical effect:
`ThemeCustomizer.js` was reading `config.<field>` directly off the Prisma row for EVERY
field in its `theme` object, and any field without its own column — `welcomeText`,
`sector`, `customFont`, `animationType`, `cardAnimations`, `navbarWidth`/`navbarHeight`,
`showQuickStats`, `enableTableManagement`, the `components.*` tree, and the 8 fields in
(b) above, roughly 40 fields in total — was silently `undefined` in every generated POS,
builder or legacy wizard alike. Not just a builder-output problem.

**Fix:** `ThemeCustomizer.updateAppConfig()` now merges `rawConfig` first and the typed
Prisma columns last (`{ ...rawConfig, ...configuration }`), mirroring the precedence
`posRepository.js:27-34` already uses for its own read path. This is a read-site fix, not
a schema change: no migration, no new column, no risk to `CONFIG_MODEL_FIELDS`-driven
type coercion. `posRepository.js`'s copy of this same merge is untouched and still has
the fragility (d) originally described — only the generator's read site was fixed.

**(f) was re-examined against the actual current flow and found not live.** The client
portal's "Générer" action (`usePOSGenerator.generatePOS`) always does, in order:
`licenseService.createLicense` (which attaches `configuration`, including whatever
`rawConfig` carries) → `licenseService.generateLicenseFile` (which re-fetches the license
—fresh configuration included — and signs it). There is currently **no path** in the
client-facing flow that edits an *existing, already-signed* license's configuration
without also regenerating its signature — that capability exists only in the admin panel
(`PUT /:id/configuration` + the separate `POST /:id/regenerate` action), which is a
deliberate manual admin step, not an automatic re-sign. So today, every generated POS is
signed against the configuration it shipped with; (f)'s risk is real but **dormant** — it
would only bite if a future "publish without a full regenerate" capability is added to
the builder (e.g. editing a client's POS after their license already activated). Left
unfixed on purpose: there is nothing to re-sign yet, and building a re-sign path for a
flow that does not exist would be speculative code with no way to test it honestly.

**(a) remains open, and intentionally untouched.** `layoutDocument` already survives
storage via `rawConfig` (confirmed: `licenseRepository.sanitizeConfiguration` preserves
the full payload there unconditionally). The reason it still does not reach a generated
POS is not a storage or plumbing gap anymore — it is that **no code in `pos-template/`
knows how to render a `layoutDocument`.** Every page (`Dashboard.jsx`, `Sales.jsx`, ...)
is a hardcoded React component; there is no grid-document renderer for them to read from.
Wiring `layoutDocument` further through the backend today would move data to a dead end.
This is `pos-template` work (teaching its pages to render from the contract's layout
schema), explicitly out of scope for the current phase — revisit (a) once that exists.

---

## Ship step M0 + M1 (SHIP_PLAN.md §5): what changed outside the builder

Commits `122f3c0`, `833f9e3`, `66f369b`, `d3a9af2`, `3636e2d`. No builder file changed
except this document.

- **M0, key fixes.** `ThemeCustomizer` rawConfig merge + flat business/receipt keys
  committed (`122f3c0`). `theme.fontFamily` prefers the portal's `fontFamily`; the logo
  reaches `index.html`/`public/` as the favicon (`generators/index.js` passes
  `businessLogo || logo`, `AssetManager.writeBusinessLogo` decodes the data URI);
  `PUT /:id/configuration` accepts `xl`/`full`; the template radius map has
  `full: 9999px` (`833f9e3`).
- **M1, layout delivery.** `app-config.json` gets `layout: { schemaVersion, document }`
  when `rawConfig.layoutDocument` passes `backend/utils/config/layout-document-validator.js`
  (plain object, schemaVersion in [1], < 1 MB, depth < 20, arrays < 2000, strings
  < 10 000, no `__proto__`/`constructor`/`prototype`, pages with `pageId`, `instances[]`,
  `placements{breakpoint: []}`). Otherwise a warning, no `layout` key, generation goes
  on. `EMIT_LAYOUT_DOCUMENT=false` disables it. `validate()` now hands Joi's stripped
  value on as `req.body`; `updateConfigurationSchema` allow-lists `layoutDocument`
  (`66f369b`).
- **Still true:** the template renders none of it (M2). The favicon is overwritten at
  runtime by `pos-template/index.html`'s inline branding script, which swaps the first
  icon link for initials. `PUT /:id/configuration` replaces `rawConfig` wholesale
  (`licenseRepository.updateConfiguration`), so an admin edit that omits
  `layoutDocument` drops it.
