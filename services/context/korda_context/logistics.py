"""Perguntas de captura da demonstração. Uma opção descreve uma regra possível, nunca um valor padrão."""
from dataclasses import dataclass
import unicodedata


@dataclass(frozen=True)
class Field:
    topic: str
    question: str
    choices: tuple
    claim_kind: str = "rule"
    note: str = ""
    subject: str = ""
    # A nota também entra na confirmação quando descreve o que está sendo confirmado (ex.: colunas).
    confirm_note: bool = False

    @property
    def kind(self):
        return "source" if self.topic == "fontes" else self.claim_kind

    def ask(self):
        """Pergunta no formato do WhatsApp: pergunta em negrito, uma opção por linha."""
        convite = ("Se for assim também na sua empresa, responda:" if len(self.choices) == 1
                   else "Responda com a frase que mais combina:")
        opcoes = "\n".join(f"• {label}" for label, _ in self.choices)
        parts = [f"*{self.question}*", self.note, f"{convite}\n{opcoes}",
                 "Se for diferente, explique com suas palavras. Se não souber, é só dizer: eu deixo anotado para revisão."]
        return "\n\n".join(part for part in parts if part)


# Os rótulos são a resposta exata aceita sem LLM e viram o enunciado da afirmação.
# Os valores são o contrato com o planejador e não mudam com o texto.
FIELDS = {
    "grain": Field("fontes", "Nos seus registros, como as entregas aparecem para cada pedido?", (
        ("Uma entrega por pedido", "uma_entrega_por_pedido"),), subject="Entregas por pedido"),
    "quantity_unit": Field("fontes", "As quantidades pedidas e entregues são contadas em quê?", (
        ("Contamos as quantidades em volumes", "volumes"),),
        note="Por exemplo: volumes (caixas, pacotes), quilos ou unidades.", subject="Unidade das quantidades"),
    "timezone": Field("fontes", "As datas de entrega ficam registradas em qual fuso horário?", (
        ("Usamos o horário de São Paulo", "America/Sao_Paulo"),), subject="Fuso horário das datas"),
    "freight_link": Field("fontes", "Como vocês ligam uma entrega ao pedido e ao documento do frete (CT-e)?", (
        ("Pelo número do pedido e pela chave da nota fiscal", "TMS.nr_ped = ERP.cd_ped; ERP.ch_nfe = CT-e.infNFe/chave"),),
        note="Nos arquivos de exemplo, o número do pedido no TMS (nr_ped) é o mesmo código do pedido no ERP (cd_ped), "
             "e a chave da nota fiscal do pedido (ch_nfe) aparece dentro do CT-e.",
        subject="Ligação entre entrega, pedido e frete", confirm_note=True),
    "deduplicar_cte": Field("frete_deduplicacao",
        "Às vezes o mesmo CT-e (o documento do frete) aparece duas vezes nos arquivos. Como vocês contam esse frete?", (
        ("Contamos apenas uma vez por chave do CT-e", True), ("Contamos cada cópia do CT-e", False)),
        subject="CT-e repetido"),
    "excluir_cancelados": Field("frete_cancelamento", "E quando um CT-e é cancelado, o valor dele entra no custo do frete?", (
        ("Excluímos o CT-e cancelado", True), ("Incluímos o CT-e cancelado", False)), subject="CT-e cancelado"),
    "excluir_tipos_viagem": Field("frete_elegibilidade",
        "Todas as viagens entram na conta do frete e do prazo de entrega, ou alguma fica de fora?", (
        ("Todos os tipos de viagem entram", []), ("Excluímos as viagens de transferência", ["TRF"])),
        note="Por exemplo, viagens de transferência entre depósitos (TRF).", subject="Viagens que entram na conta"),
    "rateio_cte": Field("frete_rateio",
        "Quando um mesmo frete (CT-e) leva mercadoria de vários pedidos, como vocês dividem o valor entre eles?", (
        ("Pelo peso expedido de cada pedido", "peso"), ("Pelo volume de cada pedido", "volume"),
        ("Pelo valor da mercadoria de cada pedido", "valor")), subject="Divisão do frete entre pedidos"),
    "no_prazo": Field("otif_prazo", "Até quando uma entrega conta como feita no prazo?", (
        ("Até o dia previsto, inclusive", "data(dt_realizada) <= data prevista"),), subject="Entrega no prazo"),
    "completo": Field("otif_completude", "Quando vocês consideram que uma entrega chegou completa?", (
        ("Quando chegam todos os volumes pedidos ou mais", "qt_entregue >= qt_itens"),), subject="Entrega completa"),
    "sem_data_realizada": Field("otif_data_ausente",
        "Se uma entrega não tem a data em que foi feita, como ela conta no OTIF (entregas no prazo e completas)?", (
        ("Conta como falha no OTIF", "falha"), ("Fica fora do cálculo de OTIF", "excluir")),
        subject="Entrega sem data de realização"),
    "prazo_conta_sabado": Field("otif_sabado", "Nos prazos contados em dias úteis, o sábado conta?", (
        ("Sábado conta como dia útil", True), ("Sábado não conta como dia útil", False)), subject="Sábado no prazo"),
    "ocupacao_unidade": Field("ocupacao_unidade",
        "Para saber quanto do caminhão foi ocupado, vocês comparam a carga com a capacidade em quê?", (
        ("Comparamos o peso em quilos", "kg"), ("Comparamos o volume em metros cúbicos", "m3")),
        subject="Unidade da ocupação"),
}


# Tópicos adicionais no projeto padrão da CLI. Dependem de declaração e confirmação próprias.
SUPPLEMENTARY = {
    "agregacao_ocupacao": Field("ocupacao_agregacao", "Para calcular a ocupação da frota como um todo, como vocês juntam as viagens?", (
        ("Somando a carga e a capacidade de todas as viagens, inclusive as vazias",
         "soma_carga_por_viagem_dividida_pela_soma_capacidade_incluindo_vazias"),), subject="Ocupação da frota"),
    "restricoes_adicionais": Field("restricoes", "Tem mais alguma regra ou restrição que o plano precisa respeitar?", (
        ("Não há restrição adicional para este lote", "nenhuma_restricao_adicional"),), "constraint",
        subject="Outras restrições"),
}


def vocabulary(required_topics):
    if not enabled(required_topics):
        return {}
    return {**FIELDS, **{key: field for key, field in SUPPLEMENTARY.items() if field.topic in required_topics}}


def enabled(required_topics):
    return all(field.topic in required_topics for field in FIELDS.values())


def choice(field, text):
    def normalized(value):
        words = unicodedata.normalize("NFKD", value.casefold().strip().rstrip(".!"))
        return " ".join("".join(c for c in words if not unicodedata.combining(c)).split())

    reply = normalized(text)
    return next(((label, value) for label, value in field.choices if normalized(label) == reply), None)
