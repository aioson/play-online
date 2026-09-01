#!/usr/bin/env bash
# RG-build — o workspace inteiro compila e faz build.
# A suíte de testes é o critério irmão RG-test (separados porque juntos
# estouram o timeout por critério do harness).
set -euo pipefail
cd "$(dirname "$0")/../../../../.." || exit 1

echo "[RG-build] pnpm typecheck"
pnpm typecheck

echo "[RG-build] pnpm build"
pnpm build

echo "[RG-build] OK"
