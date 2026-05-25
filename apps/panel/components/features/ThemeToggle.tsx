'use client';

import { useTheme } from 'next-themes';
import { useTranslations } from 'next-intl';
import { Moon, Sun } from 'lucide-react';
import { Button } from '../ui/button.js';

// Phase 3 (panel-ui-core, slice 27) — light ↔ dark toggle.
// Architect D3-5: server-side cookie SSR prevents flash; next-themes
// provider client-side syncs state + writes cookie for the next request.
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const t = useTranslations('shell.user.theme');
  const isDark = theme === 'dark';

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={isDark ? t('light') : t('dark')}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
