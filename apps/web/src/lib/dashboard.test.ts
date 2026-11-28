import { describe, expect, it } from "vitest";
import { acimaDaCapacidade, divisaoOtif, filtrarPedidos, num, ocupacaoPorVeiculo, viagensMaisCaras, type Pedido, type Viagem } from "./dashboard";

const pedido = (id: string, prazo: string, completo: string, elegivel = "1"): Pedido =>
  ({ pedido_id: id, viagem_id: "v" + id, elegivel_otif: elegivel, no_prazo: prazo, completo, otif: prazo === "1" && completo === "1" ? "1" : "0" });

describe("dashboard da entrega", () => {
  it("separa o OTIF exigindo prazo e completude, só entre elegíveis", () => {
    const { partes, total } = divisaoOtif([
      pedido("1", "1", "1"), pedido("2", "1", "1"), pedido("3", "0", "1"), pedido("4", "1", "0"),
      pedido("5", "0", "0"), pedido("6", "1", "1", "0"),
    ]);
    expect(total).toBe(5);
    expect(Object.fromEntries(partes.map(p => [p.chave, p.n]))).toEqual({ otif: 2, atrasado: 1, incompleto: 1, ambos: 1 });
  });

  it("calcula a ocupação por veículo como razão de somas, não média de razões", () => {
    const viagens: Viagem[] = [
      { veiculo_id: "V1", carga: "900", capacidade: "1000", unidade: "kg" },
      { veiculo_id: "V1", carga: "100", capacidade: "3000", unidade: "kg" },
      { veiculo_id: "V2", carga: "500", capacidade: "1000", unidade: "kg" },
      { veiculo_id: "V3", carga: "", capacidade: "1000" },
    ];
    const r = ocupacaoPorVeiculo(viagens);
    expect(r.map(v => v.veiculo)).toEqual(["V2", "V1"]);
    expect(r[1].pct).toBeCloseTo(25); // (900+100)/(1000+3000), e não a média de 90% e 3,3%
    expect(r[1].viagens).toBe(2);
  });

  it("ordena as viagens mais caras, ignora custo ausente e lista as acima da capacidade", () => {
    const viagens: Viagem[] = [
      { viagem_id: "a", custo_por_entrega: "10", acima_capacidade: "0" },
      { viagem_id: "b", custo_por_entrega: "30", acima_capacidade: "1" },
      { viagem_id: "c", custo_por_entrega: "" },
      { viagem_id: "d", custo_por_entrega: "20" },
    ];
    expect(viagensMaisCaras(viagens, 2).map(v => v.viagem_id)).toEqual(["b", "d"]);
    expect(acimaDaCapacidade(viagens).map(v => v.viagem_id)).toEqual(["b"]);
  });

  it("filtra pedidos por busca e por motivo de ficar fora do OTIF", () => {
    const pedidos = [pedido("10", "1", "1"), pedido("11", "0", "1"), pedido("12", "1", "0"), pedido("13", "0", "0", "0")];
    expect(filtrarPedidos(pedidos, "", "fora_otif").map(p => p.pedido_id)).toEqual(["11", "12"]);
    expect(filtrarPedidos(pedidos, "", "atrasados").map(p => p.pedido_id)).toEqual(["11"]);
    expect(filtrarPedidos(pedidos, "", "incompletos").map(p => p.pedido_id)).toEqual(["12"]);
    expect(filtrarPedidos(pedidos, "v12", "todos").map(p => p.pedido_id)).toEqual(["12"]);
    expect(num("3,5")).toBeNull();
    expect(num("3.5")).toBe(3.5);
  });
});
