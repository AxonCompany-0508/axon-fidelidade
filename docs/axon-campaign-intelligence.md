# Axon Campaign Intelligence

- Cada campanha mantém um perfil estável, vindo da configuração do provedor, de um mapeamento determinístico ou de uma substituição definida pela agência. Resultados diários não redefinem o objetivo da campanha.
- Dados brutos do provedor, KPIs calculados e análises descritivas permanecem separados. Ações/conversões originais são preservadas em `result_breakdown`.
- O painel seleciona uma origem por vez. Meta, Google e registros manuais não são somados automaticamente, pois a atribuição pode se sobrepor.
- Registros que cruzam parcialmente a janela selecionada são excluídos; não há rateio estimado.
- Alcance é exibido como maior alcance diário, nunca como soma de pessoas únicas de vários dias.
- ROAS e receita atribuída só aparecem para campanhas de vendas quando os valores de compra estão completos e a moeda é consistente.
- Totais e razões financeiras são ocultados quando há mais de uma moeda.
- Ausência de resultado atribuído pelo provedor não prova ausência de vendas, leads ou conversas fora do rastreamento.

## Perfis
| Perfil | Resultado principal | Apoio |
| --- | --- | --- |
| followers | Novos seguidores | Visitas ao perfil, custo por seguidor |
| engagement | Engajamentos | Custo por engajamento, impressões |
| messages | Conversas iniciadas | Custo por conversa, cliques |
| leads | Leads | Custo por lead, cliques |
| sales | Compras atribuídas | Receita, ROAS, ticket médio atribuído |
| traffic | Visualizações de página; na ausência, cliques no link | CPC, CTR |
| awareness | Maior alcance diário | Impressões, CPM |
| video | ThruPlays; na ausência, visualizações | CPM |
| other | Cliques | Investimento e entrega |

## Fórmulas
CTR = cliques / impressões × 100. CPC = investimento / cliques. CPM = investimento / impressões × 1.000.
Custo por resultado = investimento / resultado principal; para reconhecimento, usar CPM.
ROAS = receita de compra atribuída / investimento.
Ticket médio atribuído = receita de compra atribuída / compras atribuídas.
Razões usam numeradores e denominadores somados, nunca médias de razões diárias.

## Google Ads
Os objetivos de conversão da campanha vêm de `campaign_conversion_goal`. Categorias habilitadas são mapeadas a um perfil estável. Categorias habilitadas que apontam para perfis conflitantes mantêm a campanha em `other` até que exista uma substituição pela agência. Conversões fracionárias são preservadas em `primary_result_value`; colunas inteiras antigas continuam arredondadas.

## Meta Ads
Compras usam um único tipo de ação canônico preferido para evitar somar aliases de eventos e agregações do provedor. As listas originais de `actions` e `action_values` continuam armazenadas para auditoria.
