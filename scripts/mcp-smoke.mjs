// End-to-end smoke test for the Claude connector against a running deployment.
//
//   MCP_URL=https://<deployment>/api/mcp  MCP_TOKEN=<a hjem user's access token>  node scripts/mcp-smoke.mjs
//
// Checks: 401 + RFC 9728 discovery without a token, tools/list, and one read and one
// write per tool group (each write is undone at the end). Also checks that the token
// cannot read kolo's kr_people table through Supabase's REST API.
// Add SUPABASE_URL + SUPABASE_KEY (publishable) to run that last check.

const { MCP_URL, MCP_TOKEN, SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!MCP_URL) throw new Error("Set MCP_URL");

let failed = 0;
const check = (name, cond, info = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${info ? `  ${info}` : ""}`);
  if (!cond) failed++;
};

// 1. Discovery: no token → 401 pointing at the protected-resource document.
const anon = await fetch(MCP_URL, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const challenge = anon.headers.get("www-authenticate") ?? "";
check("401 without token", anon.status === 401);
const metaUrl = challenge.match(/resource_metadata="([^"]+)"/)?.[1];
check("WWW-Authenticate names resource_metadata", !!metaUrl, metaUrl);
const meta = metaUrl ? await (await fetch(metaUrl)).json() : {};
check("protected-resource lists Supabase as auth server", meta.authorization_servers?.[0]?.endsWith("/auth/v1"), meta.authorization_servers?.[0]);
const asMeta = await fetch(new URL("/.well-known/oauth-authorization-server", MCP_URL));
const asDoc = await asMeta.json().catch(() => ({}));
check("authorization server metadata (OAuth server enabled)", asMeta.ok && !!asDoc.registration_endpoint, asDoc.registration_endpoint ?? asDoc.msg);

if (!MCP_TOKEN) {
  console.log("\nNo MCP_TOKEN: skipping tool calls.");
  process.exit(failed ? 1 : 0);
}

let id = 0;
async function rpc(method, params) {
  const res = await fetch(MCP_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${MCP_TOKEN}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
  return body.result;
}
async function call(name, args = {}) {
  const r = await rpc("tools/call", { name, arguments: args });
  const text = r.content?.[0]?.text ?? "";
  if (r.isError) return { error: text };
  return JSON.parse(text);
}

await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hjem-smoke", version: "1" } });
const { tools } = await rpc("tools/list", {});
const names = tools.map((t) => t.name).sort();
check("tools/list", names.length === 17, names.join(", "));
check("no calendar tools", !names.some((n) => /calendar|event/i.test(n)));

const hh = await call("get_household");
check("get_household", !!hh.household && hh.members?.length > 0, `${hh.household}, ${hh.members?.length} members, today ${hh.today}`);

// Tasks: read, write, status, delete.
const tasks = await call("list_tasks");
check("list_tasks (read)", Array.isArray(tasks), `${tasks.length} tasks`);
const t = await call("create_task", { title: "[smoke] connector test task", assignee: "me", private: true });
check("create_task (write)", !!t.id, t.id ?? t.error);
const s = await call("update_task_status", { task_id: t.id, status: "doing" });
check("update_task_status", s.status === "doing");
const d = await call("delete_task", { task_id: t.id });
check("delete_task", d.deleted?.id === t.id);

// Meals: read week, set a meal far in the future, add + remove a grocery item.
const week = await call("get_meal_week");
check("get_meal_week (read)", !!week.week, `${week.meals?.length} meals, ${week.groceries?.length} groceries`);
const m = await call("set_meals", { meals: [{ date: "2099-01-01", title: "[smoke] test meal", ingredients: [{ name: "eggs", qty: 2, unit: "pcs" }] }] });
check("set_meals (write)", m.set?.[0]?.action === "added", m.error);
const g = await call("add_grocery_items", { items: [{ name: "[smoke] test milk" }] });
check("add_grocery_items (write)", g.added?.length === 1, g.added?.[0]?.category);
const gr = await call("remove_grocery_items", { item_ids: g.added.map((x) => x.id) });
check("remove_grocery_items", gr.removed?.length === 1);
const mr = await call("set_meals", { remove_meal_ids: [m.set[0].id] });
check("set_meals remove", mr.removed === 1);

// Things: read, add a private wish; log a purchase. Both undone below.
const things = await call("list_things");
check("list_things (read)", Array.isArray(things.wishlist) && Array.isArray(things.purchases), `${things.wishlist?.length} wishes, ${things.purchases?.length} purchases`);
const w = await call("add_wish", { title: "[smoke] test wish", for: "me", private: true });
check("add_wish (write)", !!w.id, w.error);
const p = await call("log_purchase", { name: "[smoke] test purchase", purchased_on: "2026-12-01", price: 1, warranty_until: "2028-12-01", manual_url: "https://example.com/manual.pdf", from_wish_id: w.id });
check("log_purchase (write)", !!p.id && p.wish === "marked bought", p.error ?? p.wish);

// Habits: read only, so a run never touches your own streaks. Logging is covered by supabase/tests/habits.sql.
const habits = await call("list_habits");
check("list_habits (read)", Array.isArray(habits), `${habits.length} habits`);
const due = await call("get_habits_today");
check("get_habits_today (read)", Array.isArray(due), `${due.length} today`);
const none = await call("log_habit", { habit: "[smoke] no such habit", action: "check" });
check("log_habit refuses an unknown habit", !!none.error, none.error);

// Baby: read-only.
const today = await call("get_baby_today");
check("get_baby_today (read)", !!today.baby || /No baby/.test(today.error ?? ""), `${today.events?.length ?? 0} events`);
const hist = await call("get_baby_history", { days: 3 });
check("get_baby_history (read)", hist.days?.length === 3 || /No baby/.test(hist.error ?? ""));

// kolo must be unreachable with this token, even straight through PostgREST.
if (SUPABASE_URL && SUPABASE_KEY) {
  const kr = await fetch(`${SUPABASE_URL}/rest/v1/kr_people?select=*&limit=1`, { headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${MCP_TOKEN}` } });
  check("kr_people unreachable", kr.status === 404 || kr.status === 401, `HTTP ${kr.status}`);
}

console.log(`\nCleanup needed (no delete tools for these by design): wish ${w.id}, purchase ${p.id}.`);
console.log("The badge trigger may also have awarded a 'wish_granted' badge just now; delete it if it was the first.");
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
