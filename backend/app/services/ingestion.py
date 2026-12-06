from uuid import uuid4

from app.services.document_loader import load_pdf
from app.services.text_splitter import split_documents
from app.services.vector_store import add_documents_to_vector_store


def process_pdf(
    file_path: str,
    original_filename: str,
    document_id: str
):

    # 1. Extract text from PDF
    documents = load_pdf(file_path)

    if not documents:
        raise ValueError("No content found in the PDF.")

    # 2. Split documents into smaller chunks
    chunks = split_documents(documents)

    if not chunks:
        raise ValueError("No text chunks generated.")

    # 3. Add metadata to every chunk
    for chunk in chunks:

        page = chunk.metadata.get("page", 0)

        chunk.metadata.update({
            "source": original_filename,
            "document_id": document_id,
            "page_number": int(page) + 1,
            "chunk_id": str(uuid4())
        })

    # 4. Store chunks in ChromaDB
    total_chunks = add_documents_to_vector_store(chunks)

    return total_chunks