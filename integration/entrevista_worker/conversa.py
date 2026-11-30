"""Imprime a entrevista sintética da 01 como uma conversa de WhatsApp, sem custo.

Usa o organizador e o entrevistador reais com o provedor de teste do roteiro: nenhuma
chamada a LLM, Meta ou Deepgram. Serve para revisar o texto das mensagens do bot.

    PYTHONPATH=services/context python -m integration.entrevista_worker.conversa
"""

from .roteiro import revisoes_em_memoria

NOMES = {"dados": "Dados", "operacao": "Operação", "financeiro": "Financeiro"}


def main():
    conversa = []
    revisoes_em_memoria(conversa=conversa)
    atual = None
    for papel, recebida, resposta in conversa:
        if papel != atual:
            atual = papel
            print(f"\n{'=' * 60}\nConversa com {NOMES.get(papel, papel)} (participante sintético)\n{'=' * 60}")
        print(f"\n👤 {recebida}")
        print("\n🤖 " + (resposta or "(sem resposta)").replace("\n", "\n   "))


if __name__ == "__main__":
    main()
