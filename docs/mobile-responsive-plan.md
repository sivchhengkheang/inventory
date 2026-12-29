# Mobile Responsive Implementation Plan — KOOMPI Stock & Service

> **Status:** Plan (Ready to execute phase by phase)
> **Branch:** `staging`
> **Scope:** Optimize the mobile experience (`< 768px`) to feel like a native mobile app while keeping the desktop layout (`md:` / `lg:` / `xl:` / `2xl:`), routes, APIs, business logic, and print sheets unchanged.

---

## Guardrails & Execution Rules

1. **Preserve Desktop & Print:** Keep desktop classes strictly behind `md:` / `lg:` / `xl:` / `2xl:` breakpoints. Never modify print-only tables (`delivery-note-sheet.tsx`, `service-note-sheet.tsx`) or `@media print` rules in a way that breaks PDF/print output.
2. **Respect Multi-Style Themes:** The app supports `modern`, `flat`, `clay`, and `classic` via `data-layout-style` in `src/app/globals.css`. Reuse existing theme classes and tokens (`ui-header`, `ui-sidebar`, `ui-nav-active`, `border-slate-200/85`, `bg-white`, `clay-surface`) for new mobile chrome and cards.
3. **No Business Logic Changes:** Keep all routes, server actions, Prisma queries, Zod schemas, auth role gates, and selection/bulk handlers intact.
4. **One Phase at a Time:** After completing each phase, run `npm run typecheck`, `npm run lint`, and targeted verification before moving to the next phase. Update checkboxes below as items complete.
5. **Known E2E Conflict to Resolve in Phase 6:** `e2e/mobile-responsive.spec.ts` currently asserts that `/product` and `/inventory` render horizontally scrolling `<table-container>` elements at `375px` (`scrollWidth > clientWidth`). Update those assertions when converting tables to stacked mobile cards.

---

## Phase Overview

| Phase | Focus | Primary Files |
| --- | --- | --- |
| **Phase 1** | Shell, Safe Areas, Sticky Bottom Nav & Drawer Polish | `src/app/layout.tsx`, `src/app/globals.css`, `src/components/layout/*` |
| **Phase 2** | Touch Targets (44px), iOS Auto-Zoom Fix (16px) & Bottom-Sheet Modals | `src/components/ui/*`, `src/components/shared/responsive-filter-tabs.tsx`, `date-range-filter.tsx`, `table-pagination.tsx`, `styled-select.tsx` |
| **Phase 3** | Reusable Mobile Card Primitives & Batch A Tables (Core Flows) | `src/components/shared/mobile-record-card.tsx`, `overview-view.tsx`, `stock-levels-view.tsx`, `deployments-view.tsx`, `service-board.tsx` |
| **Phase 4** | Batch B Tables (Purchasing, Parties & Unit Detail) | `purchasing-view.tsx`, `schools-view.tsx`, `school-detail-view.tsx`, `funders-view.tsx`, `funder-detail-view.tsx`, `station-detail-view.tsx`, `unit-detail-view.tsx` |
| **Phase 5** | Batch C Tables & Remaining Form/Grid Tweaks (Admin, Audit, Reports) | `stocktake-view.tsx`, `unified-log-view.tsx`, `reports-view.tsx`, `stock-lists-view.tsx`, `stock-list-shared.tsx`, `locations-view.tsx`, `team-view.tsx`, `appearance-view.tsx`, `new-deployment-form.tsx` |
| **Phase 6** | E2E Tests, Visual QA & Final Verification | `e2e/mobile-responsive.spec.ts`, full check suite |

---

## Phase 1 — App Shell, Safe Areas & Bottom Navigation

**Goal:** Native-feeling mobile navigation shell with safe-area support, zero root horizontal overflow, uncrowded sticky header, and touch-friendly drawer.

- [ ] **Root overflow & safe-area utilities**
  - `src/app/layout.tsx`:
    - Keep existing `viewportFit: "cover"` (lines 29–33).
    - Add `overflow-x-hidden` to `html` and `body` (ensure `@media print` in `globals.css` still overrides cleanly).
  - `src/app/globals.css`:
    - Add mobile helper utilities (or Tailwind arbitrary values) for `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)`, and `env(safe-area-inset-right)`.
- [ ] **Create `src/components/layout/mobile-bottom-nav.tsx`**
  - Visible only on mobile (`md:hidden print:hidden`).
  - Fixed to bottom (`fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)]`) reusing `.ui-header` / solid backdrop styling so it matches all 4 layout styles (`modern`, `flat`, `clay`, `classic`).
  - 5 evenly spaced items (each `min-h-14` / ≥ 44×44px tap area, clear icon + short 11px label, active indicator matching brand teal/navy):
    1. **Overview** → `/`
    2. **Stock** → `/inventory`
    3. **Deploy** → `/deployments`
    4. **Service** → `/service` (with compact `openTicketsCount` badge when `> 0`)
    5. **More** → button calling `onOpenMobileMenu()` to open the existing slide-out `Sheet` drawer
  - Reuse route-active matching logic from `app-sidebar.tsx` (consider extracting `isRouteActive` into `nav-config.ts`).
- [ ] **Wire bottom nav & safe-area spacing in `src/components/layout/app-shell.tsx`**
  - Render `<MobileBottomNav openTicketsCount={openTicketsCount} onOpenMore={() => setMobileOpen(true)} />` inside the dashboard shell.
  - Add bottom padding to `<main>` so scrolled content is never hidden behind the sticky bottom nav bar:
    `pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-6`
  - Add safe-area top/bottom padding to the slide-out drawer `<SheetContent>` (lines 74–86): `pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]`.
- [ ] **Compact & uncrowded `src/components/layout/top-header.tsx`**
  - Keep `sticky top-0 z-30`, add safe-area top padding (`pt-[env(safe-area-inset-top)]` with inner `h-14` bar).
  - Enlarge mobile-only icon tap targets (`Menu`, `Search`, `ScanBarcode`, avatar trigger) from `size-7`/`h-9` to `size-11 md:size-7` (or `min-h-11 min-w-11 md:min-h-0 md:min-w-0`) without overflowing `375px`.
  - Prevent header crowding when `DateRangeFilter` is shown (`/`, `/deployments`, `/service`, `/audit-log`, `/inventory/ledger`): on `< sm`, render the trigger as compact icon/short label or keep horizontal spacing tight so title + icons + avatar never wrap or clip.
- [ ] **Touch-friendly drawer items in `src/components/layout/app-sidebar.tsx`**
  - Update `NavLink` / collapsible parent button heights to `min-h-11 md:h-8` (and nested items `min-h-10 md:h-7.5`) so drawer links meet comfortable tap target sizing on mobile without changing desktop density.

**Phase 1 verification:**
- Run `npm run typecheck && npm run lint`.
- Check at `375×812` that header has zero clipping/overflow, bottom nav is visible and switches routes cleanly, **More** opens drawer, and desktop `1440×900` is unchanged (no bottom nav).

---

## Phase 2 — Touch Targets, iOS Auto-Zoom Fix & Bottom-Sheet Modals

**Goal:** Eliminate iOS input auto-zoom, enforce ≥ 44×44px mobile tap targets in shared primitives, convert dialogs/detail drawers into thumb-friendly bottom sheets/full-screen views on mobile, and fix cramped modal grids.

### 2.1 Prevent iOS Auto-Zoom (`>= 16px` on `< 768px`)
- [ ] Add a clean mobile-only CSS safeguard in `src/app/globals.css` inside `@media (max-width: 767px)` or fix overrides directly:
  - Note: Base `src/components/ui/input.tsx` (line 11) and `src/components/ui/textarea.tsx` (line 9) already have `text-base md:text-sm`, **but ~117 call sites** pass `text-xs` or `text-sm` in `className`, which `tailwind-merge` uses to strip `text-base`.
  - Update shared input components first:
    - `src/components/ui/select.tsx` (`SelectTrigger` line 43): `text-base md:text-sm`
    - `src/components/shared/styled-select.tsx` (`SelectTrigger` line 48): `text-base md:text-xs`
    - `src/components/ui/command.tsx` (`CommandInput` line 82): `text-base md:text-sm`
    - `src/components/shared/responsive-filter-tabs.tsx` (`SelectTrigger` line 74): `text-base md:text-xs`
  - Add a base CSS rule in `src/app/globals.css` (inside `@layer base` or `@media (max-width: 767px)`) ensuring `input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select` never compute `< 16px` on `< 768px`, **and/or** replace `text-xs`/`text-sm` overrides on inputs with `text-base md:text-xs` / `text-base md:text-sm` in touched files. *(Using the `@media (max-width: 767px)` rule guarantees zero missed overrides across all ~117 call sites while leaving desktop untouched!)*

### 2.2 Slide-Up Bottom-Sheet & Full-Screen Modals
- [ ] **`src/components/ui/dialog.tsx`**
  - Update `DialogContent` (lines 53–57) so on `< sm`:
    - Anchors to bottom edge as a rounded slide-up bottom sheet (`inset-x-0 bottom-0 top-auto left-auto translate-x-0 translate-y-0 max-w-none w-full rounded-t-2xl rounded-b-none max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))]`), with slide-in-from-bottom animation.
    - Keeps exact centered dialog styling on `sm:` and up (`sm:top-1/2 sm:left-1/2 sm:right-auto sm:bottom-auto sm:-translate-x-1/2 sm:-translate-y-1/2 sm:max-w-lg sm:rounded-3xl sm:p-6`).
    - Optional `mobileFullScreen?: boolean` prop for large multi-step or preview dialogs (`h-dvh max-h-dvh rounded-none` on `< sm`).
  - **Fix `DialogFooter` bleed bug** (line 105): change `-mx-6 -mb-6` to `-mx-4 -mb-4 rounded-b-none sm:-mx-6 sm:-mb-6 sm:rounded-b-3xl` + bottom safe-area padding on mobile.
  - Enlarge dialog close button hit area on mobile (`size-10 sm:size-7`).
- [ ] **Tall / preview / scanner dialogs** — pass `mobileFullScreen` or override cleanly on `< sm`:
  - `src/modules/deployments/components/deployments-view.tsx` (lines 1130, 1241 — delivery note previews)
  - `src/modules/deployments/components/new-deployment-form.tsx` (line 3968 — preview)
  - `src/components/shared/barcode-scanner-dialog.tsx` (line 698 — camera view)
  - `src/components/shared/quick-scan-dialog.tsx` (line 495 — camera view)
  - `src/modules/service/components/service-step-actions.tsx` (line 1831 — service slip)
  - `src/components/shared/proof-photo-field.tsx` (line 171 — photo viewer)
- [ ] **`src/components/ui/sheet.tsx`**
  - Add safe-area bottom padding for `side="bottom"` and top/bottom safe-area padding for `side="left"` / `side="right"`.
- [ ] **Unit detail drawer** in `src/modules/inventory/components/stock-levels-view.tsx` (lines 1587–1590):
  - Make mobile-friendly full-height sheet (`w-full sm:max-w-md`) with safe-area padding and comfortable 44px action buttons in the footer (lines 1708–1782).

### 2.3 Touch Targets (`>= 44×44px` on mobile)
- [ ] `src/components/ui/button.tsx`: add mobile-friendly minimum height (`min-h-11 md:min-h-0` on `default`/`sm`/`lg`, or dedicated mobile touch sizing while carefully avoiding breaking tiny inline table/chip buttons — verify icon-only buttons like `icon-sm` get `size-10 sm:size-7` or `min-h-11 min-w-11 sm:min-h-0 sm:min-w-0` where appropriate).
- [ ] `src/components/ui/input.tsx` & `src/components/ui/select.tsx`: `h-11 md:h-9` (and `SelectTrigger` `data-[size=sm]:h-10 md:data-[size=sm]:h-8`, `SelectItem` `min-h-11 md:min-h-0 py-2.5 md:py-1`).
- [ ] `src/components/shared/styled-select.tsx`: `h-11 md:h-9`.
- [ ] `src/components/shared/responsive-filter-tabs.tsx`: mobile dropdown trigger `!h-11 md:!h-8.5` and `SelectItem` `min-h-11`.
- [ ] `src/components/shared/table-pagination.tsx` & `src/components/ui/pagination.tsx`: pagination buttons `size-10 sm:size-7`, rows-per-page trigger `!h-10 sm:!h-7.5`.
- [ ] `src/components/shared/date-range-filter.tsx`: preset buttons & day cells `min-h-10 sm:min-h-0` / `h-9 sm:h-7` on mobile; make calendar popup scrollable inside viewport if short screen.
- [ ] **5 raw `<input type="checkbox">` sites** — increase visual box (`h-5 w-5 md:h-4 md:w-4`) and wrap in generous padded clickable `<label>` (`min-h-11`):
  - `src/modules/inventory/components/stocktake-view.tsx:429`
  - `src/modules/service/components/service-step-actions.tsx:771`
  - `src/modules/service/components/service-step-actions.tsx:1937`
  - `src/components/shared/custom-segment-dialog.tsx:411`
  - `src/components/shared/barcode-scanner-dialog.tsx:1078`

### 2.4 Non-Responsive Multi-Column Grids
- [ ] `src/modules/inventory/components/stock-levels-view.tsx`:
  - Line 1624: `grid-cols-1 sm:grid-cols-3` (or keep compact 3-col if values fit; verify at 375px with currency formatting)
  - Lines 1851, 1921, 2012, 2048: `grid-cols-1 sm:grid-cols-2`
- [ ] `src/modules/purchasing/components/purchasing-view.tsx`:
  - Line 752: `grid-cols-1 sm:grid-cols-2`
- [ ] `src/modules/audit/components/unified-log-view.tsx`:
  - Line 837: `grid-cols-1 sm:grid-cols-2`
- [ ] Audit `OverviewStrip` (`src/components/shared/page-palette.tsx:299`), `overview-view.tsx:337`, and inline `grid-cols-2` KPI strips (`deployments-view.tsx:615`, `new-deployment-form.tsx:2058,3172`, `ticket-detail-view.tsx:213`): keep `grid-cols-2` only where numbers/labels fit cleanly without truncation at `375px`, otherwise switch to `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`.

**Phase 2 verification:**
- Run `npm run typecheck && npm run lint && npm test`.
- Spot-check dialogs, selects, pagination, date picker, and form inputs on `375×812` — confirm inputs compute `>= 16px`, bottom sheets align cleanly with zero horizontal bleed, and desktop `1440×900` modals remain centered and unchanged.

---

## Phase 3 — Mobile Card Component & Batch A Tables (Core Daily Flows)

**Goal:** Build one clean, reusable mobile card pattern and convert the highest-traffic daily workflow tables (5 tables) so phones never pinch-and-zoom or scroll sideways.

### Pattern
```tsx
{/* Mobile cards (< 768px) */}
<div className="divide-y divide-slate-100 md:hidden">
  {rows.map((row) => (
    <MobileRecordCard ... />
  ))}
</div>

{/* Desktop table (>= 768px) — unchanged */}
<div className="hidden md:block">
  <Table ...>...</Table>
</div>
```

- [ ] **Create `src/components/shared/mobile-record-card.tsx`**
  - Lightweight, composable building blocks styled to match the existing hairline card system:
    - `MobileCardList` — `divide-y divide-slate-100 md:hidden`
    - `MobileRecordCard` — full-width tappable card (`min-h-[72px]`, `px-4 py-3.5`, optional `href` or `onClick`, optional `selected` highlight `bg-sky-50/80`, trailing chevron when navigable)
    - Slots/layout: **Title/Code** (left) + **StatusBadge** (right), compact **metadata row** (2–4 key facts: date, qty, location, school/holder), and optional **actions row** (`min-h-10` buttons for Edit/Move/Delete/View).
- [ ] **Batch A conversions (5 tables):**
  1. `src/modules/overview/components/overview-view.tsx` (line 841 — recent movements table)
     - Show movement item/title, movement type badge, status badge, date, and tap-to-open link.
  2. `src/modules/inventory/components/stock-levels-view.tsx` (lines 1165 & 1412 — 2 tables)
     - **Preserve selection mode & bulk actions!** In selection mode, tapping a card toggles selection with a clear checkmark indicator.
     - Outside selection mode, tapping a serialized unit card opens the detail drawer; bulk item card shows SKU/name, qty, min stock warning, location, and Adjust/Action button.
  3. `src/modules/deployments/components/deployments-view.tsx` (line 783 — deployments list)
     - Show deployment number, school/recipient, status badge, handover date, unit/set count, and tap-to-open preview/details.
  4. `src/modules/service/components/service-board.tsx` (line 496 — ticket list view)
     - Show ticket number, unit/serial, holder/school, stage/status badge, collected date, and tap-to-open `/service/[id]`.
     - For Kanban mode (`grid md:grid-cols-5`, line 398), ensure mobile scrolls vertically by stage or adds stage jump chips so cards stay full width and scannable.

**Phase 3 verification:**
- `npm run typecheck && npm run lint && npm test`.
- Check `/`, `/inventory`, `/deployments`, `/service` at `375×812` (cards visible, no sideways table scroll, selection mode works) and `1440×900` (tables unchanged).

---

## Phase 4 — Batch B Tables (Purchasing, Parties & Unit Detail)

**Goal:** Convert all 12 tables across Purchasing, Schools, Funders, Stations, and Unit Detail views.

- [ ] `src/modules/purchasing/components/purchasing-view.tsx` (3 tables):
  - Line 1310 (Purchase Orders list): PO code, supplier, status badge, order date, total/qty, tap to inspect/receive.
  - Line 1578 (Suppliers list): supplier name, contact/phone, order count, edit/view action.
  - Line 2046 (PO items inside detail modal): item name, ordered vs. received qty, unit price.
- [ ] `src/modules/parties/components/schools-view.tsx` (line 228): school name, province, lab/item counts, tap to `/schools/[id]`.
- [ ] `src/modules/parties/components/school-detail-view.tsx` (line 632): deployed items/stations list, serial/code, status badge, tap to station/unit.
- [ ] `src/modules/parties/components/funders-view.tsx` (line 378): funder name, contact/stats, tap to `/funders/[id]`.
- [ ] `src/modules/parties/components/funder-detail-view.tsx` (2 tables):
  - Line 177: funded deployments/items summary.
  - Line 275: funded units/movements breakdown.
- [ ] `src/modules/parties/components/station-detail-view.tsx` (2 tables):
  - Line 466: station assigned hardware units.
  - Line 579: station service/activity history.
- [ ] `src/modules/inventory/components/unit-detail-view.tsx` (2 tables):
  - Line 339: movement/transfer history.
  - Line 383: service/repair history.

**Phase 4 verification:**
- `npm run typecheck && npm run lint && npm test`.
- Spot-check `/purchasing`, `/schools`, `/funders`, a school/funder/station detail page, and a unit detail page at `375×812` and `1440×900`.

---

## Phase 5 — Batch C Tables (Admin, Audit, Reports & Secondary)

**Goal:** Convert the remaining 14 tables so the entire application has consistent mobile card UX (leaving only the 2 print-only sheets and appearance preview table untouched or explicitly compact).

- [ ] `src/modules/inventory/components/stocktake-view.tsx` (2 tables):
  - Line 446 (units/items to count — preserve checkbox selection & count inputs with `>= 44px` height)
  - Line 514 (stocktake summary/history)
- [ ] `src/modules/audit/components/unified-log-view.tsx` (2 tables):
  - Line 473 (Stock Movements): movement type badge, item/serial link, qty delta, from/to location, date.
  - Line 668 (Audit Log): action badge, entity/actor, summary, timestamp, tap to open detail dialog.
- [ ] `src/modules/reports/components/reports-view.tsx` (3 tables):
  - Line 184, Line 241, Line 295 (each card displays label/entity, primary metric/qty, secondary breakdown, status/date).
- [ ] `src/modules/settings/components/stock-lists-view.tsx` (2 tables):
  - Line 684 (catalog items list — name, SKU, category, stock/pricing, edit action).
  - Line 968 (secondary stock list table).
- [ ] `src/modules/settings/components/stock-list-shared.tsx` (line 288): lookup entries (label, usage count, actions).
- [ ] `src/modules/settings/components/locations-view.tsx` (line 372): location name, type badge, school/province metadata, edit action.
- [ ] `src/modules/settings/components/team-view.tsx` (line 442): staff avatar/name, email/ID, role badge, status, edit/actions.
- [ ] `src/modules/deployments/components/new-deployment-form.tsx` (line 3239): deployment review/summary table (compact stacked item cards inside review step).
- [ ] `src/modules/settings/components/appearance-view.tsx` (line 270): tiny theme-preview mockup table — keep as scaled desktop preview card (`overflow-x-auto` or `hidden sm:block` with compact card hint) so it continues illustrating the chosen table theme cleanly.

*(Explicitly excluded — print layouts only: `src/components/shared/delivery-note-sheet.tsx:226` and `src/components/shared/service-note-sheet.tsx:190`.)*

**Phase 5 verification:**
- `npm run typecheck && npm run lint && npm test`.
- Spot-check `/product`, `/locations`, `/team`, `/audit-log`, `/reports`, `/inventory/stocktake`, `/deployments/new` at `375×812` and `1440×900`.

---

## Phase 6 — E2E Updates, Visual QA & Final Checks

**Goal:** Lock in mobile guarantees with automated tests and confirm zero regressions across desktop and build.

- [ ] **Update `e2e/mobile-responsive.spec.ts`:**
  - Keep zero-horizontal-overflow assertions across all dashboard routes at `375×812`.
  - Add assertions verifying:
    - Sticky bottom navigation bar is visible on mobile (`< 768px`) and hidden on desktop (`1440×900`).
    - Tapping **More** opens the slide-out navigation drawer.
    - Replace the old horizontal-table overflow assertions on `/product` and `/inventory` (lines 63–106) with assertions verifying mobile record cards are visible and desktop `<Table>` is hidden on `375px` (and visible on `1440×900`).
    - Inputs inside modals/forms compute `font-size >= 16px` on `375×812`.
    - Primary nav/header/bottom-nav interactive buttons meet `height >= 44px` on `375×812`.
    - Dialogs render within viewport bounds (`width <= 375`, bottom-anchored, no `DialogFooter` bleed).
  - Capture updated screenshots for manual visual review (`375×812` and `1440×900`).
- [ ] **Run full verification suite:**
  - `npm run typecheck`
  - `npm run lint`
  - `npm test`
  - `npm run build`
  - `npx playwright test e2e/mobile-responsive.spec.ts`
- [ ] Commit and push completed changes to `staging`.

---

## Inventory Reference (Exact Table Count)

| Module | File | Table Line(s) | Phase |
| --- | --- | --- | --- |
| Overview | `src/modules/overview/components/overview-view.tsx` | 841 | Phase 3 |
| Inventory | `src/modules/inventory/components/stock-levels-view.tsx` | 1165, 1412 | Phase 3 |
| Deployments | `src/modules/deployments/components/deployments-view.tsx` | 783 | Phase 3 |
| Service | `src/modules/service/components/service-board.tsx` | 496 | Phase 3 |
| Purchasing | `src/modules/purchasing/components/purchasing-view.tsx` | 1310, 1578, 2046 | Phase 4 |
| Parties | `src/modules/parties/components/schools-view.tsx` | 228 | Phase 4 |
| Parties | `src/modules/parties/components/school-detail-view.tsx` | 632 | Phase 4 |
| Parties | `src/modules/parties/components/funders-view.tsx` | 378 | Phase 4 |
| Parties | `src/modules/parties/components/funder-detail-view.tsx` | 177, 275 | Phase 4 |
| Parties | `src/modules/parties/components/station-detail-view.tsx` | 466, 579 | Phase 4 |
| Inventory | `src/modules/inventory/components/unit-detail-view.tsx` | 339, 383 | Phase 4 |
| Inventory | `src/modules/inventory/components/stocktake-view.tsx` | 446, 514 | Phase 5 |
| Audit | `src/modules/audit/components/unified-log-view.tsx` | 473, 668 | Phase 5 |
| Reports | `src/modules/reports/components/reports-view.tsx` | 184, 241, 295 | Phase 5 |
| Settings | `src/modules/settings/components/stock-lists-view.tsx` | 684, 968 | Phase 5 |
| Settings | `src/modules/settings/components/stock-list-shared.tsx` | 288 | Phase 5 |
| Settings | `src/modules/settings/components/locations-view.tsx` | 372 | Phase 5 |
| Settings | `src/modules/settings/components/team-view.tsx` | 442 | Phase 5 |
| Deployments | `src/modules/deployments/components/new-deployment-form.tsx` | 3239 | Phase 5 |
| Settings | `src/modules/settings/components/appearance-view.tsx` | 270 *(preview only)* | Phase 5 |

**Total:** 31 module `<Table>` usages (29 converted to mobile cards + 1 preview kept compact + 1 review step) — plus 2 print-only sheets excluded (`delivery-note-sheet.tsx:226`, `service-note-sheet.tsx:190`).
