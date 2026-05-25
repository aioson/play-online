import type { ReactNode } from 'react';

export default function InstallWizardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      {children}
    </div>
  );
}
