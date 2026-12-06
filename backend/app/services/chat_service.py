import json
import uuid
from datetime import datetime, timezone

from app.database.db import get_connection


def current_timestamp():
    return datetime.now(timezone.utc).isoformat()


def create_conversation(document_id: str = None, mode: str = "documind"):
    """Create a conversation for either DocuMind or the LLM Chat workspace."""
    if mode not in {"documind", "llm_chat", "web_search"}:
        raise ValueError("Unsupported conversation mode.")
    if mode == "documind" and not document_id:
        raise ValueError("DocuMind conversations require a document_id.")
    if mode == "llm_chat":
        document_id = None

    conversation_id = str(uuid.uuid4())
    timestamp = current_timestamp()

    with get_connection() as connection:
        connection.execute("""
            INSERT INTO conversations (id, mode, document_id, title, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (conversation_id, mode, document_id, "New conversation", timestamp, timestamp))

    return get_conversation(conversation_id)


def get_conversation(conversation_id: str):
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM conversations WHERE id = ?", (conversation_id,)
        ).fetchone()
    return dict(row) if row else None


def list_conversations(document_id: str = None, mode: str = None):
    query = "SELECT * FROM conversations WHERE 1 = 1"
    params = []
    if mode:
        query += " AND mode = ?"
        params.append(mode)
    if document_id is not None:
        query += " AND document_id = ?"
        params.append(document_id)
    query += " ORDER BY updated_at DESC"

    with get_connection() as connection:
        rows = connection.execute(query, params).fetchall()
    return [dict(row) for row in rows]


def update_conversation_title(conversation_id: str, title: str):
    clean_title = " ".join(title.strip().split())[:60] or "New conversation"
    with get_connection() as connection:
        connection.execute(
            "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?",
            (clean_title, current_timestamp(), conversation_id)
        )
    return get_conversation(conversation_id)


def add_message(conversation_id: str, role: str, content: str, sources=None):
    message_id = str(uuid.uuid4())
    timestamp = current_timestamp()
    sources_json = json.dumps(sources or [])

    with get_connection() as connection:
        connection.execute("""
            INSERT INTO messages (id, conversation_id, role, content, sources, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (message_id, conversation_id, role, content, sources_json, timestamp))
        connection.execute(
            "UPDATE conversations SET updated_at = ? WHERE id = ?",
            (timestamp, conversation_id)
        )

    return {
        "id": message_id,
        "conversation_id": conversation_id,
        "role": role,
        "content": content,
        "sources": sources or [],
        "created_at": timestamp
    }


def get_messages(conversation_id: str):
    with get_connection() as connection:
        rows = connection.execute("""
            SELECT * FROM messages
            WHERE conversation_id = ?
            ORDER BY created_at ASC, rowid ASC
        """, (conversation_id,)).fetchall()

    messages = []
    for row in rows:
        item = dict(row)
        try:
            item["sources"] = json.loads(item["sources"] or "[]")
        except (TypeError, json.JSONDecodeError):
            item["sources"] = []
        messages.append(item)
    return messages


def delete_conversation(conversation_id: str):
    with get_connection() as connection:
        cursor = connection.execute(
            "DELETE FROM conversations WHERE id = ?", (conversation_id,)
        )
        return cursor.rowcount > 0
