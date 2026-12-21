# AXON AI — Provedores gratuitos

A AXON AI usa dois provedores independentes diretamente, sem passar pelo Vercel AI Gateway:

1. **Groq Free (primário)** — `openai/gpt-oss-120b`.
2. **Cloudflare Workers AI Free (contingência)** — `@cf/zai-org/glm-4.7-flash`.

Os dois modelos oferecem suporte a chamadas de ferramentas, necessário para as consultas internas do AXON Client.

## Variáveis de ambiente

Configure no projeto Vercel `axon-clientes`, em Production e Preview. Marque as credenciais como Sensitive/Encrypted.

| Variável | Origem |
| --- | --- |
| `GROQ_API_KEY` | Chave de API criada em https://console.groq.com/keys |
| `CLOUDFLARE_API_TOKEN` | No painel Workers AI da Cloudflare, use **Use REST API → Create a Workers AI API Token** |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID exibido no mesmo painel Workers AI |

Nunca coloque essas credenciais no navegador, no repositório ou em mensagens.

## Failover e limites de custo

- A aplicação tenta Groq primeiro e muda para Cloudflare quando o primeiro provedor retorna um erro transitório, limite de taxa ou indisponibilidade reconhecida.
- Se um provedor não estiver configurado, a AXON AI ainda consegue usar o outro.
- Se ambos estiverem indisponíveis, a solicitação falha sem recorrer a um provedor pago.
- O failover não repete a resposta depois que tokens já foram enviados ao usuário, evitando respostas duplicadas ou partidas.
- Mantenha as contas nos planos gratuitos. A cota gratuita atual do Workers AI é de 10.000 Neurons por dia; ao excedê-la no plano Free, novas operações falham até a reposição diária, sem cobrança excedente. Não faça upgrade para Workers Paid.
- Os limites Groq Free são por organização e variam por modelo; consulte a página de Rate Limits e o painel da conta antes de ampliar o uso.

## Operação

O agente, a autenticação, o escopo por agência, as ferramentas somente leitura e a persistência de conversas permanecem os mesmos. A variável antiga `AXON_AI_MODEL` deixa de selecionar o modelo nesta integração; pode ser removida depois da validação da produção. O tráfego da AXON AI não usa o Vercel AI Gateway.
