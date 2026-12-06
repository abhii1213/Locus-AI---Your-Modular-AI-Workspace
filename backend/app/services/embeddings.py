from langchain_ollama import OllamaEmbeddings

from app.config import (
    OLLAMA_BASE_URL,
    EMBEDDING_MODEL
)


def get_embedding_model():

    embeddings = OllamaEmbeddings(
        model=EMBEDDING_MODEL,
        base_url=OLLAMA_BASE_URL
    )

    return embeddings