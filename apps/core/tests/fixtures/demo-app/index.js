// Minimal fixture app for the slice 12 E2E smoke. Listens on process.env.PORT
// (injected by the orchestrator) and answers /api/health with 200.

const http = require('node:http');

const port = Number(process.env.PORT) || 3300;
const server = http.createServer((req, res) => {
  const headers = { 'Content-Type': 'application/json' };
  if (req.url === '/api/health') {
    res.writeHead(200, headers);
    res.end(JSON.stringify({ ok: true, slug: 'demo' }));
    return;
  }
  res.writeHead(200, headers);
  res.end(JSON.stringify({ hello: 'world', port }));
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[demo-app] listening on 127.0.0.1:${port}`);
});

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
