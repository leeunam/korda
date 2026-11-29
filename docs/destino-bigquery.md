# Publicar a entrega no BigQuery

Com o BigQuery configurado no operador, a promoção (depois da aprovação 2) grava o pacote na pasta local, como antes, **e** publica os resultados num dataset do BigQuery. Os dados continuam sintéticos: não publique dados pessoais reais.

## Como funciona

- O plano continua com um destino por nome (`KORDA_OPERADOR_DESTINO`). Quando `KORDA_BQ_PROJETO` está definido, esse destino também publica no BigQuery. O painel mostra o projeto e o dataset antes da aprovação 2. [Publicador](../services/execution/korda_execution/destino_bigquery.py)
- A publicação roda no host do operador, sem IA e fora da sandbox. Só sobem os bytes selados no `manifesto.json` do pacote.
- Cada execução cria tabelas próprias (`por_pedido__run_<id>`, `por_viagem__run_<id>`, `kpis__run_<id>` e as `prata_*`). Depois de conferir as linhas de todas, as views estáveis `por_pedido`, `por_viagem`, `kpis` e `prata_*` passam a apontar para esta execução. Voltar uma versão é reapontar as views.
- Cada publicação acrescenta uma linha a `korda_publicacoes` (execução, versão do plano, instante e linhas por tabela).
- Se a carga ou a conferência falhar, a execução não fica promovida e a promoção pode ser repetida. A Korda não sobrescreve uma tabela comum que tenha o nome de uma das views.

## Preparar o GCP (uma vez)

1. Crie ou escolha um projeto em [console.cloud.google.com](https://console.cloud.google.com) e anote o **ID do projeto** (por exemplo `korda-demo-123456`). O sandbox gratuito do BigQuery funciona; nele as tabelas expiram em 60 dias.
2. Ative a API: **APIs e serviços → Ativar APIs → BigQuery API**.
3. No **BigQuery Studio**, crie o dataset `korda_logistica` (menu ⋮ do projeto → **Criar conjunto de dados**). Escolha a região uma vez, por exemplo `US` ou `southamerica-east1`; ela não muda depois.
4. Credencial do operador. Escolha uma opção:
   - **Conta de serviço (recomendada).** Em **IAM → Contas de serviço**, crie `korda-operador`. No dataset (**Compartilhamento → Permissões**), dê a ela **Editor de dados do BigQuery**. No projeto (**IAM**), dê **Usuário de jobs do BigQuery**. Gere uma chave JSON e guarde-a **fora do repositório**, por exemplo em `~/.config/korda/bq-operador.json`, com `chmod 600`. Se a política da organização bloquear chaves, use a outra opção.
   - **Sua conta Google (mais simples para ensaio).** Instale o `gcloud` e rode `gcloud auth application-default login`.

## Iniciar o operador com o BigQuery

Na raiz do repositório:

```bash
.venv/bin/pip install -r requirements-bigquery.txt

export KORDA_BQ_PROJETO=korda-demo-123456   # ID do projeto
export KORDA_BQ_DATASET=korda_logistica
export KORDA_BQ_LOCAL=US                     # exatamente a região do dataset (ex.: southamerica-east1)
export GOOGLE_APPLICATION_CREDENTIALS=~/.config/korda/bq-operador.json   # só com conta de serviço
```

Inicie o operador como em [Da entrevista à entrega no painel local](entrevista-planejamento-painel.md). Ao iniciar, ele confere o acesso ao dataset e informa: `Promoções do destino … também publicam em BigQuery …`. Credencial, permissão, dataset inexistente ou região diferente da do dataset interrompem a inicialização com a causa. Com `gcloud auth application-default login`, rode também `gcloud auth application-default set-quota-project <ID do projeto>`.

No painel, a aprovação 2 mostra **Onde a entrega será publicada**. Depois de **Promover entrega**, o painel mostra as tabelas, as linhas conferidas e o link **Abrir dataset**.

## Conferir no BigQuery

```sql
SELECT * FROM `korda-demo-123456.korda_logistica.kpis`;
SELECT * FROM `korda-demo-123456.korda_logistica.korda_publicacoes` ORDER BY publicado_em DESC;
```

## Looker Studio

Depois de uma promoção, **Montar dashboard no Looker Studio** (em **Publicado no BigQuery**) abre um relatório novo, em edição, já ligado às views `kpis`, `por_pedido` e `por_viagem` pela [Linking API](https://developers.google.com/looker-studio/integrate/linking-api). Salve o relatório uma vez. As próximas promoções reapontam as views, e o relatório passa a mostrar a nova execução. Para ver a mudança na hora, use **Atualizar dados** no relatório, ou reduza a atualização da fonte de dados para alguns minutos.

Ligue o relatório sempre às **views**, nunca às tabelas `__run_<id>`. Os campos de `por_pedido` e `por_viagem` são os do contrato de exportação em `pipeline/projeto/dbt_project.yml` (por exemplo `custo_frete_rateado`, `otif`, `no_prazo`, `completo`, `ocupacao`, `custo_por_entrega`). Eles só existem nos resultados de uma execução real do worker. O OTIF exige pontualidade **e** completude, então não o reconstrua só com `no_prazo`.

### Dashboard automático a partir de um modelo

O Looker Studio não tem API para criar gráficos. O dashboard é montado **uma vez** e vira modelo:

1. Pelo link do painel, monte o relatório sobre as views `kpis`, `por_pedido` e `por_viagem`, nessa ordem de fontes (`ds0`, `ds1`, `ds2`), e salve.
2. Em **Compartilhar**, permita a visualização por quem tem o link, para que outras pessoas possam copiá-lo.
3. Copie o ID da URL do relatório (`lookerstudio.google.com/reporting/<ID>/…`) e inicie o operador com `KORDA_LOOKER_MODELO=<ID>`.

A partir daí, cada publicação oferece **Abrir dashboard no Looker Studio**, que copia o modelo pronto e troca as fontes pelas views do dataset configurado. Para conferir quais fontes foram trocadas, acrescente `&c.explain=true` ao link.

