#!/usr/bin/env bash
# Helpers compartilhados pelos critérios RG-* que sobem o stack.
#
# `npx next start` roda o servidor num processo filho: matar o wrapper deixa o
# filho segurando a porta, e a próxima execução do harness mediria o processo
# antigo. `kill_port` derruba quem estiver escutando, em Windows e Linux.

kill_port() {
  port="$1"

  if command -v lsof >/dev/null 2>&1; then
    pids="$(lsof -ti "tcp:$port" 2>/dev/null || true)"
    for pid in $pids; do kill -9 "$pid" 2>/dev/null || true; done
  fi

  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command "Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id \$_ -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1 || true
  fi
}

# Espera a porta liberar antes de desistir: em execuções seguidas do harness o
# processo anterior ainda está soltando o socket, e falhar na hora tornaria o
# critério intermitente. Uma instância de verdade continua lá depois da espera
# e aí a falha é legítima — o ponto é nunca medir o build antigo.
require_free_port() {
  port="$1"
  label="$2"
  for _ in $(seq 1 15); do
    if ! curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$port/" 2>/dev/null; then
      return 0
    fi
    sleep 1
  done
  echo "[$label] FAILED — port $port is still in use; stop the running instance first"
  return 1
}

wait_for_http() {
  url="$1"
  attempts="${2:-60}"
  for _ in $(seq 1 "$attempts"); do
    if curl -s -o /dev/null --max-time 2 "$url" 2>/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
