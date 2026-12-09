#!/usr/bin/env bash
# Runs personal/vehicle/tests.html in headless Edge against the local dev server
# (start it first: powershell -File tools/serve.ps1). Exits non-zero on failure.
URL="${1:-http://127.0.0.1:8771/personal/vehicle/tests.html}"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
PROFILE="$(mktemp -d)"
OUT="$("$EDGE" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFILE" \
  --virtual-time-budget=8000 --dump-dom "$URL" 2>/dev/null)"
rm -rf "$PROFILE"
SUMMARY="$(printf '%s' "$OUT" | grep -o '<p id="summary"[^>]*>[^<]*' | sed 's/.*>//')"
printf '%s' "$OUT" | grep -o '<li>[^<]*' | sed 's/<li>/FAIL: /'
echo "${SUMMARY:-no summary (page did not load)}"
case "$SUMMARY" in *" 0 failed") exit 0;; *) exit 1;; esac
