import { z } from "zod";
import { serverSupabase } from "@/lib/supabase/server";

const Body = z.object({ habit: z.uuid(), dose: z.string().min(1).max(10), day: z.iso.date() });

/**
 * "Mark done" on a reminder. The service worker has no Supabase client, so it comes through here,
 * signed in by the app's own cookies; row-level security still decides.
 */
export async function POST(req: Request) {
  // Asking for JSON keeps plain forms on other sites from posting here with your cookies.
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "bad_input" }, { status: 415 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad_input" }, { status: 400 });
  const { habit, dose, day } = body.data;
  const sb = await serverSupabase();
  const { error } = await sb.rpc("log_habit", { p_habit_id: habit, p_action: "check", p_dose: dose, p_day: day });
  return error ? Response.json({ error: "not_logged" }, { status: 409 }) : Response.json({ ok: true });
}
