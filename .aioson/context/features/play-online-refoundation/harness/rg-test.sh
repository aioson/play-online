#!/usr/bin/env bash
# RG-test — a suíte completa do workspace passa.
#
# Existe como critério próprio porque é ela que carrega a evidência de
# AC-refound-02/03/05/06/07/08: rollback de install e de deploy, checksum
# inválido, branches de rate-limit e TOTP, código de recuperação de uso único,
# rollback do provisioner, bind loopback, paridade create-edit dos formulários
# e o contrato das migrations nos três conjuntos. Sem ele o harness ficaria
# verde com a suíte vermelha.
set -euo pipefail
cd "$(dirname "$0")/../../../../.." || exit 1

echo "[RG-test] pnpm test"
pnpm test

echo "[RG-test] OK"
