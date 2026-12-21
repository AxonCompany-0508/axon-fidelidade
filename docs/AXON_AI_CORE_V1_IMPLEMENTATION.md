# AXON AI Core — integração V1

**Base:** branch `phase2/team-assignees`

**Commit de origem:** `729f4ad03f905eed6b6567d0b01e708e43a78154`

**Escopo:** assistente interno da agência, somente leitura.

## O que foi integrado na cópia de trabalho

- Área AXON AI no dashboard administrativo real (`src/app/axon-client/_components/AgencyDashboard.tsx`).
- API de chat com streaming e API para criação/listagem de conversas.
- Ferramentas limitadas à agência resolvida pela sessão Supabase do servidor.
- Consultas de clientes, campanhas, desempenho, tarefas, entregas e visão geral.
- Performance calculada pela função oficial `src/lib/axon-campaign-intelligence.ts`.
- Histórico persistido, RLS e RPC transacional de rate limit.
- Limite de corpo HTTP por leitura em fluxo, validação da origem e limite de 1.200 tokens de saída por etapa do agente.
- Flag `AXON_AI_ENABLED` desativada por padrão.

## Reconciliamento Phase 1

A migration local de tarefas foi renomeada de `20261217190000_axon_phase1_tasks_operational_core.sql` para `20261217192540_axon_phase1_tasks_operational_core.sql`.

O MD5 do conteúdo antes e depois da renomeação é `5c65f99c07eb32ec66d20f68e991430a`. Os testes, o workflow SQL e os documentos foram atualizados para apontar para o novo nome. O SQL não foi reexecutado.

## Dependências

`package.json` agora fixa:

- `ai@7.1.16`
- `@ai-sdk/react@4.0.210`
- `server-only@0.0.1`

O `package-lock.json` foi regenerado na branch de integração e contém as três dependências fixadas. A instalação local e o build integral ainda precisam ser executados para confirmar a compatibilidade final:

```bash
bash scripts/install-axon-ai-dependencies.sh
```



## Migration do AXON AI

O Supabase CLI não está instalado neste ambiente. Por isso, o SQL está guardado em `supabase/axon-ai/migration.sql` como rascunho pendente, fora da pasta ativa `supabase/migrations/`.

Quando o CLI estiver disponível, execute na raiz do projeto:

```bash
supabase migration new axon_ai_conversations
```

Copie então o conteúdo de `supabase/axon-ai/migration.sql` para o arquivo criado. Aplique somente em banco de desenvolvimento/branch de teste e execute:

```bash
psql --set ON_ERROR_STOP=1 --file supabase/tests/axon_ai_security.sql
```

Não aplicar em produção nesta etapa.

## Variáveis locais de servidor

```dotenv
AXON_AI_ENABLED=false
AXON_AI_MODEL=
AI_GATEWAY_API_KEY=
SUPABASE_SECRET_KEY=
```

A chave privilegiada deve permanecer server-side. Antes de habilitar a IA, escolher um modelo e um orçamento no AI Gateway, além de implementar o ledger de uso por agência.

## Validações executadas nesta cópia — 21/12/2026

- `npm test`: **26 testes aprovados, 0 falhas** (inclui cinco novos testes do AXON AI).
- `python scripts/verify-axon-ai-kit.py`: aprovado; 13 arquivos e contratos críticos verificados. O script informa que o lockfile ainda precisa ser atualizado.
- Transpilação sintática TypeScript/TSX com TypeScript 5.8.3: **83 arquivos, zero erros de sintaxe**.
- MD5 da migration Phase 1 preservado após renomeação: `5c65f99c07eb32ec66d20f68e991430a`.
- ZIP de origem conferido: 211 entradas, sem caminhos inseguros; sem arquivos `.env` no projeto extraído.

## Validações pendentes / bloqueios do ambiente

- Instalar as dependências a partir do lockfile e executar o typecheck/build integral.
- `npm run typecheck`: não conclusivo sem `node_modules`; o compilador global reportou imports/declarações ausentes por falta das dependências.
- `npm run build`: não executado porque as dependências não estão instaladas.
- Testar a migration no PostgreSQL: não executado porque Supabase CLI, `psql` e Docker não estão instalados neste ambiente.
- Testar o fluxo de chat com modelo real e orçamento baixo no AI Gateway.

A integração foi portada para uma branch nova baseada na linha atual `phase2/team-assignees`. A flag permanece desativada e a migration continua em rascunho; não habilitar em produção antes das validações de build, banco e provedor.
