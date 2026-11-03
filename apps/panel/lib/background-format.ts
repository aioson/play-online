// play-vivo Phase 1 (CAP-pv-heartbeat) — o formato do trabalho de fundo:
// horário no fuso da agenda (padrão Brasília) e em UTC, duração, "há N min" e
// o texto de uma expressão de agenda. O banco guarda UTC (decisão do produto);
// o fuso entra só na apresentação. Funções puras, sem estado, para que a tela
// e os testes vejam o mesmo texto.

export type FormatLocale = 'pt-BR' | 'en';

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

interface ClockOptions {
  timeZone?: string;
  locale?: FormatLocale;
  seconds?: boolean;
}

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Hora de relógio (24 h) no fuso pedido; Brasília quando não vem nenhum. */
export function formatClock(value: string | Date, options: ClockOptions = {}): string {
  const { timeZone = DEFAULT_TIMEZONE, locale = 'pt-BR', seconds = false } = options;
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
    hourCycle: 'h23',
  }).format(toDate(value));
}

/** A mesma hora em UTC, com o sufixo — a referência dos logs e do core. */
export function formatUtcClock(value: string | Date, options: Omit<ClockOptions, 'timeZone'> = {}): string {
  return `${formatClock(value, { ...options, timeZone: 'UTC' })} UTC`;
}

/** Dia e hora curtos no fuso pedido ("01/10 09:00" ou "10/01 09:00"). */
export function formatDateTime(value: string | Date, options: Omit<ClockOptions, 'seconds'> = {}): string {
  const { timeZone = DEFAULT_TIMEZONE, locale = 'pt-BR' } = options;
  const date = toDate(value);
  const day = new Intl.DateTimeFormat(locale, { timeZone, day: '2-digit', month: '2-digit' }).format(date);
  return `${day} ${formatClock(date, { timeZone, locale })}`;
}

/** Duração de uma execução ou resposta: "850 ms", "1,2 s", "2 min 5 s". */
export function formatDuration(ms: number, locale: FormatLocale = 'pt-BR'): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 s';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) {
    const secondsText = (ms / 1000).toFixed(1);
    return `${locale === 'pt-BR' ? secondsText.replace('.', ',') : secondsText} s`;
  }
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}

/** Minutos inteiros entre um instante passado e agora; nunca negativo. */
export function minutesSince(value: string | Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - toDate(value).getTime()) / 60_000));
}

/** "agora", "há 1 min", "há 7 min", "há 2 h" — o tempo desde a última batida. */
export function formatRelativeMinutes(minutes: number, locale: FormatLocale = 'pt-BR'): string {
  const value = Math.max(0, Math.floor(minutes));
  if (value === 0) return locale === 'pt-BR' ? 'agora' : 'just now';
  if (value < 60) return locale === 'pt-BR' ? `há ${value} min` : `${value} min ago`;
  const hours = Math.floor(value / 60);
  if (hours < 24) return locale === 'pt-BR' ? `há ${hours} h` : `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (locale === 'pt-BR') return days === 1 ? 'há 1 dia' : `há ${days} dias`;
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

const WEEKDAYS: Record<FormatLocale, readonly string[]> = {
  'pt-BR': ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

const INTEGER = /^\d+$/;
const STEP = /^\*\/(\d+)$/;

function pad(value: string): string {
  return value.padStart(2, '0');
}

/**
 * O texto de uma expressão de agenda de cinco campos, para as formas comuns.
 * Uma forma que não está aqui volta como a própria expressão — melhor mostrar
 * o cron cru do que uma frase errada.
 */
export function describeCron(expression: string, locale: FormatLocale = 'pt-BR'): string {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return expression;
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields as [string, string, string, string, string];
  const pt = locale === 'pt-BR';
  const everyDay = dayOfMonth === '*' && month === '*' && dayOfWeek === '*';

  if (everyDay && hour === '*') {
    if (minute === '*') return pt ? 'a cada minuto' : 'every minute';
    const step = STEP.exec(minute);
    if (step) return pt ? `a cada ${Number(step[1])} min` : `every ${Number(step[1])} min`;
    if (INTEGER.test(minute)) {
      return pt ? `a cada hora, no minuto ${Number(minute)}` : `every hour at minute ${Number(minute)}`;
    }
    return expression;
  }

  if (!INTEGER.test(minute)) return expression;

  const hourStep = STEP.exec(hour);
  if (everyDay && hourStep) {
    const n = Number(hourStep[1]);
    const at = Number(minute);
    if (pt) return at === 0 ? `a cada ${n} h` : `a cada ${n} h, no minuto ${at}`;
    return at === 0 ? `every ${n} h` : `every ${n} h at minute ${at}`;
  }

  if (!INTEGER.test(hour)) return expression;
  const time = `${pad(hour)}:${pad(minute)}`;

  if (everyDay) return pt ? `todo dia às ${time}` : `every day at ${time}`;

  if (dayOfMonth === '*' && month === '*' && INTEGER.test(dayOfWeek)) {
    const weekday = WEEKDAYS[locale][Number(dayOfWeek) % 7];
    if (weekday === undefined) return expression;
    if (pt) {
      // "todo domingo" / "todo sábado", mas "toda segunda".
      const article = Number(dayOfWeek) % 7 === 0 || Number(dayOfWeek) % 7 === 6 ? 'todo' : 'toda';
      return `${article} ${weekday} às ${time}`;
    }
    return `every ${weekday} at ${time}`;
  }

  if (INTEGER.test(dayOfMonth) && month === '*' && dayOfWeek === '*') {
    const day = Number(dayOfMonth);
    return pt ? `todo dia ${day} do mês às ${time}` : `on day ${day} of every month at ${time}`;
  }

  return expression;
}

/**
 * The "when" of a declared schedule: the core's text when it sent one, else
 * `describeCron`. `recognized` is false when neither knows the form, so the
 * screen shows the raw expression beside it instead of a wrong sentence.
 */
export function scheduleWhen(
  expression: string,
  locale: FormatLocale = 'pt-BR',
  coreText?: string | null,
): { text: string; recognized: boolean } {
  const text = describeCron(expression, locale);
  if (text !== expression) return { text, recognized: true };
  const fromCore = coreText?.trim();
  if (fromCore && fromCore !== expression) return { text: fromCore, recognized: true };
  return { text: expression, recognized: false };
}

/** The short city name of a timezone ("America/Sao_Paulo" → "Sao Paulo"). */
export function timezoneLabel(timeZone: string): string {
  if (timeZone === 'UTC') return 'UTC';
  const city = timeZone.split('/').pop() ?? timeZone;
  return city.replaceAll('_', ' ');
}
