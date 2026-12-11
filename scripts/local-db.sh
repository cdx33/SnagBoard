#!/usr/bin/env bash
# Dev/test only: start a local Postgres + the Neon HTTP shim and migrate, so DB unit tests and e2e run without Neon.
#   source <(scripts/local-db.sh env)   # prints the env vars to use
#   scripts/local-db.sh up              # starts Postgres (Debian/Ubuntu cluster) + shim, creates DBs, migrates
set -euo pipefail
PORT="${NEON_LOCAL_HTTP_PORT:-4444}"
E2E_URL="postgres://snag:snag@localhost:5432/snag_e2e"
UNIT_URL="postgres://snag:snag@localhost:5432/snag_unit"
case "${1:-up}" in
  env)
    echo "export NEON_LOCAL_HTTP_URL=http://127.0.0.1:${PORT}/sql"
    echo "export TEST_DATABASE_URL=${UNIT_URL}"
    echo "export TEST_E2E_DATABASE_URL=${E2E_URL}"
    echo 'export NO_PROXY="${NO_PROXY:-},127.0.0.1,localhost"'
    ;;
  up)
    pg_ctlcluster 16 main start 2>/dev/null || true
    su postgres -c "psql -tAc \"select 1 from pg_roles where rolname='snag'\"" | grep -q 1 ||
      su postgres -c "psql -c \"create user snag with password 'snag' superuser\""
    for db in snag_e2e snag_unit; do
      su postgres -c "psql -tAc \"select 1 from pg_database where datname='${db}'\"" | grep -q 1 ||
        su postgres -c "psql -c 'create database ${db} owner snag'"
    done
    if ! curl -s -o /dev/null "http://127.0.0.1:${PORT}/sql"; then
      nohup npx tsx scripts/neon-local-http.ts >/tmp/neon-local-http.log 2>&1 &
      for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:${PORT}/sql" && break; sleep 0.5; done
    fi
    for url in "$E2E_URL" "$UNIT_URL"; do
      NEON_LOCAL_HTTP_URL="http://127.0.0.1:${PORT}/sql" DATABASE_URL="$url" npx tsx scripts/migrate.ts
    done
    ;;
esac
