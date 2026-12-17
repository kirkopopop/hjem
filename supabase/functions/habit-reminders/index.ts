// Phone notifications for habit times.
// Routes (all under /functions/v1/habit-reminders):
//   POST /key   (signed-in user) -> { key } the public key a browser needs to subscribe
//   POST /test  (signed-in user) -> sends one notification to the user's own { endpoint }
//   POST /send  (cron, secret)   -> announces the doses that are due
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { generateRequestDetails, generateVAPIDKeys } from "npm:web-push@4.0.0";

const admin: SupabaseClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
// Push services want a contact for the sender; the app's address, not a person's.
const CONTACT = "https://hjem-five.vercel.app";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Keys = { publicKey: string; privateKey: string };
type Phone = { endpoint: string; p256dh: string; auth: string };
type Due = Phone & { habit_id: string; name: string; day: string; dose: string; label: string; dose_time: string };

// The signing keys are made here the first time and kept in the locked app_secrets table, so the
// private one is never anywhere else. New keys would cut off every phone already signed up.
let keys: Keys | null = null;
async function vapid(): Promise<Keys> {
  if (keys) return keys;
  const read = () => admin.from("app_secrets").select("value").eq("name", "vapid_keys").maybeSingle();
  let { data, error } = await read();
  if (!error && !data) {
    const made = JSON.stringify(generateVAPIDKeys());
    // Two first calls at once: the row that got there first wins, for both.
    await admin.from("app_secrets").upsert({ name: "vapid_keys", value: made }, { onConflict: "name", ignoreDuplicates: true });
    ({ data, error } = await read());
  }
  if (error || !data) throw new Error(`signing keys unavailable: ${error?.message ?? "not saved"}`);
  return (keys = JSON.parse(data.value) as Keys);
}

/** Sends one notification. "gone" means the phone unsubscribed or the app was removed. */
async function push(phone: Phone, message: Record<string, unknown>): Promise<"sent" | "gone" | "failed"> {
  const { publicKey, privateKey } = await vapid();
  try {
    const req = generateRequestDetails(
      { endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } },
      JSON.stringify(message),
      // High urgency wakes a sleeping phone; after an hour the reminder is no longer worth showing.
      { vapidDetails: { subject: CONTACT, publicKey, privateKey }, TTL: 3600, urgency: "high" },
    );
    const res = await fetch(req.endpoint, { method: "POST", headers: req.headers, body: req.body, redirect: "error", signal: AbortSignal.timeout(10_000) });
    if (res.ok) return "sent";
    if (res.status === 404 || res.status === 410) {
      await admin.from("push_devices").delete().eq("endpoint", phone.endpoint);
      return "gone";
    }
    console.error("push refused", new URL(phone.endpoint).host, res.status, (await res.text()).slice(0, 200));
  } catch (e) {
    console.error("push failed", new URL(phone.endpoint).host, (e as Error).message);
  }
  return "failed";
}

async function currentUserId(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error ? null : (data.user?.id ?? null);
}

async function sendDue() {
  await vapid(); // before claiming: without keys nothing can be sent, and a claimed dose would be lost
  const { data, error } = await admin.rpc("claim_habit_reminders");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Due[];
  const results = await Promise.all(
    rows.map((r) =>
      push(r, {
        title: r.name,
        body: [r.label || "Reminder", r.dose_time].join(" · "),
        tag: `${r.habit_id}-${r.day}-${r.dose}`,
        check: { habit: r.habit_id, dose: r.dose, day: r.day },
      }),
    ),
  );
  // Reached no phone because of a hiccup: hand the dose back, and the next minute tries again.
  const key = (r: Due) => [r.habit_id, r.day, r.dose, r.dose_time].join("|");
  const reached = new Set(rows.filter((_, i) => results[i] === "sent").map(key));
  const retry = new Map(rows.filter((r, i) => results[i] === "failed" && !reached.has(key(r))).map((r) => [key(r), r]));
  for (const r of retry.values()) {
    await admin.from("habit_reminders_sent").delete().match({ habit_id: r.habit_id, day: r.day, dose: r.dose, dose_time: r.dose_time });
  }
  return { sent: results.filter((x) => x === "sent").length, gone: results.filter((x) => x === "gone").length, retry: retry.size };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "not_found" }, 404);
  const route = new URL(req.url).pathname.replace(/^.*\/habit-reminders/, "");
  try {
    if (route === "/send") {
      const { data: secret } = await admin.from("app_secrets").select("value").eq("name", "cron_secret").single();
      if (!secret?.value || req.headers.get("x-cron-secret") !== secret.value) return json({ error: "not_allowed" }, 401);
      return json(await sendDue());
    }

    const userId = await currentUserId(req);
    if (!userId) return json({ error: "not_allowed" }, 401);
    if (route === "/key") return json({ key: (await vapid()).publicKey });
    if (route === "/test") {
      const { endpoint } = await req.json().catch(() => ({}));
      const { data: phone } = await admin
        .from("push_devices")
        .select("endpoint, p256dh, auth")
        .eq("user_id", userId)
        .eq("endpoint", String(endpoint ?? ""))
        .maybeSingle();
      if (!phone) return json({ error: "unknown_phone" }, 404);
      const result = await push(phone as Phone, { title: "Reminders are on", body: "This is how hjem will remind you.", tag: "hjem-test" });
      return json({ result }, result === "sent" ? 200 : 502);
    }
    return json({ error: "not_found" }, 404);
  } catch (e) {
    console.error(route, (e as Error).message);
    return json({ error: "server_error" }, 500);
  }
});
