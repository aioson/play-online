// QA bench only. Answers for github.com, api.github.com and evil.test behind the
// bench Caddy, so nothing ever leaves the container. Serves one repository over
// real git smart HTTP, demands auth like GitHub does, and logs who sent what.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const LOG = '/var/tmp/crp/fake.log';
const GIT_ROOT = '/var/tmp/crp/git';
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const log = (entry) => appendFileSync(LOG, `${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`);

function describeAuth(header) {
  if (!header) return 'none';
  const [scheme, value] = header.split(' ');
  if (scheme.toLowerCase() === 'basic') {
    const decoded = Buffer.from(value, 'base64').toString();
    const i = decoded.indexOf(':');
    return { scheme: 'basic', user: decoded.slice(0, i), secretSha: sha(decoded.slice(i + 1)) };
  }
  return { scheme: scheme.toLowerCase(), secretSha: sha(value ?? '') };
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function gitBackend(req, res, url) {
  const child = spawn('git', ['http-backend'], {
    env: {
      PATH: process.env.PATH,
      GIT_PROJECT_ROOT: GIT_ROOT,
      GIT_HTTP_EXPORT_ALL: '1',
      PATH_INFO: url.pathname,
      QUERY_STRING: url.search.slice(1),
      REQUEST_METHOD: req.method,
      CONTENT_TYPE: req.headers['content-type'] ?? '',
      HTTP_CONTENT_ENCODING: req.headers['content-encoding'] ?? '',
      REMOTE_USER: 'qa',
    },
  });
  req.pipe(child.stdin);
  let head = Buffer.alloc(0);
  let sent = false;
  child.stdout.on('data', (chunk) => {
    if (sent) return void res.write(chunk);
    head = Buffer.concat([head, chunk]);
    const end = head.indexOf('\r\n\r\n');
    if (end === -1) return;
    const headers = {};
    let status = 200;
    for (const line of head.subarray(0, end).toString().split('\r\n')) {
      const i = line.indexOf(':');
      const name = line.slice(0, i).trim();
      const value = line.slice(i + 1).trim();
      if (name.toLowerCase() === 'status') status = Number(value.split(' ')[0]);
      else headers[name] = value;
    }
    res.writeHead(status, headers);
    res.write(head.subarray(end + 4));
    sent = true;
  });
  child.stdout.on('end', () => res.end());
  child.stderr.on('data', (d) => log({ gitBackendStderr: d.toString().slice(0, 300) }));
}

createServer((req, res) => {
  const host = (req.headers.host ?? '').split(':')[0];
  const url = new URL(req.url, `https://${host}`);
  const auth = describeAuth(req.headers.authorization);
  log({ host, method: req.method, path: url.pathname, auth });

  // A site under the same apex as the panel, standing for any installed app.
  if (host.startsWith('qa-sibling.')) {
    const cookies = (req.headers.cookie ?? '').split(/;\s*/).filter(Boolean);
    const session = cookies.find((pair) => pair.includes("session="));
    log({ sibling: true, cookieNames: cookies.map((pair) => pair.split('=')[0]), sessionSha: session ? sha(session) : null });
    if (session) writeFileSync('/var/tmp/crp/qa-sibling-received.cookie', session, { mode: 0o600 });
    res.writeHead(200, { 'content-type': 'text/html' });
    return void res.end(`<!doctype html><title>sibling</title><p id="seen">cookies received: ${cookies.map((pair) => pair.split('=')[0]).join(' ') || 'none'}</p>`);
  }

  if (url.pathname.includes('.git/')) {
    if (auth === 'none') {
      res.writeHead(401, { 'www-authenticate': 'Basic realm="fake"' });
      return void res.end();
    }
    return gitBackend(req, res, url);
  }

  if (host === 'github.com' && url.pathname === '/login/oauth/authorize') {
    log({ oauthAuthorize: true, hasState: url.searchParams.has('state'), state: url.searchParams.get('state'), scope: url.searchParams.get('scope'), redirectUri: url.searchParams.get('redirect_uri') });
    const target = new URL(url.searchParams.get('redirect_uri'));
    target.searchParams.set('code', 'owner-1');
    if (url.searchParams.has('state')) target.searchParams.set('state', url.searchParams.get('state'));
    res.writeHead(302, { location: target.toString() });
    return void res.end();
  }

  if (host === 'github.com' && url.pathname === '/qa/attacker-link') {
    const href = url.searchParams.get('to');
    res.writeHead(200, { 'content-type': 'text/html' });
    return void res.end(`<!doctype html><title>link</title><a id="go" href="${href}">abrir</a>`);
  }

  if (host === 'github.com' && url.pathname === '/login/oauth/access_token') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const { code } = JSON.parse(body);
      log({ oauthExchange: true, codeSha: sha(code) });
      json(res, 200, { access_token: `gho_qa_${code}` });
    });
    return;
  }

  if (host === 'api.github.com' && url.pathname === '/user') {
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    const code = token.replace('gho_qa_', '');
    return json(res, 200, { login: code.startsWith('attacker') ? 'qa-attacker' : 'qa-owner', avatar_url: null });
  }

  if (host === 'api.github.com' && url.pathname.startsWith('/user/repos')) {
    return json(res, 200, [{
      id: 1, name: 'crp-probe', full_name: 'acme/crp-probe', private: true, description: null,
      clone_url: 'https://github.com/acme/crp-probe.git', ssh_url: 'git@github.com:acme/crp-probe.git',
      default_branch: 'main', updated_at: '2026-11-03T00:00:00Z', pushed_at: '2026-11-03T00:00:00Z', language: 'JavaScript',
    }]);
  }

  json(res, 404, { message: 'Not Found' });
}).listen(18080, '127.0.0.1', () => log({ started: true }));
