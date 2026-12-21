# KOOMPI Hardware Stock, Deployment, Inspection & Repair System

## Production Docker

Build and run the production image, supplying the public app URL and database/auth settings at runtime:

```sh
docker build \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="your-supabase-anon-key" \
  -t stock-management .
docker run --name stock-management \
  -p 3000:3000 \
  -e APP_URL="https://inventory.koompi.cloud" \
  -e DATABASE_URL="your-production-database-url" \
  -e DIRECT_URL="your-production-direct-database-url" \
  stock-management
```

The container listens on `0.0.0.0:3000` by default. Change the container port by setting `PORT` and publishing the matching port (for example, `-p 8080:8080 -e PORT=8080`). `APP_URL` should be the externally reachable URL, including the scheme and any non-default port. Configure Supabase settings as build arguments because `NEXT_PUBLIC_` values are embedded into the client bundle during the build.

## 1. Purpose & Vision: Why Build This System?

KOOMPI does not just store hardware in a local warehouse—the company manages hardware across its **entire real-world lifecycle**:

1. **Suppliers → KOOMPI Warehouse:** Receiving components and spare parts, checking quality, and holding inventory.
2. **KOOMPI → Funders → Schools (Labs):** Selling/allocating **Desktop Mini Stations** to **Funders (Sponsors)** who deploy them into **School Computer Labs**.
3. **Schools → KOOMPI Workshop (Inspection, Fix & Warranty Replacement):** Tracking individual components inside each school lab, collecting faulty components back to KOOMPI for diagnosis, determining whether an item can be **repaired** or **replaced with a new unit (1-year warranty)**, informing the school, and returning a working component to the exact lab station.

### Core Problems This System Solves

- **Full Visibility ("Where is every component right now?"):** Always know whether a specific Mini PC, Monitor, or peripheral is in KOOMPI stock, in transit, installed at _School X → Lab 1 → Station #05_, on KOOMPI's inspection/repair bench, or scrapped.
- **Component-Level Tracking Inside Stations:** A Desktop Mini Station is made of multiple parts (Mini PC, Monitor, Keyboard, Mouse, Power Adapter, etc.). Tracking at the **component level** lets KOOMPI remove, repair, or replace a single broken part without losing track of the rest of the station.
- **Accurate Ownership vs. Location:** Separate **who funded/bought the station (`Funder`)** from **where it is physically located (`Location` / `School` / `Lab`)**, so warranty checks, school lab health, and funder reports stay accurate even after repairs or replacements.
- **Structured Warranty & Inspection Workflow:** Enforces KOOMPI's actual service process—**collect faulty item → inspect & check 1-year warranty → inform school (Fix vs. Replace New) → execute & return to lab**.
- **Long-Term Maintainability:** Built for KOOMPI's internal team first, using an immutable stock ledger, clear domain boundaries, and modular data models so features can grow without rewriting the core.

---

## 2. Scope & Users (Phase 1: KOOMPI Internal Team)

The system is built for **KOOMPI’s internal operations** first (no external School or Funder logins initially, though their records are structured cleanly for future reporting/portals):

- **Inventory / Warehouse Staff:** Receive supplier stock, manage component quantities and serial numbers, prepare school deployments, and process warranty replacements.
- **Operations / Sales Coordinators:** Record Funder purchases/sponsorships, assign deployments to Schools and Labs, communicate inspection outcomes (Fix vs. Replace) to schools, and track delivery/return handovers.
- **Technicians:** Inspect collected faulty components, diagnose root causes, verify 1-year warranty eligibility, perform repairs, consume spare parts from stock, and run QC before returning items.
- **Admin / Management:** Monitor stock levels, lab health across schools, warranty replacement rates, and repair turnaround times.

---

## 3. Core Concepts & Domain Model

### A. Unified Location Hierarchy

Every physical item lives in a single **Location Tree**, answering _"Where is it?"_ uniformly:

- **KOOMPI HQ**
  - `Main Stockroom` (new components & spare parts)
  - `Staging / Assembly` (stations being prepared for school deployment)
  - `Inspection & Repair Bench` (faulty items brought back from schools)
  - `Refurbished / Tested Stock` (repaired items ready for reuse)
  - `Scrap / RMA Holding` (condemned or supplier-return items)
- **In Transit**
  - `Outbound to School` / `Inbound from School`
- **School (`School`)**
  - `Computer Lab 1`, `Computer Lab 2`, etc. (`Lab`)
  - _(Optional)_ `School Local Spares`

### B. Stations & Component-Level Tracking

Instead of treating a Desktop Mini Station as one indivisible black box, each station in a school lab is modeled as a **Station Slot (`LabStation`)** holding **Components (`ComponentUnit` / bulk accessories)**:

- **Serialized Components** (tracked individually by Serial Number / Asset Tag):
  - Mini PC
  - Monitor
  - _(Any other high-value serialized unit, e.g., UPS / Network Switch)_
- **Component / Accessory Items** (serialized or bulk depending on SKU policy):
  - Keyboard, Mouse, Power Adapter, HDMI/Display Cables, RAM/SSD spare parts.

When a **Monitor** at `School A → Lab 1 → Station 04` fails:

- Only that **Monitor** is detached from `Station 04` and moved to `In Transit` → `KOOMPI Inspection Bench`.
- `Station 04` keeps its Mini PC, Keyboard, and Mouse intact and clearly shows status `Incomplete / Waiting for Monitor`.

### C. Funder vs. School Attribution

- **Funder (`Funder`):** The buyer/sponsor who purchased the stations (e.g., _Funder Batch #2026-04_).
- **School & Lab (`School`, `Lab`):** Where the stations are placed and used.
- **1-Year Warranty Clock:** Attached to the **Deployment / Handover Date** for each station/component so technicians and coordinators immediately see whether a returned item is within its **1-year warranty**.

---

## 4. Core Business Workflows

### Workflow 1: Stock In (Suppliers → KOOMPI Warehouse)

1. Receive components and spare parts from a **Supplier** (with PO/invoice reference, unit cost, and supplier warranty info).
2. Register **serialized components** individually (scanning/entering serial numbers) and **bulk parts** by quantity.
3. Record an immutable `StockMovement` (`IN`) into `KOOMPI Main Stockroom`.

### Workflow 2: Deployment / Stock Out (KOOMPI → Funder → School Lab)

1. Record a **Funder Order / Sponsorship Batch** (Funder, target School, target Lab, number of Desktop Mini Stations).
2. Allocate components from `Main Stockroom` to build each **Lab Station** (e.g., `Station 01` to `Station 20`).
3. Confirm handover/delivery to the **School Lab**:
   - All allocated components update location to `School → Lab`.
   - **1-Year Warranty** period starts on the handover/deployment date (`warranty_start`, `warranty_end = +1 year`).
   - Record `StockMovement` (`DEPLOY_OUT`).

### Workflow 3: Faulty Item Collection, Inspection, School Notification & Fix/Replace

Unlike immediate on-site swaps, KOOMPI follows an **inspect-first warranty workflow**:

1. **Report & Collect from School:**
   - A school reports an issue with a component at a specific lab station (e.g., Mini PC won't boot at _School A → Lab 1 → Station 07_).
   - Create a **Service / Inspection Ticket**.
   - Detach the faulty component from `Station 07` (station status becomes `Needs Component / Pending Service`) and move the component to `Inbound from School` → `KOOMPI Inspection Bench`.
2. **Inspection & 1-Year Warranty Check:**
   - Technician diagnoses the problem and checks whether the component is **within the 1-year warranty** (and whether damage is covered under warranty vs. misuse/out-of-warranty).
   - Technician recommends a resolution:
     - **`FIX` (Repairable):** Can be repaired at KOOMPI workshop.
     - **`REPLACE_NEW` (1st-Year Warranty Replacement):** Cannot be reliably repaired (or replacement is faster/required under 1st-year warranty) → issue a brand-new component from KOOMPI stock.
     - **`OUT_OF_WARRANTY` (Optional branch):** Beyond 1 year or excluded damage → quote/approve paid repair or replacement.
3. **Notify School & Confirm Decision:**
   - Ticket records `school_notified_at`, the message/decision shared with the school (`Can Fix` or `Replace with New Unit`), and any school confirmation notes.
4. **Execute Resolution:**
   - **Path A — Fix (Repair):**
     - Technician repairs the component, consuming any needed spare parts from `KOOMPI Main Stockroom` (`REPAIR_CONSUME`).
     - Component passes **QC / Testing**.
     - Component moves to `Outbound to School` → returns to `School A → Lab 1 → Station 07` (`In Use`).
   - **Path B — Replace New (1st-Year Warranty):**
     - Select a **new component** of the matching item/spec from `KOOMPI Main Stockroom`.
     - Link `Old Component` ↔ `New Component` in a `ReplacementRecord` (carrying over the station slot and Funder/School attribution).
     - Move the **new component** to `Outbound to School` → `School A → Lab 1 → Station 07`.
     - Move the **old faulty component** to `Scrap / RMA Holding` (to claim vendor RMA, salvage working parts back to stock, or dispose).

---

## 5. Component Lifecycle & Service Ticket State Machines

### Component Physical & Operational Status

```mermaid
stateDiagram-v2
    [*] --> InStock: Stock In from Supplier
    InStock --> InTransitOut: Allocated & Shipped to School
    InTransitOut --> Deployed: Handed Over to School Lab
    Deployed --> InTransitIn: Collected for Inspection
    InTransitIn --> Inspecting: Arrived at KOOMPI Bench
    Inspecting --> InRepair: Decision = Fix
    Inspecting --> Scrapped_RMA: Decision = Replace New (Faulty Retired)
    InRepair --> QC_Testing: Repair Done
    QC_Testing --> InRepair: Failed QC
    QC_Testing --> InTransitOut: Passed QC (Return to School)
    QC_Testing --> RefurbishedStock: Retained in KOOMPI Stock
    Scrapped_RMA --> [*]
```

### Service / Inspection Ticket Flow

```mermaid
flowchart TD
    A[1. Issue Reported at School Lab] --> B[2. Faulty Component Collected to KOOMPI]
    B --> C[3. Technician Inspection & 1-Year Warranty Check]
    C --> D{4. Decision & Notify School}
    D -->|Fixable| E[5a. Repair & Consume Spare Parts]
    E --> F[6a. QC Pass]
    F --> G[7a. Return Repaired Component to School Station]
    D -->|Replace Under 1-Year Warranty| H[5b. Allocate New Replacement from Stock]
    H --> I[6b. Link Old ↔ New & Mark Old for RMA/Scrap]
    I --> J[7b. Deliver New Component to School Station]
```

---

## 6. Key Design Principles for Maintainability

1. **Ledger-Based Inventory (`StockMovement`)**
   - Never overwrite stock quantities silently. Every change (`IN`, `DEPLOY_OUT`, `COLLECT_IN`, `REPAIR_CONSUME`, `WARRANTY_REPLACE_OUT`, `RETURN_TO_SCHOOL`, `SALVAGE_IN`, `ADJUSTMENT`, `SCRAP`) is an append-only ledger entry.
2. **Catalog vs. Physical Component Instances**
   - Separate `ItemCatalog` (what a product is, e.g., _"KOOMPI Mini PC v2"_, _"22-inch IPS Monitor"_) from `ComponentUnit` (a specific physical device with a serial number, location, status, and warranty dates).
3. **Atomic Multi-Step Transactions**
   - Operations like **Deploying a Station**, **Consuming Repair Parts**, and **Issuing a Warranty Replacement** run inside database transactions so inventory counts, component locations, and ticket statuses never go out of sync.
4. **Clean Modular Domain Structure**
   - Keep code organized by business domain:
     - `catalog/` — Item definitions, categories, suppliers
     - `parties/` — Funders, schools, labs, stations
     - `inventory/` — Locations, stock levels, immutable stock ledger
     - `components/` — Serialized component registry, history, warranty dates
     - `deployments/` — Funder batches, lab station assembly, handovers
     - `service/` — Inspection tickets, school notification log, repairs, part usage, replacements
     - `auth/` — Internal KOOMPI staff accounts, roles, audit logs

---

## 7. Core Data Model

| Entity                | Purpose                                                    | Key Fields                                                                                                                                                                                                                                                                                                     |
| :-------------------- | :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Supplier**          | Hardware & spare-part vendors                              | `id`, `name`, `contact_info`, `rma_terms`                                                                                                                                                                                                                                                                      |
| **Funder**           | Buyer/sponsor funding stations                             | `id`, `name`, `organization`, `contact_info`                                                                                                                                                                                                                                                                   |
| **School**            | Recipient school institution                               | `id`, `name`, `province`, `address`, `focal_person`, `phone`                                                                                                                                                                                                                                                   |
| **Location**          | Unified tree (HQ rooms, Transit, School Labs)              | `id`, `name`, `type` (`HQ_STOCK`, `REPAIR_BENCH`, `TRANSIT`, `SCHOOL_LAB`, `SCRAP`), `parent_id`, `school_id`                                                                                                                                                                                                  |
| **LabStation**        | A workstation desk/seat inside a School Lab                | `id`, `location_id` (Lab), `station_code` (e.g., `LAB1-01`), `funder_id`, `deployment_id`, `status` (`ACTIVE`, `INCOMPLETE`, `RETIRED`)                                                                                                                                                                       |
| **ItemCatalog**       | Product / part blueprint (SKU)                             | `id`, `sku`, `name`, `category`, `tracking_mode` (`SERIALIZED`, `BULK`), `min_stock_level`                                                                                                                                                                                                                     |
| **ComponentUnit**     | Individual serialized component                            | `id`, `item_id`, `serial_number`, `asset_tag`, `status`, `location_id`, `station_id` (nullable), `funder_id` (nullable), `warranty_start`, `warranty_end`                                                                                                                                                     |
| **Deployment**        | Delivery batch from KOOMPI to a School Lab                 | `id`, `deployment_no`, `funder_id`, `school_id`, `lab_location_id`, `handover_date`, `warranty_months` (default `12`), `notes`                                                                                                                                                                                |
| **StockMovement**     | Immutable audit ledger of all movements                    | `id`, `item_id`, `component_unit_id` (nullable), `from_location_id`, `to_location_id`, `movement_type`, `quantity`, `reference_type`, `reference_id`, `performed_by`, `created_at`                                                                                                                             |
| **ServiceTicket**     | Tracks collection, inspection, school notice & fix/replace | `id`, `ticket_no`, `school_id`, `station_id`, `component_unit_id`, `reported_issue`, `collected_at`, `warranty_eligible` (bool), `inspection_notes`, `decision` (`PENDING`, `FIX`, `REPLACE_NEW`, `OUT_OF_WARRANTY`), `school_notified_at`, `school_notification_note`, `status`, `technician_id`, `closed_at` |
| **RepairPartUsage**   | Spare parts consumed while fixing a component              | `id`, `service_ticket_id`, `item_id`, `component_unit_id` (nullable), `quantity`, `unit_cost`, `stock_movement_id`                                                                                                                                                                                             |
| **ReplacementRecord** | Links old faulty unit to new warranty unit                 | `id`, `service_ticket_id`, `old_component_id`, `new_component_id`, `replacement_type` (`FIRST_YEAR_WARRANTY`, `PAID`), `created_at`                                                                                                                                                                            |

---

## 8. Step-by-Step Implementation Plan

Each phase builds vertically and leaves the system testable before moving to the next phase.

### Phase 0 — Project Setup, Database & App Shell

- [ ] **Step 0.1:** Initialize **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **shadcn/ui**, **lucide-react**, and **Zod**
- [ ] **Step 0.2:** Connect **Supabase (PostgreSQL)** and define `prisma/schema.prisma` (Catalog, Parties, Locations, LabStations, ComponentUnits, Deployments, StockMovements, ServiceTickets, RepairPartUsage, ReplacementRecords, Staff Users)
- [ ] **Step 0.3:** Run initial Prisma migration and create `prisma/seed.ts` (KOOMPI HQ locations: `Main Stockroom`, `Staging`, `Inspection & Repair Bench`, `Refurbished Stock`, `Scrap / RMA`, `In Transit`, plus initial Admin & sample SKUs)
- [ ] **Step 0.4:** Set up internal staff authentication via **Supabase Auth** (`/login`) and role guards (`Admin`, `Warehouse`, `Coordinator`, `Technician`)
- [ ] **Step 0.5:** Build the **AppShell** (collapsible Left Sidebar + Persistent Top Header with breadcrumbs, `Ctrl + K` search trigger, context action button, user badge) and shared UI components (`DataTable`, `StatusBadge`, `SerialInput`, `ConfirmDialog`)

### Phase 1 — Catalog, Stock In/Out & Movement Ledger

- [ ] **Step 1.1:** Build `/settings/*` screens for managing the **Location Tree**, **Suppliers**, and **Internal Team**
- [ ] **Step 1.2:** Build **Item Catalog (`/catalog`)** for Serialized & Bulk SKUs (Mini PC, Monitor, Keyboard, Mouse, Power Adapter, Spare Parts) with low-stock thresholds
- [ ] **Step 1.3:** Implement atomic `ledger.service.ts` (`prisma.$transaction`) for append-only `StockMovement` entries and non-negative stock validation
- [ ] **Step 1.4:** Build **Inventory (`/inventory`)** with tabs (`Stock Levels | Movement Ledger | Stock In`) including scanner-friendly batch serial entry (`Enter` to append)
- [ ] **Step 1.5:** Build **Components (`/components` & `/components/[id]`)** for serial lookup and full lifecycle/location timeline

### Phase 2 — Funders, Schools, Labs & Station Deployments

- [ ] **Step 2.1:** Build **Funders (`/funders`)** and **Schools & Labs (`/schools`)** management screens
- [ ] **Step 2.2:** Implement `deploy.service.ts` and **New Deployment (`/deployments/new`)** to create a Funder batch, generate `LabStation` slots (`LAB1-01..N`), allocate components from stock, log `DEPLOY_OUT` movements, and start the **1-year warranty** clock on handover date
- [ ] **Step 2.3:** Build **School Detail (`/schools/[id]`)** featuring the visual **Lab Station Grid** + List toggle and right-side **Station Drawer** (attached components, 1-year warranty countdown, quick `Collect Faulty` action)

### Phase 3 — Collection, Inspection, School Notice, Fix & 1-Year Warranty Replacement

- [ ] **Step 3.1:** Implement `ticket.service.ts` and **Collect Faulty (`/service/new`)** to detach a broken component from its `LabStation` (marking station `INCOMPLETE`), move it to `Inbound` → `Inspection Bench`, and create a `ServiceTicket`
- [ ] **Step 3.2:** Build **Service Board (`/service`)** with status tabs (`Open | Inspecting | Waiting Return | Closed`) and **Ticket Detail (`/service/[id]`)** with the **5-step progress bar** (`Collected → Inspected → School Notified → Fix / Replace → Returned`)
- [ ] **Step 3.3:** Implement `inspection.service.ts` with automatic **1-year warranty eligibility** check (`warranty.ts`), technician diagnosis (`FIX` vs. `REPLACE_NEW` vs. `OUT_OF_WARRANTY`), and **School Notification** logging (`school_notified_at` + notes)
- [ ] **Step 3.4:** Implement `repair.service.ts` (**Path A — Fix**): consume spare parts from `Main Stockroom` (`REPAIR_CONSUME`), record QC pass, and return the repaired component to its original `LabStation` (`RETURN_TO_SCHOOL`)
- [ ] **Step 3.5:** Implement `replacement.service.ts` (**Path B — Replace New**): allocate a brand-new component from stock (`WARRANTY_REPLACE_OUT`), create `ReplacementRecord` (Old ↔ New), route the old unit to `Scrap / RMA`, and attach the new unit to the `LabStation`

### Phase 4 — Overview Action Queue, Search, Export & Verification

- [ ] **Step 4.1:** Build the **Overview (`/`)** action queue: 4 compact stat tiles, **Needs Action** tabs (`Pending Inspection`, `Need School Notice`, `Low Stock`), and **Recent Movements**
- [ ] **Step 4.2:** Wire up **Global Quick Search (`Ctrl + K`)** across Serial Numbers, Ticket IDs, Schools, and SKUs
- [ ] **Step 4.3:** Add **CSV Export (`/api/export`)** for inventory balances, school lab asset lists, and service/warranty history
- [ ] **Step 4.4:** Add unit/integration tests for `warranty.ts`, `ledger.service.ts`, and atomic deploy/fix/replace transactions, then verify end-to-end workflows

---

## 9. Confirmed Tech Stack

| Layer                | Technology                           | Purpose                                                             |
| :------------------- | :----------------------------------- | :------------------------------------------------------------------ |
| **Framework**        | **Next.js (App Router, TypeScript)** | Full-stack application (UI + Server Actions + Route Handlers)       |
| **UI Components**    | **shadcn/ui**                        | Accessible, customizable component primitives                       |
| **Styling**          | **Tailwind CSS**                     | Utility-first styling & responsive layout                           |
| **Icons**            | **lucide-react**                     | Consistent UI & status iconography                                  |
| **Database**         | **Supabase (PostgreSQL)**            | Relational storage, ACID transactions, Auth & file Storage          |
| **ORM & Migrations** | **Prisma**                           | Type-safe queries, `prisma.$transaction(...)`, versioned migrations |
| **Validation**       | **Zod**                              | Shared input validation for forms and Server Actions                |

### Why Supabase (PostgreSQL) + Prisma?

- **Strict Relational Integrity:** Enforces foreign keys across `Funder`, `School`, `Location`, `LabStation`, `ComponentUnit`, `StockMovement`, and `ServiceTicket`.
- **Atomic Transactions:** `prisma.$transaction(...)` ensures multi-step operations (like deploying 20 stations or executing a 1-year warranty replacement) either succeed completely or roll back cleanly.
- **Supabase Auth & Storage:** Ready for internal KOOMPI staff login and optional photo/document attachments (e.g., damaged hardware photos, signed handover sheets).

---

## 10. Planned Project File Structure

Keep `src/app/` thin (routing & page composition only) and place domain rules and database logic inside `src/modules/`:

```text
stock-management/
├── README.md                          # System specification & architecture doc
├── next.config.ts
├── tailwind.config.ts
├── components.json                    # shadcn/ui configuration
├── package.json
├── .env.local                         # DATABASE_URL, DIRECT_URL, SUPABASE keys
│
├── prisma/
│   ├── schema.prisma                  # PostgreSQL data model (Catalog, Parties, Inventory, Service)
│   ├── migrations/                    # Versioned Prisma SQL migrations
│   └── seed.ts                        # Seed KOOMPI HQ locations (Stockroom, Bench, Scrap, Transit)
│
└── src/
    ├── app/                           # Next.js App Router (thin pages & API routes)
    │   ├── layout.tsx                 # Root layout, fonts & Toaster
    │   ├── globals.css                # Tailwind CSS & shadcn theme variables
    │   ├── (auth)/
    │   │   └── login/page.tsx         # Internal KOOMPI staff login
    │   ├── (dashboard)/               # Protected internal workspace
    │   │   ├── layout.tsx             # Auth guard + AppShell (Sidebar & Header)
    │   │   ├── page.tsx               # Overview: stock alerts, open tickets, lab health
    │   │   ├── inventory/
    │   │   │   ├── page.tsx           # Stock levels & quick Stock In
    │   │   │   ├── stock-in/page.tsx  # Receive from suppliers (serialized & bulk)
    │   │   │   └── movements/page.tsx # Immutable StockMovement audit ledger
    │   │   ├── catalog/
    │   │   │   └── page.tsx           # Item SKUs (Mini PC, Monitor, Keyboard, Spare Parts)
    │   │   ├── components/
    │   │   │   ├── page.tsx           # Search all physical serialized components
    │   │   │   └── [id]/page.tsx      # Full location, warranty & service history of 1 unit
    │   │   ├── deployments/
    │   │   │   ├── page.tsx           # Funder → School Lab deployment batches
    │   │   │   └── new/page.tsx       # Create deployment & assign LabStations/components
    │   │   ├── schools/
    │   │   │   ├── page.tsx           # Schools list & overall lab health
    │   │   │   └── [id]/page.tsx      # Labs & LabStations grid (Active vs. Incomplete)
    │   │   ├── funders/
    │   │   │   └── page.tsx           # Funders / sponsors & sponsored labs
    │   │   ├── service/               # Collection, inspection, school notice, fix & replace
    │   │   │   ├── page.tsx           # Service ticket pipeline board
    │   │   │   ├── new/page.tsx       # Report & collect faulty component from a LabStation
    │   │   │   └── [id]/page.tsx      # Inspection, 1-yr warranty check, school notice, Fix/Replace
    │   │   └── settings/
    │   │       ├── locations/page.tsx # Location tree management
    │   │       ├── suppliers/page.tsx # Hardware & RMA suppliers
    │   │       └── team/page.tsx      # Internal KOOMPI staff accounts & roles
    │   └── api/
    │       ├── health/route.ts        # Health check endpoint
    │       └── export/route.ts        # CSV/Excel export for stock & school lab reports
    │
    ├── modules/                       # Domain-driven business logic + feature UI
    │   ├── catalog/
    │   │   ├── catalog.service.ts     # Prisma queries & SKU/supplier rules
    │   │   ├── catalog.actions.ts     # Server Actions (Zod + role check)
    │   │   ├── catalog.schema.ts      # Zod validation schemas
    │   │   └── components/            # ItemForm, CatalogTable
    │   ├── inventory/
    │   │   ├── ledger.service.ts      # Atomic StockMovement writer & stock balance checks
    │   │   ├── stock-in.service.ts
    │   │   ├── inventory.actions.ts
    │   │   ├── inventory.schema.ts
    │   │   └── components/
    │   ├── deployments/
    │   │   ├── deploy.service.ts      # Atomic station assembly + 1-year warranty start
    │   │   ├── deployments.actions.ts
    │   │   ├── deployments.schema.ts
    │   │   └── components/
    │   ├── service/
    │   │   ├── ticket.service.ts      # Collect faulty component from LabStation
    │   │   ├── inspection.service.ts  # 1-year warranty check + school notification log
    │   │   ├── repair.service.ts      # Spare part consumption + QC + return to station
    │   │   ├── replacement.service.ts # 1-yr warranty swap (Old ↔ New) + RMA/Scrap
    │   │   ├── service.actions.ts
    │   │   ├── service.schema.ts
    │   │   └── components/
    │   └── parties/                   # Funders, Schools, Labs, LabStations, Locations
    │       ├── parties.service.ts
    │       ├── parties.actions.ts
    │       ├── parties.schema.ts
    │       └── components/
    │
    ├── components/                    # Shared UI across modules
    │   ├── ui/                        # shadcn/ui primitives (button, table, dialog, badge...)
    │   ├── layout/                    # AppSidebar (lucide-react icons), Topbar, UserMenu
    │   └── shared/                    # DataTable, StatusBadge, SerialInput, ConfirmDialog
    │
    └── lib/                           # Core infrastructure & cross-cutting utilities
        ├── prisma.ts                  # PrismaClient singleton
        ├── supabase/                  # Supabase Auth / Storage helpers (server & client)
        ├── auth.ts                    # Session & role-permission helpers (requireRole)
        ├── warranty.ts                # 1-year warranty date calculation helpers
        └── utils.ts                   # cn() class helper & date/currency formatters
```

---

## 11. UI/UX & Design System Guidelines

The interface is designed as a **utilitarian internal operations tool**—clean, compact, word-less, and free of decorative "AI dashboard" clutter.

### A. Visual & Density Rules ("No AI Look")

- **Neutral Surface Palette:** Off-white canvas (`#FAFAFA` / `#F8FAFC`), crisp white panels (`#FFFFFF`), `1px` hairline borders (`#E4E4E7`), and no heavy drop shadows, gradients, or glassmorphism.
- **Single Brand Accent:** One primary accent reserved strictly for primary actions and active navigation.
- **Semantic Status Colors Only:**
  - **Green:** `In Stock`, `Active`, `Fixed`, `Warranty Valid`
  - **Amber:** `Inspecting`, `In Transit`, `Waiting Notice`
  - **Red:** `Faulty`, `Incomplete`, `Low Stock`, `Expired`
  - **Gray:** `Scrapped`, `Retired`
- **Word-Less & Scannable:**
  - No explanatory paragraphs, welcome banners, or decorative icon bubbles.
  - 1–3 word labels (`Stock In`, `Deploy`, `Collect`, `Notify School`, `Fix`, `Replace New`).
  - Structured key-value strips (`Warranty: Valid · 214d left`) instead of prose sentences.
  - Monospace + `tabular-nums` for Serial Numbers, SKUs, Ticket IDs, and stock quantities.
  - Compact table rows (`36–40px`) with slide-over Drawers (`Sheet`) for quick actions without leaving list context.

### B. Application Shell (Every Main Page)

- **Left Sidebar (`220px–240px`, collapsible):**
  - `Overview`
  - **Inventory:** `Stock & Catalog`, `Components`
  - **Field & Labs:** `Deployments`, `Schools & Labs`, `Funders`
  - **Workshop:** `Service Tickets` _(with open ticket count)_
  - **Bottom:** `Settings` _(Locations, Suppliers, Team)_
- **Persistent Top Header (`52px–56px`):**
  - **Left:** Current page title / breadcrumb (`Schools / Kampong Cham HS / Lab 1`).
  - **Center / Right:** **Global Quick Search (`Ctrl + K`)** to jump straight to any Serial Number, Ticket #, School, or SKU.
  - **Far Right:** One context primary action (`+ Stock In`, `+ Deploy`, `+ New Ticket`) + compact user/role badge.

### C. Key Operational UX Patterns

- **Overview (`/`):** Action queue rather than vanity charts — 4 compact stat tiles, **Needs Action** tabs (`Pending Inspection`, `Need School Notice`, `Low Stock`), and **Recent Movements**.
- **School Lab Matrix (`/schools/[id]`):** Visual **Station Grid** (`LAB1-01` .. `LAB1-20`) with a List toggle. Clicking any station opens a right-side Drawer showing attached component serials, 1-year warranty countdown, and a direct **`Collect Faulty`** action.
- **Service Ticket Stepper (`/service/[id]`):** 5-step horizontal progress bar (`1. Collected` → `2. Inspected` → `3. School Notified` → `4. Fix / Replace` → `5. Returned`) displaying only the controls for the active step.
- **Scanner-Friendly Batch Entry:** Single focused input on `Stock In` and `Deployments` where pressing `Enter` after scanning a serial number appends directly to the batch list.
- **Tabbed Sub-Views:** Group related views into page tabs (`/inventory` → `Balances | Ledger | Stock In`, `/service` → `Open | Inspecting | Waiting Return | Closed`) to keep the sidebar minimal.

---

## 12. Local Development & Prisma Database Setup

Run these commands from the project root (`/home/chheng/workspace/stock-management`).

### 1. Start the Local Prisma Database

This project uses a local **Prisma Postgres** server named **`koompi-stock`** (ports `51214–51215`, configured via `.env` and `prisma7.config.ts`).

- **Start the database:**
  ```bash
  npx prisma dev start koompi-stock
  ```
- **Check database status:**
  ```bash
  npx prisma dev ls
  ```
- **Stop the database:**
  ```bash
  npx prisma dev stop koompi-stock
  ```
- **Open Prisma Studio (browse/edit database tables in browser):**
  ```bash
  npx prisma studio --config prisma7.config.ts
  ```

### 2. Schema & Seed Commands (First-Time or After Schema Changes)

This project uses **Prisma 7** configured via `prisma7.config.ts` (reads `DIRECT_URL`, or falls back to `DATABASE_URL` from `.env`).

```bash
npm run db:generate   # Generate Prisma Client
npm run db:migrate    # Apply committed migrations (production/CI)
npm run db:push       # Push prisma/schema.prisma directly without migrations
npm run db:seed       # Seed initial KOOMPI HQ locations, admin user & default lookups
```

> **Important (Prisma 7 & migration history):**
> - Neither `migrate reset` nor `db push` runs `generate` or `seed` automatically in Prisma 7—always run `npm run db:generate` (and `npm run db:seed` if you want default records) explicitly.
> - `prisma/schema.prisma` may be ahead of `prisma/migrations/0001_init/migration.sql`. The `migrator` stage in `Dockerfile` uses `npm run db:push`.

### 3. Clean Up Data & Migrate / Reset Schema

> **Warning:** Reset commands permanently delete all data and tables. Double-check which database `DIRECT_URL` / `DATABASE_URL` points to before running them.

- **Wipe all data & push the latest `schema.prisma` (recommended for clean start):**
  ```bash
  npx prisma db push --config prisma7.config.ts --force-reset && npm run db:generate && npm run db:seed
  ```
  *(Omit `&& npm run db:seed` if you want a completely empty database without the default location, admin user, and lookups.)*

- **Reset DB using Prisma migration history and catch up with `schema.prisma`:**
  ```bash
  npx prisma migrate reset --config prisma7.config.ts --force && npx prisma migrate dev --config prisma7.config.ts --name sync_schema && npm run db:generate && npm run db:seed
  ```

- **Sync/migrate schema without deleting existing data:**
  ```bash
  # Direct push (matches Dockerfile migrator stage)
  npm run db:push && npm run db:generate

  # Create & apply a new migration (local dev with migration history)
  npx prisma migrate dev --config prisma7.config.ts --name <migration_name> && npm run db:generate

  # Deploy committed migrations (production/CI, once prisma/migrations/ is up to date)
  npm run db:migrate && npm run db:generate
  ```

### 4. Run the Application

Make sure `koompi-stock` is running first, then start Next.js:

- **Development mode:**
  ```bash
  npm run dev
  ```
- **Production build & start:**
  ```bash
  npm run build && npm run start
  ```

> **Troubleshooting (`ECONNREFUSED`):** If the app fails to load data after a computer/server restart, the local Prisma Postgres server has stopped. Run `npx prisma dev start koompi-stock` and refresh `http://localhost:3000`.
