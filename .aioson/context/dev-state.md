---
last_updated: 2026-12-02
kind: open-fronts-index
open_fronts: 3
---

# Dev State — open fronts

3 fronts were written in this folder within 7 days, so this file is no chat's own state: it lists them. Each front keeps its own state in the file on its row.

- Continue YOUR front by name: `aioson dev:resume-data . --feature=<slug> --json`.
- A chat that does not know which front is its own asks the owner before editing. The newest row is only the last chat to write.
- Another front's files are the other chat's work: never take them over, revert them or "finish" them.

| Front | Kind | Phase | Updated | Next step | Own state |
|---|---|---|---|---|---|
| vps-app-databases | feature | 1 | 2026-12-02 | Aguardando pré-condição do plano: canal-repositorio e play-desktop-vps-bridge commitarem services.ts, app-backing-services.ts, client.ts e apps-view.ts na main… | .aioson/context/features/vps-app-databases/dev-state.md |
| canal-repositorio | feature | 3 | 2026-12-02 | Rodar no PowerShell: wsl -d aioson-crp-validation -u root -- bash /mnt/d/WSL/aioson-crp-validation/rerun2-harness-snap.sh. Última rodada completa: 3/4 (só RG-m… | .aioson/context/features/canal-repositorio/dev-state.md |
| play-desktop-vps-bridge | feature | 7 | 2026-12-01 | Validar AC-pdvb-38 no webview do Play Desktop com hostname distinto por VPS (OBS-32c690) e AC-pdvb-39 com certificado público em domínio de teste. Depois confe… | .aioson/context/features/play-desktop-vps-bridge/dev-state.md |

Rewritten by `aioson dev:state:write` at every checkpoint; never hand-edit.
