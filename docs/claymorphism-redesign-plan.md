# Claymorphism UI Redesign Plan — KOOMPI Stock & Service

> **Status:** Draft Plan (Ready for implementation)
> **Scope:** Full-app visual refactor from clean bordered surfaces to a cohesive **Claymorphism** design system while preserving fast table scannability and form ergonomics.

---

## 1. Design Principles & Guardrails

Claymorphism relies on soft 3D "inflated clay" forms: generous rounded corners, pastel-tinted surfaces, soft outer drop shadows, and dual inner highlights/shadows (a crisp top-left inner highlight paired with a soft bottom-right inner shadow).

To keep an operational inventory, school-lab, and workshop dashboard fast to use:

1. **Clay Shells, Crisp Table Data**: Apply full Claymorphism shells (`rounded-2xl` + dual inner/outer clay shadows) to outer `TableSection`, `SurfaceSection`, KPI tiles, navigation pills, and primary CTA buttons. Keep inner `<Table>` cells airy (`py-3.5`, `text-[13px]`) with light row hover states—avoid putting heavy dual inner shadows on every individual `<td>`.
2. **Recessed vs. Raised Depth Hierarchy**:
   - **Recessed (`.clay-inset`)**: Search inputs, `TabsList` tracks, and global search trigger (`Ctrl K`).
   - **Raised (`.clay-surface`, `.clay-pill`, `.clay-btn-primary`)**: Cards, active sidebar items, primary sky-blue actions, category filter pills, and status/code chips.
3. **Padding Guard Against Shadow Clipping**: Inner toolbar pills and action buttons sit inside padded containers (`px-5 py-3.5`) so raised clay shadows are never clipped by container edges.
4. **Centralized Tokens First**: Define all clay gradients, radii, and dual shadow stacks in `src/app/globals.css` rather than duplicating inline `shadow-[...]` values across feature modules.

---

## 2. Implementation Phases

### Phase 1 — Design Tokens & Clay Utilities

**Target:** `src/app/globals.css`

- Update `--background` to a soft cool-pastel neutral (`#eef3f8`) so elevated white and pastel clay cards have clean contrast.
- Increase default radius tokens (`--radius: 1rem`) for softer card and control geometry.
- Add shared CSS utility classes:
  - `.clay-surface` / `.clay-card`: `rounded-2xl`, solid white/pastel surface, outer floating shadow (`0 10px 24px -6px rgba(15, 23, 42, 0.08)`), top-left white inner highlight (`inset 0 2px 3px rgba(255, 255, 255, 0.9)`), and bottom-right inner depth (`inset 0 -3px 6px rgba(148, 163, 184, 0.16)`).
  - `.clay-inset`: soft recessed shadow for inputs and tab containers (`inset 0 2px 5px rgba(148, 163, 184, 0.2), inset 0 -1px 2px rgba(255, 255, 255, 0.85)`).
  - `.clay-pill`: raised neutral/sky pill depth for filter tabs, active sidebar entries, and secondary pills.
  - `.clay-btn-primary`: sky-blue clay CTA styling with tactile inner highlight and active press state (`active:scale-[0.98]`).

### Phase 2 — Base UI & Shared Palette Primitives

**UI Primitives:**

- `src/components/ui/button.tsx`: Upgrade `default`, `outline`, and `secondary` variants to `rounded-xl` clay pill styling with subtle press scale (`active:scale-[0.98]`).
- `src/components/ui/card.tsx`, `src/components/ui/dialog.tsx`, `src/components/ui/dropdown-menu.tsx`: Apply `rounded-2xl` / `rounded-3xl` `.clay-surface` styling instead of flat `ring-1` outlines.
- `src/components/ui/input.tsx`, `src/components/ui/tabs.tsx`: Style `Input` and `TabsList` using `.clay-inset` (`rounded-xl`), and render active `TabsTrigger` as a raised `.clay-pill`.
- `src/components/ui/table.tsx`: Use a soft pastel header strip (`bg-slate-100/65`), generous vertical cell padding (`py-3.5 text-[13px]`), and soft row hover highlight (`hover:bg-sky-50/50`).

**Shared Palette & Badges:**

- `src/components/shared/page-palette.tsx`:
  - Update `TableSection`, `SurfaceSection`, and `PageToolbar` to `rounded-2xl` `.clay-surface` containers with `px-5 py-3.5` command/filter bars.
  - Convert `CodePill` and `rowActionClassName` into soft raised clay pills (`rounded-lg` / `rounded-full`).
- `src/components/shared/status-badge.tsx`: Convert badges to borderless `rounded-full` pastel clay chips (`px-2.5 py-1`) with crisp text contrast.
- `src/components/shared/initial-avatar.tsx`: Convert entity initials into soft circular clay discs (`h-8 w-8 rounded-full`).

### Phase 3 — App Shell (Sidebar, Header & Main Canvas)

- `src/components/layout/app-shell.tsx`: Apply the `#eef3f8` clay canvas across the viewport with `p-5 md:p-6` breathing room around floating clay panels.
- `src/components/layout/app-sidebar.tsx`:
  - Style the sidebar as a soft clay rail (`bg-[#f4f7fb]`).
  - Give the `KOOMPI Stock` brand mark a raised `rounded-xl` clay icon tile.
  - Style active nav items and active submenu links as raised `rounded-xl` `.clay-pill` entries instead of flat `ring-1` white boxes.
- `src/components/layout/top-header.tsx`:
  - Harmonize the sticky header bar with the clay canvas.
  - Turn the `Ctrl K` command search trigger into a recessed `.clay-inset` pill and the staff profile button into a raised `.clay-pill`.

### Phase 4 — Views, Dashboards & Form Workflows

- **Overview (`src/modules/overview/components/overview-view.tsx`)**:
  - Convert the 4 KPI stat tiles (`Available Units`, `Incomplete Stations`, `Open Service`, `Low Stock SKUs`) into `rounded-2xl` tactile clay cards with subtle metric-tinted clay highlights.
  - Align `Needs Action`, `School Lab Health`, and `Recent Movements` via `SurfaceSection`.
- **Inventory, Schools, Deployments, Service & Settings Lists**:
  - Update primary sky-blue CTAs, category filter pills, and Grid station cards across:
    - `src/modules/inventory/components/stock-levels-view.tsx`
    - `src/modules/inventory/components/ledger-view.tsx`
    - `src/modules/catalog/components/catalog-view.tsx`
    - `src/app/(dashboard)/components/page.tsx`
    - `src/app/(dashboard)/components/[id]/page.tsx`
    - `src/modules/parties/components/funders-view.tsx`
    - `src/modules/parties/components/schools-view.tsx`
    - `src/modules/parties/components/school-detail-view.tsx`
    - `src/modules/parties/components/station-detail-view.tsx`
    - `src/app/(dashboard)/deployments/page.tsx`
    - `src/modules/service/components/service-board.tsx`
    - `src/modules/settings/components/locations-view.tsx`
    - `src/modules/settings/components/suppliers-view.tsx`
    - `src/modules/settings/components/team-view.tsx`
- **Forms & Service Ticket Workflow**:
  - Replace remaining custom `shadow-[0_1px_2px_...]` boxes and the 5-step progress stepper with `.clay-surface` / `SurfaceSection` and `.clay-pill` across:
    - `src/modules/inventory/components/stock-in-view.tsx`
    - `src/modules/inventory/components/adjust-bulk-view.tsx`
    - `src/modules/deployments/components/new-deployment-form.tsx`
    - `src/modules/service/components/collect-faulty-form.tsx`
    - `src/modules/service/components/ticket-detail-view.tsx`

---

## 3. Verification Checklist

1. **Automated Checks**:
   - `npx next typegen`
   - `npx tsc --noEmit`
   - `npm test`
   - `npm run lint`
   - `npm run build`
2. **Visual Browser QA (`http://localhost:3000`)**:
   - Inspect `/`, `/inventory`, `/inventory/ledger`, `/schools`, `/schools/[id]`, `/schools/[id]/stations/[stationId]`, `/deployments`, `/service`, `/service/[id]`, and `/settings/locations`.
   - Confirm:
     - `0` console errors and `0` horizontal overflow on desktop viewports.
     - Crisp text legibility on pastel clay badges and buttons.
     - No shadow clipping on `.clay-pill` buttons or `.clay-surface` cards.
