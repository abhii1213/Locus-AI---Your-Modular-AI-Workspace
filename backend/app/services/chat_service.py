import json
import uuid

from datetime import datetime, timezone

from app.database.db import get_connection


def current_timestamp():
    """Return the current UTC timestamp in ISO format."""

    return datetime.now(timezone.utc).isoformat()


def create_conversation(document_id: str):
    """Create a new conversation associated with a PDF."""

    conversation_id = str(uuid.uuid4())
    timestamp = current_timestamp()

    with get_connection() as connection:

        connection.execute(
            """
            INSERT INTO conversations (
                id,
                document_id,
                title,
                created_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                conversation_id,
                document_id,
                "New conversation",
                timestamp,
                timestamp
            )
        )

        connection.commit()

    return get_conversation(conversation_id)


def get_conversation(conversation_id: str):
    """Retrieve a single conversation by its ID."""

    with get_connection() as connection:

        row = connection.execute(
            """
            SELECT *
            FROM conversations
            WHERE id = ?
            """,
            (conversation_id,)
        ).fetchone()

    return dict(row) if row else None


def list_conversations(document_id: str = None):
    """Return conversations, optionally filtered by document ID."""

    with get_connection() as connection:

        if document_id:

            rows = connection.execute(
                """
                SELECT *
                FROM conversations
                WHERE document_id = ?
                ORDER BY updated_at DESC
                """,
                (document_id,)
            ).fetchall()

        else:

            rows = connection.execute(
                """
                SELECT *
                FROM conversations
                ORDER BY updated_at DESC
                """
            ).fetchall()

    return [dict(row) for row in rows]


def update_conversation_title(
    conversation_id: str,
    title: str
):
    """Set the conversation title using its first question."""

    # Keep titles short enough to display in the sidebar.
    title = title.strip().replace("\n", " ")[:60]

    with get_connection() as connection:

        connection.execute(
            """
            UPDATE conversations
            SET title = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                title or "New conversation",
                current_timestamp(),
                conversation_id
            )
        )

        connection.commit()


def add_message(
    conversation_id: str,
    role: str,
    content: str,
    sources: list = None
):
    """Save a user or assistant message in SQLite."""

    message_id = str(uuid.uuid4())
    timestamp = current_timestamp()

    # Convert source information into JSON for database storage.
    sources_json = json.dumps(sources or [])

    with get_connection() as connection:

        connection.execute(
            """
            INSERT INTO messages (
                id,
                conversation_id,
                role,
                content,
                sources,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                message_id,
                conversation_id,
                role,
                content,
                sources_json,
                timestamp
            )
        )

        # Update the conversation's last activity timestamp.
        connection.execute(
            """
            UPDATE conversations
            SET updated_at = ?
            WHERE id = ?
            """,
            (
                timestamp,
                conversation_id
            )
        )

        connection.commit()

    return {
        "id": message_id,
        "conversation_id": conversation_id,
        "role": role,
        "content": content,
        "sources": sources or [],
        "created_at": timestamp
    }


def get_messages(conversation_id: str):
    """Retrieve all messages belonging to a conversation."""

    with get_connection() as connection:

        rows = connection.execute(
            """
            SELECT *
            FROM messages
            WHERE conversation_id = ?
            ORDER BY created_at ASC, rowid ASC
            """,
            (conversation_id,)
        ).fetchall()

    messages = []

    for row in rows:

        message = dict(row)

        # Convert stored JSON source information back into a list.
        message["sources"] = json.loads(
            message["sources"] or "[]"
        )

        messages.append(message)

    return messages


def delete_conversation(conversation_id: str):
    """Delete a conversation and its messages."""

    with get_connection() as connection:

        cursor = connection.execute(
            """
            DELETE FROM conversations
            WHERE id = ?
            """,
            (conversation_id,)
        )

        connection.commit()

        return cursor.rowcount > 0