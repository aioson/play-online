// CAP-pp-slot-contract — o registro tipado das peles do painel.
//
// Uma pele é um bloco de valores para os slots declarados em
// `app/globals.css`; este módulo é o lado TypeScript do mesmo contrato, e o
// que impede o cookie, o mapa de utilitários do Tailwind e a tela de Aparência
// de divergirem. Segue o precedente de `nav-items.ts`: constante tipada em vez
// de lista inline, para que a curadoria seja verificável por teste.
//
// Os identificadores das peles são vocabulário de produto — é o nome que o
// operador lê na tela e o valor que o atributo `data-skin` carrega no HTML —
// e por isso saem do inglês técnico do resto do módulo.

/**
 * Os nomes dos cookies da preferência de aparência.
 *
 * Moram aqui, e não no leitor de `theme.ts`, porque `theme.ts` importa
 * `next/headers` e o provider do cliente precisa do nome do cookie de tema
 * para saber se a preferência já existe. Um módulo sem dependência de runtime
 * atravessa a fronteira; um que lê o pedido do servidor, não.
 */
export const SKIN_COOKIE = 'aioson_skin';
export const THEME_COOKIE = 'aioson_theme';

export type SkinId =
  | 'aioson'
  | 'grafite'
  | 'papel'
  | 'legado'
  | 'forja'
  | 'aurora'
  | 'cobalto'
  | 'solar';

export type SkinGroup = 'signature' | 'classic' | 'bold';

export type Theme = 'light' | 'dark';

export interface Skin {
  id: SkinId;
  group: SkinGroup;
  /** Tema em que a pele abre enquanto a pessoa não escolheu um (RULE-pp-05). */
  declaredTheme: Theme;
}

/**
 * As oito peles entregues, na ordem em que a tela de Aparência as agrupa.
 *
 * Uma entrada aqui sem bloco correspondente em `globals.css` seria uma opção
 * que não pinta nada; `skin-tokens.test.ts` mede exatamente isso, nos dois
 * temas de cada pele.
 */
export const SKINS: readonly Skin[] = [
  { id: 'aioson', group: 'signature', declaredTheme: 'dark' },
  { id: 'grafite', group: 'classic', declaredTheme: 'dark' },
  { id: 'papel', group: 'classic', declaredTheme: 'light' },
  { id: 'legado', group: 'classic', declaredTheme: 'dark' },
  { id: 'forja', group: 'bold', declaredTheme: 'dark' },
  { id: 'aurora', group: 'bold', declaredTheme: 'dark' },
  { id: 'cobalto', group: 'bold', declaredTheme: 'dark' },
  { id: 'solar', group: 'bold', declaredTheme: 'light' },
] as const;

/** O padrão do produto: a pele da assinatura, no tema em que ela abre. */
export const DEFAULT_SKIN: SkinId = 'aioson';
export const DEFAULT_THEME: Theme = 'dark';

/** Os dois temas, o padrão do produto primeiro — é a ordem do segmento. */
export const THEMES: readonly Theme[] = ['dark', 'light'] as const;

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && SKINS.some((skin) => skin.id === value);
}

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

/** A pele que abre quando o cookie está ausente ou nomeia algo que não existe. */
export function resolveSkin(value: unknown): SkinId {
  return isSkinId(value) ? value : DEFAULT_SKIN;
}

export function resolveTheme(value: unknown): Theme {
  return isTheme(value) ? value : DEFAULT_THEME;
}

/**
 * O slot de cor por trás de cada utilitário do Tailwind.
 *
 * O remapeamento é troca de valor, não de markup: todo nome de classe que o
 * painel já usa continua existindo e passa a apontar para um slot do contrato.
 * `tailwind.config.ts` gera a paleta a partir daqui e os testes de contraste
 * leem o mesmo mapa, então config e medição não podem divergir.
 */
export const COLOR_UTILITY_SLOTS = {
  bg: 'tinta',
  fg: 'marfim',
  secondary: 'marfim-2',
  muted: 'fumaca',
  label: 'fumaca',
  card: 'superficie',
  'card-hover': 'superficie-2',
  subtle: 'tinta-2',
  solid: 'solido',
  overlay: 'tinta',
  border: 'linha',
  'border-hover': 'linha-2',
  'border-strong': 'linha-2',
  primary: 'marca',
  'primary-fg': 'sobre-marca',
  // O metal da marca tem dois papéis e um só valor não serve aos dois: uma
  // marca clara preenche com texto escuro por cima e reprova como texto ou
  // como traço de dois pixels. `--foco` é a versão que escreve, e é o slot
  // que RULE-pp-02 já reservava para o anel e para todo marcador fino.
  'primary-ink': 'foco',
  danger: 'perigo',
  'danger-fg': 'sobre-perigo',
  success: 'vivo',
  warning: 'aviso',
  info: 'produto',
  product: 'produto',
  focus: 'foco',
  // Os estados de ciclo de vida do app, cada um no slot semântico que o
  // protótipo pinta: rodando é a patina, instalando é o aviso que pulsa,
  // parado é o neutro, e o erro cai em --perigo pelo utilitário `danger`.
  'app-running': 'vivo',
  'app-idle': 'neutro',
  'install-pending': 'aviso',
  'bridge-connecting': 'aviso',
  'bridge-connected': 'produto',
  'sidecar-active': 'produto',
  // bancos-gerenciados (AC-bgr-07): o lacre de escrita fica em prata enquanto
  // o banco está protegido — o papel que a identidade dá ao --neutro.
  protected: 'neutro',
} as const satisfies Record<string, string>;

export type ColorUtility = keyof typeof COLOR_UTILITY_SLOTS;

/** Os slots que o Design-DNA declara com transparência própria. */
export const TRANSLUCENT_SLOTS = ['linha', 'linha-2', 'sombra'] as const;

export interface Appearance {
  skin: SkinId;
  theme: Theme;
  /**
   * Se o tema veio de uma escolha da pessoa ou do padrão declarado da pele.
   *
   * A tela de Aparência precisa disso para a pré-visualização mostrar o que
   * aplicar produziria: sem tema escolhido, tocar numa pele abre o painel no
   * tema declarado dela; com tema escolhido, o tema da pessoa vale em qualquer
   * pele (RULE-pp-05).
   */
  themeChosen: boolean;
}

export interface AppearanceCookies {
  skin?: string | undefined;
  theme?: string | undefined;
}

/**
 * A aparência que o servidor entrega, resolvida a partir dos dois cookies.
 *
 * Um cookie que nomeia uma pele que não existe mais cai no padrão do produto
 * sem erro visível (AC-pp-15). Enquanto a pessoa não escolheu tema, cada pele
 * abre no tema declarado dela; depois da primeira escolha, o tema escolhido
 * vale em qualquer pele (RULE-pp-05, AC-pp-16).
 */
export function resolveAppearance(cookies: AppearanceCookies): Appearance {
  const skin = resolveSkin(cookies.skin);
  const chosen = cookies.theme;
  if (isTheme(chosen)) return { skin, theme: chosen, themeChosen: true };

  return { skin, theme: declaredThemeOf(skin), themeChosen: false };
}

/** O tema em que uma pele abre enquanto ninguém escolheu um. */
export function declaredThemeOf(skin: SkinId): Theme {
  return SKINS.find((entry) => entry.id === skin)?.declaredTheme ?? DEFAULT_THEME;
}
