# Axon Client — Fase 1: núcleo operacional de tarefas

**Branch:** `phase1/operational-core`  
**Escopo:** primeira entrega funcional do sistema operacional da agência.  
**Status:** a tabela operacional da Fase 1 já foi criada no Supabase de produção; a interface permanece aguardando publicação. A evolução de responsáveis está sendo preparada separadamente e ainda não foi aplicada ao banco de produção.

## Por que Tarefas primeiro

Tarefas será a unidade de execução compartilhada por Método, Rotina, Conteúdo e Reuniões. Cada uma dessas áreas poderá gerar, atribuir ou concluir tarefas sem manter quadros de trabalho paralelos. As tarefas comerciais da Central Comercial permanecem separadas: elas representam follow-ups de leads e não atividades de clientes.

## Modelo funcional

Cada tarefa pertence simultaneamente a uma agência e a uma empresa. Registra título, descrição, status, prioridade, responsável, prazo, origem funcional e visibilidade.

- **Interna:** só a equipe da agência pode consultar ou alterar.
- **Compartilhada:** a empresa vinculada pode consultar e atualizar o andamento.
- **A fazer, Em andamento, Aguardando, Concluída e Cancelada:** estados da operação.
- **Baixa, Normal, Alta e Urgente:** prioridade.
- **Manual, Método, Rotina, Conteúdo, Reunião e Report:** origens possíveis, para permitir vínculos futuros.

## Experiência da agência

A Central de tarefas permite criar tarefas para uma empresa, definir prioridade e prazo, indicar responsável e escolher se a tarefa é interna ou compartilhada. A equipe pode filtrar por empresa, status e texto, e atualizar o andamento.

A tarefa pode ser atribuída a qualquer integrante da equipe da mesma agência ou ficar “A definir”. O painel também permite filtrar e trocar o responsável depois da criação.

## Experiência do cliente

O portal apresenta somente tarefas compartilhadas pela agência para a empresa atualmente selecionada. O cliente pode atualizar o status para A fazer, Em andamento, Aguardando ou Concluída. O cliente não cria, exclui, reatribui ou altera a visibilidade da tarefa.

## Isolamento e autorização

- Chave estrangeira composta `(client_id, agency_id)` impede relacionar uma tarefa à empresa de outra agência.
- RLS permite leitura ampla à equipe da agência; o cliente só recebe linhas com `visibility = 'client'` e membership válida para a mesma empresa.
- Inserção exige membership de equipe e `created_by = auth.uid()`.
- Exclusão é restrita a owner/admin.
- RPC de atualização pelo cliente verifica membership e visibilidade dentro do banco e aceita somente os estados publicados para o portal.
- A UI também filtra por empresa e visibilidade; essa filtragem é complementar, não substitui RLS.

## Limite desta entrega

O módulo não envia ainda notificações push dedicadas de nova tarefa; o dispatcher e a Edge Function de notificações precisam receber um novo evento com payload e template próprios. Também não há seleção de múltiplos responsáveis nesta primeira versão. As próximas dependências são:
1. gestão de equipe e responsáveis;
2. Método, para converter plano estratégico em tarefas;
3. Rotina, para gerar tarefas recorrentes;
4. Reuniões, para criar tarefas a partir de decisões;
5. Conteúdo, para organizar produção e aprovações.

## Validação gratuita automatizada

O workflow `.github/workflows/phase1-sql-integration.yml` executa a migration em um PostgreSQL 16 temporário dentro do GitHub Actions (runner padrão de repositório público). O banco é descartado ao final do job; não cria projeto, branch ou consumo de compute no Supabase.

A bateria de integração:
- prepara as tabelas-base e reproduz a lógica dos três helpers de membership usados em produção;
- aplica a migration real da Fase 1;
- verifica grants, políticas RLS, permissões da RPC e índices;
- simula usuário da agência, usuários de duas empresas diferentes e usuário sem vínculo;
- confirma que tarefas internas e de outras empresas não vazam para o portal;
- confirma que o cliente atualiza o status apenas pela RPC autorizada;
- verifica bloqueio de status inválido e vínculo entre cliente e agência incompatíveis.

**Limite conhecido:** esse teste valida o comportamento SQL e o isolamento de linhas em PostgreSQL, mas não substitui uma verificação final dentro do Supabase para Auth/PostgREST e entrega de eventos Realtime. Nenhum teste aplica a migration na produção.

## Publicação

A migration deve ser aplicada e validada primeiro em um ambiente Supabase de desenvolvimento. A produção não foi modificada nesta etapa. Depois dos testes de RLS e dos fluxos de agência/cliente, a mudança pode ser integrada à branch de produção e publicada.
