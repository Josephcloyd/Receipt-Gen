import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const ROOT = join(__dirname, "..", "..");
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const STUBS_FILE = join(__dirname, "supabase-stubs.sql");

export type Role = "anon" | "authenticated";

export interface TestDb {
  readonly pg: PGlite;
  /** Run a callback as a Supabase role (RLS enforced), then return to superuser. */
  as<T>(role: Role, userId: string | null, fn: (pg: PGlite) => Promise<T>): Promise<T>;
  createUser(email: string): Promise<string>;
  close(): Promise<void>;
}

/** Fresh in-memory Postgres with Supabase stubs and every migration applied. */
export async function createTestDb(): Promise<TestDb> {
  const pg = new PGlite({ extensions: { pg_trgm } });
  await pg.exec(readFileSync(STUBS_FILE, "utf8"));

  const migrations = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of migrations) {
    try {
      await pg.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }

  async function as<T>(role: Role, userId: string | null, fn: (db: PGlite) => Promise<T>): Promise<T> {
    const claims = userId ? JSON.stringify({ sub: userId, role }) : "";
    await pg.query("select set_config('request.jwt.claims', $1, false)", [claims]);
    await pg.exec(`set role ${role}`);
    try {
      return await fn(pg);
    } finally {
      await pg.exec("reset role");
      await pg.query("select set_config('request.jwt.claims', '', false)");
    }
  }

  async function createUser(email: string): Promise<string> {
    const { rows } = await pg.query<{ id: string }>(
      "insert into auth.users (email) values ($1) returning id",
      [email],
    );
    return rows[0].id;
  }

  return { pg, as, createUser, close: () => pg.close() };
}

/** Extracts the stable error CODE raised by our functions (or the PG message). */
export function errorCode(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
