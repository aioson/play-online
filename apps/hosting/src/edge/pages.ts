// AIOSON Play Online — the two pages the edge answers on its own.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-11, AC-cloud-15).
//
// Everything else the edge does is a reverse proxy into somebody's instance.
// These two are the cases where there is no instance to proxy to:
//
//   - "Play não encontrado" — a hostname nobody registered (BR-cloud-12). It is
//     also, by construction, the answer to somebody probing the edge for other
//     operators' customers, so it says nothing that a slug list could be
//     reconstructed from: no name, no count, no "did you mean".
//   - "Play suspenso" — the operator suspended this instance and typed a
//     reason. The reason is the one operator-authored string a customer sees,
//     so it is HTML-escaped here and nowhere else (AC-cloud-15).
//
// They are plain strings on purpose. This is the page a customer gets when the
// hosting mode is the only thing still standing, so it must not depend on a
// framework, a font file, an asset route or a network round trip: one document,
// no requests. That constraint is also why the identity is inlined instead of
// imported from the panel's `globals.css` — the panel is a different container,
// and this page has to render when that container is stopped.
//
// Both themes ship in both pages (RULE-pp-03, AC-cloud-15): the product opens in
// `tinta`, and `porcelana` is one `prefers-color-scheme` away. The values are
// the Aioson skin of Design-DNA v1, the same ones `apps/panel/app/globals.css`
// carries — copied, not imported, and small enough that a drift is visible.
// The typefaces are only the system fallbacks of each voice: naming Inter or
// JetBrains Mono without delivering the file renders the OS default anyway, and
// this document has nothing to deliver them with.

export const EDGE_PAGE_CONTENT_TYPE = 'text/html; charset=utf-8';

/** Slot values of the Aioson skin, `tinta` (the product default). */
const TINTA = {
  tinta: '#0B0A08',
  superficie: '#161310',
  marfim: '#F5F1E8',
  marfim2: '#CDC5B4',
  fumaca: '#8F8674',
  linha: 'rgba(224, 203, 163, 0.14)',
  produto: '#D8895B',
  aviso: '#D8895B',
} as const;

/** The same slots in `porcelana`. No slot lives in a single theme. */
const PORCELANA = {
  tinta: '#F1EDE3',
  superficie: '#F9F6EE',
  marfim: '#1C1710',
  marfim2: '#4C4436',
  fumaca: '#6F6555',
  linha: 'rgba(92, 74, 44, 0.14)',
  produto: '#A2582F',
  aviso: '#A2582F',
} as const;

const VOICE_STRUCTURE =
  "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif";
const VOICE_MACHINE = "'Cascadia Code', Consolas, ui-monospace, monospace";

interface PageInput {
  /** `<title>`, and the accessible name of the document. */
  title: string;
  /** Rubric above the heading, in the machine voice, preceded by the baton rule (D-01). */
  eyebrow: string;
  heading: string;
  /** One paragraph per entry. Already-escaped plain text. */
  paragraphs: string[];
  /** Which metal owns this page: the product copper, or the warning. */
  metal: 'produto' | 'aviso';
  /** Operator-authored text rendered inside a bordered note, when there is one. */
  note?: { label: string; text: string } | undefined;
}

/**
 * The hostname reached no tenant at all (BR-cloud-12).
 *
 * Deliberately incurious: it does not echo the host back, does not say whether
 * anything ever answered there, and does not distinguish "never existed" from
 * "was removed". A visitor learns that this address is not a Play, and that is
 * the whole of it.
 */
export function renderNotFoundPage(): string {
  return renderPage({
    title: 'Play não encontrado',
    eyebrow: 'AIOSON PLAY',
    heading: 'Play não encontrado',
    paragraphs: [
      'Nenhum Play responde neste endereço.',
      'Se você acabou de apontar um domínio para cá, a propagação do DNS pode levar alguns minutos. ' +
        'Se o endereço veio de um link, confira com quem o enviou.',
    ],
    metal: 'produto',
  });
}

/**
 * The instance exists and the operator stopped it (AC-cloud-15).
 *
 * The reason is what the operator typed at `play-hosting tenant-suspend
 * --reason`; it is escaped, and a suspension with no reason recorded still
 * renders a complete page instead of an empty box.
 */
export function renderSuspendedPage(input: { reason?: string | null } = {}): string {
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';

  return renderPage({
    title: 'Play suspenso',
    eyebrow: 'AIOSON PLAY',
    heading: 'Este Play está suspenso',
    paragraphs: [
      'O painel e os apps desta instalação estão temporariamente fora do ar. Nenhum dado foi apagado.',
      'Fale com quem hospeda o seu Play para retomar o acesso.',
    ],
    metal: 'aviso',
    note: reason ? { label: 'Motivo', text: reason } : undefined,
  });
}

function renderPage(input: PageInput): string {
  const paragraphs = input.paragraphs
    .map((text) => `      <p class="corpo">${escapeHtml(text)}</p>`)
    .join('\n');

  const note = input.note
    ? [
        '      <div class="nota">',
        `        <span class="nota-rotulo">${escapeHtml(input.note.label)}</span>`,
        `        <p class="nota-texto">${escapeHtml(input.note.text)}</p>`,
        '      </div>',
      ].join('\n')
    : '';

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${escapeHtml(input.title)}</title>
    <style>
${renderStyle(input.metal)}
    </style>
  </head>
  <body>
    <main class="cartao" role="main">
      <p class="rubrica">${escapeHtml(input.eyebrow)}</p>
      <h1>${escapeHtml(input.heading)}</h1>
${paragraphs}${note ? `\n${note}` : ''}
    </main>
  </body>
</html>
`;
}

function renderStyle(metal: 'produto' | 'aviso'): string {
  return `      :root {
        color-scheme: dark light;
        --tinta: ${TINTA.tinta};
        --superficie: ${TINTA.superficie};
        --marfim: ${TINTA.marfim};
        --marfim-2: ${TINTA.marfim2};
        --fumaca: ${TINTA.fumaca};
        --linha: ${TINTA.linha};
        --metal: ${metal === 'aviso' ? TINTA.aviso : TINTA.produto};
        --r-md: 10px;
        --voz-estrutura: ${VOICE_STRUCTURE};
        --voz-maquina: ${VOICE_MACHINE};
      }

      /* Porcelana — igualmente completa: nenhum slot vive num tema só. */
      @media (prefers-color-scheme: light) {
        :root {
          --tinta: ${PORCELANA.tinta};
          --superficie: ${PORCELANA.superficie};
          --marfim: ${PORCELANA.marfim};
          --marfim-2: ${PORCELANA.marfim2};
          --fumaca: ${PORCELANA.fumaca};
          --linha: ${PORCELANA.linha};
          --metal: ${metal === 'aviso' ? PORCELANA.aviso : PORCELANA.produto};
        }
      }

      * { box-sizing: border-box; }

      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: var(--tinta);
        color: var(--marfim);
        font-family: var(--voz-estrutura);
        font-size: 14px;
        line-height: 1.55;
      }

      .cartao {
        width: 100%;
        max-width: 32rem;
        padding: 32px;
        border: 1px solid var(--linha);
        border-radius: var(--r-md);
        background: var(--superficie);
      }

      /* Batuta (D-01): o traço surge do nada e acelera até a rubrica. */
      .rubrica {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0 0 12px;
        color: var(--metal);
        font-family: var(--voz-maquina);
        font-size: 11px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .rubrica::before {
        content: '';
        width: 26px;
        height: 2px;
        background: linear-gradient(90deg, transparent, currentColor);
      }

      h1 {
        margin: 0 0 16px;
        font-size: 24px;
        font-weight: 600;
        line-height: 1.25;
      }

      .corpo {
        margin: 0 0 12px;
        color: var(--marfim-2);
      }

      .corpo:last-child { margin-bottom: 0; }

      .nota {
        margin-top: 20px;
        padding: 14px 16px;
        border: 1px solid var(--linha);
        border-left: 2px solid var(--metal);
        border-radius: var(--r-md);
      }

      .nota-rotulo {
        display: block;
        margin-bottom: 4px;
        color: var(--fumaca);
        font-family: var(--voz-maquina);
        font-size: 11px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .nota-texto {
        margin: 0;
        color: var(--marfim);
        overflow-wrap: anywhere;
      }`;
}

/**
 * The suspension reason travels from an operator's terminal to a customer's
 * browser, so it is escaped as text — including the quote characters, because a
 * future page that renders it inside an attribute must not become an injection
 * the day somebody moves this string.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
