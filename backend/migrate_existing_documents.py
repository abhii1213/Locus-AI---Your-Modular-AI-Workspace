from datetime import datetime, timezone

from app.config import UPLOAD_DIR

from app.services.vector_store import get_vector_store

from app.services.document_registry import (
    save_documents
)


def migrate_existing_documents():
    """Rebuild the document registry from existing ChromaDB metadata."""

    vector_store = get_vector_store()

    # Retrieve metadata for all chunks currently stored in ChromaDB.
    stored_records = vector_store.get(
        include=["metadatas"]
    )

    metadatas = stored_records["metadatas"] or []

    # Group chunks by their original document ID.
    document_groups = {}

    for metadata in metadatas:

        document_id = metadata.get("document_id")

        if not document_id:
            continue

        if document_id not in document_groups:

            document_groups[document_id] = {
                "filename": metadata.get("source", "Unknown.pdf"),
                "total_chunks": 0
            }

        document_groups[document_id]["total_chunks"] += 1

    migrated_documents = []

    for document_id, details in document_groups.items():

        # The original upload was saved using the document UUID.
        pdf_path = UPLOAD_DIR / f"{document_id}.pdf"

        # Skip records whose original PDF is no longer available.
        if not pdf_path.exists():
            print(f"Skipping missing PDF: {details['filename']}")
            continue

        # Use the PDF's filesystem modification time as an approximate
        # upload date because the original upload date wasn't recorded.
        modified_time = datetime.fromtimestamp(
            pdf_path.stat().st_mtime,
            tz=timezone.utc
        ).isoformat()

        migrated_documents.append({
            "document_id": document_id,
            "filename": details["filename"],
            "total_chunks": details["total_chunks"],
            "uploaded_at": modified_time
        })

    # Save all reconstructed document records.
    save_documents(migrated_documents)

    print(f"Migration completed: {len(migrated_documents)} documents found.")

    for document in migrated_documents:
        print(
            f"- {document['filename']} "
            f"({document['total_chunks']} chunks)"
        )


if __name__ == "__main__":
    migrate_existing_documents()