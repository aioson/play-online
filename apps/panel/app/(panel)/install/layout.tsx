import type { ReactNode } from 'react';

// Este layout cobre três rotas com necessidades opostas: o Catálogo (`/install`),
// que é uma grade de cards e quer a largura toda, e o wizard e o stream, que são
// formulários de coluna única.
//
// A largura de formulário morava aqui e vazava para o Catálogo: a grade de três
// colunas recebia ~672px, cada coluna ficava com ~200px, e o nome do app quebrava
// em duas linhas ao lado de metade da tela vazia. O clamp desceu para as páginas
// que de fato o querem; aqui fica só o ritmo vertical.
export default function InstallLayout({ children }: { children: ReactNode }) {
  return <div className="space-y-6 py-6">{children}</div>;
}
