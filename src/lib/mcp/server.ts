import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod";
import { guessCategory } from "@/lib/grocery";
import { scheduleOf, type Habit, type HabitDay } from "@/lib/habits";
import {
  addDays,
  compactEvent,
  dayBounds,
  findHabit,
  habitOut,
  localDate,
  mondayOf,
  nameOf,
  resolvePerson,
  summarizeDay,
  type BabyEvent,
  type Member,
} from "./shape";

// hjem's tools for Claude. Every call runs as the signed-in person through RLS, so
// Claude sees and changes exactly what they could in the app: their household only,
// and nobody else's private tasks, wishes or habits. Calendar is deliberately absent (the
// Google Calendar connector covers it). Results are compact JSON.

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const ID = z.string().uuid();
const STATUS = z.enum(["todo", "doing", "done"]).describe('"todo" = To-do, "doing" = In progress, "done" = Done');
const PRIORITY = z.enum(["high", "medium", "low"]);
const SLOT = z.enum(["breakfast", "lunch", "dinner"]);
const UNIT = z.enum(["", "pcs", "g", "kg", "ml", "l", "tbsp", "tsp", "pack", "can", "bunch", "clove"]);
const GROCERY_CATEGORY = z.enum(["produce", "dairy", "meat", "bakery", "pantry", "frozen", "drinks", "household", "other"]);
const PURCHASE_CATEGORY = z.enum(["electronics", "appliance", "kitchen", "furniture", "baby", "sports", "tools", "clothing", "vehicle", "other"]);
const WHO = z.string().describe('"me", "household" (shared), or a member\'s name, e.g. "Tanya"');

const ok = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const fail = (...errors: string[]) => ({
  isError: true,
  content: [{ type: "text" as const, text: `Nothing was written. ${errors.join(" ")}` }],
});
const drop = <T extends Record<string, unknown>>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false)) as Partial<T>;

type Ctx = { householdId: string; householdName: string; tz: string; members: Member[] };

export function buildServer(sb: SupabaseClient, userId: string) {
  const server = new McpServer({ name: "hjem", version: "1.0.0" });

  // The caller's household and its members, loaded once per request (all through RLS).
  let cached: Promise<Ctx | string> | undefined;
  const ctx = () =>
    (cached ??= (async () => {
      const { data: mine, error } = await sb.from("household_members").select("household_id").eq("user_id", userId).limit(1);
      if (error) return error.message;
      const householdId = mine?.[0]?.household_id as string | undefined;
      if (!householdId) return "You are not in a household yet. Finish onboarding in the hjem app first.";
      const [{ data: hh }, { data: rows }] = await Promise.all([
        sb.from("households").select("name, timezone").eq("id", householdId).single(),
        sb.from("household_members").select("user_id").eq("household_id", householdId),
      ]);
      const ids = (rows ?? []).map((r) => r.user_id as string);
      const { data: profiles } = await sb.from("profiles").select("id, display_name").in("id", ids);
      const members = ids.map((id) => ({ id, name: profiles?.find((p) => p.id === id)?.display_name || "someone" }));
      return { householdId, householdName: hh?.name ?? "", tz: hh?.timezone ?? "Europe/Copenhagen", members };
    })());

  /** Runs a tool body with the household context, turning a missing household into an error. */
  const withCtx =
    <A,>(fn: (args: A, c: Ctx) => Promise<ReturnType<typeof ok> | ReturnType<typeof fail>>) =>
    async (args: A) => {
      const c = await ctx();
      return typeof c === "string" ? fail(c) : fn(args, c);
    };

  // ───────────────────────── Household ─────────────────────────

  server.registerTool(
    "get_household",
    {
      title: "Get household",
      description:
        "Who you are, the household's name, its timezone and today's date there, and the members (id + name). Call first if you need names for assigning tasks or wishlist items.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    withCtx(async (_: Record<string, never>, c) =>
      ok({ you: nameOf(userId, c.members), household: c.householdName, timezone: c.tz, today: localDate(c.tz), members: c.members }),
    ),
  );

  // ───────────────────────── Tasks ─────────────────────────

  const TASK_COLS = "id, title, notes, status, priority, due_date, assignee_id, repeat, is_private, completed_at, completed_by";
  type TaskRow = {
    id: string;
    title: string;
    notes: string | null;
    status: string;
    priority: string;
    due_date: string | null;
    assignee_id: string | null;
    repeat: string | null;
    is_private: boolean;
    completed_at: string | null;
    completed_by: string | null;
  };
  const taskOut = (t: TaskRow, c: Ctx) =>
    drop({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority === "medium" ? null : t.priority,
      due: t.due_date,
      assignee: t.assignee_id ? nameOf(t.assignee_id, c.members) : null,
      repeat: t.repeat,
      private: t.is_private,
      done_by: t.completed_by ? nameOf(t.completed_by, c.members) : null,
      notes: t.notes,
    });

  server.registerTool(
    "list_tasks",
    {
      title: "List tasks",
      description:
        "The household's tasks (plus your own private ones). By default: everything to-do or in progress, and tasks done in the last 7 days. Fields left out are empty; priority is shown only when not medium.",
      inputSchema: {
        status: z.array(STATUS).optional().describe("Only these statuses"),
        assignee: WHO.optional().describe('Only tasks assigned to this person ("household" = unassigned)'),
        done_within_days: z.number().int().min(0).max(365).optional().describe("How far back to include done tasks (default 7)"),
      },
      annotations: { readOnlyHint: true },
    },
    withCtx(async ({ status, assignee, done_within_days }, c) => {
      let q = sb.from("tasks").select(TASK_COLS).eq("household_id", c.householdId);
      if (status?.length) q = q.in("status", status);
      if (assignee !== undefined) {
        const who = resolvePerson(assignee, userId, c.members);
        if ("error" in who) return fail(who.error);
        q = who.id ? q.eq("assignee_id", who.id) : q.is("assignee_id", null);
      }
      const since = new Date(Date.now() - (done_within_days ?? 7) * 86_400_000).toISOString();
      q = q.or(`status.neq.done,completed_at.gte.${since}`);
      const { data, error } = await q.order("status").order("due_date", { nullsFirst: false }).limit(300);
      if (error) return fail(error.message);
      return ok((data as TaskRow[]).map((t) => taskOut(t, c)));
    }),
  );

  server.registerTool(
    "create_task",
    {
      title: "Create task",
      description: "Adds a task for the household. Starts as to-do. Private tasks are visible only to you.",
      inputSchema: {
        title: z.string().min(1).max(200),
        notes: z.string().max(2000).optional(),
        assignee: WHO.optional().describe('Who should do it; omit or "household" for unassigned'),
        due_date: DATE.optional(),
        priority: PRIORITY.optional().describe("Default medium"),
        repeat: z
          .string()
          .regex(/^(daily|weekly|monthly|\d+[dwmy])$/)
          .optional()
          .describe('"daily", "weekly", "monthly", or every N days/weeks/months/years like "2w", "3m", "1y"'),
        private: z.boolean().optional().describe("Only you can see it (default false)"),
      },
    },
    withCtx(async (a, c) => {
      const who = resolvePerson(a.assignee, userId, c.members);
      if ("error" in who) return fail(who.error);
      const { data, error } = await sb
        .from("tasks")
        .insert({
          household_id: c.householdId,
          created_by: userId,
          title: a.title.trim(),
          notes: a.notes?.trim() || null,
          assignee_id: who.id,
          due_date: a.due_date ?? null,
          priority: a.priority ?? "medium",
          repeat: a.repeat ?? null,
          is_private: a.private ?? false,
        })
        .select(TASK_COLS)
        .single();
      return error ? fail(error.message) : ok(taskOut(data as TaskRow, c));
    }),
  );

  server.registerTool(
    "update_task_status",
    {
      title: "Update task status",
      description: "Moves a task to to-do, in progress or done. Marking a repeating task done works as in the app.",
      inputSchema: { task_id: ID, status: STATUS },
      annotations: { idempotentHint: true },
    },
    withCtx(async ({ task_id, status }, c) => {
      const patch =
        status === "done"
          ? { status, completed_at: new Date().toISOString(), completed_by: userId }
          : { status, completed_at: null, completed_by: null };
      const { data, error } = await sb.from("tasks").update(patch).eq("id", task_id).eq("household_id", c.householdId).select(TASK_COLS);
      if (error) return fail(error.message);
      if (!data?.length) return fail(`Task ${task_id} not found (use list_tasks).`);
      return ok(taskOut(data[0] as TaskRow, c));
    }),
  );

  server.registerTool(
    "delete_task",
    {
      title: "Delete task",
      description: "Permanently deletes a task. Confirm with the person first.",
      inputSchema: { task_id: ID },
      annotations: { destructiveHint: true },
    },
    withCtx(async ({ task_id }, c) => {
      const { data, error } = await sb.from("tasks").delete().eq("id", task_id).eq("household_id", c.householdId).select("id, title");
      if (error) return fail(error.message);
      if (!data?.length) return fail(`Task ${task_id} not found (use list_tasks).`);
      return ok({ deleted: data[0] });
    }),
  );

  // ───────────────────────── Meals & groceries ─────────────────────────

  const INGREDIENT = z.object({ name: z.string().min(1), qty: z.number().positive().nullable().optional(), unit: UNIT.optional() });
  type Ing = { name: string; qty?: number | null; unit?: string };
  const ingText = (i: Ing) => [i.qty ?? "", i.unit ?? "", i.name].filter(Boolean).join(" ");

  server.registerTool(
    "get_meal_week",
    {
      title: "Get meal week",
      description:
        "The meal plan for one Mon–Sun week (default: this week) and the current grocery list. The grocery list is the household's active list (not per week); from_plan items were generated from a week's meals.",
      inputSchema: { date: DATE.optional().describe("Any date in the week you want; default today") },
      annotations: { readOnlyHint: true },
    },
    withCtx(async ({ date }, c) => {
      const monday = mondayOf(date ?? localDate(c.tz));
      const sunday = addDays(monday, 6);
      const [meals, groceries] = await Promise.all([
        sb
          .from("meals")
          .select("id, date, slot, title, portions, cooked, cook_id, ingredients, notes")
          .eq("household_id", c.householdId)
          .gte("date", monday)
          .lte("date", sunday)
          .order("date"),
        sb
          .from("grocery_items")
          .select("id, name, qty, unit, category, checked, from_plan, note")
          .eq("household_id", c.householdId)
          .eq("archived", false)
          .order("created_at"),
      ]);
      if (meals.error || groceries.error) return fail((meals.error ?? groceries.error)!.message);
      return ok({
        week: { from: monday, to: sunday },
        meals: meals.data.map((m) =>
          drop({
            id: m.id,
            date: m.date,
            slot: m.slot,
            title: m.title,
            portions: m.portions,
            cooked: m.cooked,
            cook: m.cook_id ? nameOf(m.cook_id, c.members) : null,
            ingredients: (m.ingredients as Ing[]).map(ingText),
            notes: m.notes,
          }),
        ),
        groceries: groceries.data.map((g) =>
          drop({
            id: g.id,
            item: ingText({ name: g.name, qty: g.qty, unit: g.unit }),
            category: g.category,
            checked: g.checked,
            from_plan: g.from_plan,
            note: g.note,
          }),
        ),
      });
    }),
  );

  server.registerTool(
    "set_meals",
    {
      title: "Set meals",
      description:
        "Plans meals on days. Each entry fills one date + slot: if that slot already has a meal it is replaced (pass meal_id when a slot holds several), otherwise a meal is added. Optionally remove meals by id. Ingredients feed the grocery list when the person taps 'Update groceries' in the app.",
      inputSchema: {
        meals: z
          .array(
            z.object({
              meal_id: ID.optional().describe("Existing meal to overwrite"),
              date: DATE,
              slot: SLOT.optional().describe("Default dinner"),
              title: z.string().min(1).max(200),
              portions: z.number().int().min(1).max(20).optional().describe("Default 2"),
              cook: WHO.optional().describe('Who cooks; omit for nobody in particular'),
              ingredients: z.array(INGREDIENT).max(60).optional(),
              notes: z.string().max(1000).optional(),
            }),
          )
          .max(21)
          .default([]),
        remove_meal_ids: z.array(ID).max(21).optional().describe("Meals to delete"),
      },
    },
    withCtx(async ({ meals, remove_meal_ids }, c) => {
      const errors: string[] = [];
      const plans = meals.map((m) => ({ m, cook: resolvePerson(m.cook, userId, c.members) }));
      plans.forEach(({ cook }, i) => "error" in cook && errors.push(`meals[${i}]: ${cook.error}`));
      if (errors.length) return fail(...errors);

      const dates = [...new Set(meals.map((m) => m.date))];
      const { data: existing, error } = dates.length
        ? await sb.from("meals").select("id, date, slot").eq("household_id", c.householdId).in("date", dates)
        : { data: [], error: null };
      if (error) return fail(error.message);

      const result: { set: unknown[]; removed: number } = { set: [], removed: 0 };
      for (const { m, cook } of plans) {
        const slot = m.slot ?? "dinner";
        const fields = {
          date: m.date,
          slot,
          title: m.title.trim(),
          portions: m.portions ?? 2,
          cook_id: "id" in cook ? cook.id : null,
          ingredients: (m.ingredients ?? []).map((i) => ({ name: i.name.trim(), qty: i.qty ?? null, unit: i.unit ?? "" })),
          notes: m.notes?.trim() || null,
        };
        let targetId = m.meal_id;
        if (!targetId) {
          const inSlot = (existing ?? []).filter((e) => e.date === m.date && e.slot === slot);
          if (inSlot.length > 1) {
            errors.push(`${m.date} ${slot} has ${inSlot.length} meals; pass meal_id to choose (ids: ${inSlot.map((e) => e.id).join(", ")}).`);
            continue;
          }
          targetId = inSlot[0]?.id;
        }
        const res = targetId
          ? await sb.from("meals").update(fields).eq("id", targetId).eq("household_id", c.householdId).select("id, date, slot, title")
          : await sb.from("meals").insert({ ...fields, household_id: c.householdId, created_by: userId }).select("id, date, slot, title");
        if (res.error) errors.push(`${m.date} ${slot}: ${res.error.message}`);
        else if (!res.data?.length) errors.push(`meal ${targetId} not found`);
        else result.set.push({ ...res.data[0], action: targetId ? "replaced" : "added" });
      }
      if (remove_meal_ids?.length) {
        const { data, error: delErr } = await sb.from("meals").delete().in("id", remove_meal_ids).eq("household_id", c.householdId).select("id");
        if (delErr) errors.push(delErr.message);
        result.removed = data?.length ?? 0;
      }
      return errors.length ? { ...ok({ ...result, errors }), isError: result.set.length === 0 && result.removed === 0 } : ok(result);
    }),
  );

  server.registerTool(
    "add_grocery_items",
    {
      title: "Add grocery items",
      description: "Adds items to the household's grocery list by hand. Category is guessed from the name if omitted.",
      inputSchema: {
        items: z
          .array(
            z.object({
              name: z.string().min(1).max(120),
              qty: z.number().positive().optional(),
              unit: UNIT.optional(),
              category: GROCERY_CATEGORY.optional(),
              note: z.string().max(300).optional(),
            }),
          )
          .min(1)
          .max(50),
      },
    },
    withCtx(async ({ items }, c) => {
      const { data, error } = await sb
        .from("grocery_items")
        .insert(
          items.map((i) => ({
            household_id: c.householdId,
            created_by: userId,
            name: i.name.trim(),
            qty: i.qty ?? null,
            unit: i.unit ?? "",
            category: i.category ?? guessCategory(i.name),
            note: i.note?.trim() || null,
          })),
        )
        .select("id, name, category");
      return error ? fail(error.message) : ok({ added: data });
    }),
  );

  server.registerTool(
    "remove_grocery_items",
    {
      title: "Remove grocery items",
      description: "Deletes items from the grocery list by id (from get_meal_week).",
      inputSchema: { item_ids: z.array(ID).min(1).max(100) },
      annotations: { destructiveHint: true },
    },
    withCtx(async ({ item_ids }, c) => {
      const { data, error } = await sb.from("grocery_items").delete().in("id", item_ids).eq("household_id", c.householdId).select("id, name");
      if (error) return fail(error.message);
      const missing = item_ids.filter((id) => !data?.some((d) => d.id === id));
      return ok(drop({ removed: data, not_found: missing.length ? missing : null }));
    }),
  );

  // ───────────────────────── Things ─────────────────────────

  server.registerTool(
    "list_things",
    {
      title: "List wishlist and purchases",
      description:
        "The household's wishlist (plus your private wishes) and logged purchases with warranty dates and manual links. Prices are in the item's currency (usually DKK).",
      inputSchema: {
        show: z.enum(["both", "wishlist", "purchases"]).optional().describe("Default both"),
        wish_status: z.enum(["wanted", "bought", "all"]).optional().describe("Default wanted"),
      },
      annotations: { readOnlyHint: true },
    },
    withCtx(async ({ show = "both", wish_status = "wanted" }, c) => {
      const out: Record<string, unknown> = {};
      if (show !== "purchases") {
        let q = sb
          .from("wishlist_items")
          .select("id, title, for_user_id, priority, price_estimate, currency, url, notes, status, is_private")
          .eq("household_id", c.householdId);
        if (wish_status !== "all") q = q.eq("status", wish_status);
        const { data, error } = await q.order("created_at", { ascending: false });
        if (error) return fail(error.message);
        out.wishlist = data.map((w) =>
          drop({
            id: w.id,
            title: w.title,
            for: nameOf(w.for_user_id, c.members),
            priority: w.priority === "medium" ? null : w.priority,
            price: w.price_estimate != null ? `${w.price_estimate} ${w.currency}` : null,
            url: w.url,
            status: wish_status === "all" ? w.status : null,
            private: w.is_private,
            notes: w.notes,
          }),
        );
      }
      if (show !== "wishlist") {
        const { data, error } = await sb
          .from("purchases")
          .select("id, name, brand, model, category, owner_id, store, price, currency, purchased_on, warranty_until, manual_url")
          .eq("household_id", c.householdId)
          .order("purchased_on", { ascending: false, nullsFirst: false });
        if (error) return fail(error.message);
        out.purchases = data.map((p) =>
          drop({
            id: p.id,
            name: [p.brand, p.name, p.model].filter(Boolean).join(" "),
            category: p.category,
            owner: nameOf(p.owner_id, c.members),
            store: p.store,
            price: p.price != null ? `${p.price} ${p.currency}` : null,
            bought: p.purchased_on,
            warranty_until: p.warranty_until,
            manual: p.manual_url,
          }),
        );
      }
      return ok(out);
    }),
  );

  server.registerTool(
    "add_wish",
    {
      title: "Add wishlist item",
      description: 'Adds something to the wishlist, for you, another member (e.g. "Tanya") or the household. Mark private for gift ideas the others should not see.',
      inputSchema: {
        title: z.string().min(1).max(200),
        for: WHO.describe('"me", "household", or a member\'s name like "Tanya"'),
        priority: PRIORITY.optional(),
        price_estimate: z.number().nonnegative().optional(),
        currency: z.enum(["DKK", "EUR", "SEK", "NOK", "GBP", "USD"]).optional().describe("Default DKK"),
        url: z.string().url().optional(),
        notes: z.string().max(1000).optional(),
        private: z.boolean().optional().describe("Only you can see it (default false)"),
      },
    },
    withCtx(async (a, c) => {
      const who = resolvePerson(a.for, userId, c.members);
      if ("error" in who) return fail(who.error);
      const { data, error } = await sb
        .from("wishlist_items")
        .insert({
          household_id: c.householdId,
          created_by: userId,
          title: a.title.trim(),
          for_user_id: who.id,
          priority: a.priority ?? "medium",
          price_estimate: a.price_estimate ?? null,
          currency: a.currency ?? "DKK",
          url: a.url ?? null,
          notes: a.notes?.trim() || null,
          is_private: a.private ?? false,
        })
        .select("id, title, for_user_id, is_private")
        .single();
      if (error) return fail(error.message);
      return ok(drop({ id: data.id, title: data.title, for: nameOf(data.for_user_id, c.members), private: data.is_private }));
    }),
  );

  server.registerTool(
    "log_purchase",
    {
      title: "Log purchase",
      description:
        "Records something bought: date, price, warranty end and manual link. Pass from_wish_id to also mark that wishlist item as bought and link it.",
      inputSchema: {
        name: z.string().min(1).max(200),
        purchased_on: DATE,
        price: z.number().nonnegative().optional(),
        currency: z.enum(["DKK", "EUR", "SEK", "NOK", "GBP", "USD"]).optional().describe("Default DKK"),
        warranty_until: DATE.optional().describe("Warranty end date"),
        manual_url: z.string().url().optional(),
        brand: z.string().max(100).optional(),
        model: z.string().max(100).optional(),
        category: PURCHASE_CATEGORY.optional().describe("Default other"),
        store: z.string().max(100).optional(),
        owner: WHO.optional().describe('Whose it is; default "household"'),
        product_url: z.string().url().optional(),
        notes: z.string().max(2000).optional(),
        from_wish_id: ID.optional(),
      },
    },
    withCtx(async (a, c) => {
      const who = resolvePerson(a.owner, userId, c.members);
      if ("error" in who) return fail(who.error);
      if (a.warranty_until && a.warranty_until < a.purchased_on) return fail("warranty_until is before purchased_on.");
      const { data, error } = await sb
        .from("purchases")
        .insert({
          household_id: c.householdId,
          created_by: userId,
          name: a.name.trim(),
          purchased_on: a.purchased_on,
          price: a.price ?? null,
          currency: a.currency ?? "DKK",
          warranty_until: a.warranty_until ?? null,
          manual_url: a.manual_url ?? null,
          brand: a.brand?.trim() || null,
          model: a.model?.trim() || null,
          category: a.category ?? "other",
          store: a.store?.trim() || null,
          owner_id: who.id,
          product_url: a.product_url ?? null,
          notes: a.notes?.trim() || null,
        })
        .select("id, name, purchased_on, warranty_until")
        .single();
      if (error) return fail(error.message);
      let wish: string | undefined;
      if (a.from_wish_id) {
        const { data: w } = await sb
          .from("wishlist_items")
          .update({ status: "bought", bought_at: new Date().toISOString(), bought_by: userId, purchase_id: data.id })
          .eq("id", a.from_wish_id)
          .eq("household_id", c.householdId)
          .select("id");
        wish = w?.length ? "marked bought" : `wish ${a.from_wish_id} not found; purchase saved anyway`;
      }
      return ok(drop({ ...data, wish }));
    }),
  );

  // ───────────────────────── Habits (the caller's own) ─────────────────────────

  const HABIT_DAY = DATE.optional().describe("Default today, by the clock of the phone last used with hjem");

  server.registerTool(
    "list_habits",
    {
      title: "List my habits",
      description:
        "Your personal daily habits (private to you; not the household's tasks): type, target, days, whether paused, current and best streak. For today's progress use get_habits_today.",
      inputSchema: { include_archived: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    withCtx(async ({ include_archived }) => {
      let q = sb.from("habits").select("*").order("position").order("created_at");
      if (!include_archived) q = q.is("archived_at", null);
      const [{ data, error }, streaks] = await Promise.all([q, sb.rpc("habit_streaks", { p_user: userId })]);
      if (error ?? streaks.error) return fail((error ?? streaks.error)!.message);
      const by = new Map((streaks.data as { habit_id: string; current: number; best: number }[]).map((s) => [s.habit_id, s]));
      return ok(
        (data as Habit[]).map((h) =>
          drop({
            id: h.id,
            name: h.name,
            type: h.kind,
            target: h.kind === "count" ? `${h.target} ${h.unit}`.trim() : undefined,
            one_tap: h.kind === "count" && h.step > 1 ? h.step : undefined,
            doses: h.kind === "check" && h.doses.length > 1 ? h.doses.map((d, i) => [d.label || `Dose ${i + 1}`, d.time].filter(Boolean).join(" ")) : undefined,
            days: scheduleOf(h.days) ?? "every day",
            paused: !!h.paused_at,
            archived: !!h.archived_at,
            streak: by.get(h.id)?.current ?? 0,
            best_streak: by.get(h.id)?.best ?? 0,
          }),
        ),
      );
    }),
  );

  server.registerTool(
    "get_habits_today",
    {
      title: "Get my habits today",
      description: "Your habits scheduled for a day (default today) with progress, what is left, and streaks.",
      inputSchema: { date: HABIT_DAY },
      annotations: { readOnlyHint: true },
    },
    withCtx(async ({ date }) => {
      const { data, error } = await sb.rpc("habits_today", { p_day: date ?? null });
      if (error) return fail(error.message);
      return ok((data as HabitDay[]).map((r) => drop(habitOut(r))));
    }),
  );

  server.registerTool(
    "log_habit",
    {
      title: "Log a habit",
      description:
        'Log one of your own habits. increment: add to a count habit ("log 2 glasses of water" = habit "water", amount 2). check: tick a yes/no habit, one dose per call. slip: log a slip on an "avoid" habit. undo: increment takes the amount away, check unticks, slip removes the slip. Returns the new progress.',
      inputSchema: {
        habit: z.string().min(1).describe("Name (part of it is enough) or id"),
        action: z.enum(["increment", "check", "slip"]),
        amount: z.number().int().min(1).max(100000).optional().describe("increment only, in the habit's unit. Default: one tap's worth"),
        dose: z.string().optional().describe('check only: which dose, by name or time ("Evening", "20:00"). Default: the next one not taken'),
        undo: z.boolean().optional(),
        note: z.string().max(300).optional(),
        date: HABIT_DAY,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    withCtx(async (a) => {
      const { data, error } = await sb.rpc("habits_today", { p_day: a.date ?? null, p_all: true });
      if (error) return fail(error.message);
      if (a.date && !data.length) return fail(`No habits on ${a.date}: it is in the future, or before your first habit began.`);
      const hit = findHabit(a.habit, data as HabitDay[]);
      if ("error" in hit) return fail(hit.error);
      const h = hit.habit;
      const fits = { count: "increment", check: "check", avoid: "slip" } as const;
      if (a.action !== fits[h.kind]) return fail(`"${h.name}" is logged with action "${fits[h.kind]}".`);
      let dose: string | null = null;
      if (a.dose) {
        const want = a.dose.trim().toLowerCase();
        const i = h.doses.findIndex((d, n) => [d.id, d.label.toLowerCase(), d.time, `dose ${n + 1}`].includes(want) && want !== "");
        if (i < 0) return fail(`"${h.name}" has no dose "${a.dose}".`);
        dose = h.doses[i].id;
      }
      const saved = await sb.rpc("log_habit", {
        p_habit_id: h.id,
        p_action: a.action === "increment" ? "add" : a.action === "check" ? (a.undo ? "uncheck" : "check") : a.undo ? "clear" : "slip",
        p_amount: a.action === "increment" ? (a.amount ?? h.step) * (a.undo ? -1 : 1) : null,
        p_dose: dose,
        p_day: h.day,
        p_note: a.note ?? null,
      });
      if (saved.error) return fail(saved.error.message);
      return ok(drop(habitOut(saved.data as HabitDay)));
    }),
  );

  // ───────────────────────── Baby (read-only) ─────────────────────────

  const BABY_COLS = "kind, subtype, started_at, ended_at, amount, unit, foods, note, detail";

  async function babyOf(c: Ctx, babyId?: string) {
    let q = sb.from("babies").select("id, name, birth_date").eq("household_id", c.householdId);
    if (babyId) q = q.eq("id", babyId);
    const { data } = await q.order("birth_date").limit(1);
    return data?.[0] as { id: string; name: string; birth_date: string } | undefined;
  }

  /** Events overlapping [from 00:00, to+1 00:00) local, incl. a night sleep that started the evening before. */
  async function babyEvents(babyId: string, from: string, to: string, tz: string) {
    const start = dayBounds(from, tz).start;
    const end = dayBounds(to, tz).end;
    return sb
      .from("baby_events")
      .select(BABY_COLS)
      .eq("baby_id", babyId)
      .lt("started_at", end)
      .or(`started_at.gte.${start},ended_at.gte.${start},and(kind.eq.sleep,ended_at.is.null,started_at.gte.${addDays(from, -1)})`)
      .order("started_at");
  }

  server.registerTool(
    "get_baby_today",
    {
      title: "Get baby's day",
      description:
        "One day of the baby log (default today, household time): every event (times local, kind like bottle:formula, sleep:nap, solids) and day totals (bottle ml, sleep and nap minutes, foods, nappies). Read-only.",
      inputSchema: { date: DATE.optional(), baby_id: ID.optional().describe("Only if there is more than one baby") },
      annotations: { readOnlyHint: true },
    },
    withCtx(async ({ date, baby_id }, c) => {
      const baby = await babyOf(c, baby_id);
      if (!baby) return fail("No baby in this household.");
      const day = date ?? localDate(c.tz);
      const { data, error } = await babyEvents(baby.id, day, day, c.tz);
      if (error) return fail(error.message);
      const events = data as BabyEvent[];
      return ok({
        baby: baby.name,
        totals: summarizeDay(events, day, c.tz),
        events: events.map((e) => compactEvent(e, c.tz)),
      });
    }),
  );

  server.registerTool(
    "get_baby_history",
    {
      title: "Get baby history",
      description:
        "Day-by-day totals for the last N days (default 7, newest first): bottles and ml, nursing, sleep and nap minutes, solids and foods tried, nappies, meds. Plus the latest growth measurements. Read-only.",
      inputSchema: {
        days: z.number().int().min(1).max(60).optional(),
        baby_id: ID.optional().describe("Only if there is more than one baby"),
      },
      annotations: { readOnlyHint: true },
    },
    withCtx(async ({ days = 7, baby_id }, c) => {
      const baby = await babyOf(c, baby_id);
      if (!baby) return fail("No baby in this household.");
      const today = localDate(c.tz);
      const from = addDays(today, -(days - 1));
      const [{ data, error }, growth] = await Promise.all([
        babyEvents(baby.id, from, today, c.tz),
        sb.from("baby_events").select("subtype, started_at, amount, unit").eq("baby_id", baby.id).eq("kind", "growth").order("started_at", { ascending: false }).limit(9),
      ]);
      if (error) return fail(error.message);
      const events = data as BabyEvent[];
      const latest: Record<string, string> = {};
      for (const g of growth.data ?? []) {
        if (g.subtype && !latest[g.subtype]) latest[g.subtype] = `${Number(g.amount)}${g.unit ?? ""} (${localDate(c.tz, new Date(g.started_at))})`;
      }
      const daysOut = Array.from({ length: days }, (_, i) => addDays(today, -i)).map((d) => summarizeDay(events, d, c.tz));
      return ok({ baby: baby.name, born: baby.birth_date, days: daysOut, growth: latest });
    }),
  );

  return server;
}
