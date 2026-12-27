# KOOMPI Stock & Service — Full QA Audit & Improvement Plan

**Date:** 2026-12-27  
**Branch / Commit Audited:** `staging` (`6fa4056`)  
**Environment:** Local standalone production build (`http://127.0.0.1:3100`, `DEV_AUTH_BYPASS=true`)  
**Scope:** End-to-end non-destructive browser QA across desktop (`1280×800`) and mobile (`390×844`) viewports + static codebase audit of routes, server actions, forms, exports, and accessibility.  
**Safety:** Zero database-mutating actions were submitted during testing; drafts were cleared cleanly.

---

## Executive Summary

Overall the app is **healthy and functional** — every tested route returned HTTP `200`, redirects (`/components`, `/catalog`, `/inventory/ledger`, `/settings`) worked without 404s, `/wasm/zxing_reader.wasm` loaded cleanly, and zero console errors or `>=400` API responses occurred during normal browsing.

However, the audit uncovered **42 actionable issues** across data integrity, pricing clarity, date filtering, destructive-action safety, accessibility, and mobile/desktop usability:

| Priority | Count | Focus |
| --- | --- | --- |
| **P0 — Critical / Bug** | 9 | Data/display mismatches, reversed pricing terminology, CSV injection, broken form state, filter desync |
| **P1 — Workflow & Safety** | 12 | Missing confirmations, missing negative-balance/0-scan guards, ignored filters, role UI gating |
| **P2 — UX / Human Usability** | 13 | Naming/breadcrumb mismatches, hidden export, missing `Add School`, truncated labels, unsaved-changes guards |
| **P3 — Accessibility & Mobile Polish** | 8 | Mobile avatar squish, missing direct mobile scan icon, nested buttons, missing `htmlFor`, `SheetTitle`, dead code |

---

## P0 — Critical Bugs & High-Risk Data Issues

### 1. Inverted & Inconsistent Pricing Terminology (`Price (Get In)` vs `Cost (Sale)`)
- **Severity:** Critical (high risk of reversed Profit/Loss data entry by staff)
- **Where:**
  - `src/modules/inventory/components/stock-in-view.tsx:845,860` (`Price (Get In $)` / `Cost (Sale $)`)
  - `src/modules/inventory/components/stock-levels-view.tsx:1855,1872` (table headers `Price` / `Cost`, drawer says `Buy Price` / `Sale Price`)
  - `src/modules/settings/components/stock-lists-view.tsx:658,665,673,1051,1065` (table says `Price`/`Cost`, modal says `Price (Get In $)` / `Sale Price ($)`)
  - `src/components/shared/edit-product-prices-dialog.tsx:161,190,284` (subtitle says `"Buy Price and Sale Price"`, inputs say `Price (Get In)` / `Cost (Sale)`)
  - `src/modules/reports/components/reports-view.tsx:187-188` (`Price` $270, `Cost` $290, `Profit / Loss` +$20 — visually backwards!)
  - `src/modules/deployments/components/new-deployment-form.tsx:1678,1785,3206,3245` (`Get In` / `Sale Cost`)
  - `src/components/shared/custom-segment-dialog.tsx:272` (`Sale Cost`)
  - `src/lib/csv-export.ts:394-395` (`Get In ($)` / `Cost Sale ($)`)
  - `/inventory/units/[serial]` displays `Price` as `$290.00` (Sale Price), while `/inventory` displays `Price` as `$270.00` (Buy Cost).
- **Problem:** In accounting and everyday English, **Cost** = what you pay to buy, **Price** = what you sell for (`Profit = Sale Price − Buy Cost`). Here the labels are swapped, causing confusion across 7+ screens and exports.
- **Recommended Fix:** Standardize **every** table header, form label, tooltip, modal, drawer, unit detail page, and CSV column to:
  - **`Buy Cost ($)`** (what we paid)
  - **`Sale Price ($)`** (what we charge)
  - **`Profit / Loss`** = `Sale Price − Buy Cost`

### 2. Stock In Loses `Price` & `Cost` Fields After Bulk → Serialized Item Switch
- **Severity:** Critical (broken workflow, confirmed in browser)
- **Where:** `/inventory/stock-in` (`src/modules/inventory/components/stock-in-view.tsx`)
- **Repro:** Select a Bulk item (e.g., `Mouse Pad`), which hides `Price` & `Cost` fields. Then switch back to a Serialized item (e.g., `KOOMPI Mini PC`). The `Price` & `Cost` inputs **do not reappear** until clicking **Clear** or reloading the page.
- **Recommended Fix:** Ensure `Price` & `Cost` visibility depends cleanly on `selectedItem.trackingMode` (or remain visible for bulk items too if bulk pricing is intended) and reset any conflicting hidden state on item switch.

### 3. Location & Price Mismatch on `In Repair` Unit (`KMPMINI26000001`)
- **Severity:** Critical (data display contradiction, confirmed in browser)
- **Where:** `/inventory` table & `View` drawer vs `Edit Unit` modal, `Move Unit` modal, and `/inventory/units/KMPMINI26000001`
- **Observed:**
  - `/inventory` table & `View` drawer show Location = **`Doeng Dom`** (recipient school) and `Price` = **`$270.00`**.
  - `Edit Unit`, `Move Unit`, and `/inventory/units/KMPMINI26000001` show Location = **`Inspection`** and `Price` = **`$290.00`**.
- **Recommended Fix:** Use a single authoritative location field (or explicitly render both **`Current Location: Inspection`** and **`Assigned School: Doeng Dom`**) and use the standardized **`Buy Cost` / `Sale Price`** fields everywhere.

### 4. CSV Formula Injection & Missing UTF-8 BOM
- **Severity:** Critical (security & Khmer/Unicode spreadsheet corruption)
- **Where:** `src/lib/csv-export.ts:4-15`, `src/app/api/export/route.ts:15-22`
- **Problem:** `csvEscape()` does not neutralize cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (Excel/Sheets formula execution risk). Also lacks a UTF-8 BOM (`\uFEFF`), risking garbled Khmer text when opened in Excel.
- **Recommended Fix:** Prefix dangerous leading characters with `'` before CSV quoting, and prepend `\uFEFF` in `csvResponse`.

### 5. `GlobalYearProvider` vs `DateRangeFilter` Desync & Dropped URL Filter
- **Severity:** High (silent wrong data / misleading filter UI)
- **Where:** `src/components/shared/date-range-filter.tsx:157-166`, `src/components/layout/global-year-provider.tsx:14,62-89`
- **Observed:**
  - Selecting a year (e.g., `2026`) writes `localStorage["koompi-global-year"]` and `?range=year_2026`. Sidebar navigation drops `?range=` so the header pill shows **`All time`**, while pages reading `useGlobalYear()` can stay filtered from `localStorage`.
  - On `/purchasing` and `/product`, selecting `Today` or `Last 30 days` updates the URL/header pill (`Today Dec 27, 2026`) yet leaves **all rows unfiltered**.
- **Recommended Fix:** Make URL `?range=` the single source of truth (remove silent `localStorage` shadowing), preserve `?range=` on sidebar links only where meaningful — or hide `DateRangeFilter` on routes that don't support date filtering.

### 6. Stock Count Location-Switch Bug, `NaN` Variance & Zero-Scan Save
- **Severity:** High (data-corruption risk in physical warehouse counts)
- **Where:** `src/modules/inventory/components/stocktake-view.tsx:132-161,221-226,383-385`
- **Observed:**
  - Switching Location resets `countedMap` but leaves `scanInput` filled with the previous location's serials (turning them all into "Unexpected Serials").
  - Empty/non-numeric/negative `Real Count` can yield `NaN` or negative `Diff` without inline validation.
  - **`Save Count` is enabled on initial load with `0/47` scanned** — one accidental click can mark 47 units missing.
  - Saving does not clear `scanInput` / `countedMap`.
- **Recommended Fix:** Clear (or confirm-clear) `scanInput` on location change, validate non-negative integers, disable `Save Count` when no serials/bulk counts are entered (or require explicit confirmation when missing > 0 or `applyAdjustments` is checked), and reset state after save.

### 7. Bulk Adjust Allows Negative Balances, `Delta = 0`, and Blank Reason
- **Severity:** High (data-integrity risk, confirmed in browser)
- **Where:** `src/modules/inventory/components/adjust-bulk-view.tsx:37-52`
- **Observed:** Entering `-999` on `Mouse Pad` (current `109`) previewed `Resulting Balance: -890` while **`Apply Adjustment` remained enabled**. Same for `Delta = 0` and empty `Reason`.
- **Recommended Fix:** Enforce client + server validation: integer `delta !== 0`, `currentQty + delta >= 0`, required non-empty `Reason`, plus a confirmation dialog on large negative adjustments and a `Cancel` button next to `Apply Adjustment`.

### 8. `Reports` & `Activity Audit` Silently Ignore Global `DateRangeFilter`
- **Severity:** High (misleading numbers for management, confirmed in browser)
- **Where:** `src/app/(dashboard)/audit-log/page.tsx:27-32`, `/reports` (`src/modules/reports/components/reports-view.tsx`)
- **Observed:**
  - On `/reports?range=today`, every KPI card and all 3 tables stayed 100% identical to `All time`.
  - On `/audit-log?tab=movements&range=today`, `Stock Movements` filtered down to `4 entries`, while `Activity Audit` still displayed all `87 events` (including Dec 25–26).
- **Recommended Fix:** Pass `dateFilter` to `listAuditLogs` and `/reports` queries (or clearly label static/snapshot cards like current stock valuation as **"Current Snapshot"** and hide/disable the date filter when non-applicable).

### 9. Unbounded Full-Table Queries on Every Dashboard Navigation
- **Severity:** High (performance & scalability bug)
- **Where:** `src/app/(dashboard)/layout.tsx:22-46`
- **Problem:** Every SSR navigation runs unlimited `findMany` across 5 tables (`deployment`, `serviceTicket`, `purchaseOrder`, `stockMovement`, `itemCatalog`) just to compute `availableYears`.
- **Recommended Fix:** Replace with a single `SELECT DISTINCT EXTRACT(YEAR ...)` SQL query (or cache with `unstable_cache` / periodic revalidation).

---

## P1 — Workflow Logic, Safety & Functional Gaps

| # | Area / File | Issue | Recommended Fix |
| --- | --- | --- | --- |
| 10 | `/funders` (`Edit Contacts`) | Edit dialog omits the Funder **`Name`** field — typos like `"Unknow"` cannot be corrected in the UI. | Add editable `Name *` field to the Funder edit dialog. |
| 11 | `/inventory` (`Edit Unit`) | Pressing `Escape` does **not** close `Edit Unit · KOOMPI Mini PC` (only `Cancel` closes it). | Ensure the dialog uses the standard closable `Dialog` `onOpenChange` binding for `Esc`. |
| 12 | `/purchasing` (PO rows & Receive modal) | Clicking a PO row does nothing (cannot view full ETA or multi-line PO items; `"ETA 202..."` is truncated). `openReceiveModal` omits `po.supplier?.name` (`purchasing-view.tsx:161-173`). New PO lines default `orderedQty` to `"0"`. `Create Order` is enabled while empty. Receive location dropdown showed 5 blank options in accessibility tree. No PO cancel/edit flow. | Add expandable row or PO detail drawer; pass `po.supplier?.name`; default `orderedQty` to `"1"`; disable `Create Order` until valid; clean empty `<option>` items; add Cancel PO flow. |
| 13 | `/team` (`team-view.tsx:147-178`) | Inline **Role** dropdown and **Deactivate** button fire immediately with **no confirmation dialog** — including on the currently logged-in Admin account (`self-demotion` / `self-lockout` risk if another admin exists). | Add a confirmation dialog on role change and deactivate/activate; block or extra-confirm acting on your own account. |
| 14 | `/product` & `/locations` Delete buttons (`stock-list-shared.tsx:216-226,358-380`, `locations-view.tsx:255-271`) | Delete buttons look muted when items/categories/brands/location types are in use (`Core` or `Used > 0`), yet **`disabled=false` / `aria-disabled=null`** — clicking triggers a failing server call with **no confirm dialog**. `locations-view.tsx` also passes `force: target.isSystem \|\| !target.canDelete`. | Truly disable (`disabled={!row.canDelete}`) protected/in-use items with a tooltip explaining why; add a confirm dialog for valid deletes; prevent deleting system locations. |
| 15 | Immediate destructive/reversal actions (`deployments-view.tsx:349-359`, `return-unit-button.tsx:18-27`, `service-step-actions.tsx:820-833`) | **Mark Returned** (entire deployment), **Return to Stock** (single unit), and **Remove Repair Part** execute immediately with **no confirmation dialog**. | Wrap all 3 in a concise confirm dialog showing the exact item/deployment affected. |
| 16 | Role-based UI gating (`app/(dashboard)/layout.tsx:15`) | Server actions enforce roles, but client pages don't receive `staff.role`. Non-admins can fill out entire forms before getting `"Forbidden: Insufficient permissions."` on submit. | Pass `staff.role` via context in `AppShell`; hide/disable restricted buttons with tooltips; guard `/team` server-side if admin-only. |
| 17 | `/reports` export query param (`reports-view.tsx:97`, `export/route.ts:37`) | Links to `/api/export?type=inventory` (works only because `export/route.ts` falls through unknown `type` to `stockBalance`, while Overview uses `type=stock`). | Update Reports link to `type=stock`, and return HTTP `400` for unknown `type` values. |
| 18 | `/reports` Bulk Valuation | `Bulk Value` displays **`$0.00` across `144 pcs`**, and `/inventory` shows `Stock Value: —` for `Keyboard & Mouse Set` (`35 pcs`, Sale Price `$10.00`). | Clarify whether valuation uses Buy Cost or Sale Price, and display `"Missing Buy Cost"` warning badge instead of misleading `$0.00` when cost is unset. |
| 19 | `/service/new` Photo input | `<input type="file">` has empty `accept=""` (allows selecting non-image files in OS picker), and the form has no explicit `Cancel` / `Back` button. | Set `accept="image/*"` and add a `Cancel` button back to `/service`. |
| 20 | `/service` (`service/page.tsx:23-26`) | `listServiceTickets(dateFilter)` respects date filter, while `getServiceStepCounts()` is unfiltered. Also on `/`, Service KPI showed `0 open` under `?range=today` while **`"+1 wk"` delta badge** stayed stale. | Pass `dateFilter` to step counts / KPI delta (or label clearly as `"All open"`). |
| 21 | Print cleanup (`delivery-note-sheet.tsx:62-78`) | Relies solely on `afterprint`; on browsers where `afterprint` is skipped on fast cancel (e.g., iOS Safari), `#koompi-print-root` and body print classes can stay stuck. | Add idempotent `matchMedia("print")` + timeout fallback cleanup. |

---

## P2 — UX & Human Usability Improvements

### 22. Navigation, Breadcrumbs & Naming Standardization
Standardize these mismatched terms so new staff don't have to guess:
- **`Stock Lists`** (sidebar/search) vs **`Stock Levels`** (breadcrumb & heading on `/inventory`) → pick **one** (recommend **`Stock Lists`** or **`Inventory`**).
- **`Purchasing`** sits in the top ungrouped sidebar section, yet its breadcrumb says **`Inventory > Purchasing`** → move under `INVENTORY` group or remove `Inventory >` prefix.
- **`/inventory/adjust`**: breadcrumb says `Adjust Qty`, heading says `Adjust Quantity`, no sidebar/quick link.
- **`/inventory/stocktake`**: URL is `/stocktake`, UI says `Stock Count`, Step 1 heading says `"Serial Count"` while Step 2 says `"Step 2: Count Bulk Items"` → rename Step 1 to `"Step 1: Count Serialized Units"`. Also change pre-filled `Note` (`"Monthly physical warehouse cycle count"`) to a `placeholder`.
- **`/product`**: sidebar says `Product`, Stock In links to it as **`Manage Lists`**.
- **`/team`**: sidebar/breadcrumb say `Team`, heading says **`Staff & Roles`**.
- **`Deploy` vs `Deliver`**: routes/sidebar/buttons say `Deployments` / `Deploy Out` / `Save Deployment`, while confirmation actions say **`Confirm Deliver`**. Pick a clear pair (e.g., `Create Deployment` → `Confirm Delivery (Signed)`).
- **`/deployments/new` Step 3** is named **`Check List`**, which sounds like a physical verification checklist, when it is actually a **Pricing & Discount** review → rename to **`Pricing & Total`**.
- **`/inventory/stock-in` top-right `Save` button** competes visually with bottom `Save & Close` / `Save & Add Another` → rename top button to **`Save Draft`**.
- **Detail breadcrumbs** omit the current entity on `/schools/[id]`, `/funders/[id]`, `/deployments/new`, and `/service/[id]` (`Service > Overview`!). Show the actual name/code (e.g., `Service > FIX2026_0001`).

### 23. Overview `Grouped` Toggle Is Counterintuitive
- **Where:** `/` History table
- **Observed:** Toggling **`Grouped`** ON **increased** visible rows from `43` to `58` instead of collapsing/grouping them.
- **Recommended Fix:** Flip the label/default behavior (e.g., `"Expand units"` vs `"Compact"` / `"Grouped"` actually showing fewer rows).

### 24. Hidden Export on `/inventory` & Missing Export on `Activity Audit`
- **Where:** `/inventory`, `/audit-log` (`Activity Audit` tab)
- **Observed:** `/inventory` hides `Export` inside `Select` mode (users must click `Select` → select rows to export!). `Activity Audit` has no CSV export at all.
- **Recommended Fix:** Add a visible top-right `Export CSV` button on `/inventory` (matching Overview/Audit Log/Reports) and add export support to `Activity Audit`.

### 25. Missing `Add School` Button on `/schools`
- **Where:** `src/modules/parties/components/schools-view.tsx:110,198-212`
- **Problem:** Staff have to know to navigate to `Manage → Locations` and pick type `School Lab` to add a school.
- **Recommended Fix:** Add an **`+ Add School`** button right on `/schools` (or link directly to the pre-opened create dialog).

### 26. Tab State Not Persisted in URL
- **Where:** `/product`, `/locations`, `/audit-log` (`Activity Audit` stays stuck at `?tab=movements`!)
- **Recommended Fix:** Sync tab switches via `router.replace` with `?tab=` so refreshing or sharing a link preserves the active tab.

### 27. Raw Database IDs & Truncated Diffs in `Activity Audit`
- **Where:** `/audit-log` (`Activity Audit` tab)
- **Observed:** Columns truncate (`"DEPLOYMENT CANCEL..."`, `"After: count: 2 · serials: [01234567..."`) and expose raw CUIDs (`locationId: cmxor9w0s00003wppmwdinezk`) with **no detail modal** to inspect full before/after diffs.
- **Recommended Fix:** Resolve IDs to human names (location/school/item names) where possible and open a clean slide-over/modal on row click showing the full diff.

### 28. Missing `beforeunload` Unsaved-Changes Guard on Other Forms
- **Where:** `/purchasing` (New PO dialog), `/service/new`, `/inventory/stocktake`, `/inventory/adjust`
- **Problem:** Only `/deployments/new` and `/inventory/stock-in` save drafts; accidental refresh/tab close on the other forms silently discards input.
- **Recommended Fix:** Add a shared `useUnsavedChangesWarning(isDirty)` hook on long forms, and consider draft persistence for `/service/new` and `/inventory/stocktake`.

### 29. Unit Detail References Are Plain Text Instead of Links
- **Where:** `/inventory/units/[serial]`
- **Observed:** Order (`DEP-...`) and Service Ticket (`FIX2026_0001`) references are plain text.
- **Recommended Fix:** Link them directly to `/deployments?q=...` (or deployment modal) and `/service/[id]`.

### 30. Duplicate/Inconsistent Test-Style Brands & Categories in Dropdowns
- **Where:** `/inventory/stock-in`, `/product` (`Brands` tab)
- **Observed:** Case-inconsistent brand names (`"koompi"` vs `"KOOMPI"`, `"logitech"`, `"tp-link"`) and test entries (`"test"`, `"barcode test"`).
- **Recommended Fix:** Enforce case-insensitive uniqueness on Brand/Category creation (`LOWER(name)` check) and clean up seed/test data before production.

### 31. `DateRangeFilter` Does Not Reset Pagination & Shows on Non-Filtered Pages
- **Where:** `src/components/layout/top-header.tsx:132`, `src/components/shared/date-range-filter.tsx:149-193`
- **Recommended Fix:** Hide/disable `DateRangeFilter` on pages that ignore dates (`/inventory`, `/inventory/stock-in`, `/inventory/adjust`, `/inventory/stocktake`, `/schools`, `/funders`, `/locations`, `/team`, `/settings/appearance`, `/deployments/new`, `/service/{new,inspect,notify,repair,return}`), and delete `page` query param inside `handleApply()`.

### 32. `AlertsPanel` `"Send Now"` Button Guard
- **Where:** `src/modules/settings/components/alerts-panel.tsx:113`
- **Problem:** Allows clicking while `loadingPreview` is true.
- **Recommended Fix:** `disabled={!anyChannelReady || sending || loadingPreview}`.

### 33. Truncated Placeholders & Cramped `/deployments` Table at `1280×800`
- **Where:** `/deployments` (Order IDs `KMP2026_0...`, Type badges `Sc...` / `Do...`, Discount `-$290....`), `/schools`, `/deployments`, `/service`, `/service/inspect`, `/locations` search inputs (`"Search school, province, cont"`).
- **Recommended Fix:** Shorten verbose search placeholders (e.g. `"Search schools..."`, `"Search orders..."`) and give `/deployments` slightly tighter cell padding / move secondary actions into the `...` menu on `<1440px`.

### 34. Desktop `main` Width Exceeds `1280px` Viewport When Sidebar Expanded
- **Where:** Observed on `/`, `/purchasing`, `/product`, `/locations`, `/team`, `/settings/appearance` at `1280×800` (`aside 240px` + `main 1324px` = `1564px`).
- **Recommended Fix:** Audit flex/grid children inside `AppShell` and table wrappers to ensure every page wraps wide tables inside `overflow-x-auto` containers so the outer layout never overflows `100vw`.

---

## P3 — Accessibility, Mobile UX & Code Hygiene

### 35. Mobile (`390×844`) — Squished User Avatar in Top Header
- **Where:** `src/components/layout/top-header.tsx:140-154`
- **Observed:** On all mobile pages, the top-right profile avatar is compressed horizontally.
- **Recommended Fix:** Add `shrink-0` to the avatar trigger and image/circle element, and add `aria-label={`Account menu for ${staff.name}`}`.

### 36. Mobile (`390×844`) — No Direct Barcode Scan Button in Top Header
- **Where:** `src/components/layout/top-header.tsx:122-130`
- **Problem:** Desktop shows the Scan icon directly inside the header search bar; mobile users must tap Search first, then tap Scan.
- **Recommended Fix:** Add a compact `ScanBarcode` icon button next to the Search icon on mobile (`md:hidden`) that opens `QuickScanDialog` directly in camera mode.

### 37. Mobile (`390×844`) — `/service` Header Shows `"Overview"` Instead of `"Service"`
- **Where:** `src/components/layout/top-header.tsx` + `nav-config.ts:179-180`
- **Recommended Fix:** For `/service`, show `"Service"` on narrow screens (or render `title: "Service"` when on the Service overview root).

### 38. Mobile (`390×844`) — `/inventory/stock-in` Footer Wrapping & `/inventory` Row Tap
- **Observed:** On Stock In mobile, `Cancel` wraps onto its own row above `Save & Add Another` / `Save & Close (0)`. On `/inventory`, tapping a table row scrolls instead of opening the drawer unless `View` is tapped.
- **Recommended Fix:** Make footer buttons a clean full-width stack on mobile (`Save & Close` primary on top) and keep `View` easy to reach (or allow tapping the S/N/name cell to open the drawer).

### 39. Invalid Nested Buttons & Duplicate Descriptions on `/settings/appearance`
- **Where:** Theme preset cards on `/settings/appearance`
- **Observed:** Each theme card is a `<button>` wrapping an inner `<button>` (`Switch to ...`) and renders its description text twice.
- **Recommended Fix:** Change the outer card wrapper to a `<div>` (with keyboard handling or make only the button interactive) and remove the duplicate description text.

### 40. Broken External Avatar Image on `/team`
- **Where:** `/team` (`Chheang` / `chheng@koompi.com` — blank white avatar circle from `storage.koompi.cloud`)
- **Recommended Fix:** Add an `onError` fallback on staff avatar `<img>` elements to display the user's initials circle instead of a blank circle.

### 41. Missing `SheetTitle` & `Label htmlFor` Pairings
- **Where:**
  - `src/components/layout/app-shell.tsx:41-54` (mobile sidebar `SheetContent` missing `<SheetTitle className="sr-only">Navigation Menu</SheetTitle>`)
  - Missing `htmlFor`/`id` pairings across `team-view.tsx`, `locations-view.tsx`, `stock-list-shared.tsx`, `adjust-bulk-view.tsx`, `stocktake-view.tsx`, `funders-view.tsx`, `stock-in-view.tsx`, `stock-levels-view.tsx`, `stock-lists-view.tsx`
  - Missing `*` indicator on required fields (`adjust-bulk-view.tsx:90,101`, `stock-list-shared.tsx:400`, `stock-lists-view.tsx:1007`).

### 42. Persist Sidebar Collapse, Fix Table Header Casing & Remove Dead Code
- Persist `collapsed` state in `app-shell.tsx:25` to `localStorage`/cookie so it survives page reloads.
- Align `TableHead` casing in `purchasing-view.tsx:946,963,973` (`normal-case tracking-normal` → match sibling tables).
- Remove unused `src/modules/inventory/components/ledger-view.tsx`.
- Change `inventory/page.tsx:21` `?tab=ledger` to redirect directly to `/audit-log?tab=movements` (avoid double redirect through `/inventory/ledger`).
- Clean up obsolete `revalidatePath` calls pointing to `/catalog`, `/components`, and `/inventory/ledger`.

---

## Suggested Implementation Roadmap

1. **Sprint 1 — Data Integrity & Security (High Impact, Low Risk)**
   - Fix Stock In bulk → serialized `Price`/`Cost` disappearing bug (#2).
   - Fix Bulk Adjust negative/zero/blank validation (#7) & Stock Count location switch + 0-scan guard (#6).
   - Fix CSV formula injection + UTF-8 BOM (#4) and Reports export param `type=stock` (#17).
   - Fix `In Repair` unit location/price consistency (#3) & `Edit Unit` `Esc` closing (#11).
   - Add Funder `Name` field to `Edit Contacts` (#10).
2. **Sprint 2 — Terminology & Filter Trustworthiness**
   - Global rename: **`Price (Get In)` / `Cost (Sale)` → `Buy Cost` / `Sale Price`** everywhere (#1).
   - Unify `DateRangeFilter` / `GlobalYearProvider` + wire `/reports` & `Activity Audit` or hide filter where unused (#5, #8, #20, #31).
   - Replace unbounded `layout.tsx` `findMany` queries with distinct SQL year query (#9).
   - Fix `Overview` `Grouped` toggle (#23) and navigation/breadcrumb naming mismatches (#22).
3. **Sprint 3 — Human Safety, Workflows & Polish**
   - Add confirmation dialogs on destructive/role-change/return/remove actions (#13, #14, #15) + true `disabled` states.
   - Pass `staff.role` for client-side UI gating (#16).
   - Add `+ Add School` on `/schools` (#25), top-level Export on `/inventory` + `Activity Audit` (#24), URL-synced tabs (#26), clickable detail links (#29), and PO detail view (#12).
   - Add `useUnsavedChangesWarning` hook on long forms (#28) and fix `Activity Audit` raw IDs/diff modal (#27).
4. **Sprint 4 — Mobile, Desktop Overflow & Accessibility**
   - Fix `1280×800` layout overflow & `/deployments` cramping (#33, #34).
   - Fix mobile squished avatar (#35), add direct mobile scan icon (#36), fix `/service` mobile header label (#37).
   - Fix nested buttons on `/settings/appearance` (#39), avatar `onError` fallback (#40), `SheetTitle` + `htmlFor` pairings (#41), and dead code cleanup (#42).

---

## Resolution Status

- **Commit `f1b26b8` (`staging`):** Fixed #1 (`Buy Cost` / `Sale Price` standardization), #2 (Stock In pricing fields always visible), #4 (CSV formula-injection neutralization + UTF-8 BOM), #6 (Stock Count guards & location-switch reset), #7 (Bulk Adjust validation & negative-balance confirmation), #8 (`Reports` snapshot label & `Activity Audit` date filter), #9 (SQL `SELECT DISTINCT EXTRACT(YEAR ...)` in `DashboardLayout`), #10 (editable Funder `Name *`), #13/#14/#15 (confirmation dialogs + truly disabled protected delete buttons), #17 (`/api/export?type=stock` + HTTP `400` on unknown type), #18 (`Unpriced` bulk valuation label), #19 (`Cancel` on `/service/new`), #22 (breadcrumbs & naming), #24 (top-level Export on `/inventory`), #25 (`+ Add School` button on `/schools`), #26 (URL-synced tabs), #29 (clickable Order link on Unit Detail), #31 (hide `DateRangeFilter` on non-filtered pages + reset `page`), #32 (`AlertsPanel` `loadingPreview` guard), #33 (shortened search placeholders), #35/#36/#37 (mobile avatar `shrink-0`, direct mobile Scan button, `/service` mobile header), #39 (Appearance card nested button + duplicate description fix), #40 (`InitialAvatar` `onError` fallback), #41 (`SheetTitle`), #42 (persisted sidebar collapse, table header casing, direct ledger redirect, removed unused `ledger-view.tsx`).
- **Commit `93aebd7` (`staging`):** Fixed #3 (`In Repair` unit `Current Location` + `Assigned School` + `Buy Cost / Sale Price`), #11 (`Edit Unit` `Esc` close verified), #12 (PO Detail Dialog + disabled `Create Order` guard), #23 (Overview `Compact` / `All rows` toggle), #24/#27 (`Activity Audit` CSV export + Detail Dialog), #28 (`useUnsavedChangesWarning` hook), #16 (`StaffRoleProvider` / `useStaffRole()` UI gating), #33/#34 (`2xl:table-fixed` on dense tables).
- **Follow-up QA Polish Pass (`staging`):** Added Cancel PO flow (`#12`), derived `GlobalYearProvider` strictly from URL `?range=` (`#5`), passed `dateFilter` to `getServiceStepCounts` (`#20`), added `matchMedia("print")` + timeout cleanup fallback (`#21`), deep-linked `/schools` → `/locations?create=school` (`#25`), resolved raw CUIDs to human-readable names in `Activity Audit` (`#27`), extended `useStaffRole()` to `/locations`, `/product`, and `/inventory/stock-in` (`#16`), unified `Confirm Delivery` wording (`#22`), stacked Stock In mobile footer (`#38`), added `htmlFor`/`*` pairings (`#41`), and removed obsolete `revalidatePath` calls (`#42`). Case-insensitive Brand/Category uniqueness (`#30`) and Service Ticket links on Unit Detail (`#29`) were already enforced in `ledger.service.ts`, `settings.service.ts`, and `unit-detail-view.tsx`.

