export interface EnvExampleField {
  key: string;
  defaultValue: string;
  description: string | null;
  section: string | null;
  isSecret: boolean;
  isRequired: boolean;
}

export interface EnvExampleResult {
  fields: EnvExampleField[];
  sections: string[];
}

const SECTION_RE = /^#\s*===\s*(.+?)\s*===\s*$/;
const SECRET_RE = /^SECRET\b/;
const REQUIRED_RE = /^required\b/i;
const KEY_VALUE_RE = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

export function parseEnvExample(raw: string): EnvExampleResult {
  const lines = raw.split('\n');
  const fields: EnvExampleField[] = [];
  const sections: string[] = [];

  let currentSection: string | null = null;
  let pendingComments: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (line === '' || line === '#') {
      pendingComments = [];
      continue;
    }

    const sectionMatch = line.match(SECTION_RE);
    if (sectionMatch) {
      currentSection = sectionMatch[1]!.trim();
      if (!sections.includes(currentSection)) sections.push(currentSection);
      pendingComments = [];
      continue;
    }

    if (line.startsWith('#')) {
      pendingComments.push(line.slice(1).trim());
      continue;
    }

    const kvMatch = line.match(KEY_VALUE_RE);
    if (!kvMatch) {
      pendingComments = [];
      continue;
    }

    const key = kvMatch[1]!;
    const defaultValue = kvMatch[2]!;
    const commentBlock = pendingComments.join(' ');

    fields.push({
      key,
      defaultValue,
      description: commentBlock || null,
      section: currentSection,
      isSecret: pendingComments.some((c) => SECRET_RE.test(c)),
      isRequired: pendingComments.some((c) => REQUIRED_RE.test(c)),
    });

    pendingComments = [];
  }

  return { fields, sections };
}
