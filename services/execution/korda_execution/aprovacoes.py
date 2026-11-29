"""Registro local do operador. O agente e o contêiner não recebem acesso ao banco."""

import json
import re
import sqlite3
import sys
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path

# A CLI da execução também funciona a partir de services/execution.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "planning"))
from korda_planning import validar_plano


class ErroAprovacao(ValueError):
    """A operação solicitada não está autorizada no estado atual."""


DDL = """
CREATE TABLE IF NOT EXISTS planos (
    id INTEGER PRIMARY KEY,
    project_id TEXT NOT NULL,
    context_id TEXT NOT NULL,
    context_revision INTEGER NOT NULL,
    plan_version TEXT NOT NULL,
    plano TEXT NOT NULL,
    decisao TEXT
);
CREATE TABLE IF NOT EXISTS operador_fontes (
    projeto TEXT PRIMARY KEY, revisao INTEGER NOT NULL, hash TEXT NOT NULL, resumo TEXT NOT NULL, plano_id INTEGER REFERENCES planos(id)
);
CREATE INDEX IF NOT EXISTS idx_planos_projeto ON planos(project_id, id);
CREATE TABLE IF NOT EXISTS runs (
    run_id TEXT PRIMARY KEY,
    plano_id INTEGER NOT NULL REFERENCES planos(id),
    state TEXT NOT NULL,
    manifesto TEXT
);
CREATE TABLE IF NOT EXISTS auditoria (
    id INTEGER PRIMARY KEY,
    plano_id INTEGER NOT NULL REFERENCES planos(id),
    run_id TEXT REFERENCES runs(run_id),
    event TEXT NOT NULL,
    actor TEXT,
    ts TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auditoria_plano ON auditoria(plano_id, id);
CREATE TABLE IF NOT EXISTS perguntas_manutencao (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    plano_id INTEGER NOT NULL REFERENCES planos(id),
    diagnostico TEXT NOT NULL,
    pergunta TEXT NOT NULL,
    estado TEXT NOT NULL,
    decidida_por TEXT,
    ts TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_perguntas_projeto ON perguntas_manutencao(project_id, estado);
"""

# Manutenção: o que uma versão nova pode mudar sem nova aprovação 1 (nada de regra de negócio).
CAMPOS_OPERACIONAIS = {"plan_version", "ingestion", "period", "construction"}
ESTADOS_PERGUNTA = ("aguardando_aprovacao_envio", "aprovada_para_envio", "descartada")


def _sem_aliases(proposta):
    copia = json.loads(_json(proposta))
    for fonte in copia["sources"]:
        for objeto in fonte["objects"]:
            objeto.pop("column_aliases", None)
    return copia


def _aliases(proposta):
    return {f"{f['system']}/{o['name']}": o.get("column_aliases", {})
            for f in proposta["sources"] for o in f["objects"]}


def regras_iguais(antigo, novo):
    """Diferenças que exigem nova aprovação 1 ([] = só mudou o operacional).

    Fora de métricas, regras, tarefas, lacunas, modelos e destino, a versão de manutenção só
    pode avançar a janela simulada, acrescentar renomeações de coluna e acrescentar uma nota
    ao fim do documento de construção.
    """
    diferencas = [f"campo {chave}" for chave in sorted((set(antigo) | set(novo)) - CAMPOS_OPERACIONAIS)
                  if antigo.get(chave) != novo.get(chave)]
    ing_a, ing_n = antigo.get("ingestion"), novo.get("ingestion")
    if not ing_a or not ing_n:
        return diferencas + ["ingestão ausente"]
    if ing_a["level"] != ing_n["level"] or ing_a["window"]["kind"] != ing_n["window"]["kind"]:
        diferencas.append("nível ou tipo de janela da ingestão")
    elif ing_n["window"].get("as_of", "") < ing_a["window"].get("as_of", ""):
        diferencas.append("janela da ingestão recuou")
    prop_a, prop_n = ing_a["proposal"], ing_n["proposal"]
    if (prop_a is None) != (prop_n is None):
        diferencas.append("proposta de ingestão")
    elif prop_a is not None:
        if _sem_aliases(prop_a) != _sem_aliases(prop_n):
            diferencas.append("proposta de ingestão (além de renomeações)")
        novos = _aliases(prop_n)
        for chave, trocas in _aliases(prop_a).items():
            for coluna, nomes in trocas.items():
                if not set(nomes) <= set(novos.get(chave, {}).get(coluna, [])):
                    diferencas.append(f"renomeação removida em {chave}.{coluna}")
    con_a, con_n = antigo.get("construction"), novo.get("construction")
    if con_a is not None:
        if (con_n is None or con_n["model"] != con_a["model"] or con_n["synthetic"] != con_a["synthetic"]
                or not con_n["document"].startswith(con_a["document"].rstrip())):
            diferencas.append("documento de construção (além de nota no fim)")
    elif con_n is not None:
        diferencas.append("seção de construção nova")
    return diferencas


def _json(objeto):
    return json.dumps(objeto, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":"))


def _evento(db, plano_id, run_id, evento, pessoa=None):
    instante = datetime.now(timezone.utc).isoformat()
    db.execute("INSERT INTO auditoria(plano_id,run_id,event,actor,ts) VALUES(?,?,?,?,?)",
               (plano_id, run_id, evento, pessoa, instante))


def _revisor(pessoa, aprovar):
    if not isinstance(pessoa, str) or not pessoa.strip() or type(aprovar) is not bool:
        raise ErroAprovacao("identifique a pessoa e informe uma decisão booleana")
    return pessoa.strip()


def _atual(db, project_id, versao):
    linha = db.execute("SELECT * FROM planos WHERE project_id=? ORDER BY id DESC LIMIT 1", (project_id,)).fetchone()
    if linha is None or linha["plan_version"] != versao:
        raise ErroAprovacao("versão do plano não está ativa para este projeto")
    return linha


def _resumo_plano(linha):
    plano = json.loads(linha["plano"])
    return {
        "project_id": linha["project_id"], "plan_version": linha["plan_version"], "generation": linha["id"],
        "context_revision": linha["context_revision"], "state": linha["decisao"] or plano["state"],
    }


def _invalidar(db, plano_id):
    linhas = db.execute("""
        SELECT run_id FROM runs WHERE plano_id=?
        AND state IN ('executando','aguardando_aprovacao_entrega','entrega_autorizada','entrega_rejeitada')
    """, (plano_id,)).fetchall()
    for linha in linhas:
        db.execute("UPDATE runs SET state='invalidada' WHERE run_id=?", (linha["run_id"],))
        _evento(db, plano_id, linha["run_id"], "invalidada")


def _run(db, run_id):
    linha = db.execute("""
        SELECT r.*, p.project_id, p.plan_version, p.plano, p.decisao
        FROM runs r JOIN planos p ON p.id=r.plano_id WHERE run_id=?
    """, (run_id,)).fetchone()
    if linha is None:
        raise ErroAprovacao("execução desconhecida")
    return linha


def _resumo_run(db, run_id):
    linha = _run(db, run_id)
    eventos = db.execute("""
        SELECT event, actor, ts FROM auditoria WHERE plano_id=? AND (run_id=? OR run_id IS NULL) ORDER BY id
    """, (linha["plano_id"], run_id))
    return {
        "run_id": run_id, "project_id": linha["project_id"], "plan_version": linha["plan_version"],
        "state": linha["state"], "destination": json.loads(linha["plano"])["destination"],
        "manifesto": json.loads(linha["manifesto"]) if linha["manifesto"] is not None else None,
        "history": [dict(evento) for evento in eventos],
    }


class Registro:
    def __init__(self, raiz: Path):
        raiz = Path(raiz)
        raiz.mkdir(parents=True, exist_ok=True)
        self.banco = raiz / "registro.sqlite3"
        with closing(self._conectar()) as db:
            db.executescript(DDL)

    def _conectar(self):
        db = sqlite3.connect(self.banco, timeout=30, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        return db

    @contextmanager
    def _escrita(self):
        with closing(self._conectar()) as db:
            with db:
                db.execute("BEGIN IMMEDIATE")
                yield db

    @staticmethod
    def _conferir_vinculo(db, plano):
        # Uma raiz usada pelo painel tem uma revisão de entrevista congelada.
        # Uma CLI na mesma raiz deve respeitar a mesma revogação.
        vinculo = db.execute("SELECT * FROM operador_fontes WHERE projeto=?", (plano["project_id"],)).fetchone()
        if vinculo:
            origem = json.loads(vinculo["resumo"])
            referencia = f"whatsapp/v0.2.0:{vinculo['revisao']}:{vinculo['hash']}"
            if (origem["estado"] != "pronto" or plano["context_id"] != origem["context_id"]
                    or plano["context_revision"] != vinculo["revisao"] or not plano["sources"]
                    or any(f["version"] != referencia for f in plano["sources"])):
                raise ErroAprovacao("o plano diverge da revisão de entrevista ativa neste registro")

    def registrar(self, plano):
        """Ativa exatamente este documento. Reenviar a versão já ativa é idempotente."""
        plano = json.loads(_json(plano))
        validar_plano(plano)
        with self._escrita() as db:
            self._conferir_vinculo(db, plano)
            return self._registrar_validado(db, plano)

    def registrar_manutencao(self, plano, versao_origem, diagnostico_id):
        """Registra a versão gerada pela manutenção a partir da versão aprovada `versao_origem`.

        A aprovação 1 é herdada **só** se `regras_iguais` não achar diferença de regra; senão a
        versão fica aguardando a decisão humana. A aprovação 2 nunca é herdada.
        Devolve o resumo do plano, com `aprovacao_herdada` e as `diferencas` encontradas.
        """
        plano = json.loads(_json(plano))
        validar_plano(plano)
        if not isinstance(diagnostico_id, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", diagnostico_id):
            raise ErroAprovacao("identificação de diagnóstico inválida")
        with self._escrita() as db:
            self._conferir_vinculo(db, plano)
            origem = _atual(db, plano["project_id"], versao_origem)
            if origem["decisao"] != "plano_aprovado":
                raise ErroAprovacao("a manutenção parte apenas da versão aprovada e ativa")
            if origem["plan_version"] == plano["plan_version"]:
                raise ErroAprovacao("a manutenção não gerou uma versão diferente")
            diferencas = regras_iguais(json.loads(origem["plano"]), plano)
            resumo = self._registrar_validado(db, plano)
            linha = _atual(db, plano["project_id"], plano["plan_version"])
            _evento(db, linha["id"], None, f"versao_de_manutencao:{diagnostico_id}")
            herdada = not diferencas and plano["state"] == "aguardando_aprovacao"
            if herdada:
                db.execute("UPDATE planos SET decisao='plano_aprovado' WHERE id=?", (linha["id"],))
                _evento(db, linha["id"], None, "aprovacao_herdada_manutencao",
                        f"korda-manutencao (regras iguais a {versao_origem[:16]})")
                resumo = _resumo_plano(_atual(db, plano["project_id"], plano["plan_version"]))
            return {**resumo, "aprovacao_herdada": herdada, "diferencas": diferencas}

    def plano_ativo(self, project_id):
        """Somente leitura: {plan_version, decisao, plano (texto JSON)} da versão ativa, ou None."""
        with closing(self._conectar()) as db:
            linha = db.execute("SELECT plan_version, decisao, plano FROM planos WHERE project_id=? "
                               "ORDER BY id DESC LIMIT 1", (project_id,)).fetchone()
            return dict(linha) if linha is not None else None

    def registrar_perguntas(self, project_id, plan_version, diagnostico_id, perguntas):
        """Guarda as perguntas de um diagnóstico para aprovação de envio (idempotente por id)."""
        with self._escrita() as db:
            linha = _atual(db, project_id, plan_version)
            agora = datetime.now(timezone.utc).isoformat()
            for pergunta in perguntas:
                if db.execute("SELECT 1 FROM perguntas_manutencao WHERE id=?", (pergunta["id"],)).fetchone():
                    continue
                db.execute("""INSERT INTO perguntas_manutencao(id,project_id,plano_id,diagnostico,pergunta,estado,ts)
                              VALUES(?,?,?,?,?,'aguardando_aprovacao_envio',?)""",
                           (pergunta["id"], project_id, linha["id"], diagnostico_id, _json(pergunta), agora))
                _evento(db, linha["id"], None, f"pergunta_registrada:{pergunta['id']}")
        return self.perguntas(project_id)

    def perguntas(self, project_id, estado=None):
        if estado is not None and estado not in ESTADOS_PERGUNTA:
            raise ErroAprovacao("estado de pergunta desconhecido")
        with closing(self._conectar()) as db:
            linhas = db.execute("""SELECT * FROM perguntas_manutencao WHERE project_id=? AND (? IS NULL OR estado=?)
                                   ORDER BY ts, id""", (project_id, estado, estado)).fetchall()
            return [{"id": l["id"], "diagnostico": l["diagnostico"], "estado": l["estado"],
                     "decidida_por": l["decidida_por"], "pergunta": json.loads(l["pergunta"])} for l in linhas]

    def decidir_pergunta(self, pergunta_id, pessoa, aprovar: bool):
        """Uma pessoa libera (ou descarta) o envio. O envio em si não é feito aqui."""
        pessoa = _revisor(pessoa, aprovar)
        with self._escrita() as db:
            linha = db.execute("SELECT * FROM perguntas_manutencao WHERE id=?", (pergunta_id,)).fetchone()
            if linha is None:
                raise ErroAprovacao("pergunta desconhecida")
            if linha["estado"] != "aguardando_aprovacao_envio":
                raise ErroAprovacao("a pergunta já foi decidida")
            estado = "aprovada_para_envio" if aprovar else "descartada"
            db.execute("UPDATE perguntas_manutencao SET estado=?, decidida_por=? WHERE id=?",
                       (estado, pessoa, pergunta_id))
            _evento(db, linha["plano_id"], None, f"pergunta_{estado}:{pergunta_id}", pessoa)
        return next(p for p in self.perguntas(linha["project_id"]) if p["id"] == pergunta_id)

    def _registrar_validado(self, db, plano):
        """Usa a mesma transação para registrar o plano e, no painel, sua revisão de origem."""
        projeto = plano["project_id"]
        atual = db.execute("SELECT * FROM planos WHERE project_id=? ORDER BY id DESC LIMIT 1", (projeto,)).fetchone()
        if atual and atual["plan_version"] == plano["plan_version"] and atual["decisao"] != "contexto_substituido":
            return _resumo_plano(atual)
        maior = db.execute("SELECT MAX(context_revision) FROM planos WHERE project_id=? AND context_id=?",
                           (projeto, plano["context_id"])).fetchone()[0]
        if maior is not None and plano["context_revision"] < maior:
            raise ErroAprovacao("revisão de contexto anterior à já registrada")
        if atual:
            _invalidar(db, atual["id"])
            _evento(db, atual["id"], None, "versao_substituida")
        cursor = db.execute("""
            INSERT INTO planos(project_id,context_id,context_revision,plan_version,plano) VALUES(?,?,?,?,?)
        """, (projeto, plano["context_id"], plano["context_revision"], plano["plan_version"], _json(plano)))
        _evento(db, cursor.lastrowid, None, "plano_registrado")
        return _resumo_plano(_atual(db, projeto, plano["plan_version"]))

    def decidir_plano(self, project_id, plan_version, pessoa, aprovar: bool):
        pessoa = _revisor(pessoa, aprovar)
        with self._escrita() as db:
            linha = _atual(db, project_id, plan_version)
            if linha["decisao"] == "contexto_substituido":
                raise ErroAprovacao("a revisão de entrevista deste plano já foi substituída")
            plano = json.loads(linha["plano"])
            if aprovar and plano["state"] != "aguardando_aprovacao":
                raise ErroAprovacao("o plano ainda está em rascunho")
            decisao = "plano_aprovado" if aprovar else "plano_rejeitado"
            if not aprovar:
                _invalidar(db, linha["id"])
            db.execute("UPDATE planos SET decisao=? WHERE id=?", (decisao, linha["id"]))
            _evento(db, linha["id"], None, decisao, pessoa)
            return _resumo_plano(_atual(db, project_id, plan_version))

    def iniciar(self, project_id, plan_version, run_id):
        if not isinstance(run_id, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", run_id):
            raise ErroAprovacao("run_id inválido")
        with self._escrita() as db:
            linha = _atual(db, project_id, plan_version)
            plano = json.loads(linha["plano"])
            if linha["decisao"] != "plano_aprovado" or plano["state"] != "aguardando_aprovacao":
                raise ErroAprovacao("execução exige aprovação humana da versão ativa")
            if plano["destination"] is None or plano["cost_estimate_brl_cents"] is None:
                raise ErroAprovacao("confirme o destino e a estimativa de custo em uma nova versão do plano")
            if db.execute("SELECT 1 FROM runs WHERE run_id=?", (run_id,)).fetchone():
                raise ErroAprovacao("run_id já reservado")
            db.execute("INSERT INTO runs(run_id,plano_id,state) VALUES(?,?,'executando')", (run_id, linha["id"]))
            _evento(db, linha["id"], run_id, "executando")
            return _resumo_run(db, run_id)

    def finalizar(self, run_id, *, aprovado: bool, manifesto: dict | None = None):
        """O worker confiável informa o resultado dos testes e o inventário dos artefatos."""
        if type(aprovado) is not bool or (aprovado and (not isinstance(manifesto, dict) or not manifesto)):
            raise ErroAprovacao("execução validada exige manifesto não vazio")
        if not aprovado and manifesto is not None:
            raise ErroAprovacao("uma execução com falha não produz manifesto para promoção")
        texto = _json(manifesto) if manifesto is not None else None
        with self._escrita() as db:
            linha = _run(db, run_id)
            if linha["state"] != "executando":
                raise ErroAprovacao("execução não está ativa")
            estado = "aguardando_aprovacao_entrega" if aprovado else "falhou"
            db.execute("UPDATE runs SET state=?, manifesto=? WHERE run_id=?", (estado, texto, run_id))
            _evento(db, linha["plano_id"], run_id, estado)
            return _resumo_run(db, run_id)

    def decidir_entrega(self, run_id, pessoa, aprovar: bool):
        pessoa = _revisor(pessoa, aprovar)
        with self._escrita() as db:
            linha = _run(db, run_id)
            if linha["state"] not in {"aguardando_aprovacao_entrega", "entrega_autorizada", "entrega_rejeitada"}:
                raise ErroAprovacao("decisão de entrega exige uma execução validada na versão ativa")
            estado = "entrega_autorizada" if aprovar else "entrega_rejeitada"
            db.execute("UPDATE runs SET state=? WHERE run_id=?", (estado, run_id))
            _evento(db, linha["plano_id"], run_id, estado, pessoa)
            return _resumo_run(db, run_id)

    @staticmethod
    def _entrega(db, run_id, destino):
        linha = _run(db, run_id)
        if linha["state"] != "entrega_autorizada" or linha["decisao"] != "plano_aprovado":
            raise ErroAprovacao("entrega exige segunda aprovação para esta execução")
        if json.loads(linha["plano"])["destination"] != destino:
            raise ErroAprovacao("destino diverge da versão autorizada")
        return linha

    def autorizar_destino(self, run_id, destino):
        """Consulta pontual para revisão. A publicação deve usar promover()."""
        with closing(self._conectar()) as db:
            return json.loads(self._entrega(db, run_id, destino)["manifesto"])

    @contextmanager
    def promover(self, run_id, destino):
        """Serializa autorização, escrita externa pelo host e registro de promoção."""
        with self._escrita() as db:
            linha = self._entrega(db, run_id, destino)
            yield json.loads(linha["manifesto"])
            db.execute("UPDATE runs SET state='promovida' WHERE run_id=?", (run_id,))
            _evento(db, linha["plano_id"], run_id, "promovida")

    def plano_da_execucao(self, run_id):
        """Somente leitura: o documento exato da versão que esta execução seguiu (para a entrega)."""
        with closing(self._conectar()) as db:
            return json.loads(_run(db, run_id)["plano"])

    def consultar(self, run_id):
        with closing(self._conectar()) as db:
            db.execute("BEGIN")
            return _resumo_run(db, run_id)
