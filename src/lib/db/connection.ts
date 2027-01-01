import { rootCertificates } from "node:tls";
import type { PoolConfig } from "pg";
import { SUPABASE_ROOT_CA } from "./supabase-ca";

// How to reach the database in DATABASE_URL. Kept apart from index.ts so it can be tested without
// opening a connection.

/** Neon speaks SQL over HTTP (its own driver). Everything else is a normal Postgres connection. */
export const isNeon = (url: string) => /(^|\.)neon\.tech$/i.test(new URL(url).hostname);

const isLocal = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";

/**
 * Settings for a `pg` pool.
 *
 * - TLS is always on and the server's certificate is always checked, except for a database on this
 *   machine. Supabase signs its certificates with its own root, so that root is trusted as well.
 *   The URL's own ssl parameters are dropped: pg lets them override `ssl`, and "sslmode=no-verify"
 *   would turn the check off.
 * - Every query in the app is a single statement, and none is a named prepared statement, so this
 *   works through a pooler in transaction mode (Supabase's port 6543).
 * - Few connections per process: the free plan shares a small number between all of them.
 */
export function poolConfig(url: string): PoolConfig {
  const u = new URL(url);
  for (const p of ["ssl", "sslmode", "sslrootcert", "sslcert", "sslkey", "channel_binding", "uselibpqcompat"]) u.searchParams.delete(p);
  return {
    connectionString: u.toString(),
    ssl: isLocal(u.hostname) ? false : { ca: [...rootCertificates, SUPABASE_ROOT_CA], rejectUnauthorized: true },
    max: 4,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  };
}
