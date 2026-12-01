# Da entrevista à entrega no painel local

O painel em `/operador` acompanha um projeto da demonstração logística. A descoberta registra as respostas e confirmações, o planejador monta a versão revisável e o worker processa a transportadora sintética `01_demo`. A pessoa responsável pode inspecionar a execução antes de liberar o pacote.

## Preparar os serviços

1. Configure e inicie o [serviço de descoberta](../services/context/README.md) com seu PostgreSQL e os participantes autorizados. No servidor do operador, configure o identificador do projeto em `KORDA_OPERADOR_PROJETO`, a URL da descoberta em `KORDA_OPERADOR_CONTEXTO_URL` e o token daquele projeto em `KORDA_OPERADOR_CONTEXTO_TOKEN`. Para reproduzir exportações imutáveis locais, configure `KORDA_OPERADOR_EXPORTS` com um diretório contendo `<projeto>/<revisão>.json` e deixe a URL da descoberta vazia.
2. No host do [worker](../services/execution/README.md), instale `requirements-worker.txt`, prepare o lote sintético e a imagem `korda-sandbox:dev`. Configure `KORDA_OPERADOR_FONTES` com o diretório da `01_demo`, `KORDA_OPERADOR_RAIZ` com um diretório privado para o registro e os resultados e `KORDA_OPERADOR_DESTINO` com o identificador da pasta de entrega. O executor vem do ambiente do processo do operador, com as mesmas variáveis da CLI: sem `KORDA_EXECUTOR`, o painel usa o `roteirizado` (sem LLM). Para o harness com LLM, inicie o operador com `KORDA_EXECUTOR=chat`, `KORDA_PERMITIR_LLM_REAL=1` e `KORDA_LLM_CHAVE` (e, se quiser, `KORDA_MODELO` e `KORDA_ORCAMENTO_EXECUCAO_USD`). A chave fica só nesse processo; o painel mostra o executor e o modelo, nunca a chave. Para usar o login do plano pessoal do Claude, sem chave, use `KORDA_EXECUTOR=claude_cli` e `KORDA_PERMITIR_LLM_REAL=1`, depois de `claude /login` no mesmo usuário. Nesse caso, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN` e `CLAUDE_CODE_USE_*` não podem existir no ambiente do operador, nem vazias. [Variáveis do harness](../services/execution/korda_execution/harness/README.md)
3. Gere um token aleatório para `KORDA_OPERADOR_TOKEN` e disponibilize-o somente aos processos locais do operador e do servidor Next. Inicie o operador na raiz do repositório com `python -m services.execution.korda_execution.operador_http`. O endereço padrão é `127.0.0.1:8790`.
4. Opcional: para publicar a entrega num warehouse real, configure o BigQuery no operador conforme [Publicar a entrega no BigQuery](destino-bigquery.md).
5. No processo Next configure `KORDA_OPERADOR_URL=http://127.0.0.1:8790`. Em `apps/web`, rode `pnpm install --frozen-lockfile`, `pnpm build` e `pnpm exec next start --hostname 127.0.0.1`. Acesse [o painel local](http://127.0.0.1:3000/operador). As decisões usam a identidade declarada pelo operador desta máquina. A autenticação individual de usuários de um painel público exigiria uma integração própria.

## Sem a descoberta: revisão sintética local

Para percorrer o painel sem PostgreSQL nem WhatsApp, grave uma revisão sintética completa no formato que o operador lê de `KORDA_OPERADOR_EXPORTS`. Ela parte dos exemplos do [contrato de contexto](../packages/contracts/context/) e traz todas as regras da `01_demo` confirmadas pelo papel cadastrado. Participantes e falas são fictícios.

```bash
PYTHONPATH=services/planning python -m korda_planning.demo --exports runs/exports --projeto demo
export KORDA_OPERADOR_PROJETO=demo KORDA_OPERADOR_EXPORTS=runs/exports
```

Deixe `KORDA_OPERADOR_CONTEXTO_URL` vazia e siga os passos 2, 3 e 5 de [Preparar os serviços](#preparar-os-serviços). [Gerador da revisão](../services/planning/korda_planning/demo.py)

## Conferir cada etapa

- Abra o projeto, consulte a revisão da entrevista e importe o conteúdo identificado pelo hash exibido. O operador busca a revisão na fonte configurada pelo servidor. Uma revisão com regra ausente, confirmação conflitante ou perfil incompleto mostra a pendência para a descoberta.
- Depois da resposta e da confirmação pelo papel cadastrado, consulte e importe a nova revisão. Confira as regras, a versão do plano e o destino antes de registrar a decisão. O projeto da demo precisa de um plano compatível com as regras implementadas para o lote.
- Com o executor `chat` ou `claude_cli`, o painel exige o **plano de construção por IA** antes da primeira aprovação: **Gerar plano de construção** faz uma chamada ao modelo (créditos no `chat`, cota do plano no `claude_cli`) e, se houver contexto, registra uma nova versão do plano com o documento, que aparece para revisão com a medição da chamada. Se faltar contexto, o painel mostra as perguntas da IA para levar à descoberta e não gera plano. Uma falha pode ser repetida; perguntas exigem uma nova revisão.
- A primeira aprovação habilita o início da execução. Acompanhe ao vivo a **atividade do harness** (eventos da construção, falhas do dbt, correções e recusas da política) e a medição de tentativas, tokens e custo estimado até o fim do build e confira os três indicadores antes da decisão de entrega. Uma falha continua visível para intervenção.
- Autorize a entrega e promova o pacote. Somente então o painel oferece os arquivos para download. O ZIP é montado na hora a partir do pacote promovido (`entrega.json`, `dados/`, `projeto_dbt/`, `docs_dbt/`, `manifesto.json`), conferido contra o manifesto aprovado, e registra a execução, a versão do plano e a revisão da entrevista.

## Full run local com WhatsApp real

Para testar mudanças no backend de contexto com o número real, rode o backend na sua máquina e aponte o webhook da Meta para ela. Enquanto isso, o número deixa de falar com o servidor publicado: combine com o responsável pela descoberta e devolva a URL do webhook no fim. Use somente dados fictícios. As credenciais ficam no ambiente do shell, nunca em arquivo versionado.

1. **Banco descartável:** `docker run -d --rm --name korda-pg -e POSTGRES_USER=korda -e POSTGRES_PASSWORD=<senha> -e POSTGRES_DB=korda -p 127.0.0.1:5432:5432 postgres:17.6-alpine`.
2. **Ambiente.** Configure as variáveis de [.env.example](../services/context/.env.example):
   - `CONTEXT_DATABASE_URL=postgresql://korda:<senha>@127.0.0.1:5432/korda`;
   - credenciais da Meta, do Deepgram e do gateway, e os dois modelos;
   - `CONTEXT_REAL_PROVIDERS=true`, `CONTEXT_LLM_REASONING_EFFORT=none`, `CONTEXT_MAX_OUTPUT_TOKENS=6000`;
   - `CONTEXT_MEDIA_DIR` num diretório privado (ex.: `runs/context-media`);
   - `CONTEXT_PROJECT_TOKEN` gerado na hora (`python3 -c 'import secrets; print(secrets.token_urlsafe(32))'`).
3. **Backend,** em `services/context`:
   - `uv sync --locked`, `uv run contextctl migrate` e `uv run contextctl provider-check`, que só confere a configuração;
   - API: `uv run uvicorn korda_context.api:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log`;
   - worker, noutro terminal com o mesmo ambiente: `uv run python -m korda_context.worker`.
4. **Webhook:** um túnel HTTPS (ex.: `cloudflared tunnel --url http://127.0.0.1:8000`). No app da Meta, em WhatsApp → Configuração:
   - Callback URL `https://<túnel>/webhooks/whatsapp`;
   - token de verificação igual a `CONTEXT_META_VERIFY_TOKEN`;
   - assinatura do campo `messages`.
5. **Projeto e participante:**
   - `uv run contextctl project-create demo --name 'Transportadora sintética' --phone-number-id <ID do número do bot>`;
   - `uv run contextctl participant-add demo --wa-id <seu número com DDI, só dígitos> --name 'Teste' --role operacao --role financeiro --role dados`.
6. **Conversa:**
   - Mande uma mensagem ao número; o bot só responde, não começa a conversa.
   - Para chegar ao plano da 01, escolha as opções de `RESPOSTAS` em [roteiro.py](../integration/entrevista_worker/roteiro.py) e responda *confirmo* a cada confirmação.
   - Acompanhe com `contextctl status demo` e `contextctl usage demo`; encerre com `contextctl close demo`.
7. **Plano e infra:** siga [Preparar os serviços](#preparar-os-serviços) com:
   - `KORDA_OPERADOR_PROJETO=demo`;
   - `KORDA_OPERADOR_CONTEXTO_URL=http://127.0.0.1:8000`;
   - `KORDA_OPERADOR_CONTEXTO_TOKEN` igual a `CONTEXT_PROJECT_TOKEN`.

   Depois percorra [Conferir cada etapa](#conferir-cada-etapa).

Cada resposta fora das opções e cada pergunta sem campo fixo consomem uma chamada de modelo. Um áudio consome uma transcrição.

**Usando o servidor publicado (Coolify).** Se o backend já estiver no ar com o webhook da Meta, pule os passos 1 a 4. Antes, confirme com o responsável pela descoberta qual commit está publicado: as mensagens do bot são as daquele commit.

- Confira a saúde com `curl https://<domínio>/readyz`.
- Rode os comandos `contextctl` do passo 5 no terminal do contêiner `api` ou `worker`, com `CONTEXT_PROJECT_TOKEN` definido. Confirme antes qual projeto já usa o `phone-number-id` do bot.
- No operador, use `KORDA_OPERADOR_CONTEXTO_URL=https://<domínio>` e o token do projeto.

## Reproduzir o ensaio

O [ensaio de integração](../integration/entrevista_worker/painel_real.py) abre o painel em Chromium, importa revisões de um projeto de teste em PostgreSQL, inicia o worker em Docker, percorre as duas decisões e confere o ZIP baixado. As mensagens usadas no teste são sintéticas. O ensaio exercita o webhook e o processamento da descoberta em ambiente controlado. O envio por um telefone via Meta e o uso de provedores pagos requerem um ensaio separado.
