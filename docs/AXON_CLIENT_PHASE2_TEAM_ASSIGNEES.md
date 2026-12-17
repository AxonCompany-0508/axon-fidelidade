# Axon Client — Fase 2: equipe e responsáveis

**Branch:** `phase2/team-assignees`  
**Escopo:** atribuição individual, reatribuição e filtros de tarefas por integrante da agência.  
**Publicação:** aguardando validação automatizada e liberação do limite de deploy da Vercel.

## Experiência operacional

- O formulário de nova tarefa lista os integrantes vinculados à agência.
- Uma tarefa pode ficar “A definir” ou ser atribuída a um integrante.
- A equipe pode alterar o responsável diretamente no cartão da tarefa.
- O filtro de responsáveis permite localizar tarefas de uma pessoa ou tarefas sem atribuição.
- O portal do cliente continua sem controles de equipe ou reatribuição.

## Privacidade e integridade

- O navegador não consulta diretamente `auth.users`.
- A RPC `axon_client_list_agency_members` devolve somente ID, nome de exibição e função, e exige vínculo ativo na agência solicitada.
- A chave estrangeira composta entre responsável e agência impede atribuições entre agências diferentes.
- Ao remover um integrante da agência, o responsável é limpo sem alterar a agência da tarefa.
- A migration interrompe a execução se detectar atribuições legadas incompatíveis; não corrige nem apaga dados automaticamente.

## Validação preparada

- O workflow PostgreSQL isolado aplica as migrations de Tarefas e Responsáveis em sequência.
- Testes validam a listagem restrita à agência, o bloqueio de clientes, a rejeição de responsável de outra agência e a limpeza de responsável após remoção de membro.
- Nenhuma alteração desta fase foi aplicada ao Supabase de produção.
