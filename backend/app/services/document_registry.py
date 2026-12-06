# This file acts as a lightweight JSON database (a "document registry") that keeps track of every PDF you upload into your RAG app.

import json

from datetime import datetime, timezone
from threading import Lock

from app.config import DOCUMENT_REGISTRY_PATH


# Prevent simultaneous registry writes from overlapping.
registry_lock = Lock()


def load_documents():
    """Load all registered documents from the JSON file."""

    with registry_lock:

        # Return an empty list when the registry hasn't been created yet.
        if not DOCUMENT_REGISTRY_PATH.exists():
            return []

        with open(DOCUMENT_REGISTRY_PATH, "r", encoding="utf-8") as file:
            return json.load(file)


def save_documents(documents):
    """Save the complete document list to the JSON file."""

    with registry_lock:

        # Write to a temporary file first to reduce the risk of a
        # partially written registry if the process is interrupted.
        temporary_path = DOCUMENT_REGISTRY_PATH.with_suffix(".tmp")

        with open(temporary_path, "w", encoding="utf-8") as file:
            json.dump(documents, file, indent=4)

        # Replace the old registry with the completed temporary file.
        temporary_path.replace(DOCUMENT_REGISTRY_PATH)


def register_document(
    document_id: str,
    filename: str,
    total_chunks: int
):
    """Add a successfully processed PDF to the registry."""

    documents = load_documents()

    document_record = {
        "document_id": document_id,
        "filename": filename,
        "total_chunks": total_chunks,
        "uploaded_at": datetime.now(timezone.utc).isoformat()
    }

    documents.append(document_record)

    save_documents(documents)

    return document_record


def get_document(document_id: str):
    """Find a document using its unique ID."""

    documents = load_documents()

    for document in documents:

        if document["document_id"] == document_id:
            return document

    return None


def remove_document_record(document_id: str):
    """Remove a document from the JSON registry."""

    documents = load_documents()

    updated_documents = [
        document
        for document in documents
        if document["document_id"] != document_id
    ]

    save_documents(updated_documents)