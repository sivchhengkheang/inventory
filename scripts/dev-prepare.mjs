import "dotenv/config";
import { execSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import pg from "pg";

const { Client } = pg;
const rootDir = process.cwd();

function run(command) {
  execSync(command, { cwd: rootDir, stdio: "inherit" });
}

function isPlaceholderUrl(url) {
  return (
    !url ||
    url.includes("[PROJECT-REF]") ||
    url.includes("[YOUR-PASSWORD]") ||
    url.includes("johndoe:randompassword")
  );
}

function isPortOpen(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (result) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

function ensurePrismaClient() {
  const schemaPath = path.join(rootDir, "prisma/schema.prisma");
  const clientPath = path.join(rootDir, "src/generated/prisma/client.ts");

  const needsGenerate =
    !fs.existsSync(clientPath) ||
    fs.statSync(schemaPath).mtimeMs > fs.statSync(clientPath).mtimeMs;

  if (needsGenerate) {
    console.log("[dev] Generating Prisma Client...");
    run("npx prisma generate --config prisma7.config.ts");
  }
}

async function ensureLocalPrismaDev(connectionString) {
  let parsed;
  try {
    parsed = new URL(connectionString);
  } catch {
    return;
  }

  const isLocalPrisma =
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
    parsed.port === "51214";

  if (!isLocalPrisma) return;

  const ready = await isPortOpen(parsed.hostname, 51214);
  if (!ready) {
    console.log("[dev] Starting local Prisma Postgres (koompi-stock)...");
    run("npx prisma dev start koompi-stock");
  }
}

async function ensureDatabaseReady() {
  const databaseUrl = process.env.DATABASE_URL;
  if (isPlaceholderUrl(databaseUrl)) {
    console.error(
      "[dev] DATABASE_URL is missing or still uses a placeholder in .env."
    );
    process.exit(1);
  }

  await ensureLocalPrismaDev(databaseUrl);

  const checkUrl = process.env.DIRECT_URL || databaseUrl;
  const client = new Client({
    connectionString: checkUrl,
    connectionTimeoutMillis: 8000,
  });

  await client.connect();

  try {
    const tablesRes = await client.query(`
      SELECT
        to_regclass('public."Location"') AS location_table,
        to_regclass('public."StaffUser"') AS staff_table
    `);
    const { location_table, staff_table } = tablesRes.rows[0] ?? {};

    if (!location_table || !staff_table) {
      console.log("[dev] Database tables not found. Pushing Prisma schema...");
      run("npx prisma db push --config prisma7.config.ts");
    }

    const countsRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM "Location") AS locations,
        (SELECT count(*)::int FROM "StaffUser") AS users
    `);
    const { locations, users } = countsRes.rows[0] ?? {};

    if (locations === 0 || users === 0) {
      console.log("[dev] Seeding initial KOOMPI defaults...");
      run("npm run db:seed");
    }
  } finally {
    await client.end();
  }
}

async function main() {
  ensurePrismaClient();
  await ensureDatabaseReady();
  console.log("[dev] Database & Prisma Client ready. Starting Next.js...");
}

main().catch((err) => {
  console.error("[dev] Startup check failed:", err?.message || err);
  process.exit(1);
});
