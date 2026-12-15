#!/bin/bash
# Starts or stops the throwaway Supabase stack the browser tests use (project
# cashbingo-e2e, ports 62320 to 62327). Usage: bash tests/e2e/stack/stack.sh start|stop|status
# It links the stack to this repository's migrations first, so the schema is always the app's own.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
ln -sfn "$REPO/supabase/migrations" "$HERE/supabase/migrations"
case "${1:-}" in
  start)
    # Leaves out what the app does not use: a busy Mac slows the app enough to make tests fail.
    supabase start --workdir "$HERE" -x logflare,vector,studio,storage-api,imgproxy,edge-runtime,postgres-meta
    ;;
  stop) supabase stop --workdir "$HERE" ;;
  status) supabase status --workdir "$HERE" ;;
  *) echo "usage: bash tests/e2e/stack/stack.sh start|stop|status"; exit 2 ;;
esac
