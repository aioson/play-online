// Phase 3 — entry page (redireciona pra /firstrun, /login, ou /apps conforme estado).
// Stub inicial; lógica de redirecionamento será adicionada na slice de auth (Lane 2).

export default function HomePage() {
  return (
    <main style={{ padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>
      <h1>AIOSON Play Online</h1>
      <p>🚧 Em desenvolvimento — Phase 3 panel-ui-core.</p>
      <p>
        Veja:{' '}
        <a href="https://github.com/aioson/aioson-play-online">repositório</a>
      </p>
    </main>
  );
}
