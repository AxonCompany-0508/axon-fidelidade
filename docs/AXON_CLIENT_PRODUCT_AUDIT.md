# Axon Client — auditoria técnica e de produto

**Data da auditoria:** 17/12/2026  
**Repositório:** `AxonCompany-0508/axon-fidelidade`  
**Branch auditada:** `feat/client-multi-company-access`  
**Commit auditado:** `a83610680a44e1846044c5ed01d954f54853fe13`  
**Banco:** Supabase `yeziacunsnvelzewualv`  
**Objetivo:** servir como referência persistente para as próximas otimizações do Axon Client. Este documento deve ser atualizado quando a arquitetura ou o escopo mudarem.

---

## 1. Conclusão executiva

O Axon Client já possui uma base funcional relevante para uma plataforma de agência: cadastro de empresas, campanhas, dados de performance, conexões Meta Ads e Google Ads, entregas com aprovação, mensagens, notificações, convites e acesso multiempresa. Também existe uma Central Comercial interna de prospecção.

Entretanto, **o produto ainda não é um sistema operacional completo da agência**. A navegação atual concentra-se em cadastro, campanhas, performance, integrações, entregas, mensagens e prospecção. Não há módulos próprios para Método, Rotina, Conteúdo editorial, Reuniões, Axon Reports persistentes, Tarefas dos clientes, biblioteca geral de Arquivos ou Financeiro.

A decisão arquitetural recomendada é evoluir a plataforma sem reconstruir os módulos que já funcionam. Os novos recursos devem compartilhar a identidade multiempresa existente, usar permissões por agência e empresa, registrar atividades e alimentar as duas experiências: Administração e Cliente.

**Diretriz central:** nenhuma nova aba deve ser criada como uma tela isolada. Cada módulo deve ter operações reais, persistência, permissões, notificações quando relevantes e integração com os demais módulos.

## 2. Arquitetura atual confirmada

### 2.1 Aplicação

- Next.js 14.2.15, React 18 e TypeScript.
- Supabase Auth, Postgres, RLS, Storage, Edge Functions e Vault.
- Deploy de produção no Vercel, endereço principal `axon-clientes.vercel.app`.
- Entrada autenticada em `src/app/axon-client/page.tsx`: identifica membro da agência e encaminha para Administração; contas de cliente seguem para `/axon-client/portal`.
- Portal do cliente em `src/app/axon-client/portal/page.tsx`: carrega as empresas associadas ao usuário e permite selecionar uma empresa entre as associações autorizadas.
- A interface está concentrada principalmente em dois componentes grandes: `AgencyDashboard.tsx` (aprox. 1.310 linhas) e `ClientPortalDashboard.tsx` (aprox. 934 linhas). Os componentes de performance, integrações, notificações e prospecção já estão parcialmente separados.

### 2.2 Navegação encontrada no código

**Administração — 8 áreas na navegação atual:**
1. Visão geral
2. Clientes
3. Campanhas
4. Performance
5. Integrações
6. Entregas
7. Mensagens
8. Central Comercial (restrita ao proprietário)

As integrações são apresentadas a proprietário/administrador; a Central Comercial é restrita ao proprietário.

**Portal do Cliente — 5 áreas na navegação atual:**
1. Visão geral
2. Campanhas
3. Performance
4. Entregas
5. Mensagens

O cliente já consegue acompanhar indicadores, consultar campanhas, revisar entregas, conversar com a agência e consultar metas cadastradas. Há alternância entre empresas às quais o usuário possui acesso.

### 2.3 Componentes relevantes existentes

- `AgencyDashboard.tsx`: visão geral administrativa, cadastro/arquivamento de clientes, campanhas, entregas e conversas.
- `ClientPortalDashboard.tsx`: portal individual, performance, campanhas, aprovação de entregas, mensagens e metas.
- `AgencyPerformanceManager.tsx`: painel administrativo de indicadores, registros manuais, metas e filtros por empresa.
- `CampaignPerformanceDetail.tsx`: detalhamento de campanha, seleção de período/origem e KPIs específicos por objetivo.
- `CampaignResultsOverview.tsx`: resumo agregado de resultados por origem e objetivo.
- `AgencyAdsIntegrations.tsx`: configuração e vínculo das contas de anúncios.
- `NotificationCenter.tsx` e `src/lib/axon-client-notifications.ts`: notificações.
- `OwnerProspectingCRM.tsx`, `OwnerLeadResearch.tsx`, `OwnerProspectImport.tsx`: prospecção e importação internas, não destinadas ao portal dos clientes.

Documentos técnicos já existentes:
- `docs/axon-campaign-intelligence.md`
- `docs/axon-prospecting-agent.md`

## 3. Estado real dos módulos solicitados

| Módulo desejado | Estado atual | Administração | Cliente |
|---|---|---|---|
| Visão geral | Parcial/implementado | Painel da operação e atalhos existentes | Resumo de campanhas, resultados, entregas e contato |
| Método | Ausente | Não há cadastro estruturado de estratégia ou pilares T3D | Não há plano estratégico para consulta |
| Rotina | Ausente | Não há rotina recorrente, calendário operacional ou checklist por cliente | Não há acompanhamento de execução |
| Conteúdo | Parcial | Entregas e aprovação de arquivos existem; não há calendário editorial | Cliente revisa entregas; não acompanha calendário de conteúdo |
| Reuniões | Ausente | Não há agenda, pauta ou ata estruturada | Não há confirmação, link, pauta ou resumo |
| Axon Reports | Parcial | Performance permite exportar CSV/imprimir PDF; não há arquivo persistente de relatórios publicados | Não existe histórico próprio de relatórios |
| Resultados | Implementado, em evolução | Meta/Google, registros manuais, indicadores por objetivo e detalhamento | Indicadores, comparação e campanhas |
| Tarefas do cliente | Ausente | Existe tarefa somente no CRM interno de prospecção, ligada a leads | Não há lista de solicitações ou tarefas do cliente |
| Arquivos | Parcial | Upload de logos, anexos de entrega e arquivo de importação de prospecção | Acesso a arquivos anexados às entregas, sem biblioteca geral |
| Acessos | Parcial | Cadastro e convite individual; papéis de agência existem | Multiempresa já funciona; não há tela de gestão de usuários da empresa |
| Financeiro | Ausente | Não há contratos, cobranças ou recebimentos no Axon Client | Não há consulta de mensalidades ou pagamentos |

### 3.1 Distinções importantes

- **Entregas não é um módulo completo de Conteúdo.** Hoje é essencialmente um fluxo de envio e aprovação de materiais. Falta calendário, pauta editorial, canal/formato, legenda, responsável, data prevista, publicação e histórico de versões.
- **Exportar um relatório não é o mesmo que ter Axon Reports.** O portal precisa armazenar relatórios publicados, período, versão, texto de análise, indicadores congelados no fechamento e arquivo para download.
- **Tarefas de prospecção não são tarefas de clientes.** `axon_internal_prospect_tasks` pertence à Central Comercial e não deve ser reaproveitada como quadro de execução da agência.
- **Atividades não são tarefas.** `axon_client_activities` pode servir como linha do tempo/auditoria; não deve substituir tarefas com responsável, prazo, status e conclusão.
- **Arquivos de entregas não são uma biblioteca.** Há armazenamento de anexos, mas falta catálogo, categorias, versões, relacionamento com reuniões/conteúdos/relatórios e permissões por arquivo.
- **Acessos multiempresa já existe no modelo**, mas a experiência administrativa de convidar e gerenciar várias pessoas por empresa ainda é incompleta.

## 4. Estado real do banco de dados

### 4.1 Estruturas existentes

O banco possui 37 tabelas entre os schemas consultados. Entre as tabelas específicas do Axon Client:

**Núcleo agência/cliente**
- `axon_client_agencies`
- `axon_client_agency_members`
- `axon_client_clients`
- `axon_client_client_memberships`
- `axon_client_portal_invites`
- `axon_client_profile_history`

**Operação atual**
- `axon_client_campaigns`
- `axon_client_activities`
- `axon_client_deliveries`
- `axon_client_messages`
- `axon_client_conversation_state`
- `axon_client_goals`
- `axon_client_notifications`
- `axon_client_notification_preferences`
- `axon_client_push_subscriptions`

**Anúncios e performance**
- `axon_client_performance_snapshots`
- `axon_client_ad_accounts`
- `axon_client_ad_campaign_links`
- `axon_client_ad_daily_metrics`
- `axon_client_ad_sync_runs`
- Tabelas privadas `private.axon_client_ad_connections` e `private.axon_client_ad_oauth_states`

**Prospecção interna**
- `axon_internal_prospect_leads`
- `axon_internal_prospect_activities`
- `axon_internal_prospect_tasks`
- `axon_internal_prospect_searches`
- `axon_internal_prospect_company_contacts`
- `axon_internal_prospect_import_batches`

### 4.2 Volume real consultado em 17/12/2026

| Estrutura | Registros |
|---|---:|
| Agências | 1 |
| Clientes cadastrados | 9 |
| Campanhas cadastradas | 18 |
| Entregas | 2 |
| Mensagens | 6 |
| Snapshots de performance | 147 |
| Metas | 0 |
| Contas de anúncios vinculadas | 3 |
| Métricas diárias de anúncios | 146 |
| Execuções de sincronização | 93 |
| Leads de prospecção | 38 |
| Lotes de importação de prospecção | 3 |

Existe atualmente 1 membro na agência, com papel `owner`, e 4 vínculos em `axon_client_client_memberships`, todos com nível `client`. Isso significa que o modelo multiempresa está presente, mas ainda não há uma equipe administrativa diversificada nem uso dos níveis adicionais de acesso.

O volume atual é pequeno. Decisões de desempenho devem considerar as consultas e o crescimento esperado, sem remover índices somente porque ainda não foram usados.

### 4.3 Metas

A tabela `axon_client_goals` existe, tem RLS e aceita metas para leads, conversões, investimento, cliques, impressões, receita, seguidores, visitas ao perfil, engajamentos, conversas, compras, visualizações de vídeo, visualizações de página e alcance.

O módulo está sem registros neste momento. Portanto, existe fundação de banco, mas a funcionalidade de metas ainda precisa ser operacionalizada e integrada aos novos módulos.

## 5. Integrações existentes

### 5.1 Meta Ads e Google Ads

Edge Function `axon-client-ads` está ativa na versão 16.

O código implementa:
- OAuth e armazenamento de credenciais/tokens no Supabase Vault.
- Conexão central da agência e descoberta de contas.
- Vínculo de uma conta de anúncios a uma empresa.
- Vínculo de campanhas externas a campanhas internas.
- Sincronização manual e agendada de dados diários.
- Registro de execuções, erros e última sincronização.
- Classificação de métricas de acordo com o objetivo da campanha.
- Ações de pausar/ativar/excluir campanhas Meta quando há permissão `ads_management`.

**Limitação confirmada no código:** o gerenciamento direto de status de campanhas Google Ads ainda não está disponível. A rotina de sincronização existe, mas a ação `manage_campaign` bloqueia alterações em campanhas vinculadas ao Google.

A Edge Function está configurada com `verify_jwt=false`, porém o código valida manualmente o Bearer token com `auth.getUser` nas ações de usuário. A ação `scheduled_sync` valida um segredo próprio guardado no Vault, e o callback OAuth usa estado de uso único. Isso é uma escolha de autenticação customizada que deve ser preservada e testada; não remover a validação manual.

### 5.2 Convites

Edge Function `axon-client-invites` está ativa na versão 2. O convite:
- É individual e expira em 48 horas.
- Usa token aleatório e armazena hash.
- Pode ser utilizado uma única vez.
- Confere o e-mail do convite com o e-mail autenticado.
- Faz a associação de usuário ao cadastro da empresa.

**Limitação de produto identificada:** a emissão do convite usa o e-mail principal já salvo no cadastro de cliente. Não existe ainda um fluxo administrativo completo para convidar múltiplos colaboradores com e-mails e papéis diferentes dentro da mesma empresa. O módulo Acessos deve evoluir isso sem perder o fluxo seguro atual.

### 5.3 Notificações e PWA

Edge Function `axon-client-push` está ativa na versão 5. A estrutura atual suporta notificações de mensagens, entregas e publicação de relatórios. A preferência `reports_enabled` e o tipo `report_published` já existem, embora o módulo de relatórios persistentes ainda não exista.

As notificações usam validação de usuário e assinatura de dispositivo; as inscrições são administradas por Edge Function com service role.

## 6. Segurança e isolamento de dados

### 6.1 Pontos positivos confirmados

- RLS está habilitado nas tabelas Axon expostas no schema public.
- O acesso é delimitado por `agency_id` e `client_id`, com helpers de membro, administrador e cliente.
- Diversas relações usam chaves estrangeiras compostas envolvendo empresa e agência, reduzindo o risco de relacionar registros de empresas diferentes.
- Credenciais de anúncios são mantidas em schema privado/Vault, não em tabelas públicas.
- `axon_client_portal_invites` e `axon_client_push_subscriptions` têm RLS sem policies e não concedem SELECT aos papéis anon/authenticated. O acesso é feito por Edge Functions com service role; a ausência de policies é intencional no desenho atual.
- O bucket de entregas é privado e o acesso do cliente é concedido por políticas de Storage e URLs assinadas.
- O bucket de importações de prospecção é privado e restrito ao proprietário.
- O bucket de logos é público, adequado apenas para imagens de marca não confidenciais.

### 6.2 Pontos para endurecimento

Os advisors do Supabase foram consultados em 17/12/2026.

**Avisos de segurança**
- O advisor identificou funções SECURITY DEFINER do Axon executáveis por `anon`: `axon_client_create_agency`, `axon_client_get_my_profile`, `axon_client_is_owner`, `axon_client_review_delivery` e `axon_client_update_my_profile`.
- Os corpos dessas funções contêm verificações de identidade ou retornam apenas o resultado associado a `auth.uid()`; portanto, o aviso não demonstra por si só uma exploração confirmada. Mesmo assim, a concessão a `anon` é desnecessária para funções internas e deve ser removida, mantendo EXECUTE apenas para os papéis necessários.
- Há outras funções SECURITY DEFINER acessíveis a usuários autenticados. É necessário revisar finalidade, validação de identidade, escopo de agência e grants antes de adicionar novos RPCs privilegiados.
- O projeto está com a proteção de senhas comprometidas do Supabase Auth desabilitada. Recomenda-se habilitá-la antes de ampliar a base de clientes.
- O advisor encontrou funções legadas `gerar_token` e `unaccent_simples` com search_path mutável. Devem receber search_path fixo e qualificação de objetos.
- `pg_net` está instalado no schema public. Não mover sem verificar dependências de agendamentos/integrações.

**Duas observações específicas**
- `axon_client_get_my_profile` é uma função antiga que procura perfil pela coluna `user_id` e retorna no máximo um cadastro. A arquitetura multiempresa atual usa `axon_client_client_memberships`; qualquer uso dessa RPC deve ser revisto.
- `axon_client_update_my_profile` também presume que o usuário tem exatamente um cadastro de cliente vinculado diretamente por `user_id`. Isso conflita conceitualmente com múltiplos vínculos de cliente. Antes de oferecer edição de perfil, a operação deve receber/validar o `client_id` dentro das associações autorizadas, ou a RPC antiga deve ser descontinuada se não estiver em uso.

### 6.3 Avisos de desempenho

O advisor de performance reportou:
- 52 chaves estrangeiras sem índice de cobertura.
- 12 policies com chamadas de auth que podem ser avaliadas repetidamente por linha; aplicar o padrão `(select auth.uid())` e equivalentes onde adequado.
- 28 índices não usados no período observado.
- 2 pares de policies permissivas sobre a mesma ação/tabela: SELECT em `axon_client_clients` e INSERT em `axon_client_messages`.

Esses avisos devem virar uma revisão de desempenho, não uma alteração em massa. Em especial, não remover índices não usados enquanto a base é pequena; primeiro confirmar o padrão de consulta e o impacto de escrita. As policies duplicadas parecem separar acesso de equipe e de cliente, então qualquer consolidação deve preservar exatamente as mesmas regras.

O advisor de health não retornou findings.

### 6.4 Storage atual

Buckets existentes:
- `axon-client-deliveries`: privado, até 15 MB, PNG/JPEG/WEBP/PDF.
- `axon-client-logos`: público, até 5 MB, PNG/JPEG/WEBP.
- `axon-prospect-imports`: privado, até 5 MB, CSV/TXT/JSON/XLS legado.

Não existe um bucket dedicado para a biblioteca geral de arquivos do cliente.

## 7. Arquitetura de produto desejada

A referência funcional solicitada pelo usuário contém 11 áreas. A Administração deve operar cada área; o Cliente deve receber uma experiência derivada, com permissões próprias.

### 7.1 Administração

Navegação principal recomendada:
1. Visão geral
2. Clientes
3. Método
4. Rotina
5. Conteúdo
6. Reuniões
7. Axon Reports
8. Resultados
9. Tarefas
10. Arquivos
11. Acessos
12. Financeiro

Áreas operacionais complementares:
- Campanhas (pode ficar integrada a Resultados ou ser atalho administrativo).
- Integrações.
- Mensagens.
- Central Comercial (uso interno da agência, com acesso restrito).
- Configurações.

### 7.2 Portal do Cliente

Navegação principal recomendada:
1. Visão geral
2. Método
3. Rotina
4. Conteúdo
5. Reuniões
6. Axon Reports
7. Resultados
8. Tarefas do cliente
9. Arquivos
10. Acessos
11. Financeiro
12. Mensagens

Campanhas devem continuar disponíveis como detalhamento dentro de Resultados ou como subárea, evitando duplicar a experiência de análise.

### 7.3 Matriz de permissões

| Módulo | Administração | Cliente |
|---|---|---|
| Visão geral | Visão de toda a agência, filtros por empresa | Apenas empresas vinculadas |
| Método | Criar, editar, aprovar e manter notas internas | Consultar estratégia publicada |
| Rotina | Criar rotinas, atribuir execução e ver atrasos | Acompanhar o que for compartilhado |
| Conteúdo | Criar calendário, peças, responsáveis e estados | Comentar, aprovar ou pedir ajustes |
| Reuniões | Criar agenda, pauta, ata e ações | Confirmar presença, consultar link e resumo |
| Axon Reports | Gerar, revisar, publicar e arquivar | Consultar e baixar relatórios publicados |
| Resultados | Analisar dados, configurar metas e fontes | Consultar somente dados da própria empresa |
| Tarefas | Criar, atribuir, priorizar e controlar | Concluir tarefas solicitadas, enviar dados e comentar |
| Arquivos | Organizar biblioteca e permissões | Acessar arquivos compartilhados |
| Acessos | Convidar, suspender e definir papéis | Consultar acessos próprios e solicitar inclusão |
| Financeiro | Contratos, cobranças, vencimentos e conciliação | Consultar cobranças e comprovantes próprios |
| Mensagens | Conversar com empresas e equipe | Conversar com a equipe responsável |

Notas internas, comentários restritos, dados de outras empresas, credenciais e detalhes de operação não podem aparecer no portal do cliente.

## 8. Modelo de dados recomendado para os novos módulos

Os nomes abaixo são propostas de domínio, não tabelas já criadas. Devem ser refinados antes de gerar migrations.

### 8.1 Método
- Plano estratégico por cliente e período.
- Pilares/frentes do plano, incluindo T3D: tráfego pago, tráfego orgânico e conversão.
- Objetivos, diagnóstico, prioridades, ações, responsáveis e estado.
- Versões/publicação: o cliente vê somente o plano liberado.

### 8.2 Rotina
- Modelos de rotina por tipo de serviço/cliente.
- Frequência, responsável, janela prevista e critérios de conclusão.
- Ocorrências de rotina geram tarefas vinculadas; não duplicar o motor de tarefas.
- Histórico de execução e atrasos.

### 8.3 Tarefas
- Tabela própria para tarefas operacionais e solicitações do cliente.
- Campos essenciais: agency_id, client_id, título, descrição, status, prioridade, responsável, criador, due_at, completed_at, visibility, source_module e vínculos relacionais.
- Separar tarefas internas de tarefas visíveis ao cliente.
- Tarefas podem nascer de rotina, reunião, conteúdo ou solicitação do cliente.

### 8.4 Conteúdo
- Calendário editorial por cliente.
- Item de conteúdo: canal, formato, tema, legenda/copy, data prevista, responsável, campanha opcional e status.
- Versões/arquivos associados.
- Ciclo de aprovação e histórico de comentários.
- A publicação real deve ser registrada separadamente da aprovação.

### 8.5 Reuniões
- Agendamento, participantes, data/hora/fuso, link, status e pauta.
- Ata interna e resumo compartilhável separados.
- Ações/decisões devem gerar tarefas vinculadas à reunião.

### 8.6 Axon Reports
- Registro do relatório, cliente, período, tipo, status, autor e data de publicação.
- Guardar snapshot de métricas e texto de análise no fechamento, para manter o relatório histórico estável mesmo quando o provedor atualizar dados retroativamente.
- Arquivo final (PDF) no Storage privado.
- Histórico/versionamento e evento de notificação `report_published`.

### 8.7 Arquivos
- Biblioteca privada e catalogada, não apenas uploads de entregas.
- Metadados: nome, tipo, tamanho, categoria, tags, storage_path, visibilidade, uploader, cliente e vínculo opcional com conteúdo/reunião/relatório/tarefa.
- Novo bucket privado dedicado.
- URLs assinadas e verificação de tenant em toda leitura/download.

### 8.8 Acessos
- Reaproveitar `axon_client_agency_members`, `axon_client_client_memberships` e convites atuais.
- Evoluir emissão e gerenciamento de convites para múltiplas pessoas por empresa, com e-mail, papel e estado do convite.
- Definir permissões por papel de agência e de cliente.
- Registrar convites, revogações e mudanças de papel.
- Não confiar em `user_metadata` para autorização; usar associação persistida e validada no banco.

### 8.9 Financeiro
- Contratos/serviços e vigência.
- Cobranças/faturas com valor, vencimento, estado, data paga e referência externa.
- Pagamentos/baixas e comprovantes.
- A integração Asaas pode ser uma etapa própria; não armazenar dados de cartão ou credenciais de pagamento no banco público.
- O cliente vê apenas seus próprios documentos e cobranças.

## 9. Dependências entre módulos

O desenho deve refletir o fluxo real da operação:

1. **Método** define objetivos, frentes e plano.
2. **Rotina** transforma o plano em ciclos de execução.
3. **Tarefas** são a unidade de trabalho executável e recebem ações de rotina, reuniões e solicitações.
4. **Conteúdo** usa arquivos, calendário e aprovações.
5. **Reuniões** registram decisões e geram tarefas.
6. **Resultados** recebe dados de anúncios e registros manuais, mantendo a classificação por objetivo.
7. **Axon Reports** transforma resultados e análises em documento publicado e histórico.
8. **Arquivos** atende a todos os módulos com acesso controlado.
9. **Acessos** governa o que cada pessoa pode ver/fazer.
10. **Financeiro** centraliza a relação contratual e de cobrança.
11. **Visão geral** resume pendências, prazos, publicações, reuniões e resultados desses módulos.

A linha do tempo `axon_client_activities` pode registrar eventos relevantes de todos os módulos. Não deve substituir os registros transacionais nem o histórico de auditoria.

## 10. Ordem de implementação recomendada

### Fase 0 — Estabilização e segurança
- Revisar grants de SECURITY DEFINER e remover EXECUTE de anon quando não necessário.
- Rever RPCs antigas de perfil e compatibilidade com multiempresa.
- Habilitar proteção de senha comprometida no Auth.
- Corrigir policies com auth initplan e avaliar policies permissivas duplicadas.
- Priorizar índices das consultas quentes e das novas chaves estrangeiras.
- Criar testes automatizados de isolamento de empresas e permissões antes de acrescentar muitos módulos.

### Fase 1 — Fundação operacional
- Definir e implementar o domínio de tarefas.
- Implementar Método e seus pilares.
- Implementar Rotina como geradora/organizadora de tarefas.
- Implementar Reuniões com atas e ações.
- Entregar a mesma informação nas duas experiências, com níveis diferentes de edição/visibilidade.

### Fase 2 — Conteúdo e arquivos
- Criar calendário editorial e estados de produção.
- Reutilizar o fluxo de aprovação existente quando fizer sentido, evitando manter dois motores de aprovação incompatíveis.
- Criar biblioteca de arquivos privada e catalogada.
- Relacionar tarefas, conteúdo, entregas e arquivos.

### Fase 3 — Reports e relacionamento
- Criar Axon Reports persistentes.
- Congelar snapshots de indicadores e publicar PDF.
- Integrar notificações de relatório já previstas.
- Integrar reuniões, tarefas, conteúdo e arquivos no histórico da empresa.

### Fase 4 — Acessos e Financeiro
- Interface completa de gestão de usuários por empresa.
- Convites multiusuário, papéis, suspensão e revogação.
- Financeiro com contratos, cobranças e recebimentos.
- Avaliar integração Asaas após modelagem e regras de conciliação.

### Fase 5 — Visão geral integrada e acabamento
- Dashboard da agência e dashboard do cliente baseados nos mesmos eventos e entidades.
- Alertas de atraso, aprovações pendentes, reuniões próximas, relatórios novos e pagamentos.
- Revisão responsiva, acessibilidade, estados vazios e performance.
- Testes de ponta a ponta com conta de agência e contas de clientes de empresas diferentes.

## 11. Regras de engenharia para as próximas alterações

1. Antes de codificar, reler este documento e inspecionar a versão atual dos arquivos envolvidos.
2. Preservar funcionalidades existentes; não substituir um fluxo funcional sem migração e plano de compatibilidade.
3. Toda tabela operacional nova deve ter `agency_id` e `client_id` quando aplicável, chaves estrangeiras coerentes, RLS, policies e índices.
4. Toda leitura e escrita deve validar tenant no servidor/banco; não confiar apenas em filtros de interface.
5. Separar conteúdo interno da agência e conteúdo publicado ao cliente.
6. Usar migrations versionadas no repositório; evitar alterações diretas no banco sem migration reproduzível.
7. Edge Functions com service role devem validar usuário, papel, agência, payload e origem da ação.
8. Não colocar tokens, service role ou segredos em código cliente, logs, arquivos ou variáveis `NEXT_PUBLIC`.
9. Não somar Meta, Google e registro manual indiscriminadamente; respeitar as regras documentadas em `axon-campaign-intelligence.md`.
10. Não tratar ausência de dado atribuído como prova de ausência de resultado.
11. Criar testes de permissões, tenant e fluxos críticos para cada módulo novo.
12. Não publicar alterações visuais ou funcionais sem build, validação de tipos e teste do fluxo afetado.

## 12. Consistência entre migrations do banco e Git — reconciliada

No retrato inicial desta auditoria havia 31 migrations aplicadas e 23 arquivos locais. A Fase 0 recuperou o SQL exato diretamente de \`supabase_migrations.schema_migrations.statements\`, removeu sete arquivos órfãos/duplicados e reconstruiu a sequência original.

**Estado atual verificado em 17/12/2026:**
- 34 migrations aplicadas no Supabase.
- 34 arquivos em \`supabase/migrations/\`.
- Nenhuma versão aplicada sem arquivo.
- Nenhum arquivo local sem versão aplicada.

Três migrations foram acrescentadas durante a Fase 0, com os identificadores gerados pelo próprio Supabase:
- \`20261217131634_axon_phase0_harden_rpc_grants_and_search_path\`
- \`20261217133037_axon_phase0_rls_initplan_and_policy_consolidation\`
- \`20261217133109_axon_phase0_rls_auth_initplan\`

O processo e a regra de manutenção estão registrados em \`docs/AXON_CLIENT_MIGRATION_RECONCILIATION.md\`. A reconciliação não reaplicou nenhuma migration histórica; somente as três migrations novas foram executadas.

## 13. Qualidade de testes, entrega e estabilização — estado pós-Fase 0

O retrato inicial não tinha suíte de testes rastreável, lockfile nem workflow de CI. A Fase 0 corrigiu essa base:

- \`package-lock.json\` agora está versionado.
- CI do GitHub em \`.github/workflows/ci.yml\` executa instalação com \`npm ci\`, testes, TypeScript e build.
- O runner usa Node.js 22.
- Existem testes automatizados para grants de RPC, autenticação dos convites, autenticação das integrações de anúncios, exposição de chaves públicas, normalização de datas, chamadas assíncronas do cliente Supabase e regras de RLS.
- \`npm test\` e \`npm run typecheck\` passaram no pipeline.
- O build de produção passou no pipeline após as correções de compatibilidade do App Router.
- O helper do Supabase no servidor agora aguarda \`cookies()\`; páginas e rotas que o usam também aguardam a criação do cliente.
- Páginas dinâmicas agora aguardam \`params\` e \`searchParams\` no formato suportado pelo Next 15.
- A opção obsoleta \`optimizeFonts\` foi removida de \`next.config.mjs\`.

**Runtime atualizado:** Next.js \`15.5.31\`, React/React DOM \`19.2.9\`, TypeScript com target \`ES2017\`. Next.js 15 está em Maintenance LTS com correções de segurança publicadas até 31/01/2027; a migração para Next.js 16 (Active LTS) deve ser planejada e validada como etapa seguinte, sem misturar essa mudança principal com os módulos operacionais. Consulte a [política oficial de suporte do Next.js](https://nextjs.org/support-policy).

### Segurança e desempenho após as correções

- As cinco RPCs administrativas revisadas não são mais executáveis por \`anon\`; o papel \`authenticated\` manteve as permissões necessárias.
- \`gerar_token\` e \`unaccent_simples\` agora usam \`search_path\` fixo.
- Os helpers de identidade do Axon usam \`(select auth.uid())\` e as policies relevantes foram otimizadas para avaliação por instrução.
- As policies duplicadas de leitura de clientes e inserção de mensagens foram consolidadas preservando a união das condições de acesso da equipe e do cliente.
- Após a última migration, o advisor de desempenho retornou **zero warnings**.
- Os advisors ainda apontam 3 funções públicas \`SECURITY DEFINER\` do produto de fidelidade (\`cadastrar_cliente\`, \`cartao_cliente\`, \`loja_publica\`). Elas são usadas por fluxos públicos e não foram removidas sem revisão funcional.
- O advisor aponta ainda funções \`SECURITY DEFINER\` acessíveis a usuários autenticados, usadas pelos fluxos autorizados e pelas policies RLS. Não foram revogadas em massa.
- A extensão \`pg_net\` continua no schema \`public\`; sua movimentação foi adiada até mapear referências e agendamentos que poderiam depender dela.

### Pendências externas e verificações ainda necessárias

1. **Proteção contra senhas vazadas:** o advisor do Supabase continua indicando essa opção desabilitada. Ela precisa ser ativada no painel do Supabase em Authentication → Settings → Password Security → Leaked Password Protection. [Documentação oficial](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
2. **Teste E2E autenticado:** ainda não foi executado um fluxo completo com sessões reais de proprietário, equipe e clientes de duas empresas diferentes. A suíte atual é de regressão estática e de banco; não substitui esse teste.
3. **Next.js 16:** agendar a migração para a linha Active LTS depois da estabilização atual e antes do fim do suporte ao Next 15.
4. **Performance de índices:** os avisos de índice não usado e chaves estrangeiras sem índice de cobertura foram preservados para avaliação com dados de tráfego; não remover/criar dezenas de índices em massa sem medir consultas reais.

**Status de publicação:** as alterações da Fase 0 estão isoladas na branch \`phase0/stabilization-security\`. Não foram promovidas para produção durante esta execução.

## 14. Limites desta auditoria

- Foi feita leitura do código versionado no commit indicado, leitura do schema e policies do Supabase, consulta aos advisors e inspeção das Edge Functions ativas.
- Não foram alterados dados de clientes, tabelas, policies, credenciais ou configurações de produção durante a auditoria.
- Não foi executado um teste E2E autenticado com sessões de proprietário, equipe e cliente.
- Não foram feitas chamadas reais de escrita nas APIs Meta Ads/Google Ads nem transações de cobrança.
- Os avisos dos advisors são findings automatizados; cada um precisa ser confirmado no contexto antes de aplicar correção.
- A auditoria registra a situação observada em 17/12/2026. Mudanças posteriores devem atualizar este documento.

---

## Próximo passo recomendado

Começar a **Fase 0 — Estabilização e segurança**, em uma alteração isolada e testável. Em paralelo, fechar o contrato de dados do módulo Tarefas, que será a unidade operacional compartilhada por Método, Rotina, Reuniões e Conteúdo. Não começar pela criação de todas as abas: primeiro garantir identidade, tenant, permissões, persistência e eventos comuns.
