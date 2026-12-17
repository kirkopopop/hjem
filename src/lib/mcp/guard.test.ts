import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Static guards for everything the connector can reach. kolo (kr_ tables) lives in its
// own Supabase project and must never be reachable from here; tools must run as the
// person (anon key + their token), never with the service-role key.
const ROOTS = ["src/lib/mcp", "src/app/api/mcp", "src/app/.well-known", "src/app/oauth"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.ts") ? [p] : [];
  });
}
const sources = ROOTS.flatMap(files).map((p) => ({ p, src: readFileSync(p, "utf8") }));

describe("connector guards", () => {
  it("covers the connector files", () => {
    expect(sources.map((s) => s.p.replace(/\\/g, "/"))).toEqual(
      expect.arrayContaining(["src/lib/mcp/server.ts", "src/lib/mcp/auth.ts", "src/app/api/mcp/route.ts"]),
    );
  });

  it("never names a kolo table", () => {
    for (const { p, src } of sources) expect(src, p).not.toMatch(/\bkr_|kolo/i);
  });

  it("never uses the service-role key", () => {
    for (const { p, src } of sources) expect(src, p).not.toMatch(/service[_-]?role|SECRET_KEY|SUPABASE_SECRET/i);
  });

  it("only queries the household tables it is meant to", () => {
    const allowed = new Set(["household_members", "households", "profiles", "tasks", "meals", "grocery_items", "wishlist_items", "purchases", "babies", "baby_events", "habits"]);
    const used = sources.flatMap(({ src }) => [...src.matchAll(/\.from\("([^"]+)"\)/g)].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(10);
    expect(used.filter((t) => !allowed.has(t))).toEqual([]);
  });
});
