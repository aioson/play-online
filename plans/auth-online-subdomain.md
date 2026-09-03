---
title: AIOSON Auth standalone para projetos Node.js
status: plano futuro — requer PRD e revisão de segurança antes da implementação
last_updated: 2026-09-03
supersedes: revisão inicial de 2026-07-08
scope:
  - C:/dev/services/aioson-auth
  - C:/dev/aioson-play-online
  - integração compatível com aioson-play desktop
workflow_note: documento independente em plans; não altera a feature ativa nem aprova Gate C
assumption: cadastro por fora significa administrar projetos, pessoas e credenciais na interface própria do AIOSON Auth
---

# AIOSON Auth standalone para projetos Node.js

## 1. Resultado pretendido

Transformar o AIOSON Auth em um serviço de autenticação autônomo, instalável em
auth.dominio.com e utilizável por qualquer projeto Node.js, com:

- interface própria de configuração e gerenciamento;
- cadastro de projetos, pessoas, senhas, perfis e permissões;
- telas hospedadas de login, cadastro e recuperação de senha;
- integração pronta para Next.js, Express e React pelo SDK;
- modo standalone, sem dependência do AIOSON Play ou do aioson.com;
- modo gerenciado pelo Play, mantendo a experiência automática do desktop;
- deploy, atualização, backup e rotação de chaves documentados.

A comparação com Laravel Jetstream é de resultado, não de arquitetura. O objetivo
é oferecer o conjunto de autenticação que uma aplicação normalmente teria de
construir sozinha, mas usando um serviço central e adapters Node.js em vez de
copiar telas e tabelas para cada projeto.

## 2. Decisão de produto

O gerenciador pertence ao próprio AIOSON Auth.

O Play Online não deve duplicar CRUD de pessoas, perfis e permissões. Ele deve:

1. instalar e manter o serviço;
2. registrar automaticamente os apps publicados;
3. entregar URL e binding ao runtime do app;
4. abrir o gerenciador do Auth por handoff administrativo de curta duração;
5. mostrar saúde, versão, backup e um acesso direto em Configurações → Auth.

Um projeto Node.js fora do ecossistema AIOSON deve conseguir realizar o mesmo
onboarding diretamente em auth.dominio.com.

## 3. Limite inicial

Cada instalação do AIOSON Auth representa uma organização e pode atender vários
projetos. Pessoas podem acessar mais de um projeto, com perfis diferentes.

Não faz parte do primeiro release:

- transformar o Auth em um SaaS multi-tenant compartilhado entre empresas;
- substituir a identidade, billing ou workspaces do aioson.com;
- implementar um servidor OAuth2/OIDC completo;
- criar adapters para stacks não Node.js;
- replicar toda a API ou a aparência do Laravel Jetstream;
- permitir cadastro público de projetos sem autenticação administrativa.

## 4. Modos de operação

| Modo | Quem administra | Como projetos entram | Uso principal |
|---|---|---|---|
| standalone | owner local criado no primeiro acesso | formulário ou CLI do próprio Auth | qualquer projeto Node.js |
| play-managed | owner validado pelo aioson.com e pelo Play | instalação publica o binding automaticamente | Play Desktop e Play Online |
| hybrid | owner local de emergência e handoff do Play | ambos, no mesmo escopo da instalação | continuidade operacional |
| embedded | o próprio app, usando o SDK existente | bootstrap interno | app isolado, sem auth.dominio |

Standalone e play-managed usam o mesmo banco, as mesmas regras de domínio e as
mesmas APIs de usuário. Muda somente a origem da identidade administrativa.

## 5. Personas

| Persona | Identidade | Escopo |
|---|---|---|
| installation owner | conta administrativa local ou owner do Play | toda a instalação |
| project manager | administrador delegado | um ou mais projetos |
| operator/staff | conta do AIOSON Auth | projetos aos quais foi vinculado |
| end user | conta do AIOSON Auth ou self-registration permitido | projeto específico |
| service client | token de provisionamento armazenado apenas no backend/CI | sincronizar configuração autorizada |

Staff e usuários finais não precisam de conta no aioson.com.

## 6. Estado atual confirmado em 2026-09-03

### Já existe e deve ser reaproveitado

| Capacidade | Evidência |
|---|---|
| serviço HTTP Express com UI React/Vite | aioson-auth/src/app.ts e src/client/App.tsx |
| health e readiness | GET /health e GET /ready |
| login, refresh, logout e recuperação | src/routes/auth.ts |
| SSO entre auth.dominio e apps | src/routes/sso.ts |
| pessoas e credenciais | src/client/pages/PeoplePage.tsx e AppManagementAction.ts |
| apps, acessos, perfis, permissões e origens | AppsPage.tsx, AppManagementPage.tsx e admin-bindings.ts |
| RBAC, 2FA e revogação | src/routes/rbac.ts e ações correspondentes |
| SQLite, MySQL e PostgreSQL | schema template, fragments e migrations por provider |
| SDK core, React, Express, Next e embedded | aioson-auth/sdk/src |
| instalação do Auth na VPS | play-online/scripts/install.sh |
| rota auth.dominio pelo Caddy | instalador do Play Online |
| contexto administrativo de uso único | admin-dashboard-context.ts |

### Lacunas reais

1. A UI aceita login administrativo local, mas as páginas novas de Apps e
   Pessoas usam ownerFetch e exigem contexto vindo do AIOSON Play. O token
   administrativo armazenado pela tela /login não consegue operar essas rotas.

2. A tela Apps lista bindings existentes, mas não oferece cadastro autônomo de
   um projeto. A criação atual depende do endpoint protegido por owner Bearer do
   aioson.com.

3. O Play Online tenta criar o binding sem Authorization e engole a resposta
   de erro. A simulação usa vps-seed-auth para criar binding, usuário, origem e
   perfil diretamente no banco.

4. O bootstrap de desenvolvimento usa credencial administrativa conhecida.
   Uma instalação de produção precisa de setup de uso único, sem senha default.

5. O token administrativo fica em localStorage. O modo hospedado precisa de
   sessão HttpOnly, Secure e SameSite, com proteção CSRF nas mutações.

6. O SDK está em versão 0.x, consumido por file path e ainda não possui um fluxo
   publicado de onboarding, CLI nem exemplos executáveis independentes.

7. A validação server-side depende de chamada remota a /me. Não existe JWKS para
   verificação offline e rotação assimétrica.

8. Faltam telas completas de ciclo de conta para o usuário final: verificação de
   e-mail, perfil, troca de senha, sessões ativas e recuperação visual completa.

9. Não existe pacote operacional standalone com imagem OCI, compose de
   referência, política de backup/restore e upgrade verificado.

10. Não há trilha de auditoria administrativa persistente nem administração
    delegada por projeto.

## 7. Arquitetura alvo

~~~
                              auth.dominio.com
                                      |
          +---------------------------+--------------------------+
          |                           |                          |
  Management UI/API            Hosted Auth UI             Auth API
  /admin e /api/admin          /auth/:bindingId           /api/auth/:bindingId
          |                           |                          |
          +---------------------------+--------------------------+
                                      |
                             AIOSON Auth database
                       installation + projects + people
                       access + profiles + sessions
                                      |
              +-----------------------+-----------------------+
              |                       |                       |
        Next.js project         Express project          React SPA
        server adapter          middleware               browser client
~~~

O bindingId identifica publicamente o projeto e não é segredo. Operações de
administração e sincronização usam credenciais separadas, com escopo e
expiração. Tokens de usuário nunca autorizam administração.

## 8. Contrato funcional v1

### 8.1 Primeiro acesso

1. O serviço inicia sem administrador default.
2. Quando não existe owner, somente /setup, /health e /ready ficam disponíveis.
3. O instalador gera um setup token aleatório, armazena apenas seu hash e mostra
   o valor uma vez no terminal ou painel que realizou o deploy.
4. O operador abre /setup, informa token, nome, e-mail e senha.
5. O serviço cria o installation owner, invalida o token e inicia uma sessão
   administrativa segura.
6. Duas tentativas simultâneas não podem criar dois owners.

No modo play-managed, o primeiro handoff válido do owner pode concluir o setup
sem criar uma segunda senha local. O modo hybrid permite criar uma credencial
local de recuperação por decisão explícita do owner.

### 8.2 Cadastro de projeto

A UI Apps ganha a ação Novo projeto com:

- nome e slug;
- origens e redirect URIs exatos;
- modo de autenticação: somente convidados ou self-registration;
- RBAC habilitado ou acesso simples;
- política de cadastro separada do RBAC: disabled, invite_only ou open;
- perfil padrão obrigatório quando cadastro open e RBAC estiver habilitado;
- catálogo inicial de permissões;
- URLs de login e callback;
- geração opcional de token de provisionamento.

Ao salvar, a tela mostra:

- base URL do Auth;
- binding ID;
- variáveis de ambiente para browser e backend;
- snippet Next.js;
- snippet Express;
- comando de instalação do SDK;
- botão de teste de conexão.

O segredo de provisionamento, quando solicitado, aparece uma vez e é armazenado
somente como hash. Ele não pode autenticar usuários nem gerenciar pessoas.

### 8.3 Pessoas e acessos

O gerenciador deve permitir:

- criar pessoa com nome, e-mail e senha;
- criar sem senha e enviar convite quando SMTP estiver configurado;
- redefinir senha;
- desativar e reativar;
- revogar todas as sessões;
- vincular a vários projetos;
- atribuir um perfil diferente em cada projeto;
- desvincular sem apagar a identidade global;
- consultar estado da credencial e último acesso;
- impedir exclusão enquanto houver vínculos ativos, com mensagem acionável.

Criar uma pessoa pelo formulário Pessoas e depois vinculá-la ao projeto é o
fluxo explícito para credencial imediata. Vincular um e-mail inexistente cria
uma credencial pendente e exige convite ou definição posterior de senha.

### 8.4 Perfis e permissões

- Permissões pertencem ao projeto e usam recurso:ação.
- Perfis agrupam permissões.
- Acesso liga pessoa + projeto + perfil.
- Mudanças de perfil, senha ou estado revogam tokens afetados.
- Project managers só alteram projetos para os quais possuem grant.
- O catálogo pode ser editado manualmente ou sincronizado por token de
  provisionamento.

### 8.5 Jornada do usuário final

Cada projeto recebe páginas hospedadas e customizáveis:

- login;
- cadastro, quando habilitado;
- esqueci minha senha;
- redefinição de senha;
- verificação de e-mail, quando SMTP estiver configurado;
- perfil e troca de senha;
- configuração e recuperação de 2FA;
- listagem e revogação de sessões.

O projeto pode redirecionar para essas páginas ou construir sua própria UI com
o SDK. O backend continua sendo a autoridade em ambos os casos.

### 8.6 Integração Node.js

Variáveis canônicas:

~~~env
AIOSON_AUTH_URL=https://auth.dominio.com
AIOSON_AUTH_BINDING_ID=project-binding-id
~~~

VITE_AIOSON_AUTH_URL e VITE_AIOSON_AUTH_BINDING_ID continuam aceitas para
browser e compatibilidade com o Play. Valores vazios devem ser normalizados
como ausentes.

Experiências suportadas:

- Next.js: handlers, leitura de sessão server-side, proteção de rotas e helper
  de autorização.
- Express: requireAuth, requirePermission e contexto tipado em req.auth.
- React: AuthProvider, hooks e componentes opcionais de login/registro.
- Node genérico: cliente Fetch e introspecção remota.
- Embedded: contrato atual preservado.

O quick start deve produzir um projeto protegido sem copiar chamadas HTTP
manuais.

## 9. Marcos de entrega

| Marco | Fases | Resultado |
|---|---|---|
| standalone MVP | 1 a 3 | deploy seguro, projetos, pessoas, perfis e login existente sem Play |
| auth kit 1.0 | 4, 5 e 7 | jornada completa, SDK público e operação recuperável |
| paridade Play | 6 | instalação e gerenciamento automáticos no Play Online |

O standalone MVP não espera JWKS, OAuth2/OIDC nem branding avançado. Ele pode
usar a introspecção remota já existente e as telas atuais, desde que bootstrap,
administração e isolamento entre projetos estejam corretos.

## 10. Modelo de autorização administrativa

Criar um middleware único validateManagementPrincipal. Ele resolve:

1. sessão administrativa local;
2. handoff válido do AIOSON Play;
3. token de serviço, somente nas rotas e scopes permitidos.

O request recebe:

~~~ts
interface ManagementPrincipal {
  kind: 'local_admin' | 'aioson_owner' | 'service_client';
  subjectId: string;
  installationId: string;
  bindingIds: readonly string[] | '*';
  permissions: readonly string[];
}
~~~

Permissões administrativas iniciais:

- installation:manage
- projects:manage
- users:manage
- profiles:manage
- sessions:revoke
- audit:read
- project-config:sync

AdminUser continua representando administradores locais. Uma tabela aditiva
AdminBindingGrant liga administradores delegados a bindings e permissões. O
aioson_play_id permanece como proveniência opcional; não deve ser a única forma
de provar propriedade de uma instalação standalone.

## 11. Fases de implementação

### Fase 1 — instalação standalone com bootstrap seguro

Resultado observável: um deploy novo abre /setup, cria o primeiro owner e entra
no gerenciador sem credencial default.

AIOSON Auth:

- criar SetupAction, rota /api/setup e SetupPage;
- criar AdminSession persistida e cookie HttpOnly;
- criar validateManagementPrincipal com suporte inicial a admin local;
- manter o Bearer administrativo legado somente durante a migração;
- bloquear setup depois do primeiro owner;
- adicionar .env.example, Dockerfile, deploy/docker-compose.yml e README.md;
- manter /health e /ready públicos.

Controles:

- token de setup aleatório, hash, TTL, uso único e rate limit;
- transação/constraint garantindo um único owner;
- CSRF em mutações autenticadas por cookie;
- nenhuma senha ou token gravado em log.

Prova:

- npm test, npm run typecheck e npm run build;
- smoke: container novo → /setup → owner → /auth/apps;
- tentativa de reutilizar o setup token recebe 404 ou 410;
- segundo bootstrap concorrente não cria outro owner.

Recuperação:

- backup do banco antes da migration;
- variável temporária para aceitar admin JWT legado por uma versão;
- rollback não recria credencial default.

### Fase 2 — cadastro autônomo de projetos

Resultado observável: o owner cria um projeto pela UI e recebe configuração
válida para conectar uma aplicação Node.js.

AIOSON Auth:

- adaptar admin-bindings.ts e AdminBindingAction para ManagementPrincipal;
- adicionar Novo projeto em AppsPage;
- criar ProjectCreatePage ou modal dedicado;
- persistir origens, redirects, auth mode, RBAC e permissões;
- adicionar tokens de provisionamento com hash, scopes e revogação;
- gerar snippets a partir da configuração persistida.

Controles:

- slugs únicos e limites server-side;
- allowlist exata de http/https, com HTTP apenas para loopback;
- tokens de projeto não podem acessar rotas de pessoas;
- criação idempotente por installation + slug.

Prova:

- criar projeto sem Play;
- recarregar a página e encontrar o mesmo binding;
- preflight CORS da origem aceita passa e origem diferente falha;
- token project-config:sync não consegue listar usuários.

### Fase 3 — pessoas, credenciais, perfis e acessos completos

Resultado observável: o owner cria uma conta com senha, vincula ao projeto e o
usuário consegue entrar com o perfil escolhido.

AIOSON Auth:

- substituir ownerFetch por managementFetch nas páginas administrativas;
- reutilizar PeoplePage, AppManagementPage e AppManagementAction;
- adicionar revogação de sessões e estado de convite;
- implementar grants de project manager;
- unificar as telas legadas de RBAC com a navegação atual;
- registrar auditoria de mutações administrativas.

Controles:

- ownership no data access, não apenas na rota;
- senha de 8 a 128 caracteres e hash bcrypt;
- respostas uniformes para evitar enumeração;
- revogação após troca de senha, desativação ou mudança de acesso;
- teste negativo de manager A contra projeto B.

Prova:

- owner cria pessoa e perfil pela UI;
- pessoa entra no projeto e recebe somente as permissões atribuídas;
- pessoa sem vínculo recebe 403;
- project manager não acessa outro binding;
- auditoria registra ator, ação, alvo, resultado e requestId sem segredo.

### Fase 4 — experiência hospedada equivalente ao kit de auth

Resultado observável: um projeto pode usar login, cadastro e recuperação sem
implementar suas próprias telas.

AIOSON Auth:

- completar AuthPage e rotas visuais de register, forgot e reset;
- adicionar perfil, troca de senha, sessões e 2FA;
- adicionar interface de envio de e-mail com provider SMTP;
- adicionar verificação de e-mail configurável por projeto;
- permitir nome, logo, cor e links legais por projeto sem CSS arbitrário;
- preservar SSO existente.

Controles:

- rate limit por IP e identificador;
- tokens de recuperação e verificação armazenados como hash, com TTL e uso único;
- redirect URI validada contra a allowlist do binding;
- CSP e escaping para branding;
- acessibilidade por teclado, labels e mensagens de erro.

Prova:

- cadastro habilitado funciona e cadastro desabilitado retorna 403;
- recuperação não revela se o e-mail existe;
- redirect fora da allowlist é recusado;
- sessão revogada deixa de autenticar;
- walkthrough real no browser das páginas hospedadas.

### Fase 5 — SDK público e onboarding Node.js

Resultado observável: um projeto Next.js ou Express novo protege uma rota usando
o pacote publicado e a configuração exibida pelo Auth.

AIOSON Auth SDK:

- estabilizar exports core, react, express, next e embedded;
- publicar @aioson/auth-sdk com semver e changelog;
- adicionar comando npx @aioson/auth-sdk init;
- gerar somente arquivos de integração e exemplos, nunca segredos;
- criar examples/nextjs e examples/express executáveis;
- documentar browser SPA versus sessão server-side;
- manter introspecção remota como caminho autoritativo v1.

Opcional depois do v1:

- endpoint JWKS, tokens assimétricos com kid e validação offline;
- rotação com janela compatível com tokens antigos.

Prova:

- npm --prefix sdk test;
- npm --prefix sdk run typecheck;
- npm --prefix sdk run build;
- pacote empacotado instalado em diretório temporário;
- exemplo Next e exemplo Express autenticam e negam uma permissão ausente.

### Fase 6 — integração correta com Play Online

Resultado observável: instalar um app que exige Auth cria binding e origem sem
seed; Configurações → Auth abre o gerenciador já autenticado.

Play Online:

- resolver o owner Bearer no servidor durante a instalação;
- enviar Authorization e X-Aioson-Play-Id ao criar o binding;
- não engolir falha de binding quando o app exige Auth;
- registrar a origem pública do app;
- escrever URL e binding sem valores vazios;
- adicionar seção Auth em apps/panel/app/(panel)/settings/page.tsx;
- criar handoff curto usando o endpoint já existente do Auth;
- mostrar saúde, versão, domínio e ações abrir/recuperar conexão;
- remover a dependência funcional de vps-seed-auth.

Compatibilidade:

- desktop continua usando o mesmo binding e SDK;
- envs VITE atuais permanecem válidas;
- apps sem Auth não ganham novos passos;
- seed continua disponível apenas quando DEV/TEST estiver explicitamente ativo.

Prova:

- instalar Flow Deck do zero no docker/dev-vps;
- /config.json contém authUrl e bindingId não vazios;
- abrir Configurações → Auth chega à lista de Apps sem novo login;
- criar pessoa, vincular ao Flow Deck e autenticar;
- reiniciar VPS e repetir login sem rodar seed.

### Fase 7 — operação, atualização e recuperação

Resultado observável: uma instalação standalone pode ser atualizada, restaurada
e ter chaves rotacionadas sem perder projetos ou usuários.

Entregas:

- imagem OCI versionada e assinada;
- compose de produção com volume e healthcheck;
- migrations automáticas com backup obrigatório;
- comandos documentados de backup, restore e upgrade;
- rotação de setup token, project token e chave de assinatura;
- exportação de diagnóstico sem segredos;
- política de retenção da auditoria.

Prova:

- backup → alteração → restore recupera usuários, bindings e grants;
- upgrade da versão anterior preserva sessões conforme política declarada;
- rotação revoga ou mantém tokens conforme o tipo de chave;
- readiness falha quando o banco está indisponível.

## 12. Delta por repositório

### C:/dev/services/aioson-auth

Modificar/reusar:

- src/app.ts
- src/routes/admin.ts
- src/routes/admin-bindings.ts
- src/routes/auth.ts
- src/routes/sso.ts
- src/actions/AdminAuthAction.ts
- src/actions/AdminBindingAction.ts
- src/actions/AppManagementAction.ts
- src/middleware/validate_owner_bearer.ts
- src/client/App.tsx
- src/client/pages/LoginPage.tsx
- src/client/pages/AppsPage.tsx
- src/client/pages/PeoplePage.tsx
- src/client/pages/AppManagementPage.tsx
- src/client/pages/AuthPage.tsx
- src/client/lib/owner-fetch.ts
- prisma/schema.template.prisma
- sdk/src
- test e scripts de smoke existentes

Criar, após confirmar os nomes no início de cada fase:

- src/actions/SetupAction.ts
- src/actions/ManagementSessionAction.ts
- src/actions/ProjectProvisioningTokenAction.ts
- src/actions/AuditAction.ts
- src/middleware/validate_management_principal.ts
- src/routes/setup.ts
- src/routes/admin-project-tokens.ts
- src/client/pages/SetupPage.tsx
- src/client/pages/ProjectCreatePage.tsx
- src/client/lib/management-fetch.ts
- migrations equivalentes para sqlite, mysql e postgres
- Dockerfile
- .env.example
- README.md
- deploy/docker-compose.yml
- examples/nextjs
- examples/express

### C:/dev/aioson-play-online

Modificar/reusar:

- apps/panel/lib/install-actions.ts
- apps/panel/lib/owner-bearer.ts
- apps/panel/app/(panel)/settings/page.tsx
- apps/core/src/lifecycle/install.ts
- scripts/install.sh
- docker/dev-vps/seed-auth.sh
- docker/dev-vps/walkthrough-flow-deck.json
- testes existentes de instalação, catálogo e egress

Criar:

- helper server-side para gerar o handoff do Auth;
- componente da seção Auth em Configurações;
- testes do handoff e da criação obrigatória do binding.

Nenhum desses paths deve ser implementado a partir deste documento sem primeiro
revalidar o estado dos dois repositórios. Os nomes novos são alvos propostos;
os paths existentes são evidência verificada.

## 13. Segurança obrigatória

| Risco | Controle mínimo |
|---|---|
| primeiro usuário toma uma instalação nova | setup token de uso único, TTL, hash e transação |
| roubo de token administrativo no browser | cookie HttpOnly + Secure + SameSite e CSP |
| CSRF na UI administrativa | token CSRF ou estratégia same-origin comprovada |
| enumeração de contas | resposta e tempo uniformes em login/recuperação |
| força bruta | rate limit por IP e identificador, com backoff |
| acesso entre projetos | filtro de binding no data access e testes A contra B |
| segredo de provisionamento vazado | exibição única, hash, scopes, expiração e revogação |
| origem maliciosa | origem exata, sem wildcard em produção |
| redirect aberto | allowlist por binding |
| sessão sobrevivendo a mudança crítica | TokenRevocation e refresh rotation |
| segredo em logs ou auditoria | redaction e testes de não exposição |
| migrations multi-provider divergentes | mesma suíte sobre SQLite, MySQL e PostgreSQL |
| perda de banco | backup validado antes de migration e restore exercitado |

Antes de liberar produção, executar revisão adversarial focada em bootstrap,
sessão administrativa, recuperação de senha, ownership, CORS e redirect.

## 14. Estratégia de compatibilidade e migração

1. As migrations são aditivas no primeiro release.
2. AppBinding, GlobalUser, AppAccess, AppProfile e AuthSession mantêm IDs.
3. Rotas /api/auth/:bindingId existentes continuam funcionando.
4. validateOwnerBearer vira um provider do middleware unificado; não é removido.
5. O admin JWT em localStorage entra em depreciação por uma versão e depois é
   recusado nas rotas novas.
6. A credencial default só permanece em modo de desenvolvimento explícito.
7. O Play recebe modo hybrid por padrão durante a transição.
8. Tokens HMAC atuais continuam usando introspecção até a decisão de JWKS.
9. Valores vazios nas envs são tratados como ausentes.
10. Upgrade falho restaura binário e banco do backup pré-migration.

## 15. Critérios de conclusão do produto

- Um usuário instala o Auth sem AIOSON Play.
- Não existe usuário ou senha administrativa default em produção.
- O primeiro acesso cria o owner com segurança.
- O owner cadastra um projeto pela interface.
- A interface fornece configuração utilizável por Next.js e Express.
- O owner cria uma pessoa com senha e a vincula a um projeto.
- A pessoa entra e recebe apenas as permissões do perfil.
- Cadastro público respeita a política de cada projeto.
- Recuperação, troca de senha, 2FA e revogação funcionam pelas telas hospedadas.
- Project manager não enxerga projetos fora do grant.
- Play Online instala um app com Auth sem seed ou edição manual de banco.
- Configurações → Auth abre o gerenciador por handoff temporário.
- SDK e exemplos funcionam fora dos repositórios AIOSON.
- Backup, restore e upgrade são demonstrados numa instalação real.

## 16. Ordem recomendada para retomar

1. Transformar este plano em PRD no repositório aioson-auth, mantendo MVP e
   itens posteriores separados.
2. Revisar o modelo de principal administrativo e o bootstrap como decisão de
   segurança.
3. Produzir o plano executável da Fase 1 contra o HEAD dos dois repositórios.
4. Implementar uma fase por vez, sempre com UI + API + persistência + smoke.
5. Integrar o Play Online somente depois de o modo standalone administrar um
   projeto completo.

O primeiro marco útil não é publicar o SDK: é provar o caminho real
deploy → setup → projeto → pessoa → perfil → login. O SDK entra depois que esse
contrato já funciona sem o Play.
