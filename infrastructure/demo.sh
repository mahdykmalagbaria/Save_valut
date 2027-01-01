#!/usr/bin/env bash
# Start an isolated development instance. Never attach to an existing database.
set -euo pipefail
cd "$(dirname "$0")/.."
python="$PWD/backend/.venv/bin/python"
vite="$PWD/frontend/node_modules/.bin/vite"
if [[ ! -x "$python" || ! -x "$vite" ]]; then
    echo 'Install the backend and frontend dependencies in README.md first.' >&2
    exit 1
fi
for program in initdb pg_ctl createdb node; do
    command -v "$program" >/dev/null || { echo "Missing $program" >&2; exit 1; }
done
"$python" - <<'PY'
import socket
for port in (8000, 5173):
    with socket.socket() as server:
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server.bind(("127.0.0.1", port))
PY

umask 077
export PGHOST
PGHOST="$(mktemp -d /tmp/savevault-demo.XXXXXXXX)"
export PGPORT=55432 PGUSER=savevault PGDATABASE=savevault_demo
unset PGSERVICE PGHOSTADDR PGPASSWORD REDIS_URL GOOGLE_CLIENT_ID OPENAI_API_KEY
export DJANGO_SETTINGS_MODULE=config.settings DJANGO_DEBUG=1 DEMO_ENABLED=1 AI_ENABLED=0
export ALLOWED_HOSTS=127.0.0.1,localhost FRONTEND_URL=http://127.0.0.1:5173
export EMAIL_BACKEND=django.core.mail.backends.locmem.EmailBackend
export API_PROXY=http://127.0.0.1:8000
export DJANGO_SECRET_KEY
DJANGO_SECRET_KEY="$("$python" -c 'import secrets; print(secrets.token_urlsafe(64))')"

stop_demo() {
    trap - EXIT INT TERM
    if [[ -n "${web_pid:-}" ]]; then kill "$web_pid" 2>/dev/null || true; fi
    if [[ -n "${api_pid:-}" ]]; then kill "$api_pid" 2>/dev/null || true; fi
    wait || true
    pg_ctl -D "$PGHOST/data" -m fast -w stop
    echo "Stopped the demo. Temporary files are in $PGHOST."
}

initdb -D "$PGHOST/data" -U "$PGUSER" -A trust --locale=C -E UTF8 >/dev/null
pg_ctl -D "$PGHOST/data" -l "$PGHOST/postgres.log" -o "-k $PGHOST -h '' -p $PGPORT" -w start
trap stop_demo EXIT
trap 'exit 0' INT TERM
createdb "$PGDATABASE"
"$python" backend/manage.py migrate --noinput --verbosity 0
"$python" backend/manage.py seed_demo
"$python" backend/manage.py runserver 127.0.0.1:8000 --noreload &
api_pid=$!
(cd frontend && exec "$vite" --host 127.0.0.1 --strictPort --port 5173) &
web_pid=$!
wait -n "$api_pid" "$web_pid"
