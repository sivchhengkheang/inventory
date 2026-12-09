import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  ItemCategory,
  LocationType,
  LookupKind,
  PrismaClient,
  StaffRole,
  TrackingMode,
} from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run prisma/seed.ts");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const SYSTEM_LOCATIONS: Array<{
  code: string;
  name: string;
  type: LocationType;
}> = [
  { code: "HQ-STOCK", name: "KOOMPI Main Stockroom", type: LocationType.HQ_STOCK },
  { code: "HQ-STAGING", name: "Staging & Assembly", type: LocationType.STAGING },
  {
    code: "HQ-BENCH",
    name: "Inspection & Repair Bench",
    type: LocationType.REPAIR_BENCH,
  },
  {
    code: "HQ-REFURB",
    name: "Refurbished / Tested Stock",
    type: LocationType.REFURBISHED,
  },
  { code: "HQ-SCRAP", name: "Scrap / Supplier RMA", type: LocationType.SCRAP },
  { code: "TRANSIT-OUT", name: "In Transit (Outbound)", type: LocationType.TRANSIT },
  { code: "TRANSIT-IN", name: "In Transit (Inbound)", type: LocationType.TRANSIT },
  {
    code: "EXTERNAL-ALLOC",
    name: "Partner / Customer / External",
    type: LocationType.ALLOCATED,
  },
];

const DEFAULT_LOOKUPS: Array<{
  kind: LookupKind;
  code: string;
  label: string;
}> = [
  { kind: LookupKind.CATEGORY, code: "MINI_PC", label: "Mini PC" },
  { kind: LookupKind.CATEGORY, code: "MONITOR", label: "Monitor" },
  { kind: LookupKind.CATEGORY, code: "KEYBOARD", label: "Keyboard" },
  { kind: LookupKind.CATEGORY, code: "MOUSE", label: "Mouse" },
  { kind: LookupKind.CATEGORY, code: "MOUSE_PAD", label: "Mouse Pad" },
  { kind: LookupKind.CATEGORY, code: "POWER_ADAPTER", label: "Power Adapter" },
  { kind: LookupKind.CATEGORY, code: "CABLE", label: "Cable" },
  { kind: LookupKind.CATEGORY, code: "SPARE_PART", label: "Spare Part" },
  { kind: LookupKind.CATEGORY, code: "OTHER", label: "Other" },
  { kind: LookupKind.BRAND, code: "KOOMPI", label: "KOOMPI" },
  { kind: LookupKind.BRAND, code: "INTEL", label: "Intel" },
  { kind: LookupKind.BRAND, code: "LOGITECH", label: "Logitech" },
  { kind: LookupKind.BRAND, code: "DELL", label: "Dell" },
  { kind: LookupKind.BRAND, code: "HP", label: "HP" },
  { kind: LookupKind.BRAND, code: "KINGSTON", label: "Kingston" },
  { kind: LookupKind.BRAND, code: "GENERIC", label: "Generic" },
  { kind: LookupKind.UNIT, code: "pcs", label: "pcs" },
  { kind: LookupKind.UNIT, code: "set", label: "set" },
  { kind: LookupKind.UNIT, code: "unit", label: "unit" },
  { kind: LookupKind.UNIT, code: "box", label: "box" },
  { kind: LookupKind.UNIT, code: "m", label: "m" },
  { kind: LookupKind.UNIT, code: "pack", label: "pack" },
  { kind: LookupKind.UNIT, code: "roll", label: "roll" },
];

const DEFAULT_SKUS: Array<{
  sku: string;
  name: string;
  category: ItemCategory;
  brand?: string;
  trackingMode: TrackingMode;
  uom: string;
  minStockLevel: number;
  unitCost: string;
  unitPrice?: string;
  model?: string;
  cpu?: string;
  ram?: string;
  storage?: string;
  os?: string;
  specs?: string;
}> = [
  {
    sku: "KMP-MINIPC-V2",
    name: "KOOMPI Mini Station PC",
    category: ItemCategory.MINI_PC,
    brand: "KOOMPI",
    trackingMode: TrackingMode.SERIALIZED,
    uom: "set",
    minStockLevel: 10,
    unitCost: "165.00",
    unitPrice: "390.00",
    model: "KOOMPI Mini v2",
    cpu: "Intel N150 (3.6 GHz)",
    ram: "16GB DDR4",
    storage: "256GB NVMe SSD",
    os: "KOOMPI OS",
    specs: "2x HDMI, 4x USB 3.2, RJ45 Ethernet, Wi-Fi 6, 3.5mm Audio",
  },
  {
    sku: "KMP-MON-24",
    name: 'KOOMPI Monitor 24"',
    category: ItemCategory.MONITOR,
    brand: "KOOMPI",
    trackingMode: TrackingMode.SERIALIZED,
    uom: "pcs",
    minStockLevel: 10,
    unitCost: "120.00",
    unitPrice: "199.00",
    model: 'KOOMPI Monitor 24" FHD',
    specs: "24-inch 1920x1080 IPS 70Hz (HDMI + VGA)",
  },
  {
    sku: "KMP-MON-22",
    name: "22-inch IPS Monitor",
    category: ItemCategory.MONITOR,
    brand: "KOOMPI",
    trackingMode: TrackingMode.SERIALIZED,
    uom: "pcs",
    minStockLevel: 10,
    unitCost: "78.00",
    unitPrice: "120.00",
    model: "KMP-MON-22 FHD",
    specs: "22-inch 1920x1080 IPS 70Hz (HDMI + VGA)",
  },
  {
    sku: "KMP-KB-USB",
    name: "USB Wired Keyboard",
    category: ItemCategory.KEYBOARD,
    brand: "KOOMPI",
    trackingMode: TrackingMode.BULK,
    uom: "pcs",
    minStockLevel: 20,
    unitCost: "6.50",
    unitPrice: "12.00",
    model: "KMP-KB-104",
  },
  {
    sku: "KMP-MS-USB",
    name: "USB Optical Mouse",
    category: ItemCategory.MOUSE,
    brand: "KOOMPI",
    trackingMode: TrackingMode.BULK,
    uom: "pcs",
    minStockLevel: 20,
    unitCost: "4.00",
    unitPrice: "8.00",
    model: "KMP-MS-01",
  },
  {
    sku: "KMP-MPAD-XL",
    name: "KOOMPI Desk Mouse Pad",
    category: ItemCategory.MOUSE_PAD,
    brand: "KOOMPI",
    trackingMode: TrackingMode.BULK,
    uom: "pcs",
    minStockLevel: 20,
    unitCost: "3.00",
    unitPrice: "6.00",
    model: "XL Desk Mat",
    specs: "800x300mm Stitched Edge",
  },
  {
    sku: "KMP-PWR-12V",
    name: "12V Power Adapter",
    category: ItemCategory.POWER_ADAPTER,
    brand: "Generic",
    trackingMode: TrackingMode.BULK,
    uom: "pcs",
    minStockLevel: 15,
    unitCost: "8.50",
    unitPrice: "15.00",
    model: "DC 12V 3A",
  },
  {
    sku: "KMP-SSD-256",
    name: "NVMe SSD 256GB (Spare)",
    category: ItemCategory.SPARE_PART,
    brand: "Kingston",
    trackingMode: TrackingMode.BULK,
    uom: "pcs",
    minStockLevel: 8,
    unitCost: "18.00",
    unitPrice: "28.00",
    model: "M.2 NVMe 2280",
    storage: "256GB NVMe SSD",
  },
];

async function main() {
  for (const loc of SYSTEM_LOCATIONS) {
    await prisma.location.upsert({
      where: { code: loc.code },
      update: { name: loc.name, type: loc.type, isSystem: true },
      create: { code: loc.code, name: loc.name, type: loc.type, isSystem: true },
    });
  }

  await prisma.staffUser.upsert({
    where: { email: "admin@koompi.com" },
    update: { name: "KOOMPI Admin", role: StaffRole.ADMIN, active: true },
    create: {
      email: "admin@koompi.com",
      name: "KOOMPI Admin",
      role: StaffRole.ADMIN,
      active: true,
    },
  });

  for (const lookup of DEFAULT_LOOKUPS) {
    await prisma.catalogLookup.upsert({
      where: {
        kind_code: { kind: lookup.kind, code: lookup.code },
      },
      update: { label: lookup.label },
      create: lookup,
    });
  }

  for (const item of DEFAULT_SKUS) {
    await prisma.itemCatalog.upsert({
      where: { sku: item.sku },
      update: {
        name: item.name,
        category: item.category,
        brand: item.brand ?? null,
        trackingMode: item.trackingMode,
        uom: item.uom,
        minStockLevel: item.minStockLevel,
        unitCost: item.unitCost,
        unitPrice: item.unitPrice ?? null,
        model: item.model ?? null,
        cpu: item.cpu ?? null,
        ram: item.ram ?? null,
        storage: item.storage ?? null,
        os: item.os ?? null,
        specs: item.specs ?? null,
      },
      create: item,
    });
  }

  console.log("Seeded KOOMPI HQ locations, default admin, and core SKUs.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
