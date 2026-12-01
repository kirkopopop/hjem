import { AUTH_METADATA_URL } from "@/lib/mcp/auth";

// Fallback for clients that look for authorization-server metadata on the MCP
// server's own origin: hand back Supabase Auth's document unchanged.
export async function GET() {
  const res = await fetch(AUTH_METADATA_URL, { cache: "no-store" });
  return new Response(await res.text(), {
    status: res.status,
    headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
  });
}
