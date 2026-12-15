import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  LocationType,
  LookupKind,
  PrismaClient,
  StaffRole,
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
  { code: "STOCK", name: "KOOMPI Main Stockroom", type: LocationType.HQ_STOCK },
  { code: "STAGING", name: "Staging & Assembly", type: LocationType.STAGING },
  {
    code: "BENCH",
    name: "Inspection & Repair Bench",
    type: LocationType.REPAIR_BENCH,
  },
  {
    code: "REFURB",
    name: "Refurbished / Tested Stock",
    type: LocationType.REFURBISHED,
  },
  { code: "SCRAP", name: "Scrap / Supplier RMA", type: LocationType.SCRAP },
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
  { kind: LookupKind.CATEGORY, code: "KEYBOARD", label: "Keyboard & Mouse Set" },
  { kind: LookupKind.CATEGORY, code: "MOUSE_PAD", label: "Mouse Pad" },
  { kind: LookupKind.CATEGORY, code: "SPARE_PART", label: "Spare Part" },
  { kind: LookupKind.BRAND, code: "KOOMPI", label: "KOOMPI" },
  { kind: LookupKind.BRAND, code: "LOGITECH", label: "Logitech" },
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
    where: { email: "kheangsivechheng@gmail.com" },
    update: { name: "Sivchheng Kheang", role: StaffRole.ADMIN, active: true },
    create: {
      email: "kheangsivechheng@gmail.com",
      name: "Sivchheng Kheang",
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

  console.log("Seeded KOOMPI locations, admin user, and default lookups.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
