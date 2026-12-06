#!/usr/bin/env sh
set -eu

PORT_VALUE="${PORT:-10000}"
mkdir -p "${DOCERA_DATA_DIR:-/app/data}"
chmod 700 "${DOCERA_DATA_DIR:-/app/data}" || true

sed "s/__PORT__/${PORT_VALUE}/g" /etc/nginx/templates/docera.conf.template > /etc/nginx/conf.d/default.conf
rm -f /etc/nginx/sites-enabled/default || true

# Start single uvicorn worker inside 512MB container budget
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 &
UVICORN_PID=$!

cleanup() {
  kill -TERM "$UVICORN_PID" 2>/dev/null || true
}
trap cleanup TERM INT EXIT

# Wait briefly for FastAPI readiness before accepting external traffic via Nginx
i=0
while [ "$i" -lt 30 ]; do
  if curl -fsS http://127.0.0.1:8000/api/v1/health >/dev/null 2>&1; then
    break
  fi
  i=$((i + 1))
  sleep 0.5
done

exec nginx -g "daemon off;"
