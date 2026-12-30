# Review tools

Tools Claude uses to check the local model's work. Run everything from the repo root. They need only `npm install`, with no database server or network, except where noted.

| Tool | What it checks | Run |
|---|---|---|
| `check-tables.mjs` | The tables migration on PGlite (real Postgres in WASM): columns, defaults, constraints, delete behaviour. 40 checks. | `node scripts/dev/check-tables.mjs` |
| `check-security.mjs` | Both migrations with Supabase-like roles and default grants, signing in as four users: RLS, household functions, profile tampering, anon lockout, function hygiene. 81 checks. Stricter than `npm run test:db`. | `node scripts/dev/check-security.mjs [tables.sql] [security.sql]` |
| `reference-security.sql` | Claude's own version of the security migration from task 04. It must pass `check-security.mjs`, which is how the checker itself was validated. | `node scripts/dev/check-security.mjs supabase/migrations/20261027000001_tables.sql scripts/dev/reference-security.sql` |
| `check-merge.mjs` | `supabase/snippets/move-partner-into-household.sql` on PGlite: merges two solo households, keeps meal logs, refuses to run twice. | `node scripts/dev/check-merge.mjs` |
| `mock-supabase.mjs` | An in-memory stand-in for the Supabase REST calls the app makes (profiles, households, the two household functions, `foods` upsert, `meal_logs` read/insert/update/delete with RLS-like rules), for clicking through screens without touching the real project. It records every write; read them at `http://127.0.0.1:54321/__state`. `--with-logs` seeds today's entries for Alice and her partner Bob, plus Alice's from yesterday; her logs point at seeded `foods`, so the Add food screen's recents show yogurt, oatmeal, pasta; yogurt and a never-logged banana are household favorites. It also seeds this week's `meal_prep` (Sunday start): Curry and Bob's done Meatballs on Sunday, and a long-named Mabodofu on Wednesday; `meal_prep` supports read with `gte`/`lte` and multi-column `order`, insert, update and delete for the household. Today's oatmeal log and food carry extra nutrients (`extra`, `extra_100g`); the yogurt has none. Curry links to a custom dish food (350 g, 520 kcal). The `menu_slots` store seeds today's breakfast (`OYO`), today's and Monday's dinner (Curry, linked to the prep) and a long Saturday lunch; it supports the week read with an embedded `meal_prep(title, foods(*))`, upsert on (household, date, meal), and delete. The `grocery_extras` and `grocery_ticks` stores (shared grocery list) start empty; they support read, upsert on (household, week, key) and delete. `join_household` follows the task 13 switch rules: with `--in-household` alone, Alice and Bob are each solo, and Alice can switch to Bob's household with code `abcd1234`. | `node scripts/dev/mock-supabase.mjs [--in-household] [--with-logs]` |
| `../save-food-fixtures.mjs` | Downloads **real** USDA / Open Food Facts responses into `src/food/__fixtures__/`. The USDA key is read from `USDA_API_KEY` in `.env.push-secrets` (or the environment) and never printed. | `node scripts/save-food-fixtures.mjs . usda` (or `off`, `usda-branded`) |

## Clicking through screens against the mock
1. `node scripts/dev/mock-supabase.mjs --in-household`. It starts with test user Alice already in a household.
2. Build against it **without writing any file**. In PowerShell:
   `$env:VITE_SUPABASE_URL='http://127.0.0.1:54321'; $env:VITE_SUPABASE_PUBLISHABLE_KEY='placeholder'; npm run build`
3. `npm run preview -- --port 4173 --strictPort`, then open `http://localhost:4173/Calbud/`. The mock accepts a test session for its user Alice. Food searches go to the real APIs through the mock's `/functions/v1/usda-search` and `/functions/v1/off-search` routes; USDA uses the `USDA_API_KEY` environment variable or `DEMO_KEY`.
4. Afterwards: stop the mock, run a plain `npm run build` again so `dist` has no test values, and clear the preview's service worker and storage.

**Never point these tools at the real Supabase project.** To change the real database, use the SQL Editor.
