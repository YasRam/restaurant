# Tests

**Database** (`tests/db`): runs every flow (dine-in, takeaway, delivery, kitchen, waiter, rider, supervisor, owner, lockout, device limit) against the real SQL.

```bash
# with a local Postgres 16 running
tests/db/reset.sh
psql -d sofra -f tests/db/flows.sql   # ends with "ALL FLOWS PASSED"
```
`shim.sql` stands in for the bits Supabase provides (roles, `auth.uid()`, storage tables). It is only for local tests; never run it on Supabase.

**Browser** (`tests/e2e`): drives the built app with Playwright through every role, against PostgREST plus a tiny local gateway (`gateway.mjs`) that fakes Supabase auth and storage.

```bash
tests/db/reset.sh demo
postgrest tests/e2e/pgrst.conf &         # PostgREST 12
node tests/e2e/gateway.mjs &             # prints the anon key
# put VITE_SUPABASE_URL=http://localhost:54321 and that key in .env.local, then:
npm run build && npx vite preview --port 4173 &
psql -d sofra -Atc "select code from dining_tables where label=2" > t2code
psql -d sofra -Atc "select code from dining_tables where label=3" > t3code
python3 tests/e2e/e2e.py                 # ends with "ERRORS 0"
```
