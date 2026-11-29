"""Perfil de formato de uma coluna, sem guardar valores (para a manutenção comparar colunas).

Cada valor vira uma classe de formato. O perfil traz só contagens: quantos valores, quantos
nulos e quantos de cada classe. Serve para o worker decidir, em código, se uma coluna nova
tem o mesmo formato de uma coluna que sumiu (renomeação) sem ver os dados.
"""

from __future__ import annotations

import re

CLASSES = (
    ("inteiro", re.compile(r"-?\d+")),
    ("decimal", re.compile(r"-?\d+[.,]\d+")),
    ("data_iso", re.compile(r"\d{4}-\d{2}-\d{2}")),
    ("data_hora_iso", re.compile(r"\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?([.,]\d+)?([+-]\d{2}:?\d{2}|Z)?")),
    ("data_br", re.compile(r"\d{2}/\d{2}/\d{4}")),
    ("data_hora_br", re.compile(r"\d{2}/\d{2}/\d{4} \d{2}:\d{2}(:\d{2})?")),
    ("data_br_curta", re.compile(r"\d{2}/\d{2}/\d{2}")),
)
LIMITE = 5000  # valores considerados por coluna


def classe(valor) -> str:
    if valor is None:
        return "nulo"
    texto = str(valor).strip()
    if not texto:
        return "nulo"
    for nome, padrao in CLASSES:
        if padrao.fullmatch(texto):
            return nome
    return "texto"


def perfil(valores) -> dict:
    contagem: dict[str, int] = {}
    n = 0
    for valor in valores:
        if n >= LIMITE:
            break
        n += 1
        c = classe(valor)
        contagem[c] = contagem.get(c, 0) + 1
    return {"n": n, "nulos": contagem.pop("nulo", 0), "classes": dict(sorted(contagem.items()))}
