# Pipeline sintético de logística

O worker calcula os três indicadores de `01_demo` sob as nove regras confirmadas da versão aprovada do plano. O script protegido `projeto/ingerir.py` recebe em `/work/fontes` a landing Parquet imutável de Gabriel nos níveis 0 e 1. O plano define a origem dos dados e a execução registra o nível. Os modelos de prata e ouro e as regras de negócio são os mesmos nos dois percursos.

Os arquivos em `projeto/models/` são a implementação de referência lida pelo modo `roteirizado` no host. Para construir um plano v0.2 a sandbox começa com os cinco arquivos SQL autorizados vazios. O harness escreve os modelos pelas ferramentas do worker, usando `construction.document` aprovado no modo chat. O adaptador bronze, as macros, os testes e o exportador permanecem protegidos. O operador encontra a sequência de planejamento e aprovações no [guia de execução](../README.md).

## Contrato da landing

O manifesto usa `korda.landing/v0`. O nível 0 transforma os arquivos fictícios por meio de [korda_ingestao](../../../infra/sandbox/korda_ingestao/README.md). O nível 1 reúne o snapshot ERP, as cargas incrementais do TMS e os novos CT-e dos sistemas simulados. Cada tabela é lida do arquivo canônico no topo da landing. O worker verifica a contagem publicada de cada tabela consumida e recusa cargas com registros rejeitados.

| Caminho na landing | Grão | Uso |
| --- | --- | --- |
| `erp/erp_pedidos.parquet` | Pedido | Prazo prometido, volumes solicitados, peso bruto e vínculo de NF-e |
| `tms/tms_entregas.parquet` | Baixa de entrega | Volumes recebidos, data realizada e viagem |
| `tms/tms_viagens.parquet`, `tms/tms_veiculos.parquet` | Viagem e veículo | Tipo de viagem e capacidade em kg |
| `cte/cte.parquet`, `cte/cte_nfe.parquet` | Cópia física do documento e NF-e referenciada | Valor autorizado e pedidos atendidos |
| `cte/cte_evento.parquet` | Evento e retorno | Cancelamento 110111 homologado com cStat 135 |

Para reconstruir uma cópia individual do CT-e, o adaptador vincula os filhos ao cabeçalho por chave fiscal, arquivo, hash e, no nível 1, carga. A deduplicação por chave fiscal ocorre depois desse vínculo. A projeção bronze tipa centavos, volumes, pesos e datas, preserva as baixas sem data e impede inserir duas baixas para o mesmo pedido. O projeto dbt produz rateios, uma linha ouro por pedido e por viagem e os KPIs agregados.

| Indicador | Cálculo e explicação |
| --- | --- |
| Frete por entrega | Soma do frete rateado pelo peso das entregas cobertas por CT-e válido, dividida pela contagem dessas entregas. A distribuição conserva cada centavo, com desempate dos maiores restos pelo ID textual do pedido. |
| OTIF | Fração dos pedidos entregues até a data prometida inclusiva **e** com os volumes solicitados. A data ausente conta como falha. |
| Ocupação | Peso carregado em kg dividido pela capacidade somada, uma vez por viagem, inclusive viagens vazias. O detalhamento por viagem usa fração, o KPI agregado usa percentual. Excesso de capacidade fica visível. |

Um denominador igual a zero gera um valor nulo. O meio exato é arredondado para o par, com quatro casas nos KPIs e na fração de ocupação e duas no frete médio por viagem. O valor do frete mede custo, sem atribuir economia financeira ao indicador.

### Layouts e regras aceitas (01_demo e 02_variacao)

O adaptador reconhece o layout pelo cabeçalho de `erp/erp_pedidos` na landing: o conjunto A (`cd_ped`, `ps_bruto`…, da 01) ou o conjunto B (`NUM_PEDIDO`, `PESO`, `CUBAGEM_M3`…, da 02, com prazo em `dd/mm/aaaa`). Os dois viram as **mesmas** relações bronze, com os mesmos nomes de coluna. O volume entra como `bronze_pedidos.volume_milesimos_m3` e `bronze_veiculos.capacidade_milesimos_m3` (inteiros, milésimos de m³); fica nulo quando a landing não traz a coluna, como no nível 1.

**Renomeação declarada (manutenção, nível 1):** se o manifesto traz `plano.column_aliases` (por exemplo `{"tms/tms_entregas": {"dt_baixa": ["dt_baixa_v2"]}}`), o adaptador lê `coalesce(<canônica>, <novo nome>)`. As cargas antigas e as novas convivem na mesma landing, e a coluna renomeada conta como a canônica no reconhecimento do layout. Os nomes são validados como identificadores, e só entram os que existem no arquivo. Uma coluna obrigatória ausente e sem troca declarada falha com a lista das ausentes.

`validar_regras` aceita as nove regras com os valores das duas empresas: `rateio_cte` igual a `peso` ou `volume`, e `excluir_tipos_viagem` como uma lista de tipos sem repetição (vazia na 01, `["TRF"]` na 02). As outras sete continuam fixas. O nível 1 segue só para a 01.

## Exportação e linhagem

`exportar.py` abre o DuckDB em leitura e prepara `kpis.json`, `por_pedido.csv` e `por_viagem.csv` em `/work/saida/resultados`. A publicação do diretório usa renomeação atômica. O worker controla a aprovação da entrega; desde 27/11/2026 não há comparação com gabarito no fluxo (o avaliador independente é ferramenta offline).

| Origem | Linhagem preservada nos CSVs finais |
| --- | --- |
| N0 · exportações | `arquivo_*` e `linha_*` apontam para o CSV bruto. A linha 1 é o cabeçalho. |
| N1 · ERP e TMS simulados | `origem_*` e `carga_*` identificam tabela ou recurso e número da carga real. As respectivas chaves do pedido, da entrega, da viagem e do veículo completam a identificação. Os campos de arquivo e linha física ficam vazios. |
| XML em ambos os níveis | Cada parcela em `linhagem_cte` informa a chave, o arquivo relativo à fonte, SHA-256, frete original e centavos atribuídos ao pedido. No N1 a entrada inclui o número da carga; no N0 esse campo é nulo. |

Na exportação N0 de `01_demo`, o pedido 900001 está na linha 3550 de `erp/erp_pedidos.csv`, pesa 100 kg e recebeu R$ 100,00 do CT-e de R$ 400,00. O pedido 900002 tem os outros 300 kg e R$ 300,00. No replay N1, os pedidos vêm de `erp:erp_pedidos` e a baixa vem de `tms:/entregas`.

O manifesto de uma carga N1 descreve o estado acumulado observado. A comparação com o gabarito do mês completo exige cobertura integral comprovada pelo avaliador. A aprovação de um recorte parcial usando o gabarito mensal produziria uma conclusão inválida.

O contrato físico de exportação está em `vars.contrato_exportacao` de `projeto/dbt_project.yml`. O exportador usa essa definição para selecionar as colunas. O teste protegido `contrato_exportacao.sql` verifica, durante o build, os nomes e os tipos das três tabelas ouro e de `prata_rateios`, inclusive quando estão vazias. A ausência de uma coluna impede compilar a consulta; um tipo incompatível deixa tabela, campo, tipo esperado e tipo encontrado em `main_dbt_test__audit.contrato_exportacao` no DuckDB privado da execução.

A unidade e as casas decimais das colunas numéricas exportadas estão em `vars.contrato_unidades` (desde 28/11/2026, decisão do Gabriel depois do ensaio-06): custos em reais com 2 casas (KPI com 4), `ocupacao` por viagem em fração da capacidade com 4 casas, `carga` com até 3 casas e KPIs percentuais de 0 a 100 com 4 casas, sempre com arredondamento meio-par ([`macros/meio_par.sql`](projeto/macros/meio_par.sql)). O teste protegido `contrato_unidades.sql` cobra duas coisas, em DuckDB e em SQLite:
- **casas**: o valor gravado não pode ter mais casas que o contrato (`1948.0599999999997` falha);
- **unidade por relação entre colunas**, sem valores esperados: `ocupacao ≈ carga / capacidade`; `custo_frete_rateado × 100` igual aos centavos de `prata_rateios`; `custo_frete_total` igual à soma dos pedidos elegíveis a custo; os KPIs batem com o detalhe (reais por entrega elegível, porcentagem de OTIF e de ocupação). A tolerância é de meia unidade da última casa.

Uma falha deixa tabela, campo, regra e um exemplo em `main_dbt_test__audit.contrato_unidades`. O texto do contrato chega ao planejamento e ao executor por [`contrato_saida.py`](../korda_execution/contrato_saida.py).

O teste `integridade_fontes` vincula o CT-e autorizado ao pedido diretamente na bronze e considera o cancelamento homologado. O teste `rastreabilidade_cte` verifica o modelo produzido contra a NF-e, o XML e o pedido de origem. Uma chave inventada ou trocada pelo modelo entra no ciclo de correção; uma NF-e realmente ausente no ERP exige revisão dos dados.

## Prata e documentação para a entrega

Depois do build e de `exportar.py`, `exportar_prata.py` copia cada tabela `prata_*` para `/work/saida/prata/<tabela>.parquet` e grava `linhas.json`. O worker roda `dbt docs generate` sem rede e guarda modelos, target e prata com hash no manifesto da aprovação 2. O pacote de entrega leva `projeto_dbt/` (modelos do agente, os arquivos protegidos deste projeto e `regras.json`), `docs_dbt/` e `dados/prata/`. Ver [pacote de entrega](../README.md#pacote-de-entrega-k13).

## Testes

Na raiz do repositório, instale `requirements-worker.txt`. O ensaio complementar usa SQLite 3.44 ou superior.

```bash
python3 -m unittest discover -s services/execution/pipeline/tests -v
```

A suíte materializa a landing N0 com o leitor oficial e cobre também N1 com o escritor de referência sobre registros sintéticos. O ensaio do lote inteiro regenera as fontes, lê os Parquets, executa os cinco modelos e os testes de qualidade em SQLite e compara os resultados no K11, com os XML e CSV fora do executor. A integração em Docker usa dbt e DuckDB do worker.
