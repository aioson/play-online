'use client';

import { useTranslations } from 'next-intl';
import { LogOut } from 'lucide-react';
import { Button } from '../ui/button.js';
import { logoutAction } from '../../lib/auth-actions.js';

// Phase 3 (panel-ui-core, slice 30) — logout button.
// Wraps a form pointing at the logoutAction Server Action. Server Action
// revokes the OwnerSession row, clears the cookie, and redirects to /login.
export function LogoutButton() {
  const t = useTranslations('shell.user');

  return (
    <form action={logoutAction}>
      <Button type="submit" variant="ghost" size="sm" aria-label={t('logout')}>
        <LogOut className="h-4 w-4" />
      </Button>
    </form>
  );
}
