// Refoundation Phase 4 (RULE-refound-06) — a confirmação digitada que o core
// exige para remover um banco: `<AÇÃO> <slug do service>`, e o service de um
// banco de app é sempre `<app>-db` (ver databases.createForApp).
//
// Vive fora de `database-actions.ts` porque um módulo `'use server'` só pode
// exportar funções async; este helper é síncrono e também roda no cliente,
// que precisa dele para habilitar o botão de confirmação.

export function expectedDeleteConfirmation(appSlug: string): string {
  return `DELETE ${appSlug}-db`;
}
