#!/usr/bin/env bash
set -Eeuo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TSC="$PROJECT_ROOT/node_modules/.bin/tsc"
if [[ ! -x "$TSC" ]]; then
  TSC="$(command -v tsc || true)"
fi
if [[ -z "$TSC" || ! -x "$TSC" ]]; then
  echo "[ERROR] TypeScript compiler is unavailable. Run bash start once to install project dependencies."
  exit 1
fi

TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

"$TSC" \
  --target ES2022 \
  --module commonjs \
  --moduleResolution node \
  --lib ES2022,DOM \
  --strict \
  --skipLibCheck \
  --outDir "$TEMP_DIR" \
  "$PROJECT_ROOT/src/shared/contracts.ts" \
  "$PROJECT_ROOT/src/shared/event-bus.ts" \
  "$PROJECT_ROOT/src/shared/detection-config.ts" \
  "$PROJECT_ROOT/src/core/effects/effect-registry.ts" \
  "$PROJECT_ROOT/src/core/effects/effect-service.ts" \
  "$PROJECT_ROOT/src/core/detection/detection-registry.ts" \
  "$PROJECT_ROOT/src/core/detection/detection-service.ts" \
  "$PROJECT_ROOT/src/core/detection/audio-pattern-detector.ts" \
  "$PROJECT_ROOT/src/renderer/services/demon-face-tracker.ts" \
  "$PROJECT_ROOT/src/renderer/services/hand-gesture-tracker.ts"

node "$PROJECT_ROOT/tests/detection-system.test.cjs" "$TEMP_DIR"
