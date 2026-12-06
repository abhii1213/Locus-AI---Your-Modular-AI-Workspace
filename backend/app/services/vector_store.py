from langchain_chroma import Chroma

from app.config import (
    VECTOR_DB_DIR,
    COLLECTION_NAME
)

from app.services.embeddings import get_embedding_model


def get_vector_store():
    """Create a connection to the persistent ChromaDB collection."""

    embeddings = get_embedding_model()

    vector_store = Chroma(
        collection_name=COLLECTION_NAME,
        embedding_function=embeddings,
        persist_directory=str(VECTOR_DB_DIR)
    )

    return vector_store


def add_documents_to_vector_store(documents):
    """Generate embeddings and store document chunks in ChromaDB."""

    vector_store = get_vector_store()

    # Use our generated chunk IDs as the ChromaDB record IDs.
    chunk_ids = [
        document.metadata["chunk_id"]
        for document in documents
    ]

    vector_store.add_documents(
        documents=documents,
        ids=chunk_ids
    )

    return len(documents)


def search_documents(
    query: str,
    document_id: str,
    k: int = 4
):
    """Retrieve relevant chunks belonging only to the selected PDF."""

    vector_store = get_vector_store()

    results = vector_store.similarity_search(
        query=query,
        k=k,
        filter={
            "document_id": document_id
        }
    )

    return results


def delete_document_chunks(document_id: str):
    """Delete all ChromaDB chunks associated with one uploaded PDF."""

    vector_store = get_vector_store()

    # First retrieve the IDs of all chunks belonging to this PDF.
    stored_records = vector_store.get(
        where={
            "document_id": document_id
        },
        include=["metadatas"]
    )

    chunk_ids = stored_records["ids"]

    # Delete only the matching records, not the entire collection.
    if chunk_ids:

        vector_store.delete(
            ids=chunk_ids
        )

    return len(chunk_ids)