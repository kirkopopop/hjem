"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "@/components/AppProvider";
import { Avatar, Icon } from "@/components/Icon";
import { MealSheet } from "@/components/MealSheet";
import { RecipeSheet } from "@/components/RecipeSheet";
import { RecipeView } from "@/components/RecipeView";
import { RecipeArt, RecipeMeta } from "@/components/RecipeBits";
import { EmptyState, LoadError, ProgressRing, Skeleton } from "@/components/ui";
import { Pic, PicTile } from "@/components/Pic";
import { groceryPic } from "@/lib/pics";
import { buzz } from "@/lib/prefs";
import { PLATE_KEYS, seedPlatesOnce, seedPlatesRecipes } from "@/lib/recipeSeed";
import { daysFromToday, formatDayMonth, formatWeekday, intlLocale, isoWeekNumber, localISODate, weekDates } from "@/lib/dates";
import { CATEGORY_ORDER, guessCategory } from "@/lib/grocery";
import { aggregateIngredients, fmtQty, groceryKey, parseIngredient } from "@/lib/ingredients";
import type { Key } from "@/lib/i18n";
import { useLiveSync } from "@/lib/useLiveSync";
import { useLoadState } from "@/lib/useLoadState";
import type { GroceryCategory, GroceryItem, Meal, MealSlot, Recipe } from "@/lib/types";

const SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner"];
type View = "plan" | "groceries" | "recipes";
type Editing = { meal: Meal | null; date: string; slot: MealSlot; recipe?: Recipe | null };

export default function MealsPage() {
  const { t, locale, userId, household, member, members, notify, fail, celebrate } = useApp();
  const [view, setView] = useState<View>("plan");
  const [offset, setOffset] = useState(0);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [recipeEditing, setRecipeEditing] = useState<Recipe | "new" | null>(null);
  const [recipeViewing, setRecipeViewing] = useState<Recipe | null>(null);
  const [syncing, setSyncing] = useState(false);
  const hid = household?.id;
  const days = useMemo(() => weekDates(offset), [offset]);

  const { loaded: mealsLoaded, failed: mealsFailed, settle: settleMeals } = useLoadState(days[0]);
  const { loaded: itemsLoaded, failed: itemsFailed, settle: settleItems } = useLoadState();
  const { loaded: recipesLoaded, failed: recipesFailed, settle: settleRecipes } = useLoadState();

  const loadMeals = useCallback(async () => {
    if (!hid) return;
    const { data, error } = await supabase().from("meals").select("*").eq("household_id", hid).gte("date", days[0]).lte("date", days[6]);
    if (settleMeals(error)) setMeals((data ?? []) as Meal[]);
  }, [hid, days, settleMeals]);

  const loadItems = useCallback(async () => {
    if (!hid) return;
    const { data, error } = await supabase().from("grocery_items").select("*").eq("household_id", hid).eq("archived", false).order("created_at");
    if (settleItems(error)) setItems((data ?? []) as GroceryItem[]);
  }, [hid, settleItems]);

  const loadRecipes = useCallback(async () => {
    if (!hid) return;
    const { data, error } = await supabase().from("recipes").select("*").eq("household_id", hid).order("title");
    if (settleRecipes(error)) setRecipes((data ?? []) as Recipe[]);
  }, [hid, settleRecipes]);

  // Deep links such as /meals?view=groceries from the home screen.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the URL once on mount
    if (v === "groceries" || v === "recipes" || v === "plan") setView(v);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    loadMeals();
  }, [loadMeals]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    loadItems();
    loadRecipes();
  }, [loadItems, loadRecipes]);

  // First visit: bring in the Today's Plates recipe library (once per household).
  useEffect(() => {
    if (!hid || !userId) return;
    seedPlatesOnce(hid, userId).then((res) => {
      if (res?.ok && res.count > 0) {
        notify(t("addedRecipes", { n: res.count }));
        loadRecipes();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hid, userId]);

  useLiveSync(hid, "meals", { meals: loadMeals, grocery_items: loadItems, recipes: loadRecipes });

  const mealAt = (date: string, slot: MealSlot) => meals.find((m) => m.date === date && m.slot === slot);
  // A slot can hold several meals (e.g. porridge and a smoothie for breakfast); oldest first.
  const mealsAt = (date: string, slot: MealSlot) =>
    meals
      .filter((m) => m.date === date && m.slot === slot)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  const recipeById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const kcalOf = (m: Meal) => (m.recipe_id ? recipeById.get(m.recipe_id)?.kcal ?? null : null);
  const dayKcal = (date: string) => {
    const known = meals.filter((m) => m.date === date).map(kcalOf).filter((k): k is number => k != null);
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  };
  const weekKcals = days.map(dayKcal).filter((k): k is number => k != null);
  const weekAvg = weekKcals.length ? Math.round(weekKcals.reduce((a, b) => a + b, 0) / weekKcals.length) : null;
  const fmtN = (n: number) => new Intl.NumberFormat(intlLocale(locale)).format(n);
  const openCount = items.filter((i) => !i.checked).length;
  const dinnerDays = new Set(meals.filter((m) => m.slot === "dinner" && days.includes(m.date)).map((m) => m.date)).size;

  async function toggleCooked(meal: Meal, el?: Element) {
    if (!meal.cooked) celebrate(el);
    setMeals((prev) => prev.map((m) => (m.id === meal.id ? { ...m, cooked: !m.cooked } : m)));
    const { error } = await supabase().from("meals").update({ cooked: !meal.cooked }).eq("id", meal.id);
    if (error) {
      fail(error.message);
      loadMeals();
    }
  }

  /**
   * Makes the grocery list match the week's plan: same products are added up
   * (3 eggs + 2 eggs = 5 eggs), changed amounts are updated, and items no longer
   * needed are removed unless already ticked off. Items you added by hand stay.
   */
  async function updateGroceries() {
    // Without the plan and the list, everything planned would look like it is no longer needed.
    if (!hid || !userId || !mealsLoaded || !itemsLoaded) return;
    setSyncing(true);
    const week = days[0];
    const today = localISODate();
    const needs = aggregateIngredients(meals.filter((m) => !m.cooked && m.date >= today));
    const existing = new Map(
      items.filter((i) => i.from_plan && i.plan_week === week).map((i) => [groceryKey(i.name, i.qty, i.unit), i] as const),
    );
    const sb = supabase();
    const inserts: Partial<GroceryItem>[] = [];
    const updates: { id: string; qty: number | null; unit: string; note: string }[] = [];
    for (const n of needs) {
      const note = n.meals.join(", ").slice(0, 300);
      const ex = existing.get(n.key);
      if (ex) {
        existing.delete(n.key);
        if (ex.qty !== n.qty || ex.unit !== n.unit || ex.note !== note) updates.push({ id: ex.id, qty: n.qty, unit: n.unit, note });
      } else {
        inserts.push({
          household_id: hid,
          name: n.name,
          qty: n.qty,
          unit: n.unit,
          note,
          category: guessCategory(n.name),
          from_plan: true,
          plan_week: week,
          created_by: userId,
        });
      }
    }
    const stale = [...existing.values()].filter((i) => !i.checked).map((i) => i.id);
    // All writes at once; each part only counts if it actually went through.
    const [insertRes, updateRes, deleteRes] = await Promise.all([
      inserts.length ? sb.from("grocery_items").insert(inserts) : null,
      Promise.all(updates.map(({ id, ...patch }) => sb.from("grocery_items").update(patch).eq("id", id))),
      stale.length ? sb.from("grocery_items").delete().in("id", stale) : null,
    ]);
    const added = insertRes && !insertRes.error ? inserts.length : 0;
    const changed = updateRes.filter((r) => !r.error).length;
    const removed = deleteRes && !deleteRes.error ? stale.length : 0;
    const firstError = insertRes?.error ?? updateRes.find((r) => r.error)?.error ?? deleteRes?.error;
    await loadItems();
    setSyncing(false);
    if (firstError) fail(firstError.message);
    else notify(added || changed || removed ? t("groceriesUpdated", { added, changed, removed }) : t("groceriesUpToDate"), 3200);
  }

  function freeSlot(date: string): MealSlot {
    return (["dinner", "lunch", "breakfast"] as MealSlot[]).find((s) => !mealAt(date, s)) ?? "dinner";
  }

  const eaters = members.filter((x) => x.role !== "device").length;
  const cookedButton = (m: Meal) => (
    <button
      type="button"
      className={`check small${m.cooked ? " on" : ""}`}
      aria-label={t("markCooked", { title: m.title })}
      aria-pressed={m.cooked}
      onClick={(e) => toggleCooked(m, e.currentTarget)}
    >
      {m.cooked && <Icon name="check" size={14} stroke={2.8} />}
    </button>
  );
  const art = (m: Meal) => <RecipeArt recipe={m.recipe_id ? recipeById.get(m.recipe_id) : null} title={m.title} />;
  /** "Dinner", with the portions only when they differ from one each. */
  const slotLine = (m: Meal, slot: boolean) =>
    [slot && t(m.slot), m.portions !== eaters && t("portionsShort", { n: m.portions })].filter(Boolean).join(" · ");

  function renderMeal(m: Meal, firstInSlot: boolean) {
    const cook = member(m.cook_id);
    const line = slotLine(m, firstInSlot);
    return (
      <div key={m.id} className={`meal-row${m.slot === "dinner" ? " is-dinner" : ""}`}>
        <span className="meal-thumb">{art(m)}</span>
        <button type="button" className="meal-main" onClick={() => setEditing({ meal: m, date: m.date, slot: m.slot })}>
          <span className="meal-title">{m.title}</span>
          {line && <span className="meal-slot">{line}</span>}
        </button>
        {cook && <Avatar name={cook.profile.display_name} color={cook.profile.color} size={26} />}
        {daysFromToday(m.date) < 0 && cookedButton(m)}
      </div>
    );
  }

  /** Today's meals are shown large: the dish itself, who cooks it, and a tick when it's made. */
  function renderToday(m: Meal) {
    const cook = member(m.cook_id);
    return (
      <div key={m.id} className={`today-meal${m.cooked ? " is-cooked" : ""}`}>
        <button type="button" className="today-meal-main" onClick={() => setEditing({ meal: m, date: m.date, slot: m.slot })}>
          <span className="today-meal-pic">{art(m)}</span>
          <span className="meal-title">{m.title}</span>
          <span className="meal-slot">{slotLine(m, true)}</span>
        </button>
        {cook && (
          <span className="today-meal-cook">
            <Avatar name={cook.profile.display_name} color={cook.profile.color} size={28} />
          </span>
        )}
        {cookedButton(m)}
      </div>
    );
  }

  const label = (c: GroceryCategory) => t(`category_${c}` as Key);
  const unitLabel = (u: string) => t(`unit_${u}` as Key);

  return (
    <div className="meals-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t("meals")}</h1>
          {/* The week only matters to the plan; the grocery list and recipes aren't tied to one. */}
          {view === "plan" && (
            <span className="page-sub" aria-live="polite">
              {offset === 0 ? t("thisWeek") : t("weekLabel", { n: isoWeekNumber(days[0]) })} · {formatDayMonth(days[0], locale)} – {formatDayMonth(days[6], locale)}
            </span>
          )}
        </div>
        {view === "plan" && (
          <div className="row" style={{ gap: 6 }}>
            {offset !== 0 && (
              <button type="button" className="btn small secondary" onClick={() => setOffset(0)}>
                {t("thisWeek")}
              </button>
            )}
            <button type="button" className="icon-btn round" aria-label={t("prevWeek")} onClick={() => setOffset((o) => o - 1)}>
              <Icon name="chevronLeft" size={18} stroke={2.2} />
            </button>
            <button type="button" className="icon-btn round" aria-label={t("nextWeek")} onClick={() => setOffset((o) => o + 1)}>
              <Icon name="chevronRight" size={18} stroke={2.2} />
            </button>
          </div>
        )}
      </div>

      <div className="segmented" role="tablist" style={{ marginBottom: 14 }}>
        <button type="button" role="tab" aria-selected={view === "plan"} onClick={() => setView("plan")}>
          {t("plan")}
        </button>
        <button type="button" role="tab" aria-selected={view === "groceries"} onClick={() => setView("groceries")}>
          {t("groceries")}
          {openCount > 0 ? ` · ${openCount}` : ""}
        </button>
        <button type="button" role="tab" aria-selected={view === "recipes"} onClick={() => setView("recipes")}>
          {t("recipes")}
        </button>
      </div>

      {view === "plan" && mealsFailed && <LoadError onRetry={loadMeals} />}
      {view === "plan" && !mealsFailed && (
        <>
          <ul className="plan-grid stagger" key={offset}>
            {days.map((date) => {
              const today = daysFromToday(date) === 0;
              const groups = SLOTS.map((s) => mealsAt(date, s));
              // Days gone by with nothing on them shrink to one line, so today is near the top.
              const past = daysFromToday(date) < 0;
              const empty = groups.every((g) => g.length === 0);
              return (
                <li key={date} className={`day-card${today ? " is-today" : ""}${past ? " is-past" : ""}${past && empty ? " is-empty" : ""}`}>
                  <div className="day-head">
                    <span className="day-name">{formatWeekday(date, locale)}</span>
                    <span className="day-date">{today ? t("today") : formatDayMonth(date, locale)}</span>
                    <span className="grow" />
                    {dayKcal(date) != null && (
                      <span className="day-kcal" title={t("dayKcal", { n: fmtN(dayKcal(date)!) })}>
                        {t("kcalShort", { n: fmtN(dayKcal(date)!) })}
                      </span>
                    )}
                    {/* Always one quiet way to add another meal (a second breakfast, a past day); the sheet picks the slot. */}
                    <button
                      type="button"
                      className="icon-btn small day-add"
                      aria-label={t("addMealOn", { day: formatWeekday(date, locale) })}
                      onClick={() => setEditing({ meal: null, date, slot: freeSlot(date) })}
                    >
                      <Icon name="plus" size={16} stroke={2.2} />
                    </button>
                  </div>
                  {today && !empty ? (
                    <div className="today-meals">{groups.flat().map(renderToday)}</div>
                  ) : (
                    groups.map((list) => list.map((m, i) => renderMeal(m, i === 0)))
                  )}
                  {/* Dinner is the meal worth a reminder; the "+" above adds anything else. */}
                  {!past && groups[2].length === 0 && (
                    <button
                      type="button"
                      className="plan-empty"
                      aria-label={t("addSlotOn", { slot: t("dinner"), day: formatWeekday(date, locale) })}
                      onClick={() => setEditing({ meal: null, date, slot: "dinner" })}
                    >
                      <PicTile name="dinner" size={34} />
                      {t("planDinner")}
                    </button>
                  )}
                </li>
              );
            })}
            {/* Eighth cell: fills the gap next to Sunday with the week's summary. */}
            <li className="week-card" aria-labelledby="week-card-h">
              <span className="dial" aria-hidden="true">
                <ProgressRing value={dinnerDays / 7} size={58} stroke={6}>
                  <b className="week-card-count">{dinnerDays}</b>
                </ProgressRing>
              </span>
              <div className="week-card-text">
                <h2 id="week-card-h" className="week-card-num">{t("dinnersPlanned", { n: dinnerDays })}</h2>
                {weekAvg != null && <span className="week-card-meta">{t("weekKcal", { n: fmtN(weekAvg) })}</span>}
              </div>
              <button type="button" className="btn" onClick={updateGroceries} disabled={syncing || !mealsLoaded || !itemsLoaded}>
                <Icon name="cart" size={18} />
                {syncing ? t("working") : t("updateGroceriesShort")}
              </button>
            </li>
          </ul>
        </>
      )}

      {view === "groceries" && (
        <>
          <Groceries items={items} loaded={itemsLoaded} failed={itemsFailed} reload={loadItems} label={label} unitLabel={unitLabel} />
          <button type="button" className="btn soft block" style={{ marginTop: 14 }} onClick={updateGroceries} disabled={syncing || !mealsLoaded || !itemsLoaded}>
            <Icon name="repeat" size={18} />
            {syncing ? t("working") : t("updateGroceries")}
          </button>
        </>
      )}

      {view === "recipes" && (
        <Recipes
          recipes={recipes}
          loaded={recipesLoaded}
          failed={recipesFailed}
          reload={loadRecipes}
          onOpen={setRecipeViewing}
          onNew={() => setRecipeEditing("new")}
          onRestore={async () => {
            if (!hid || !userId) return;
            notify(t("addingRecipes"));
            const res = await seedPlatesRecipes(hid, userId);
            if (res.ok) notify(t("addedRecipes", { n: res.count }));
            else fail(res.error);
            loadRecipes();
          }}
        />
      )}

      {recipeViewing && (
        <RecipeView
          recipe={recipeViewing}
          onClose={() => setRecipeViewing(null)}
          onEdit={() => {
            setRecipeEditing(recipeViewing);
            setRecipeViewing(null);
          }}
          onPlan={() => {
            const r = recipeViewing;
            setRecipeViewing(null);
            const date = days.includes(localISODate()) ? localISODate() : days[0];
            setView("plan");
            setEditing({ meal: null, date, slot: r.meal_type === "breakfast" ? "breakfast" : freeSlot(date), recipe: r });
          }}
        />
      )}

      {editing && (
        <MealSheet
          meal={editing.meal}
          date={editing.date}
          slot={editing.slot}
          recipe={editing.recipe}
          onClose={() => {
            setEditing(null);
            loadMeals();
          }}
        />
      )}

      {recipeEditing && (
        <RecipeSheet
          recipe={recipeEditing === "new" ? null : recipeEditing}
          onClose={() => {
            setRecipeEditing(null);
            loadRecipes();
          }}
          onPlan={(r) => {
            setRecipeEditing(null);
            const date = days.includes(localISODate()) ? localISODate() : days[0];
            setView("plan");
            setEditing({ meal: null, date, slot: freeSlot(date), recipe: r });
          }}
        />
      )}
    </div>
  );
}

type Filter = "all" | "breakfast" | "main" | "healthy" | "everyday" | "comfort" | "fish" | "chicken" | "beef" | "special" | "nocook";

function Recipes({
  recipes,
  loaded,
  failed,
  reload,
  onOpen,
  onNew,
  onRestore,
}: {
  recipes: Recipe[];
  loaded: boolean;
  failed: boolean;
  reload: () => Promise<void>;
  onOpen: (r: Recipe) => void;
  onNew: () => void;
  onRestore: () => void;
}) {
  const { t } = useApp();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const q = query.trim().toLowerCase();
  const matchFilter = (r: Recipe) => {
    switch (filter) {
      case "all": return true;
      case "breakfast": return r.kind === "cook" && r.meal_type === "breakfast";
      case "main": return r.kind === "cook" && r.meal_type === "main";
      case "special": return r.is_special;
      case "nocook": return r.kind !== "cook";
      case "fish": case "chicken": case "beef": return r.protein === filter;
      default: return r.style === filter;
    }
  };
  const list = recipes
    .filter(matchFilter)
    .filter((r) => !q || r.title.toLowerCase().includes(q) || r.ingredients.some((i) => i.name.toLowerCase().includes(q)))
    .sort((a, b) => Number(a.kind !== "cook") - Number(b.kind !== "cook") || a.title.localeCompare(b.title));
  const FILTERS: [Filter, string][] = [
    ["all", t("filterAll")],
    ["breakfast", t("type_breakfast")],
    ["main", t("mains")],
    ["healthy", t("style_healthy")],
    ["everyday", t("style_everyday")],
    ["comfort", t("style_comfort")],
    ["fish", t("protein_fish")],
    ["chicken", t("protein_chicken")],
    ["beef", t("protein_beef")],
    ["special", t("weekendSpecial")],
    ["nocook", t("noCooking")],
  ];

  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <label className="search-field grow">
          <Icon name="search" size={18} />
          <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchRecipes")} aria-label={t("searchRecipes")} />
        </label>
      </div>
      <div className="chips-row" role="group" aria-label={t("recipes")}>
        {FILTERS.map(([f, label]) => (
          <button key={f} type="button" className="cal-chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {label}
          </button>
        ))}
      </div>
      {failed && <LoadError onRetry={reload} />}
      {!loaded && !failed && (
        <ul className="recipe-grid" aria-label={t("loading")}>
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="recipe-card" style={{ pointerEvents: "none" }}>
              <Skeleton h="auto" r={0} style={{ aspectRatio: "4 / 3" }} />
              <span className="recipe-text">
                <Skeleton h={15} w="80%" />
                <Skeleton h={11} w="50%" />
              </span>
            </li>
          ))}
        </ul>
      )}
      {loaded && recipes.length === 0 && (
        <EmptyState pics={["salad", "pan", "soup"]} title={t("emptyRecipesTitle")} hint={t("noRecipes")} />
      )}
      {recipes.length > 0 && list.length === 0 && (
        <EmptyState pics={["pan"]} title={t("emptyMatchTitle")} hint={t("noRecipeMatch")} />
      )}
      <ul className="recipe-grid stagger" key={filter}>
        {list.map((r) => (
          <li key={r.id}>
            <button type="button" className="recipe-card" onClick={() => onOpen(r)}>
              <span className="recipe-pic">
                <RecipeArt recipe={r} />
              </span>
              <span className="recipe-text">
                <span className="recipe-title">{r.title}</span>
                <RecipeMeta recipe={r} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {/* Only while some library recipes are missing (deleted, or never added). */}
      {loaded && PLATE_KEYS.some((k) => !recipes.some((r) => r.source_key === k)) && (
        <button type="button" className="btn secondary small" style={{ marginTop: 16 }} onClick={onRestore}>
          <Icon name="repeat" size={16} />
          {t("addPlatesRecipes")}
        </button>
      )}
      <button type="button" className="fab" onClick={onNew}>
        <Icon name="plus" size={20} stroke={2.2} />
        {t("newRecipe")}
      </button>
    </>
  );
}

const GROCERY_VIEW_KEY = "hjem-grocery-view";

function Groceries({
  items,
  loaded,
  failed,
  reload,
  label,
  unitLabel,
}: {
  items: GroceryItem[];
  loaded: boolean;
  failed: boolean;
  reload: () => Promise<void>;
  label: (c: GroceryCategory) => string;
  unitLabel: (u: string) => string;
}) {
  const { t, locale, userId, household, notify, fail } = useApp();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<GroceryCategory | null>(null);
  const [local, setLocal] = useState<Record<string, boolean>>({});
  // Pictures (like a shop shelf) or a plain list with aisles and what each item is for; each device keeps its own.
  const [asList, setAsList] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read a device preference after mount
      setAsList(localStorage.getItem(GROCERY_VIEW_KEY) === "list");
    } catch {}
  }, []);
  function switchView() {
    setAsList(!asList);
    try {
      localStorage.setItem(GROCERY_VIEW_KEY, asList ? "pics" : "list");
    } catch {}
  }
  const parsed = useMemo(() => parseIngredient(name), [name]);
  const category = picked ?? guessCategory(parsed.name || name);

  const isChecked = (i: GroceryItem) => local[i.id] ?? i.checked;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!household || !userId || !name.trim()) return;
    // "6 eggs" or "1 kg potatoes" becomes product + amount.
    const { error } = await supabase()
      .from("grocery_items")
      .insert({ household_id: household.id, name: parsed.name || name.trim(), qty: parsed.qty, unit: parsed.qty == null ? "" : parsed.unit, category, created_by: userId });
    if (error) fail(error.message);
    setName("");
    setPicked(null);
    reload();
  }

  async function toggle(i: GroceryItem) {
    const next = !isChecked(i);
    if (next) buzz(10);
    setLocal((s) => ({ ...s, [i.id]: next }));
    const { error } = await supabase().from("grocery_items").update({ checked: next }).eq("id", i.id);
    if (error) fail(error.message);
    await reload();
    setLocal((s) => {
      const copy = { ...s };
      delete copy[i.id];
      return copy;
    });
  }

  // One tap removes; the toast offers to put it back exactly as it was.
  async function removeItem(i: GroceryItem) {
    const { error } = await supabase().from("grocery_items").delete().eq("id", i.id);
    if (error) {
      fail(error.message);
      return;
    }
    reload();
    notify(t("itemRemoved", { name: i.name }), {
      undo: async () => {
        let { error: undoError } = await supabase().from("grocery_items").insert(i);
        // The meal it came from was deleted meanwhile: put the item back on its own.
        if (undoError?.code === "23503" && i.meal_id) {
          ({ error: undoError } = await supabase().from("grocery_items").insert({ ...i, meal_id: null }));
        }
        if (undoError) fail(undoError.message);
        reload();
      },
    });
  }

  // Archives (not deletes) everything ticked off, so Undo just brings those rows back.
  async function clearChecked() {
    if (!household) return;
    const { data, error } = await supabase()
      .from("grocery_items")
      .update({ archived: true })
      .eq("household_id", household.id)
      .eq("checked", true)
      .eq("archived", false)
      .select("id");
    setLocal({});
    reload();
    if (error) {
      fail(error.message);
      return;
    }
    const ids = (data ?? []).map((r: { id: string }) => r.id);
    if (!ids.length) return;
    notify(t("clearedItems", { n: ids.length }), {
      undo: async () => {
        const { error: undoError } = await supabase().from("grocery_items").update({ archived: false }).in("id", ids);
        if (undoError) fail(undoError.message);
        reload();
      },
    });
  }

  const groups = CATEGORY_ORDER.map((c) => ({
    c,
    list: items
      .filter((i) => i.category === c)
      .sort((a, b) => Number(isChecked(a)) - Number(isChecked(b)) || a.name.localeCompare(b.name)),
  })).filter((g) => g.list.length);
  // The pictures follow the aisles too, so walking the shop takes you down the page.
  const inOrder = groups.flatMap((g) => g.list);
  const left = inOrder.filter((i) => !isChecked(i));
  const ticked = inOrder.filter(isChecked);

  const tile = (i: GroceryItem) => {
    const amount = fmtQty(i.qty, i.unit, locale, unitLabel);
    const done = isChecked(i);
    return (
      <li key={i.id}>
        <button type="button" className={`g-tile${done ? " is-done" : ""}`} aria-pressed={done} onClick={() => toggle(i)}>
          <Pic name={groceryPic(i.name, i.category)} size={60} />
          <span className="g-name">{i.name}</span>
          {amount && <span className="g-qty">{amount}</span>}
          {done && (
            <span className="g-tick" aria-hidden="true">
              <Icon name="check" size={13} stroke={3} />
            </span>
          )}
        </button>
      </li>
    );
  };

  const basketHead = ticked.length > 0 && (
    <div className="basket-head">
      <h2 className="section-label">{t("inBasket", { n: ticked.length })}</h2>
      <button type="button" className="btn small ghost" onClick={clearChecked}>
        {t("clearChecked")}
      </button>
    </div>
  );

  return (
    <>
      <form className="g-add" onSubmit={add}>
        <div className="row">
          <div className="g-input grow">
            <Pic name={name.trim() ? groceryPic(parsed.name || name, category) : "basket"} size={34} />
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("addItem")}
              aria-label={t("addItem")}
              maxLength={120}
              enterKeyHint="done"
            />
          </div>
          {name.trim() ? (
            <button type="submit" className="btn g-submit" aria-label={t("add")}>
              <Icon name="plus" size={20} stroke={2.2} />
            </button>
          ) : (
            <button type="button" className="icon-btn round" aria-label={asList ? t("showPictures") : t("showList")} title={asList ? t("showPictures") : t("showList")} onClick={switchView}>
              <Icon name={asList ? "grid" : "list"} size={20} stroke={2} />
            </button>
          )}
        </div>
        {name.trim() && (
          <div className="row small" style={{ gap: 8, flexWrap: "wrap" }}>
            {parsed.qty != null && (
              <span className="chip">
                {fmtQty(parsed.qty, parsed.unit, locale, unitLabel)} · {parsed.name}
              </span>
            )}
            <label className="row" style={{ gap: 8 }}>
              <span className="muted">{t("category")}</span>
              <select className="select" style={{ minHeight: 44, width: "auto" }} value={category} onChange={(e) => setPicked(e.target.value as GroceryCategory)}>
                {CATEGORY_ORDER.map((c) => (
                  <option key={c} value={c}>
                    {label(c)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </form>

      {loaded && groups.length === 0 && <EmptyState pics={["bread", "milk", "apple"]} title={t("emptyGroceriesTitle")} hint={t("emptyGroceries")} />}
      {failed && <LoadError onRetry={reload} />}
      {!loaded && !failed && (
        <ul className="g-grid" aria-label={t("loading")}>
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i}>
              <Skeleton h={118} r={18} />
            </li>
          ))}
        </ul>
      )}

      {!asList && (
        <>
          {left.length > 0 && <ul className="g-grid">{left.map(tile)}</ul>}
          {loaded && left.length === 0 && ticked.length > 0 && <EmptyState compact pics={["basket"]} title={t("basketFull")} />}
          {basketHead}
          {ticked.length > 0 && <ul className="g-grid is-basket">{ticked.map(tile)}</ul>}
        </>
      )}

      {asList && (
        <>
          {groups.map((g) => (
            <section key={g.c}>
              <h2 className="section-label">{label(g.c)}</h2>
              <ul className="card grocery-list">
                {g.list.map((i) => {
                  const done = isChecked(i);
                  const amount = fmtQty(i.qty, i.unit, locale, unitLabel);
                  return (
                    <li key={i.id} className={`grocery${done ? " is-done" : ""}`}>
                      <label className="grocery-label">
                        <input type="checkbox" checked={done} onChange={() => toggle(i)} />
                        <PicTile name={groceryPic(i.name, i.category)} size={38} />
                        <span className="grow">
                          <span className="grocery-name">
                            {i.name}
                            {amount && <span className="grocery-qty"> · {amount}</span>}
                          </span>
                          {i.note && <span className="grocery-from">{i.note}</span>}
                        </span>
                      </label>
                      <button type="button" className="icon-btn small" aria-label={t("removeItem", { name: i.name })} onClick={() => removeItem(i)}>
                        <Icon name="close" size={16} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {ticked.length > 0 && (
            <button type="button" className="btn secondary block" style={{ marginTop: 16 }} onClick={clearChecked}>
              {t("clearChecked")}
            </button>
          )}
        </>
      )}
    </>
  );
}
