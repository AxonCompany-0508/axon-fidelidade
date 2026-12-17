# Axon Client — execução da Fase 0

**Data de validação:** 17/12/2026  
**Branch:** \`phase0/stabilization-security\`  
**Objetivo:** estabilização de segurança, migrations, dependências, tipos e build antes da criação dos módulos operacionais.

## 1. Resultado

A Fase 0 foi executada em branch isolada. As alterações não foram promovidas para produção.

**Pipeline de validação aprovado**
- GitHub Actions run: \`50065917554\` (run #35).
- Node.js: 22.23.5.
- Instalação de dependências: sucesso.
- Testes automatizados: sucesso.
- TypeScript: sucesso.
- Build Next.js de produção: sucesso.

O run #35 validou o código da aplicação e os testes de compatibilidade assíncrona do Next 15. Atualizações posteriores nesta branch foram somente documentação.

## 2. Dependências e compatibilidade

- Next.js atualizado de \`14.2.15\` para \`15.5.31\`.
- React e React DOM atualizados para \`19.2.9\`.
- TypeScript target definido como \`ES2017\`.
- Node.js 22 no CI, compatível com as dependências resolvidas do Supabase JS.
- \`package-lock.json\` gerado e versionado.
- CI usa \`npm ci\` quando o lockfile está presente.
- Helper \`criarClienteServidor()\` tornou-se assíncrono e aguarda \`cookies()\`.
- Todos os pontos de chamada conhecidos foram atualizados para aguardar o helper.
- Páginas dinâmicas e páginas com \`searchParams\` foram adaptadas ao contrato assíncrono do App Router.
- Opção inválida \`optimizeFonts\` removida de \`next.config.mjs\`.

**Decisão de suporte:** Next.js 15.5.31 está em Maintenance LTS. A política oficial mantém correções de segurança para Next 15 até 31/01/2027; a migração para Next 16 (Active LTS) deve ser uma próxima tarefa isolada, antes dessa data. Fonte: https://nextjs.org/support-policy.

## 3. Migrations e banco

Histórico atual:
- 37 migrations aplicadas no Supabase.
- 37 arquivos locais em \`supabase/migrations/\`.
- 0 migrations aplicadas sem arquivo local.
- 0 arquivos locais sem migration aplicada.

Migrations novas aplicadas durante a Fase 0:
1. \`20261217131634_axon_phase0_harden_rpc_grants_and_search_path\`
2. \`20261217133037_axon_phase0_rls_initplan_and_policy_consolidation\`
3. \`20261217133109_axon_phase0_rls_auth_initplan\`

As duas migrations de RLS foram aplicadas com versões geradas pelo Supabase; os arquivos locais foram reconciliados para os identificadores exatos do histórico. Ver também \`docs/AXON_CLIENT_MIGRATION_RECONCILIATION.md\`.

## 4. Segurança implementada

### Grants e funções
As funções abaixo tiveram EXECUTE removido de \`PUBLIC/anon\` e mantido para \`authenticated/service_role\`:
- \`axon_client_create_agency(text)\`
- \`axon_client_get_my_profile()\`
- \`axon_client_is_owner(uuid)\`
- \`axon_client_review_delivery(uuid,text,text)\`
- \`axon_client_update_my_profile(jsonb)\`

As funções utilitárias \`gerar_token(integer)\` e \`unaccent_simples(text)\` agora têm \`search_path=pg_catalog\`.

### RLS e autorização
- Os helpers \`axon_client_is_member\`, \`axon_client_is_admin\`, \`axon_client_is_owner\`, \`axon_client_is_client\`, \`axon_client_can_access_agency\` e \`axon_client_can_access_client\` usam \`(select auth.uid())\`.
- As policies relevantes de atividades, membros, campanhas, clientes, estado de conversa, entregas e perfis passaram a usar initplan para identidade.
- As policies SELECT de \`axon_client_clients\` foram consolidadas preservando a regra membro da agência OU membro da empresa.
- As policies INSERT de \`axon_client_messages\` foram consolidadas preservando os dois caminhos: cliente não interno e equipe da agência.
- RLS permaneceu habilitado nas tabelas centrais do tenant.

### Findings dos advisors após as migrations
- Performance: 0 warnings após as otimizações RLS.
- Segurança: permanecem findings que exigem tratamento consciente:
  - 3 RPCs públicas \`SECURITY DEFINER\` do produto de fidelidade (\`cadastrar_cliente\`, \`cartao_cliente\`, \`loja_publica\`), mantidas porque os fluxos públicos dependem delas e precisam de revisão funcional própria.
  - 28 funções \`SECURITY DEFINER\` executáveis por \`authenticated\`, incluindo helpers de RLS e funções da aplicação. Não foram revogadas em massa, pois a sessão autenticada faz parte do modelo de autorização.
  - Leaked Password Protection está desabilitado.
  - \`pg_net\` permanece no schema \`public\`; não foi movido sem mapear extensões, agendamentos e dependências.
- Findings de performance em nível INFO, como FKs sem índice de cobertura e índices ainda não usados, não foram modificados em massa devido ao volume atual baixo e ausência de perfil de carga real.

## 5. Testes persistentes

Arquivos:
- \`tests/phase0-security.test.mjs\`
- \`tests/phase0-next-compat.test.mjs\`
- \`supabase/tests/axon_phase0_security.sql\`

Cobertura:
- grants das RPCs administrativas;
- validação de usuário e token de convite de uso único;
- autenticação manual da Edge Function de Ads;
- uso de chave pública no cliente Supabase;
- normalização do mês \`AAAA-MM\` na importação;
- helper de cookies assíncrono e chamadas que aguardam o cliente Supabase;
- \`params\` e \`searchParams\` assíncronos nas páginas dinâmicas;
- preservação dos dois caminhos de autorização nas policies consolidadas;
- assertions SQL de grants, search_path, RLS e tabelas service-role-only.

O pipeline aprovado executou nove testes Node, \`tsc --noEmit\` e \`next build\`.

## 6. Pendências antes de promover a produção

1. Ativar no Supabase Dashboard: **Authentication → Settings → Password Security → Leaked Password Protection**. A opção é externa ao SQL e não há ação de configuração exposta no conector Supabase desta sessão. Documentação: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection.
2. Fazer teste E2E com sessões reais de proprietário, membro de equipe, cliente de uma empresa e cliente com acesso a duas empresas. Validar isolamento e os fluxos de convite, aprovação, mensagens e arquivos.
3. Planejar migração Next 16 (Active LTS) antes de 31/01/2027, em branch isolada, com codemods e build próprio.
4. Revisar, em tarefa separada, as RPCs públicas legadas e as funções \`SECURITY DEFINER\` autenticadas, sem revogações globais.
5. Mapear dependências de \`pg_net\` antes de mover a extensão.
6. Avaliar índices com base em padrões reais de consultas e volume, não apenas no advisor.

## 7. Regras para continuidade

- Usar esta branch e os documentos de auditoria como referência técnica.
- Não fazer merge nem deploy de produção até concluir o teste E2E e habilitar proteção contra senhas vazadas.
- Toda alteração estrutural precisa de migration nova, versionada no mesmo commit.
- Não editar migrations já aplicadas.
- Não alterar permissões RLS em massa nem expor arquivos privados.
- A próxima fase funcional deve começar pelo contrato de dados do módulo Tarefas, que conecta Método, Rotina, Reuniões e Conteúdo.


## 8. Revisão dos RPCs de convite — 17/12/2026

Migration aplicada ao projeto Supabase e versionada nesta branch:

- `20261217150449_axon_phase0_harden_invitation_rpc_search_path`

### Correções aplicadas
- `axon_client_claim_my_invitation()`: `search_path` fixado como vazio; EXECUTE explicitamente permitido a `authenticated` e `service_role`, removido de `PUBLIC/anon`.
- `axon_client_consume_portal_invite(text, uuid)`: `search_path` fixado como vazio; EXECUTE explicitamente restrito a `service_role`, removido de `PUBLIC/anon/authenticated`.
- Os corpos das funções e a lógica de consumo do convite não foram alterados.
- A Edge Function `axon-client-invites` foi revisada: ações autenticadas validam o Bearer token com `auth.getUser`; o fluxo de ativação usa o usuário recém-criado; o consumo é executado pelo cliente administrativo com service role; token é armazenado como hash SHA-256, possui validade e marcação de uso único.
- Nenhum registro de cliente, convite ou usuário foi modificado pela migration.

### Verificação após aplicação
A consulta de permissões retornou:
- `anon`: sem EXECUTE nas duas RPCs.
- `authenticated`: EXECUTE somente em `axon_client_claim_my_invitation()`.
- `service_role`: EXECUTE nas duas RPCs.
- Ambas as funções continuam `SECURITY DEFINER`, agora com `search_path=""`.

Foram adicionados testes persistentes em `tests/phase0-security.test.mjs` e `supabase/tests/axon_phase0_security.sql` para cobrir o search_path e a matriz de permissões.


## 9. Revisão dos grants restantes e delimitação de RPCs — 17/12/2026

Migration aplicada e versionada:
- `20261217151103_axon_phase0_narrow_legacy_rpc_execution`

### Correções aplicadas
- `axon_client_get_my_profile()` e `axon_client_update_my_profile(jsonb)` foram identificadas como RPCs legadas baseadas no vínculo antigo `clients.user_id`, sem uso encontrado nas telas atuais do Axon Client. EXECUTE foi removido de `PUBLIC`, `anon` e `authenticated`, preservando `service_role` para manutenção server-side.
- `loja_publica(text)`, `cartao_cliente(text)` e `cadastrar_cliente(...)` continuam disponíveis a sessões anônimas para as páginas públicas do programa de fidelidade, mas perderam o acesso herdado por `PUBLIC` e não são mais executáveis por usuários autenticados.
- O formulário público de cadastro `src/app/c/[slug]/FormCadastro.tsx` passou a usar `criarClientePublico()`, cliente Supabase sem persistência de sessão, alinhado às demais páginas públicas.
- Nenhuma função de membership usada por RLS teve seus grants removidos. Os helpers `axon_client_is_admin`, `axon_client_is_client`, `axon_client_is_member`, `axon_client_is_owner`, `axon_client_can_access_agency` e `axon_client_can_access_client` continuam autorizados a `authenticated`, porque são chamados diretamente por policies de isolamento multiempresa. Eles validam o usuário corrente via `auth.uid()` (diretamente ou por helper encadeado) e retornam decisões de acesso.
- As RPCs de ações do cliente (`axon_client_claim_my_invitation`, `axon_client_get_performance_sync_status`, `axon_client_review_delivery`) e onboarding (`axon_client_create_agency`) permanecem acessíveis a `authenticated` com validações internas de identidade/associação.
- As funções internas de Ads/Vault/OAuth/cron e as triggers administrativas permanecem exclusivas de `service_role`, com `search_path` vazio.

### Verificação no banco
- RPCs antigas de perfil: `anon=false`, `authenticated=false`, `service_role=true`.
- RPCs públicas do Fidelidade: `anon=true`, `authenticated=false`, `service_role=true`.
- Os testes SQL de regressão passaram após a migration.
- Nenhum dado de cliente, convite, perfil ou conta foi alterado.

### Risco residual que exige decisão de produto
`cadastrar_cliente` continua sendo uma operação pública de autoatendimento: quando o telefone já existe, o comportamento atual devolve o token do cartão e atualiza alguns dados cadastrais com base no número informado. Isso permite recuperar o cartão sem uma verificação independente de posse do telefone. O comportamento foi preservado para não quebrar o fluxo “já tem cartão? cadastre o mesmo número”, mas deve ser tratado como risco residual. A correção real exige verificação de posse por OTP/WhatsApp ou outro mecanismo antes de devolver o cartão; restringir grants a `anon` não resolve esse risco por si só.

### Classificação dos SECURITY DEFINER revisados
1. **Helpers de RLS:** mantidos por necessidade operacional; usados diretamente por policies multiempresa e retornam somente decisões de autorização.
2. **Ações autenticadas de portal:** mantidas com validação de `auth.uid()`, associação por empresa/cliente, limites de entrada e/ou estado esperado.
3. **Rotas públicas do Fidelidade:** anon-only e sem acesso autenticado; mantidas porque são necessárias às páginas públicas.
4. **Funções internas:** service-role-only, sem endpoint público para execução direta.
5. **RPCs de perfil obsoletas:** restritas a service role até eventual remoção após confirmar que não há consumidor externo.

### Proteção contra senhas vazadas
O advisor ainda registra `Leaked Password Protection Disabled`. A configuração é do Supabase Auth e não é alterável pelo conector de banco/migrations usado nesta execução. A documentação oficial indica que o recurso depende do plano Pro ou superior e deve ser ativado no Auth settings / provider Email. Continua pendente confirmar o plano do projeto e habilitar `Prevent use of leaked passwords` no painel.


## 10. Integridade de tenant no programa de fidelidade — 17/12/2026

Migration aplicada e versionada:
- `20261217151422_axon_phase0_enforce_loyalty_campaign_tenant_match`

As duas sobrecargas de `public.registrar_envio` agora verificam que, quando `p_campanha` é informado, a campanha pertence à mesma loja do cliente antes de inserir em `public.envios`. O envio sem campanha continua permitido, e o default `p_tipo = 'campanha'` foi preservado.

A verificação estrutural encontrou:
- 0 registros existentes em `envios` na consulta de referência.
- 0 associações cruzadas de loja/campanha.
- 0 associações cruzadas de loja/cliente.
- Ambas as sobrecargas com `search_path=""`, `anon=false`, `authenticated=true`, `service_role=true`.

Os testes SQL e Node agora cobrem esse isolamento e a preservação do default. Nenhum dado legado foi reescrito.
