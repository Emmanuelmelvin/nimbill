// Checks how DATABASE_URL turns into a connection (src/lib/db/connection.ts): which driver it picks,
// and that TLS can't be switched off by the URL. Opens no connection.
// Run: bun test tests/db-connection.test.ts
import { test } from "bun:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { isNeon, poolConfig } from "../src/lib/db/connection";
import { SUPABASE_ROOT_CA } from "../src/lib/db/supabase-ca";

const SUPABASE = "postgresql://nimbill_app.ref:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

test("only neon.tech hosts use Neon's HTTP driver", () => {
  assert.equal(isNeon("postgresql://u:p@ep-x-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require"), true);
  assert.equal(isNeon(SUPABASE), false);
  assert.equal(isNeon("postgresql://u:p@neon.tech.example.com/db"), false);
});

test("the certificate is always checked, whatever the URL says", () => {
  for (const q of ["", "?sslmode=require", "?sslmode=disable", "?sslmode=no-verify&uselibpqcompat=true", "?ssl=false"]) {
    const c = poolConfig(SUPABASE + q);
    assert.ok(c.ssl && typeof c.ssl === "object");
    assert.equal(c.ssl.rejectUnauthorized, true);
    assert.ok((c.ssl.ca as string[]).includes(SUPABASE_ROOT_CA));
    assert.doesNotMatch(c.connectionString!, /ssl/);
  }
});

test("a database on this machine needs no TLS", () => {
  assert.equal(poolConfig("postgresql://u:p@localhost:5432/db").ssl, false);
});

test("the Supabase root certificate is the real one and still valid", () => {
  const cert = new X509Certificate(SUPABASE_ROOT_CA);
  assert.equal(cert.fingerprint256.slice(0, 23), "80:70:25:AD:50:D4:ED:21");
  assert.ok(new Date(cert.validTo) > new Date());
});
