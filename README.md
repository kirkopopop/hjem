This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Claude connector

Claude on claude.ai can read and edit the household through the MCP endpoint
**`https://hjem-five.vercel.app/api/mcp`** (Streamable HTTP). Supabase Auth is the OAuth 2.1 server
(with dynamic client registration); you sign in with your normal hjem email and password, and every
tool runs as you with RLS, so Claude sees exactly what you see in the app (your household, plus your
own private tasks and wishes).

Add it in claude.ai: **Settings → Connectors → Add custom connector**, name `hjem`, URL
`https://hjem-five.vercel.app/api/mcp`, then **Connect** and sign in → **Allow**.

One-time Supabase setup (already done if the connector works):

1. Authentication → URL Configuration: Site URL `https://hjem-five.vercel.app`; Redirect URLs include `https://hjem-five.vercel.app/**`.
2. Authentication → OAuth Server: enable it, Authorization Path `/oauth/consent`, allow dynamic client registration.

Tools: `get_household` · tasks: `list_tasks`, `create_task`, `update_task_status`, `delete_task` ·
meals: `get_meal_week`, `set_meals`, `add_grocery_items`, `remove_grocery_items` · things:
`list_things`, `add_wish`, `log_purchase` · baby (read-only): `get_baby_today`, `get_baby_history`.
No calendar tools (use the Google Calendar connector). kolo is in its own Supabase project and is not
reachable from here; `src/lib/mcp/guard.test.ts` fails the build if connector code mentions `kr_` tables
or the admin key.

Tests: `npm test` (unit + guards); `supabase/tests/mcp_rls.sql` (cross-household RLS, always rolls
back); `MCP_URL=… MCP_TOKEN=… node scripts/mcp-smoke.mjs` (end to end against a deployment).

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
