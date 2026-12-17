This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Claude connector

Claude on claude.ai can read and edit the household through the MCP endpoint
**`https://hjem-five.vercel.app/api/mcp`** (Streamable HTTP). Supabase Auth is the OAuth 2.1 server
(with dynamic client registration); you sign in with your normal hjem email and password, and every
tool runs as you with RLS, so Claude sees exactly what you see in the app (your household, plus your
own private tasks, wishes and habits).

Add it in claude.ai: **Settings → Connectors → Add custom connector**, name `hjem`, URL
`https://hjem-five.vercel.app/api/mcp`, then **Connect** and sign in → **Allow**.

One-time Supabase setup (already done if the connector works):

1. Authentication → URL Configuration: Site URL `https://hjem-five.vercel.app`; Redirect URLs include `https://hjem-five.vercel.app/**`.
2. Authentication → OAuth Server: enable it, Authorization Path `/oauth/consent`, allow dynamic client registration.

Tools: `get_household` · tasks: `list_tasks`, `create_task`, `update_task_status`, `delete_task` ·
meals: `get_meal_week`, `set_meals`, `add_grocery_items`, `remove_grocery_items` · things:
`list_things`, `add_wish`, `log_purchase` · habits (your own): `list_habits`, `get_habits_today`,
`log_habit` · baby (read-only): `get_baby_today`, `get_baby_history`.
No calendar tools (use the Google Calendar connector). kolo is in its own Supabase project and is not
reachable from here; `src/lib/mcp/guard.test.ts` fails the build if connector code mentions `kr_` tables
or the admin key.

Tests: `npm test` (unit + guards); `supabase/tests/mcp_rls.sql` (cross-household RLS, always rolls
back); `supabase/tests/habits.sql` (habit privacy and streak rules, always rolls back); `MCP_URL=… MCP_TOKEN=… node scripts/mcp-smoke.mjs` (end to end against a deployment).

## Habits

Private to each person (row-level security, not just the UI) and never on the wall display. The day
rules live in Postgres, so every client gets the same answer. A home-screen widget needs two calls,
signed in as the person:

- `POST /rest/v1/rpc/habits_today` `{}`: today's habits with `amount`, `target`, `state`, `icon`.
- `POST /rest/v1/rpc/log_habit` `{"p_habit_id": "…", "p_action": "add"}`: one tap (`step`), added
  atomically; returns the habit's new row. For yes/no habits the action is `check`, for avoid `slip`.

Reminders: times on yes/no habits become Web Push notifications on the devices where the person turned them
on. `pg_cron` runs `send_habit_reminders()` every minute; when a dose is due it calls the Edge Function
`supabase/functions/habit-reminders`, which claims the dose (once, at most an hour late) and sends it. The
function makes its own signing keys on first use and keeps them in `app_secrets`; replacing them cuts off every
device. Works in Chrome/Edge/Firefox, an app installed from them, and iPhone once hjem is on the Home Screen;
not inside a plain Android WebView. Test: `supabase/tests/habit_reminders.sql` (always rolls back).

"Today" follows `habit_settings.timezone`, which the app sets from the device it was last opened on.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
