'use client';

import { useTranslations } from 'next-intl';
import { Moon, Sun } from 'lucide-react';
import { useTransition } from 'react';
import { Button } from '../ui/button.js';
import { setThemeAction } from '../../lib/appearance-actions.js';
import { useAppearance } from '../providers/ThemeProvider.js';

// Phase 3 (panel-ui-core, slice 27) — light ↔ dark toggle.
//
// painel-peles (CAP-pp-preference-persistence, AC-pp-16 `topbar.alternar-tema`):
// o atalho continua onde estava e passa a gravar no servidor, no padrão de
// `LocaleSwitcher.tsx`. Trocar pelo `setTheme` do next-themes só mudava a tela
// desta aba e não sobrevivia ao recarregar, porque nada escrevia o cookie.
export function ThemeToggle() {
  const { theme } = useAppearance();
  const t = useTranslations('shell.user.theme');
  const [isPending, startTransition] = useTransition();
  const isDark = theme === 'dark';
  const next = isDark ? 'light' : 'dark';

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={t(next)}
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          await setThemeAction(next);
        });
      }}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
