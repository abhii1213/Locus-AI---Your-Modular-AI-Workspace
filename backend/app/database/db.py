import sqlite3
from contextlib import contextmanager
from app.config import CHAT_DATABASE_PATH


@contextmanager
def get_connection():
    """Open a SQLite connection and always close it after use."""
    connection = sqlite3.connect(CHAT_DATABASE_PATH, timeout=30)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _migrate_conversation_schema():
    """Add workspace mode and allow document_id to be NULL for normal LLM chats.

    Both tables are rebuilt together so the messages foreign key continues to
    point to the final conversations table. Existing rows become DocuMind chats.
    """
    connection = sqlite3.connect(CHAT_DATABASE_PATH, timeout=30)
    try:
        connection.execute("PRAGMA foreign_keys = OFF")
        connection.execute("BEGIN")

        conversation_columns = {
            row[1]: row for row in connection.execute(
                "PRAGMA table_info(conversations)"
            ).fetchall()
        }

        # A fresh database has no conversations table yet; initialize_database
        # creates the current schema directly in that case.
        if not conversation_columns:
            connection.commit()
            return

        has_mode = "mode" in conversation_columns
        document_id_not_null = bool(conversation_columns.get("document_id", (None, None, None, 0))[3])

        if has_mode and not document_id_not_null:
            connection.commit()
            return

        connection.execute("""
            CREATE TABLE conversations_new (
                id TEXT PRIMARY KEY,
                mode TEXT NOT NULL DEFAULT 'documind',
                document_id TEXT,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        if has_mode:
            connection.execute("""
                INSERT INTO conversations_new (id, mode, document_id, title, created_at, updated_at)
                SELECT id, mode, document_id, title, created_at, updated_at
                FROM conversations
            """)
        else:
            connection.execute("""
                INSERT INTO conversations_new (id, mode, document_id, title, created_at, updated_at)
                SELECT id, 'documind', document_id, title, created_at, updated_at
                FROM conversations
            """)

        connection.execute("""
            CREATE TABLE messages_new (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                sources TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id)
                    REFERENCES conversations_new(id) ON DELETE CASCADE
            )
        """)

        # Preserve message history if the messages table already exists.
        messages_exists = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='messages'"
        ).fetchone()
        if messages_exists:
            connection.execute("""
                INSERT INTO messages_new (id, conversation_id, role, content, sources, created_at)
                SELECT id, conversation_id, role, content, sources, created_at
                FROM messages
            """)
            connection.execute("DROP TABLE messages")

        connection.execute("DROP TABLE conversations")
        connection.execute("ALTER TABLE conversations_new RENAME TO conversations")
        connection.execute("ALTER TABLE messages_new RENAME TO messages")

        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_conversations_document
            ON conversations(document_id)
        """)
        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_conversations_mode
            ON conversations(mode)
        """)
        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_messages_conversation
            ON messages(conversation_id)
        """)
        connection.commit()

    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database():
    """Create current tables and safely migrate an older DocuMind-only DB."""
    with get_connection() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                mode TEXT NOT NULL DEFAULT 'documind',
                document_id TEXT,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                sources TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id)
                    REFERENCES conversations(id) ON DELETE CASCADE
            )
        """)

    _migrate_conversation_schema()

    with get_connection() as connection:
        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_conversations_document
            ON conversations(document_id)
        """)
        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_conversations_mode
            ON conversations(mode)
        """)
        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_messages_conversation
            ON messages(conversation_id)
        """)
