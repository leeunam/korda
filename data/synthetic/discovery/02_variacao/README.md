# Contexto confirmado da 02_variacao (sintético)

[`contexto_confirmado.json`](contexto_confirmado.json) é um **contexto v0.1.0 escrito à mão** (`ctx-demo-02`, projeto `demo-02`, revisão 3). Ele destrava o planejamento e a execução do cenário de ajuste [02_variacao](../../empresas/02_variacao/empresa.yaml). Não saiu de uma entrevista simulada: simula uma descoberta já concluída, para exercitar o planejamento e a construção com outra empresa. A descoberta da 02 (persona e roteiro) continua com a P1.

As regras seguem o `regras_referencia` da `empresa.yaml`, que ainda é **proposta pendente da K02**:

| Regra | Valor | Evidência |
| --- | --- | --- |
| `rateio_cte` | `volume` (CUBAGEM_M3), não peso | `ev-financeiro` (turno-2) |
| `excluir_tipos_viagem` | `["TRF"]`: os pedidos ficam fora do custo por entrega e do OTIF, o CT-e continua rateado e as viagens continuam na ocupação | `ev-transferencias` (turno-3) |
| As outras sete | iguais às da 01 | `ev-operacao` (turno-1) |

O TRF é o "fato fora da entrevista" da `empresa.yaml`: não aparece nos turnos 1 e 2. Aqui ele aparece como a lacuna `gap-transferencias`, respondida num turno de retorno da operação (turno-3). Um contexto sem esse turno deixaria a lacuna aberta e o plano em `rascunho`.

O `source_profile.freight_link` usa os nomes do conjunto B (`TMS.PEDIDO = ERP.NUM_PEDIDO; ERP.CHAVE_NF = CT-e.infNFe/chave`), um dos dois valores aceitos pelo [schema do contexto](../../../../packages/contracts/context/v0.1.0/context.schema.json).

Para gerar o plano base e rodar a 02, siga [Executar o cenário 02](../../../../services/execution/README.md#executar-o-cenário-02_variacao).
