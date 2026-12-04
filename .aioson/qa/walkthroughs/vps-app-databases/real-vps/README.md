# Prova em VPS real — vps-app-databases (condição da release v0.1.0-rc.4)

Feita em 2026-12-03 e 2026-12-04 (UTC), na VPS de teste do dono "VPS Inter".
Máquina: InterServer, KVM, plano de 2 GB (1967 MB visíveis), 1 vCPU, 38 GB de disco, 1 GB de swap.
Decisão do dono: 2 GB vale como prova da condição da release. O mínimo anunciado continua 900 MB e não tem prova real em 1 GB.

## O que foi provado

| Prova | Resultado | Evidência |
|---|---|---|
| Imagem 24.04 da InterServer medida com as funções `dk_current_*` do instalador | 520 pacotes. O dono aceitou 34 pacotes, o serviço `cronie` e a porta 68/udp como base medida | `interserver-2404-clean-baseline.json` |
| Instalação das imagens publicadas da rc.4 (core `sha256:b89df91a…`) pelo cenário `real-vps` | `succeeded` em 1,9 min, com os seis passos | `real-vps-result.json`, `real-vps-status.json`, `real-vps-install-log-tail.txt` |
| API do Play pelo túnel | 200 com a credencial (versão `0.1.0-rc.4`, 1968 MB), 401 sem ela | `real-vps-api-status.json` |
| Memória da plataforma instalada | 770 MB usados de 1967 | `real-vps-memory.txt` |
| `nmap -Pn -n -p- --max-retries 1 --min-rate 1500`, de fora da VPS | Só 22, 80 e 443 abertas. As outras 65532 não respondem | `real-vps-nmap-full.txt` |
| Ciclo do Teste CRUD sem SSH pelo painel real (Bancada) | PASS: 43/43 passos e 26/26 passos | `teste-crud-1-corrigir-copiar.json`, `teste-crud-2-restaurar.json` (roteiros). Os relatórios `real-vps-teste-crud-*` nunca entraram no git e se perderam no fechamento da feature, que apagou a pasta `browser/`. O resultado passo a passo está no dossier, entrada "Prova em VPS real": `.aioson/context/done/vps-app-databases/dossier/dossier.md` |
| O app serve o estado restaurado | PASS: só `corrigida na VPS real`; a nota gravada depois da cópia sumiu | `teste-crud-app-entre-passeios.txt` |

Sequência do ciclo:
1. O app "Teste CRUD" (notas, PostgreSQL, seed) foi publicado "Do Play" pela API do Play, pelo túnel, em 39 s.
2. Pela Bancada, o dono abriu o banco ("Fechado. Nenhuma porta aberta"), liberou a escrita com reautenticação, corrigiu a nota 1 e voltou a somente leitura.
3. Ainda pela Bancada, fez uma cópia (4.232 bytes) e a baixou: `GET /api/copies/download` respondeu 200.
4. O app gravou a nota "depois-da-copia" pelo próprio `POST /api/notes`.
5. Pela Bancada, o dono restaurou a cópia: quatro passos, cerca de 22 s, e uma cópia de segurança "Antes de restaurar".
6. Pelo próprio handler, o app passou a servir só a nota corrigida.

## Limites desta prova

- **Simulador no lugar do aioson.com:** a instalação usa o simulador da bancada, alcançado pela VPS por um túnel reverso (`AIOSON_COM_URL=http://127.0.0.1:15080`). O login no painel foi o do dono no simulador. A prova pelo Play do dono, com o aioson.com real, depende de uma rc nova que leve as listas medidas.
- **Conferência do app pelo contêiner:** o app não tem endereço público. As leituras e a gravação pelo app foram feitas com `docker exec` no contêiner do app, pela chave do Play, como no smoke da bancada.
- **Instalador remontado:** as listas medidas são a versão de trabalho de `scripts/release/measured-lists.json`. As imagens são as publicadas da rc.4.
- **Ubuntu 26.04 não instala:** a primeira tentativa, nessa versão, parou no passo do Docker. O instalador exige Docker 28 e o repositório do Docker para o 26.04 começa no 29.3.1 (OBS-74b6b4). A medição do 26.04 está em `interserver-clean-baseline.json`.
