// Stub do aioson.com para o smoke de AC-refound-09. Cada estado do Catálogo
// depende de uma resposta que o provedor real ainda não expõe (OQ-5), então o
// smoke sobe este stub e aponta `AIOSON_COM_URL` para ele: o painel roda o
// caminho de produção inteiro (build real, RSC real, client real) e só o outro
// lado do fio é controlado.
//
// O modo vem de um arquivo lido a cada requisição — o smoke troca de estado sem
// reiniciar o painel. O header Authorization recebido é gravado para que o
// smoke prove que o Bearer do dono viaja de verdade (RULE-refound-07).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';

const port = Number(process.argv[2] ?? 5399);
const modeFile = process.argv[3];
const authFile = process.argv[4];

const CATALOG_ROW = {
  slug: 'rg-harness-app',
  name: 'RG Harness App',
  version: '2.0.0',
  description: 'Fixture do harness',
  vps_partial: true,
  vps_partial_notes: 'Sem envio de e-mail no VPS.',
};

function currentMode() {
  try {
    return readFileSync(modeFile, 'utf8').trim();
  } catch {
    return 'list';
  }
}

const server = createServer((req, res) => {
  // Controle do estado a partir do próprio navegador: o walkthrough de QA
  // precisa trocar de modo entre passos, e um script de browser não tem shell.
  // `GET /__mode/<modo>` é instrumento de teste, nunca contrato de produto.
  if (req.url?.startsWith('/__mode/')) {
    const next = decodeURIComponent(req.url.slice('/__mode/'.length));
    writeFileSync(modeFile, next, 'utf8');
    res.writeHead(204, { 'access-control-allow-origin': '*' });
    res.end();
    return;
  }

  const mode = currentMode();

  try {
    writeFileSync(authFile, String(req.headers.authorization ?? ''), 'utf8');
  } catch {
    /* o smoke reporta a ausência do arquivo */
  }

  if (mode === 'dead') {
    // Conexão derrubada no meio: o `fetch` do painel rejeita, que é o caminho
    // de rede do estado (e).
    req.socket.destroy();
    return;
  }

  const send = (status, body) => {
    const payload = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(payload);
  };

  if (mode === 'unauthenticated') return send(401, { error: 'invalid bearer' });
  if (mode === 'forbidden') return send(403, { error: 'plan does not include the catalog' });
  if (mode === 'server_error') return send(503, { error: 'down' });
  if (mode === 'invalid') return send(200, { unexpected: true });
  if (mode === 'empty') return send(200, []);
  return send(200, { apps: [CATALOG_ROW] });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`stub-aioson-com listening on ${port}`);
});
