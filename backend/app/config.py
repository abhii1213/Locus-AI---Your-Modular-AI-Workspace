from pathlib import Path

# Get the backend directory.
BASE_DIR = Path(__file__).resolve().parent.parent

# Data storage directories.
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
VECTOR_DB_DIR = BASE_DIR / "vectorstore"

# Create directories automatically if they don't exist.
DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
VECTOR_DB_DIR.mkdir(parents=True, exist_ok=True)

# Document registry.
DOCUMENT_REGISTRY_PATH = DATA_DIR / "documents.json"

# SQLite database for chat history.
CHAT_DATABASE_PATH = DATA_DIR / "chat_history.db"

# Ollama configuration.
OLLAMA_BASE_URL = "http://localhost:11434"

LLM_MODEL = "llama3.2:3b"
EMBEDDING_MODEL = "nomic-embed-text"

# ChromaDB configuration.
COLLECTION_NAME = "document_chunks"

# Text splitting configuration.
CHUNK_SIZE = 1000
CHUNK_OVERLAP = 200

# Retrieval configuration.
RETRIEVAL_K = 4

# Maximum PDF upload size: 20 MB.
MAX_FILE_SIZE = 20 * 1024 * 1024