const fs = require('fs');
function edit(p, pairs) {
  let raw = fs.readFileSync(p, 'utf8');
  const crlf = raw.includes('\r\n');
  let s = raw.replace(/\r\n/g, '\n');
  for (const [a, b] of pairs) { if (!s.includes(a)) { console.error('MISSING in', p, ':', a.slice(0, 90)); process.exitCode = 1; continue; } s = s.replace(a, b); }
  fs.writeFileSync(p, crlf ? s.replace(/\n/g, '\r\n') : s);
}
edit('src/cli/services-factory.ts', [[
`    corePort: config.internalApiPort,
  };
`,
`    corePort: config.internalApiPort,
    // play-desktop-vps-bridge (CAP-pdvb-engine): the apps' engine of this VPS.
    runtimeEngine: config.runtimeEngine,
  };
`]]);
edit('src/api/server-boot.ts', [[
`  // Crash-loop of the declared workers (AC-pv-38): the PM2 bus feeds the policy.
  if (!dockerEngine) await services.workerSupervisor.watch();
`,
`  // Crash-loop of the declared workers (AC-pv-38): the PM2 bus feeds the policy.
  if (!dockerEngine) await services.workerSupervisor.watch();
  // play-desktop-vps-bridge (RULE-pdvb-21, BR-pdvb-23): the apps' containers
  // report their falls to the crash policy, and an operation this core was
  // running when it went down ends failed, releasing the VPS lock.
  const docker = services.playDesktop.docker;
  if (docker) {
    const orphaned = await docker.operations.recoverOrphans().catch((err: unknown) => {
      console.warn(\`[server-boot] operations: \${err instanceof Error ? err.message : String(err)}\`);
      return [] as string[];
    });
    if (orphaned.length > 0) console.warn(\`[server-boot] operations cut by the restart closed failed: \${orphaned.join(', ')}\`);
    docker.reconciler.watch();
  }
`], [
`    if (sampler) clearInterval(sampler);
`,
`    if (sampler) clearInterval(sampler);
    docker?.reconciler.close();
`]]);
