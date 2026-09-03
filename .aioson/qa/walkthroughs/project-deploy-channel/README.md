# Walkthroughs — project-deploy-channel

## `channel-card-surface.json` — delivery evidence

Runs against the dev-vps in its real state. Persisted with `--slug`, so
`ac:test-audit`, Gate D and `feature:trace` read it as delivery evidence.

```sh
aioson browser:run . --script=.aioson/qa/walkthroughs/project-deploy-channel/channel-card-surface.json \
  --url=https://play.127-0-0-1.sslip.io --slug=project-deploy-channel
```

## `seeded-*.json` — QA probes, NOT gate evidence

The dev-vps has no GitHub OAuth configured (`/repository` says so), so no app can
be installed through the Repository channel and the whole `installSource: github`
half of the feature is unreachable by the normal path.

To measure it at all, QA seeded one column on the existing app and reverted it
afterwards. Run these with `--out=<scratch dir>` and **never** with `--slug`: the
`github` source is a fixture, and letting it count as delivery evidence would let
a hand-written DB row stand in for an install nobody performed.

Seed, run, revert:

```sh
docker exec -i aioson-vps mariadb -uroot aioson_play_online -e \
  "UPDATE apps SET install_source='github', git_repo_url='https://github.com/aioson/flow-deck.git' WHERE slug='flow-deck';"

aioson browser:run . --script=.aioson/qa/walkthroughs/project-deploy-channel/seeded-05-publish-inert.json \
  --url=https://play.127-0-0-1.sslip.io --out=/tmp/qa-probe

docker exec -i aioson-vps mariadb -uroot aioson_play_online -e \
  "DELETE FROM pending_deliveries WHERE delivery_id LIKE 'qa-%'; DELETE FROM deploy_logs WHERE commit_hash='pending';
   UPDATE apps SET install_source='marketplace', git_repo_url=NULL, delivery_channel_enabled=0,
   delivery_channel_enabled_at=NULL WHERE slug='flow-deck';"
```

| Script | What it shows |
|---|---|
| `seeded-01-channel-off.json` | github app, channel off: the enable offer beside the `Repositório` card |
| `seeded-02-enable-channel.json` | the real "Ligar canal" button persisting the channel; the "Em dia" empty state (AC-pdc-01, AC-pdc-12) |
| `seeded-03-pendency-list.json` | three accumulated deliveries with the migrate notice (AC-pdc-03, AC-pdc-05, AC-pdc-08) |
| `seeded-04-gate-modal.json` | the gate with the four desktop elements, publish disabled until backup (AC-pdc-08) |
| `seeded-05-publish-through-gate.json` | the whole act: gate → backup → publish → pendency consumed (AC-pdc-07, AC-pdc-08, AC-pdc-14, AC-pdc-16) |
| `seeded-06-gate-cancel.json` | Cancel closing the dialog without publishing |

## Targeting the gate: two traps that cost a QA cycle

Both produced a *false* Critical (QA-PDC-06, "the publish button reaches
nothing"). The product was fine; the script was aiming at the wrong element.

**1. `role=dialog >> role=button[…]` resolves to the `<dialog>` itself.** The
gate is built on the native `<dialog>` element, and chaining through
`role=dialog` hands back the dialog, not the button inside it. `expect … is
enabled` then passes (a `<dialog>` is never disabled), the click lands in the
middle of the dialog's own box — on the status `<pre>` — and `press` focuses the
dialog, where Enter does nothing. Nothing errors; the step reports `ok`.

Target the control directly instead. The card's trigger and the gate's confirm
share the accessible name "Publicar em produção", so disambiguate by position,
not by container:

```json
{ "do": "click", "target": "css=[data-action=publish] button" }
{ "do": "click", "target": "role=button[name=\"Publicar em produção\"]>>last" }
```

**2. A stale `vps-sync` serves a panel that never hydrates.** The `vps-sync` on
the container's PATH is baked into the image and predates the fix that copies
`.next/static` into the standalone bundle. The page then answers 200 with
complete HTML, every chunk 404s, no client handler is ever attached, and every
button looks inert — the same symptom as a broken control. Run the script from
the mounted repo:

```sh
docker exec aioson-vps bash /mnt/repo/docker/dev-vps/sync.sh panel
```

Before blaming a control, check that it hydrated:

```json
{ "do": "eval", "expression": "(function(){var b=document.querySelector('[data-action=publish] button');return 'hydrated=' + Object.keys(b).some(function(k){return k.indexOf('__reactProps')===0;});})()" }
```

Deliveries are recorded at the real IF-002 boundary, which the public route calls
after it verifies the signature:

```sh
docker exec -i aioson-vps bash -c 'SECRET=$(grep -E "^INTERNAL_API_SECRET=" /opt/aioson/play-online/.env | cut -d= -f2-);
  curl -s -X POST http://127.0.0.1:5181/trpc/deploy.recordDelivery -H "content-type: application/json" \
    -H "X-Internal-Auth: ${SECRET}" -d "{\"deliveryId\":\"qa-d1\",\"repoUrl\":\"https://github.com/aioson/flow-deck.git\",
    \"branch\":\"main\",\"commitHash\":\"aaaaaaa1111111111111111111111111111111a1\",\"commitMsg\":\"primeira entrega\",
    \"commitAuthor\":\"dev@exemplo.dev\",\"requiresMigrate\":false}"'
```
