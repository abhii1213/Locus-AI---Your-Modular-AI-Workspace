import json
import uuid

from pathlib import Path

from fastapi import (
    FastAPI,
    UploadFile,
    File,
    HTTPException
)

from fastapi.middleware.cors import CORSMiddleware

from fastapi.responses import StreamingResponse

from pydantic import BaseModel, Field

from starlette.concurrency import run_in_threadpool

from app.config import (
    UPLOAD_DIR,
    MAX_FILE_SIZE
)

from app.database.db import initialize_database

from app.services.ingestion import process_pdf

from app.services.document_registry import (
    load_documents,
    get_document,
    register_document,
    remove_document_record
)

from app.services.vector_store import delete_document_chunks

from app.services.chat_service import (
    create_conversation,
    get_conversation,
    list_conversations,
    update_conversation_title,
    add_message,
    get_messages,
    delete_conversation
)

from app.services.rag_chain import (
    retrieve_context,
    stream_answer
)

from app.services.llm_chat_chain import stream_chat_answer
from app.services.web_search_chain import (
    build_standalone_search_query,
    search_web,
    stream_web_answer
)


app = FastAPI(
    title="Document Q&A Chatbot",
    description="A RAG-based PDF question-answering application",
    version="2.0.0"
)


# Allow the React development server to communicate with FastAPI.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# Initialize the SQLite tables when the backend starts.
@app.on_event("startup")
def startup_event():

    initialize_database()

    print("Chat history database initialized.")


# Request model for creating a conversation.
class ConversationRequest(BaseModel):

    document_id: str


# Request model for streaming chat.
class ChatStreamRequest(BaseModel):

    conversation_id: str

    question: str = Field(
        ...,
        min_length=1,
        max_length=2000
    )


@app.get("/")
def home():

    return {
        "message": "Document Q&A Chatbot API is running"
    }


@app.get("/health")
def health_check():

    return {
        "status": "healthy"
    }


# --------------------------------------------------
# DOCUMENT MANAGEMENT
# --------------------------------------------------


@app.post("/api/documents/upload")
async def upload_pdf(file: UploadFile = File(...)):
    """Upload a PDF, process it, and store its chunks."""

    if not file.filename:
        raise HTTPException(400, "Filename is required.")

    if Path(file.filename).suffix.lower() != ".pdf":
        raise HTTPException(400, "Only PDF files are supported.")

    content = await file.read()

    if not content:
        raise HTTPException(400, "Uploaded file is empty.")

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, "File size must be less than 20 MB.")

    if not content.startswith(b"%PDF-"):
        raise HTTPException(400, "Invalid PDF file.")

    document_id = str(uuid.uuid4())

    file_path = UPLOAD_DIR / f"{document_id}.pdf"

    try:

        file_path.write_bytes(content)

        # Process the PDF outside the async event loop.
        total_chunks = await run_in_threadpool(
            process_pdf,
            str(file_path),
            file.filename,
            document_id
        )

        # Register the PDF after successful processing.
        document_record = register_document(
            document_id=document_id,
            filename=file.filename,
            total_chunks=total_chunks
        )

        return {
            "message": "PDF uploaded successfully.",
            **document_record
        }

    except Exception as e:

        file_path.unlink(missing_ok=True)

        # Remove any chunks created before a processing failure.
        try:
            await run_in_threadpool(
                delete_document_chunks,
                document_id
            )
        except Exception:
            pass

        print("Upload error:", str(e))

        raise HTTPException(
            status_code=500,
            detail="Unable to process PDF."
        )


@app.get("/api/documents")
def list_documents():
    """List all registered PDFs."""

    documents = load_documents()

    documents.sort(
        key=lambda item: item["uploaded_at"],
        reverse=True
    )

    return {
        "total_documents": len(documents),
        "documents": documents
    }


@app.delete("/api/documents/{document_id}")
async def delete_document(document_id: str):
    """Delete a PDF, its chunks, and its registry record."""

    document = get_document(document_id)

    if not document:
        raise HTTPException(404, "Document not found.")

    try:

        # Delete the corresponding ChromaDB chunks.
        deleted_chunks = await run_in_threadpool(
            delete_document_chunks,
            document_id
        )

        # Delete the original PDF.
        file_path = UPLOAD_DIR / f"{document_id}.pdf"
        file_path.unlink(missing_ok=True)

        # Remove the document from the registry.
        remove_document_record(document_id)

        # Conversations are retained intentionally.
        # They remain as historical records, but cannot be used to chat
        # because the associated document no longer exists.

        return {
            "message": "Document deleted successfully.",
            "document_id": document_id,
            "deleted_chunks": deleted_chunks
        }

    except Exception as e:

        print("Document deletion error:", str(e))

        raise HTTPException(
            status_code=500,
            detail="Unable to delete document."
        )


# --------------------------------------------------
# CONVERSATION MANAGEMENT
# --------------------------------------------------


@app.post("/api/conversations")
def create_new_conversation(request: ConversationRequest):
    """Create a new chat conversation for an uploaded PDF."""

    # Make sure the PDF exists before creating its conversation.
    document = get_document(request.document_id)

    if not document:
        raise HTTPException(404, "Document not found.")

    return create_conversation(request.document_id)


@app.get("/api/conversations")
def get_conversations(document_id: str = None):
    """List conversations, optionally for one selected PDF."""

    # Filter conversations by document ID when provided.
    if document_id and not get_document(document_id):
        raise HTTPException(404, "Document not found.")

    return {
        "conversations": list_conversations(document_id, mode="documind")
    }


@app.get("/api/conversations/{conversation_id}")
def get_conversation_details(conversation_id: str):
    """Return one conversation and all its messages."""

    conversation = get_conversation(conversation_id)

    if not conversation or conversation.get("mode", "documind") != "documind":
        raise HTTPException(404, "Conversation not found.")

    return {
        "conversation": conversation,
        "messages": get_messages(conversation_id)
    }


@app.delete("/api/conversations/{conversation_id}")
def remove_conversation(conversation_id: str):
    """Delete one conversation and all its messages."""

    conversation = get_conversation(conversation_id)
    if not conversation or conversation.get("mode", "documind") != "documind":
        raise HTTPException(404, "Conversation not found.")

    deleted = delete_conversation(conversation_id)

    if not deleted:
        raise HTTPException(404, "Conversation not found.")

    return {
        "message": "Conversation deleted successfully.",
        "conversation_id": conversation_id
    }


# --------------------------------------------------
# STANDALONE LLM CHAT WORKSPACE
# --------------------------------------------------


@app.post("/api/llm/conversations")
def create_llm_conversation():
    """Create a conversation that is not associated with a PDF."""
    return create_conversation(mode="llm_chat")


@app.get("/api/llm/conversations")
def get_llm_conversations():
    """List only conversations created in the LLM Chat workspace."""
    return {"conversations": list_conversations(mode="llm_chat")}


@app.get("/api/llm/conversations/{conversation_id}")
def get_llm_conversation_details(conversation_id: str):
    """Return an LLM Chat conversation and its persisted messages."""
    conversation = get_conversation(conversation_id)
    if not conversation or conversation.get("mode") != "llm_chat":
        raise HTTPException(404, "LLM Chat conversation not found.")

    return {
        "conversation": conversation,
        "messages": get_messages(conversation_id)
    }


@app.delete("/api/llm/conversations/{conversation_id}")
def delete_llm_conversation(conversation_id: str):
    """Delete an LLM Chat conversation and its messages."""
    conversation = get_conversation(conversation_id)
    if not conversation or conversation.get("mode") != "llm_chat":
        raise HTTPException(404, "LLM Chat conversation not found.")

    delete_conversation(conversation_id)
    return {
        "message": "LLM Chat conversation deleted successfully.",
        "conversation_id": conversation_id
    }


@app.post("/api/llm/chat/stream")
async def stream_llm_chat(request: ChatStreamRequest):
    """Stream a normal Ollama chat response and persist both sides of the turn."""
    conversation = get_conversation(request.conversation_id)
    if not conversation or conversation.get("mode") != "llm_chat":
        raise HTTPException(404, "LLM Chat conversation not found.")

    question = request.question.strip()
    if not question:
        raise HTTPException(400, "Question cannot be empty.")

    # Load prior turns before saving this question so the current question is
    # supplied separately to the prompt and is not duplicated in history.
    previous_messages = get_messages(request.conversation_id)
    add_message(
        conversation_id=request.conversation_id,
        role="user",
        content=question
    )

    if not previous_messages:
        update_conversation_title(request.conversation_id, question)

    async def event_generator():
        answer_parts = []
        try:
            async for token in stream_chat_answer(question, previous_messages):
                answer_parts.append(token)
                yield (
                    "data: " + json.dumps({"type": "token", "content": token})
                    + "\n\n"
                )

            complete_answer = "".join(answer_parts)
            assistant_message = add_message(
                conversation_id=request.conversation_id,
                role="assistant",
                content=complete_answer,
                sources=[]
            )
            yield (
                "data: " + json.dumps({
                    "type": "done",
                    "message_id": assistant_message["id"]
                }) + "\n\n"
            )

        except Exception as error:
            print("LLM Chat streaming error:", str(error))
            yield (
                "data: " + json.dumps({
                    "type": "error",
                    "message": "Unable to generate a response. Check that Ollama is running and the configured model is available."
                }) + "\n\n"
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


# --------------------------------------------------
# WEB SEARCH WORKSPACE
# --------------------------------------------------


@app.post("/api/web-search/conversations")
def create_web_search_conversation():
    """Create a conversation dedicated to web research."""
    return create_conversation(mode="web_search")


@app.get("/api/web-search/conversations")
def get_web_search_conversations():
    """List only conversations created in the Web Search workspace."""
    return {"conversations": list_conversations(mode="web_search")}


@app.get("/api/web-search/conversations/{conversation_id}")
def get_web_search_conversation_details(conversation_id: str):
    conversation = get_conversation(conversation_id)
    if not conversation or conversation.get("mode") != "web_search":
        raise HTTPException(404, "Web Search conversation not found.")
    return {
        "conversation": conversation,
        "messages": get_messages(conversation_id)
    }


@app.delete("/api/web-search/conversations/{conversation_id}")
def delete_web_search_conversation(conversation_id: str):
    conversation = get_conversation(conversation_id)
    if not conversation or conversation.get("mode") != "web_search":
        raise HTTPException(404, "Web Search conversation not found.")
    delete_conversation(conversation_id)
    return {
        "message": "Web Search conversation deleted successfully.",
        "conversation_id": conversation_id
    }


@app.post("/api/web-search/chat/stream")
async def stream_web_search_chat(request: ChatStreamRequest):
    """Search Tavily, stream an Ollama synthesis, and persist sources + messages."""
    conversation = get_conversation(request.conversation_id)
    if not conversation or conversation.get("mode") != "web_search":
        raise HTTPException(404, "Web Search conversation not found.")

    question = request.question.strip()
    if not question:
        raise HTTPException(400, "Question cannot be empty.")

    previous_messages = get_messages(request.conversation_id)
    add_message(
        conversation_id=request.conversation_id,
        role="user",
        content=question
    )

    if not previous_messages:
        update_conversation_title(request.conversation_id, question)

    async def event_generator():
        answer_parts = []
        try:
            # Resolve follow-up references (for example, "those features")
            # before searching so Tavily receives a standalone query.
            search_query = await run_in_threadpool(
                build_standalone_search_query,
                question,
                previous_messages
            )

            # Tavily is a synchronous network call, so keep it off the event loop.
            sources = await run_in_threadpool(search_web, search_query)

            # Send sources first so the frontend can show them alongside the answer.
            yield (
                "data: " + json.dumps({"type": "sources", "sources": sources})
                + "\n\n"
            )

            async for token in stream_web_answer(question, previous_messages, sources):
                answer_parts.append(token)
                yield (
                    "data: " + json.dumps({"type": "token", "content": token})
                    + "\n\n"
                )

            complete_answer = "".join(answer_parts)
            assistant_message = add_message(
                conversation_id=request.conversation_id,
                role="assistant",
                content=complete_answer,
                sources=sources
            )
            yield (
                "data: " + json.dumps({
                    "type": "done",
                    "sources": sources,
                    "message_id": assistant_message["id"]
                }) + "\n\n"
            )

        except Exception as error:
            print("Web Search error:", str(error))
            message = str(error)
            if "TAVILY_API_KEY" in message:
                user_message = message
            else:
                user_message = "Web search or answer generation failed. Check your Tavily API key, internet connection, and Ollama status."
            yield (
                "data: " + json.dumps({"type": "error", "message": user_message})
                + "\n\n"
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


# --------------------------------------------------
# STREAMING CHAT API
# --------------------------------------------------


@app.post("/api/chat/stream")
async def stream_chat(request: ChatStreamRequest):
    """Generate and stream an answer for an existing conversation."""

    conversation = get_conversation(request.conversation_id)

    if not conversation or conversation.get("mode", "documind") != "documind":
        raise HTTPException(404, "Conversation not found.")

    document_id = conversation["document_id"]

    # Confirm the associated PDF still exists.
    if not get_document(document_id):
        raise HTTPException(
            404,
            "The document associated with this conversation no longer exists."
        )

    question = request.question.strip()

    if not question:
        raise HTTPException(400, "Question cannot be empty.")

    # Save the user's question before generating the answer.
    existing_messages = get_messages(request.conversation_id)

    add_message(
        conversation_id=request.conversation_id,
        role="user",
        content=question
    )

    # Use the first question as the conversation title.
    if not existing_messages:
        update_conversation_title(
            request.conversation_id,
            question
        )

    async def event_generator():
        """Yield Server-Sent Events to the React frontend."""

        answer_parts = []

        try:

            # Retrieve document chunks without blocking the async server.
            context, sources = await run_in_threadpool(
                retrieve_context,
                question,
                document_id
            )

            # If no relevant chunks were found, don't call the LLM.
            if not context.strip():

                answer = (
                    "I could not find relevant information "
                    "in this uploaded document."
                )

                add_message(
                    conversation_id=request.conversation_id,
                    role="assistant",
                    content=answer,
                    sources=[]
                )

                yield (
                    "data: "
                    + json.dumps({
                        "type": "done",
                        "sources": []
                    })
                    + "\n\n"
                )

                return

            # Stream each generated text chunk from Ollama.
            async for token in stream_answer(question, context):

                answer_parts.append(token)

                # Send each token as an SSE event.
                yield (
                    "data: "
                    + json.dumps({
                        "type": "token",
                        "content": token
                    })
                    + "\n\n"
                )

            # Combine all streamed tokens into the final answer.
            complete_answer = "".join(answer_parts)

            # Save the complete assistant answer after generation.
            assistant_message = add_message(
                conversation_id=request.conversation_id,
                role="assistant",
                content=complete_answer,
                sources=sources
            )

            # Send source information and message ID at the end.
            yield (
                "data: "
                + json.dumps({
                    "type": "done",
                    "sources": sources,
                    "message_id": assistant_message["id"]
                })
                + "\n\n"
            )

        except Exception as e:

            print("Streaming error:", str(e))

            # Inform the frontend if generation fails.
            yield (
                "data: "
                + json.dumps({
                    "type": "error",
                    "message": "Unable to generate an answer."
                })
                + "\n\n"
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )