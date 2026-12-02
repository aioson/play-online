import { describe, expect, it, vi } from 'vitest';
import { startBackgroundServer } from '../../src/api/server.js';
import type { AppServices } from '../../src/api/services.js';
import { BackgroundGateway, buildBackgroundRoute } from '../../src/caddy/background-gateway.js';

describe('AC-pdvb-45 the Docker background gateway', () => {
  it('limits forwarding by host, path and the direct peer, and rejects unmatched requests to the internal host', () => {
    expect(buildBackgroundRoute(['172.25.0.0/16']).handle).toEqual([{
      handler: 'subroute',
      routes: [
        {
          match: [{
            host: ['host.docker.internal'], path: ['/background/v1', '/background/v1/*'],
            remote_ip: { ranges: ['172.25.0.0/16'] }, protocol: 'http',
          }],
          handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:5182' }] }],
        },
        {
          match: [{ host: ['host.docker.internal'] }],
          handle: [{ handler: 'static_response', status_code: 404 }],
        },
      ],
    }]);
    expect(JSON.stringify(buildBackgroundRoute([]))).not.toContain('reverse_proxy');
  });

  it('replaces the proxy route when the set of labelled Docker networks changes', async () => {
    const docker = { run: vi.fn()
      .mockResolvedValueOnce({ stdout: 'one\ntwo\n' })
      .mockResolvedValueOnce({ stdout: JSON.stringify([
        { IPAM: { Config: [{ Subnet: '172.25.0.0/16' }] } },
        { IPAM: { Config: [{ Subnet: '172.26.0.0/16' }] } },
      ]) }) };
    const caddy = { getRoute: vi.fn().mockResolvedValue(buildBackgroundRoute(['172.24.0.0/16'])), replaceRoute: vi.fn() };
    await new BackgroundGateway(docker as never, caddy as never).sync();
    expect(docker.run.mock.calls[0]?.[0]).toEqual(['network', 'ls', '--filter', 'label=aioson.app', '--format', '{{.ID}}']);
    expect(caddy.replaceRoute).toHaveBeenCalledWith(buildBackgroundRoute(['172.25.0.0/16', '172.26.0.0/16']));
  });

  it('serves only app-authenticated background endpoints on the loopback listener', async () => {
    const verify = vi.fn().mockResolvedValue(null);
    const server = await startBackgroundServer({ appSecrets: { verify }, queueService: {} } as unknown as AppServices['background'], 0);
    try {
      const [{ address, port }] = server.addresses();
      expect(address).toBe('127.0.0.1');
      const queue = await fetch(`http://${address}:${port}/background/v1/queues/outbox/items`, {
        method: 'POST', headers: { authorization: 'Bearer wrong', 'content-type': 'application/json' },
        body: JSON.stringify({ payload: {} }),
      });
      expect(queue.status).toBe(401);
      expect(verify).toHaveBeenCalledWith('wrong');
      const trpc = await fetch(`http://${address}:${port}/trpc/apps.list`);
      expect(trpc.status).toBe(404);
    } finally {
      await server.close();
    }
  });
});
