import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaSchemaKey?: string;
  pgPool?: Pool;
};

const CURRENT_SCHEMA_KEY = Object.entries(Prisma)
  .filter(
    ([key, val]) =>
      key.endsWith("ScalarFieldEnum") && val && typeof val === "object"
  )
  .sort(([a], [b]) => a.localeCompare(b))
  .map(
    ([key, val]) =>
      `${key}:${Object.keys(val as Record<string, unknown>).join(",")}`
  )
  .join("|");

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  if (url.includes("johndoe:randompassword") || url.includes("[PROJECT-REF]")) {
    return false;
  }
  return true;
}

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const isLocalPrismaDev =
    connectionString.includes("localhost:51214") ||
    connectionString.includes("127.0.0.1:51214");

  const pool =
    globalForPrisma.pgPool ??
    new Pool({
      connectionString,
      max: isLocalPrismaDev ? 1 : 10,
    });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.pgPool = pool;
  }

  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

const cachedPrisma =
  globalForPrisma.prismaSchemaKey === CURRENT_SCHEMA_KEY
    ? globalForPrisma.prisma
    : undefined;

export const DB_TX_OPTIONS = {
  maxWait: 10000,
  timeout: 30000,
} as const;

export const prisma = cachedPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaSchemaKey = CURRENT_SCHEMA_KEY;
}
