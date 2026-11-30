#!/usr/bin/env bash
# Retries the bench build (next/font fetches can fail on the network) and runs
# the scenarios only once it passes. Usage: chain.sh scenario...
cd /c/dev/aioson-play-online || exit 1
out=.aioson/qa/walkthroughs
ok=0
for try in 1 2 3; do
  node scripts/testing/vps-bridge-bench.mjs --scenario=build > "$out/play-desktop-vps-bridge-build.out" 2>&1
  code=$?
  echo "exit=$code try=$try" >> "$out/play-desktop-vps-bridge-build.out"
  if [ "$code" -eq 0 ]; then ok=1; break; fi
done
[ "$ok" -eq 1 ] || exit 1
for s in "$@"; do
  node scripts/testing/vps-bridge-bench.mjs --scenario="$s" > "$out/play-desktop-vps-bridge-$s.out" 2>&1
  echo "exit=$?" >> "$out/play-desktop-vps-bridge-$s.out"
done
