import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// The publishable (anon) key only, never the admin key (guard.test.ts enforces it):
// every query carries the person's own token, so RLS decides what Claude can touch.
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const MCP_PATH = "/api/mcp";
export const AUTH_ISSUER = `${SUPABASE_URL}/auth/v1`;
export const AUTH_METADATA_URL = `${SUPABASE_URL}/.well-known/oauth-authorization-server/auth/v1`;

/** Where the RFC 9728 protected-resource document for the MCP endpoint lives. */
export const resourceMetadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource${MCP_PATH}`;

export type AuthOk = { sb: SupabaseClient; userId: string; clientId?: string };
/** Why a request was turned away, safe to log: no token, only claim names/values that are not secret. */
export type AuthFail = { response: Response; reason: string; detail?: Record<string, unknown> };

/**
 * Checks Claude's bearer token (issued by Supabase's OAuth server) and returns a
 * Supabase client acting as that person, so RLS applies to every tool call.
 */
export async function authenticate(req: Request): Promise<AuthOk | AuthFail> {
  const origin = new URL(req.url).origin;
  const header = req.headers.get("authorization");
  const token = header?.match(/^Bearer\s+(.+)$/i)?.[1];
  const challenge = (reason: string, error?: string, detail?: Record<string, unknown>): AuthFail => ({
    reason,
    detail,
    response: new Response(JSON.stringify({ error: error ?? "unauthorized" }), {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl(origin)}"${error ? `, error="${error}"` : ""}`,
      },
    }),
  });
  if (!token) return challenge(header ? "malformed_authorization_header" : "no_token");

  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await sb.auth.getClaims(token);
  if (error || !data) return challenge("token_rejected", "invalid_token", { error: error?.message ?? "no claims" });
  const c = data.claims;
  const shape = {
    alg: data.header?.alg,
    role: c.role,
    aud: c.aud,
    iss: c.iss,
    client_id: (c as Record<string, unknown>).client_id,
    expires_in_s: typeof c.exp === "number" ? c.exp - Math.floor(Date.now() / 1000) : undefined,
  };
  if (!c.sub) return challenge("no_sub", "invalid_token", shape);
  if (c.role !== "authenticated") return challenge("wrong_role", "invalid_token", shape);
  return { sb, userId: c.sub, clientId: shape.client_id as string | undefined };
}
