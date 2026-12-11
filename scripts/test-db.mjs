#!/usr/bin/env node
// Replays every migration on an in-memory Postgres (PGlite, no Docker) and
// runs the SQL tests in supabase/tests/*.test.sql. Each test file gets a
// fresh database so tests can't leak state into each other.
//
//   npm run test:db            # all SQL tests
//   npm run test:db -- 0037    # tests whose file name contains "0037"
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migDir = join(root, "supabase", "migrations");
const testDir = join(root, "supabase", "tests");
const filter = process.argv[2] ?? "";

const read = (p) => readFileSync(p, "utf8");
const migrations = readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort();

async function freshDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec("create extension if not exists pgcrypto");
  await db.exec(read(join(testDir, "harness", "supabase_stubs.sql")));
  for (const f of migrations) {
    // Harness-only fixups for drift between migrations and the live project.
    const before = join(testDir, "harness", `before-${f}`);
    if (existsSync(before)) await db.exec(read(before));
    try {
      await db.exec(read(join(migDir, f)));
    } catch (e) {
      await db.close();
      throw new Error(`migration ${f} failed: ${e.message}`);
    }
  }
  return db;
}

const tests = readdirSync(testDir).filter((f) => f.endsWith(".test.sql") && f.includes(filter)).sort();

let failed = 0;
try {
  (await freshDb()).close();
  console.log(`migrations: ok (${migrations.length})`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

for (const t of tests) {
  const db = await freshDb();
  try {
    await db.exec(read(join(testDir, t)));
    console.log(`PASS ${t}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${t}\n  ${e.message}${e.where ? `\n  at ${e.where}` : ""}`);
  } finally {
    await db.close();
  }
}
process.exit(failed ? 1 : 0);
