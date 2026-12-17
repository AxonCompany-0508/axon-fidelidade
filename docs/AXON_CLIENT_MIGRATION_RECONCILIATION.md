# Axon Client — reconciliação do histórico de migrations

**Data:** 17/12/2026  
**Projeto Supabase:** \`yeziacunsnvelzewualv\`  
**Branch:** \`phase0/stabilization-security\`

## Resultado

A divergência foi reconciliada sem reaplicar migrations na produção.

| Verificação | Antes | Depois |
|---|---:|---:|
| Migrations aplicadas no Supabase | 32 | 32 |
| Arquivos em \`supabase/migrations/\` | 25 | 32 |
| Versões aplicadas sem arquivo local correspondente | 14 | 0 |
| Arquivos locais sem versão aplicada correspondente | 7 | 0 |

A verificação final comparou os identificadores completos \`version + name\` retornados por \`supabase_migrations.schema_migrations\` com os nomes dos arquivos locais. Não houve versão aplicada sem arquivo e não houve arquivo local excedente.

## Fonte de recuperação

O Supabase mantém o SQL original de cada migration na coluna \`statements\` da tabela \`supabase_migrations.schema_migrations\`. Os arquivos foram reconstruídos a partir desses registros, preservando:
- versão e nome originais;
- conteúdo SQL aplicado;
- ordem cronológica das migrations;
- correções incrementais como migrations separadas.

O processo foi feito usando blobs e uma atualização de árvore Git em uma única alteração lógica. Nenhum SQL recuperado foi executado no banco durante a reconciliação. A única migration nova aplicada na Fase 0 foi a de endurecimento de permissões e search_path, versionada como \`20261217131634\`.

## Por que os arquivos locais antigos foram removidos

Sete arquivos tinham versões locais que não existiam no histórico aplicado. Se permanecessem, um novo ambiente poderia tentar executar migrations antigas ou duplicadas. Seis deles tinham nomes semelhantes a migrations aplicadas, mas seus timestamps e, em alguns casos, o conteúdo divergiam. A fonte de verdade passou a ser a sequência registrada pelo Supabase, e os arquivos foram substituídos pelo SQL original versionado.

Uma verificação revelou, por exemplo, que o arquivo local de notificações já continha uma alteração de validação que no banco havia sido aplicada posteriormente em uma migration corretiva separada. A sequência original foi restaurada para que o banco possa ser reproduzido na mesma ordem, sem apagar o histórico incremental.

## Procedimento obrigatório daqui em diante

1. Toda alteração de schema deve começar como uma migration nova, com versão única.
2. Aplicar a migration somente uma vez no ambiente alvo.
3. Recuperar/guardar o arquivo SQL no repositório no mesmo commit da alteração.
4. Conferir \`supabase migration list\` (local/remoto) e confirmar que não há versões locais pendentes nem versões remotas sem arquivo.
5. Nunca editar o conteúdo de uma migration já aplicada. Correções posteriores devem ser migrations novas.
6. Nunca usar \`migration repair\` para esconder uma divergência de conteúdo. Se uma versão estiver aplicada e o SQL original não puder ser recuperado, registrar a limitação e preparar uma estratégia explícita de baseline para novos ambientes.

## Limite remanescente

Esta reconciliação deixa o histórico de migrations do Axon Client consistente com o banco remoto. Ela não substitui um teste de bootstrap completo de um Supabase novo. O repositório também possui tabelas legadas do produto de fidelidade e diretório \`supabase/setup\`; antes de declarar recuperação integral do banco, será necessário documentar o baseline dessas estruturas legadas e validar a criação de um ambiente isolado a partir do zero.

## Verificação

Consulta de referência:

\`\`\`sql
select version, name
from supabase_migrations.schema_migrations
order by version;
\`\`\`

Resultado final conferido em 17/12/2026: 32 registros remotos; 32 arquivos locais com os mesmos identificadores e nomes.
