#!/bin/bash
# Rebuilds a local test database from the migrations. Needs a Postgres 16 server; set PGHOST/PGPORT/PGUSER as usual.
set -e
cd "$(dirname "$0")/../.."
P="psql -v ON_ERROR_STOP=1 -q"
psql -q -c "drop database if exists sofra with (force)" -c "create database sofra"
$P -d sofra -f tests/db/shim.sql
for f in supabase/migrations/*.sql; do $P -d sofra -f "$f"; done
$P -d sofra -f supabase/seed.sql
$P -d sofra -f supabase/demo_staff.sql
[ "$1" = "demo" ] && $P -d sofra -f supabase/demo_history.sql
echo "reset ok"
