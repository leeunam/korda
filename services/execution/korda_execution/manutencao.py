"""Manutenção da infra entregue: detectar e classificar em código, corrigir ou perguntar.

**Prova de conceito em replay sintético** (sistemas simulados, dados sintéticos). Não é
operação contínua nem conector real: o "dia seguinte" é um dia do replay, e os eventos
(coluna renomeada, fonte atrasada, fonte nova) são pedidos ao simulador.

Fluxo:

1. `verificar`: reproduz a entrega (todos os dias até o `as_of` aprovado, numa carga) e libera
   o dia novo, carga a carga, com o inventário das fontes. Lê o que a ingestão registrou
   (estado, escalonamentos, inventário) e chama `diagnosticar`.
2. `diagnosticar` (função pura, sem LLM): cada mudança vira um achado com classe:

   | classe        | o que é                                                     | ação                       |
   | ------------- | ----------------------------------------------------------- | -------------------------- |
   | `formato`     | 1 coluna sumiu e 1 apareceu no mesmo objeto, mesmo formato  | nova versão com a troca    |
   | `atraso`      | fonte com último dia anterior ao relógio do replay         | janela segura no corte     |
   | `significado` | fonte nova, coluna sem par, formato diferente, tabela sumida | pergunta ao responsável    |

   Na dúvida, a classe é `significado`: o código nunca promove sozinho para `formato`.
3. `aplicar`: só sem achado bloqueante. Gera a versão nova (janela até o corte e renomeações
   aceitas), registra com a aprovação 1 herdada se as regras forem iguais e executa. A
   execução para aguardando a aprovação 2, que nunca é herdada.

As perguntas ficam no registro aguardando aprovação de envio. **Nada é enviado daqui.**
"""

from __future__ import annotations

import json
import re
import secrets
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

from services.planning.korda_planning import versao_de_manutencao

from .eventos import EmissorEventos
from .ingestao_n1 import executar_ingestao
from .lote import _validar_referencia, replay_de_manutencao

ROTULO = ("Manutenção em replay sintético: sistemas simulados, dados sintéticos, eventos pedidos ao "
          "simulador. Não é operação contínua nem conector real.")
RE_ID = re.compile(r"[a-z0-9][a-z0-9_-]{0,63}")
TOLERANCIA_NULOS = 0.25  # diferença máxima na taxa de nulos para aceitar uma renomeação


class ErroManutencao(ValueError):
    pass


# ---------------------------------------------------------------------------------------
# Diagnóstico (puro)
# ---------------------------------------------------------------------------------------

def perfis_compativeis(antigo: dict | None, novo: dict | None) -> bool:
    """A coluna nova tem o formato da que sumiu? Só contagens de formato, sem valores."""
    if not antigo or not novo or not antigo.get("n") or not novo.get("n"):
        return False
    preenchidos = novo["n"] - novo["nulos"]
    if preenchidos <= 0 or antigo["n"] - antigo["nulos"] <= 0:
        return False
    if not set(novo["classes"]) <= set(antigo["classes"]):
        return False
    return abs(novo["nulos"] / novo["n"] - antigo["nulos"] / antigo["n"]) <= TOLERANCIA_NULOS


def _objetos_do_plano(proposta: dict) -> dict[str, dict]:
    return {f"{f['system']}/{o['name']}": {"fonte": f, "objeto": o}
            for f in proposta["sources"] for o in f["objects"]}


def metricas_afetadas(plano: dict, objeto: str) -> list[str]:
    """Métricas cujo `input_files` lê o objeto (`tms/tms_entregas` -> `tms/tms_entregas.parquet`)."""
    return sorted(nome for nome, m in plano["metrics"].items()
                  if any(Path(f).with_suffix("").as_posix() == objeto for f in m["input_files"]))


def _ultimo_dia_por_fonte(estado: dict, inventario: dict) -> dict[str, str | None]:
    """Último dia com dado de cada fonte, pelo que a ingestão registrou (sem olhar o simulador).

    TMS: a maior marca `atualizado_em` já carregada. CT-e: a maior pasta de entrega do
    inventário (vale mesmo se a carga escalou e não processou nada), ou a maior já processada.
    O ERP não expõe data de atualização (lacuna `lac-erp-atualizacao`): fica sem sinal.
    """
    marcas = [m for m in (estado.get("marcas") or {}).values() if m]
    pastas = list(inventario.get("cte_pastas") or []) or [
        a.split("/", 1)[0] for a in estado.get("arquivos_cte") or [] if "/" in a]
    return {"tms": max(m[:10] for m in marcas) if marcas else None,
            "cte": max(pastas) if pastas else None,
            "erp": None}


def _pergunta(diag_id: str, n: int, *, topico: str, chave: str, texto: str, bloqueante: bool,
              metricas: list[str], papel: str = "operacao") -> dict:
    # Mesmo formato de uma lacuna do contexto (topic, key, question, blocking), para o envio futuro.
    return {"id": f"{diag_id}-p{n}", "topic": topico, "key": chave, "question": texto, "blocking": bloqueante,
            "affected_metrics": metricas, "responsible_role": papel, "synthetic": True}


def diagnosticar(plano: dict, coleta: dict, relogio: str, diag_id: str) -> dict:
    """Achados, classes e ação. `coleta` = {estado, escalonamentos, inventario} da ingestão."""
    ingestao = plano["ingestion"]
    proposta = ingestao["proposal"]
    as_of = ingestao["window"]["as_of"]
    objetos = _objetos_do_plano(proposta)
    achados: list[dict] = []
    aliases: dict[str, dict[str, list[str]]] = {}
    escalados: set[str] = set()

    for esc in coleta.get("escalonamentos") or []:
        sistema = esc.get("fonte")
        escalados.add(sistema)
        objeto = esc.get("objeto") or f"{sistema}/{esc.get('tabela', '?')}"
        metricas = metricas_afetadas(plano, objeto)
        if esc.get("motivo") == "tabela_ausente":
            achados.append({"classe": "significado", "tipo": "tabela_ausente", "objeto": objeto,
                            "bloqueia": True, "metricas_afetadas": metricas, "evidencia": esc})
            continue
        novas, ausentes = esc.get("novas") or [], esc.get("ausentes") or []
        perfis = esc.get("perfis") or {}
        if len(novas) == 1 and len(ausentes) == 1:
            antigo = (perfis.get("ausentes") or {}).get(ausentes[0])
            novo = (perfis.get("novas") or {}).get(novas[0])
            if perfis_compativeis(antigo, novo):
                achados.append({"classe": "formato", "tipo": "coluna_renomeada", "objeto": objeto,
                                "de": ausentes[0], "para": novas[0], "bloqueia": False,
                                "metricas_afetadas": metricas,
                                "evidencia": {"perfil_antigo": antigo, "perfil_novo": novo}})
                aliases.setdefault(objeto, {})[ausentes[0]] = [novas[0]]
                continue
            motivo = "formato_diferente"
        else:
            motivo = "colunas_sem_par"
        achados.append({"classe": "significado", "tipo": motivo, "objeto": objeto, "novas": novas,
                        "ausentes": ausentes, "bloqueia": True, "metricas_afetadas": metricas,
                        "evidencia": {"perfis": perfis}})

    inventario = coleta.get("inventario") or {}
    planejadas = {o["objeto"]["locator"] for k, o in objetos.items() if k.startswith("erp/")}
    for tabela, colunas in sorted((inventario.get("erp") or {}).items()):
        if tabela not in planejadas:
            achados.append({"classe": "significado", "tipo": "fonte_nova", "objeto": f"erp/{tabela}",
                            "colunas": colunas, "bloqueia": False, "metricas_afetadas": [],
                            "evidencia": {"inventario_carga": inventario.get("carga_tentada")}})

    ultimos = _ultimo_dia_por_fonte(coleta.get("estado") or {}, inventario)
    sistemas = {f["system"]: f for f in proposta["sources"]}
    for sistema, dia in sorted(ultimos.items()):
        if sistema not in sistemas or dia is None or sistema in escalados:
            continue  # sem sinal de data, ou já parada por mudança de esquema
        if dia < relogio:
            achados.append({"classe": "atraso", "tipo": "fonte_atrasada", "objeto": sistema, "ultimo_dia": dia,
                            "relogio": relogio, "latencia_aceitavel": sistemas[sistema]["acceptable_latency"],
                            "bloqueia": False,
                            "metricas_afetadas": sorted({m for k in objetos if k.startswith(sistema + "/")
                                                         for m in metricas_afetadas(plano, k)})})

    com_sinal = [d for s, d in ultimos.items() if s in sistemas and d is not None and s not in escalados]
    corte = min([relogio, *com_sinal])
    bloqueantes = [a for a in achados if a["bloqueia"]]
    if bloqueantes:
        acao = "aguardar_resposta"
    elif corte > as_of or aliases:
        acao = "nova_versao" if corte > as_of else "aguardar_dados"
    else:
        acao = "aguardar_dados" if any(a["classe"] == "atraso" for a in achados) else "nada"

    perguntas = []
    for a in achados:
        if a["classe"] != "significado":
            continue
        n = len(perguntas) + 1
        sistema, nome = a["objeto"].split("/", 1)
        if a["tipo"] == "fonte_nova":
            texto = (f"Chegou uma fonte nova no {sistema.upper()}: a tabela {nome} "
                     f"(colunas: {', '.join(a['colunas'])}). Ela deve mudar algum indicador, por exemplo a "
                     f"completude do OTIF ou o custo por entrega? Se sim, como?")
        elif a["tipo"] == "tabela_ausente":
            texto = f"A tabela {nome} do {sistema.upper()} deixou de existir. Ela foi substituída por outra?"
        elif a["tipo"] == "formato_diferente":
            texto = (f"Em {nome} ({sistema.upper()}), a coluna {a['ausentes'][0]} sumiu e apareceu "
                     f"{a['novas'][0]}, mas com outro formato de valor. É a mesma informação? Se for, "
                     f"qual o formato novo?")
        else:
            texto = (f"O esquema de {nome} ({sistema.upper()}) mudou: novas {a['novas'] or 'nenhuma'}, "
                     f"ausentes {a['ausentes'] or 'nenhuma'}. O que cada coluna nova significa, e o que "
                     f"substitui as ausentes?")
        perguntas.append(_pergunta(diag_id, n, topico=a["tipo"], chave=a["objeto"], texto=texto,
                                   bloqueante=a["bloqueia"], metricas=a["metricas_afetadas"]))

    return {"id": diag_id, "synthetic": True, "rotulo": ROTULO, "project_id": plano["project_id"],
            "plan_version_origem": plano["plan_version"], "as_of_entregue": as_of, "relogio": relogio,
            "ultimo_dia_por_fonte": ultimos, "corte": corte, "achados": achados, "aliases": aliases,
            "acao": acao, "perguntas": perguntas}


def nota_de_manutencao(diag: dict) -> str:
    """Nota acrescentada ao fim do documento de construção da versão nova (gerada por código)."""
    linhas = [f"## Manutenção {diag['id']} (gerada por código, replay sintético)", "",
              f"Janela avançada de {diag['as_of_entregue']} para {diag['corte']}; regras, métricas e "
              f"testes de aceite não mudaram."]
    for a in diag["achados"]:
        if a["classe"] == "formato":
            linhas.append(f"- {a['objeto']}: a coluna {a['de']} passou a chegar como {a['para']} "
                          f"(mesmo formato de valor); a ingestão aceita a troca e o bronze lê as duas.")
        elif a["classe"] == "atraso":
            linhas.append(f"- {a['objeto']}: atrasada (último dia {a['ultimo_dia']}, relógio {a['relogio']}); "
                          f"a janela para no último dia completo.")
        elif a["classe"] == "significado":
            linhas.append(f"- {a['objeto']}: {a['tipo']} sem efeito nesta versão; pergunta aguardando envio.")
    return "\n".join(linhas)


# ---------------------------------------------------------------------------------------
# Coleta (Docker) e aplicação
# ---------------------------------------------------------------------------------------

def _ler(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def coletar(landing: Path) -> dict:
    """O que a ingestão deixou na landing privada: estado, escalonamentos e o último inventário."""
    inventarios = sorted((landing / "_inventario").glob("*.json"))
    estado = landing / "_estado" / "estado.json"
    return {"estado": _ler(estado) if estado.is_file() else {},
            "escalonamentos": [_ler(p) for p in sorted((landing / "_escalonamentos").glob("*.json"))],
            "inventario": _ler(inventarios[-1]) if inventarios else {}}


def _novo_id(prefixo: str) -> str:
    return f"{prefixo}-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(3)}"


def _plano_ativo_aprovado(registro, project_id: str) -> dict:
    linha = registro.plano_ativo(project_id)
    if linha is None or linha["decisao"] != "plano_aprovado":
        raise ErroManutencao("a manutenção parte de uma versão aprovada e ativa do plano")
    plano = json.loads(linha["plano"])
    ing = plano.get("ingestion") or {}
    if ing.get("level") != "n1" or (ing.get("window") or {}).get("kind") != "simulated_as_of":
        raise ErroManutencao("a manutenção em replay exige um plano N1 com janela simulated_as_of")
    return plano


def verificar(registro, project_id: str, *, raiz: Path, fontes: Path, dia_novo: str,
              eventos_replay: dict | None = None) -> dict:
    """Carrega o dia novo do replay e diagnostica. Grava `manutencao/<id>/` e as perguntas."""
    date.fromisoformat(dia_novo)
    plano = _plano_ativo_aprovado(registro, project_id)
    proposta = plano["ingestion"]["proposal"]
    _validar_referencia(proposta)
    as_of = plano["ingestion"]["window"]["as_of"]
    replay = {"base": as_of, **(eventos_replay or {})}
    if replay["base"] != as_of:
        raise ErroManutencao("o replay de manutenção parte do dia entregue")
    diag_id = _novo_id("man")
    pasta = Path(raiz).resolve() / "manutencao" / diag_id
    pasta.mkdir(mode=0o700, parents=True)
    eventos = EmissorEventos(pasta / "eventos.jsonl", diag_id)
    landing = pasta / "landing"
    eventos.emit_event("manutencao", "maintenance_started", "Verificação do dia novo (replay sintético)",
                       project_id=project_id, plan_version=plano["plan_version"], as_of=as_of, dia_novo=dia_novo,
                       eventos_replay={k: v for k, v in replay.items() if k != "base"})
    with tempfile.TemporaryDirectory(dir=pasta, prefix="sim-") as temp:
        secao = Path(temp) / "proposta-ingestao.json"
        secao.write_text(json.dumps(proposta, ensure_ascii=False), encoding="utf-8")
        with replay_de_manutencao(plano["dataset"], Path(fontes).resolve(), Path(temp), dia_novo, replay) as amb:
            cargas = []
            base = executar_ingestao(amb.credenciais, secao, landing, inventario=True)
            if base["codigo"] != 0:
                raise ErroManutencao("a carga que reproduz a entrega anterior não concluiu")
            cargas.append({"dia": amb.dia_atual, "resultado": base["saida"].get("resultado")})
            while amb.dias_restantes:
                ultimo = len(amb.dias_restantes) == 1
                amb.avancar(set(replay.get("atrasar") or ()) if ultimo else set())
                r = executar_ingestao(amb.credenciais, secao, landing, inventario=True)
                cargas.append({"dia": amb.dia_atual, "resultado": r["situacao"] if r["codigo"] else
                               r["saida"].get("resultado")})
                if r["codigo"] == 3:
                    break  # o próximo dia escalaria igual
                if r["codigo"] != 0:
                    raise ErroManutencao("a ingestão do dia novo falhou (sem ser mudança de esquema)")
            relogio = amb.dia_atual
    diag = diagnosticar(plano, coletar(landing), relogio, diag_id)
    diag["cargas"] = cargas
    diag["eventos_replay"] = replay
    (pasta / "diagnostico.json").write_text(json.dumps(diag, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for a in diag["achados"]:
        eventos.emit_event("manutencao", "change_detected", f"{a['classe']}: {a['tipo']} em {a['objeto']}",
                           classe=a["classe"], tipo=a["tipo"], objeto=a["objeto"], bloqueia=a["bloqueia"])
    if diag["perguntas"]:
        registro.registrar_perguntas(project_id, plano["plan_version"], diag_id, diag["perguntas"])
        for p in diag["perguntas"]:
            eventos.emit_event("manutencao", "question_queued", p["question"], pergunta_id=p["id"],
                               bloqueante=p["blocking"])
    eventos.emit_event("manutencao", "maintenance_diagnosed", f"Ação: {diag['acao']}", acao=diag["acao"],
                       corte=diag["corte"])
    return diag


def ler_diagnostico(raiz: Path, diag_id: str) -> dict:
    if not isinstance(diag_id, str) or not RE_ID.fullmatch(diag_id):
        raise ErroManutencao("identificação de diagnóstico inválida")
    arq = Path(raiz).resolve() / "manutencao" / diag_id / "diagnostico.json"
    if not arq.is_file():
        raise ErroManutencao("diagnóstico desconhecido")
    return _ler(arq)


def preparar_versao(registro, diag: dict) -> tuple[dict, dict]:
    """Gera e registra a versão nova. Devolve (plano, resumo do registro com a aprovação herdada)."""
    if diag["acao"] != "nova_versao":
        raise ErroManutencao(f"o diagnóstico não pede versão nova (ação: {diag['acao']})")
    plano = _plano_ativo_aprovado(registro, diag["project_id"])
    if plano["plan_version"] != diag["plan_version_origem"]:
        raise ErroManutencao("o plano ativo mudou depois do diagnóstico; verifique de novo")
    novo = versao_de_manutencao(plano, as_of=diag["corte"], aliases=diag["aliases"], nota=nota_de_manutencao(diag))
    resumo = registro.registrar_manutencao(novo, plano["plan_version"], diag["id"])
    return novo, resumo


def aplicar(registro, raiz: Path, diag_id: str, *, fontes: Path, run_id: str | None = None, cfg=None,
            cliente_llm=None, executar=None) -> dict:
    """Versão nova + execução até a aprovação 2. `executar` existe só para testes (worker falso)."""
    from . import worker

    diag = ler_diagnostico(raiz, diag_id)
    eventos = EmissorEventos(Path(raiz).resolve() / "manutencao" / diag_id / "eventos.jsonl", diag_id)
    novo, resumo = preparar_versao(registro, diag)
    eventos.emit_event("manutencao", "maintenance_replanned", "Versão nova gerada por código",
                       plan_version=novo["plan_version"], origem=diag["plan_version_origem"], as_of=diag["corte"])
    if not resumo["aprovacao_herdada"]:
        eventos.emit_event("manutencao", "approval_requested", "Regras mudaram: a aprovação 1 é humana",
                           diferencas=resumo["diferencas"])
        return {"diagnostico": diag_id, "plano": resumo, "run": None}
    eventos.emit_event("manutencao", "approval_inherited", "Regras iguais: aprovação 1 herdada da versão anterior",
                       plan_version=novo["plan_version"])
    run_id = run_id or f"{diag_id}-run"
    eventos_replay = {**diag["eventos_replay"], "base": diag["as_of_entregue"]}
    run = (executar or worker.executar)(registro, novo, run_id, raiz=raiz, fontes=fontes, cfg=cfg,
                                        cliente_llm=cliente_llm, eventos_replay=eventos_replay,
                                        permitir_janela_parcial=True)
    # O painel lê os eventos do run: registra ali por que esta versão existe.
    do_run = EmissorEventos(Path(raiz).resolve() / "revisao" / run_id / "eventos.jsonl", run_id)
    for a in diag["achados"]:
        do_run.emit_event("manutencao", "change_detected", f"{a['classe']}: {a['tipo']} em {a['objeto']}",
                          diagnostico=diag_id, classe=a["classe"], objeto=a["objeto"])
    do_run.emit_event("manutencao", "approval_inherited", "Aprovação 1 herdada: regras iguais à versão anterior",
                      diagnostico=diag_id, origem=diag["plan_version_origem"])
    eventos.emit_event("manutencao", "maintenance_built", f"Execução {run_id}: {run['state']}", run_id=run_id,
                       state=run["state"])
    return {"diagnostico": diag_id, "plano": resumo, "run": run}
