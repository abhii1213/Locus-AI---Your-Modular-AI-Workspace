import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  FileText, Upload, Send, Bot, User, LoaderCircle, Trash2,
  MessageSquare, Sparkles, Plus, BookOpen
} from "lucide-react";

// Keep the existing backend URL while the frontend workspace is refactored.
const API_URL = "http://localhost:8000";

export default function DocuMind() {


  const fileInputRef = useRef(null);
  const chatEndRef = useRef(null);

  // Document library state.
  const [documents, setDocuments] = useState([]);
  const [documentInfo, setDocumentInfo] = useState(null);

  // Conversation history state.
  const [conversations, setConversations] = useState([]);
  const [conversationInfo, setConversationInfo] = useState(null);

  // Chat message state.
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");

  // Upload and streaming states.
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [streaming, setStreaming] = useState(false);

  // General application state.
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState("");


  // --------------------------------------------------
  // DOCUMENT MANAGEMENT
  // --------------------------------------------------

  async function fetchDocuments() {

    try {

      const response = await fetch(`${API_URL}/api/documents`);

      if (!response.ok) {
        throw new Error("Unable to load documents.");
      }

      const data = await response.json();

      setDocuments(data.documents);
      return data.documents;

    } catch (err) {

      setError(err.message);
      return [];
    }
  }


  // Load uploaded documents when the application starts.
  // Automatically open the most recently listed PDF so its chat history is visible.
  useEffect(() => {

    async function loadInitialDocuments() {
      const loadedDocuments = await fetchDocuments();

      if (loadedDocuments.length > 0) {
        await handleSelectDocument(loadedDocuments[0]);
      }
    }

    loadInitialDocuments();

  }, []);


  // --------------------------------------------------
  // CONVERSATION MANAGEMENT
  // --------------------------------------------------

  async function fetchConversations(documentId) {

    try {

      // Fetch only conversations belonging to the selected PDF.
      const response = await fetch(
        `${API_URL}/api/conversations?document_id=${encodeURIComponent(documentId)}`
      );

      if (!response.ok) {
        throw new Error("Unable to load conversations.");
      }

      const data = await response.json();

      setConversations(data.conversations);

      return data.conversations;

    } catch (err) {

      setError(err.message);

      return [];
    }
  }


  async function createNewConversation(documentId) {

    try {

      // Create a conversation linked to the selected PDF.
      const response = await fetch(
        `${API_URL}/api/conversations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            document_id: documentId
          })
        }
      );

      if (!response.ok) {
        throw new Error("Unable to create conversation.");
      }

      const conversation = await response.json();

      setConversationInfo(conversation);
      setMessages([]);
      setError("");

      // Refresh the sidebar conversation list.
      await fetchConversations(documentId);

      return conversation;

    } catch (err) {

      setError(err.message);

      return null;
    }
  }


  async function openConversation(conversationId) {

    setLoadingMessages(true);
    setError("");

    try {

      // Retrieve the conversation and its saved messages.
      const response = await fetch(
        `${API_URL}/api/conversations/${conversationId}`
      );

      if (!response.ok) {
        throw new Error("Unable to open conversation.");
      }

      const data = await response.json();

      setConversationInfo(data.conversation);
      setMessages(data.messages);

    } catch (err) {

      setError(err.message);

    } finally {

      setLoadingMessages(false);
    }
  }


  async function handleDeleteConversation(conversationId) {

    // Ask for confirmation before permanently deleting chat history.
    const confirmed = window.confirm(
      "Are you sure you want to delete this conversation?"
    );

    if (!confirmed) return;

    try {

      const response = await fetch(
        `${API_URL}/api/conversations/${conversationId}`,
        {
          method: "DELETE"
        }
      );

      if (!response.ok) {
        throw new Error("Unable to delete conversation.");
      }

      // Remove the deleted conversation from the sidebar.
      setConversations((previous) =>
        previous.filter((item) => item.id !== conversationId)
      );

      // Clear the chat if the deleted conversation was open.
      if (conversationInfo?.id === conversationId) {

        setConversationInfo(null);
        setMessages([]);
      }

    } catch (err) {

      setError(err.message);
    }
  }


  // --------------------------------------------------
  // DOCUMENT SELECTION
  // --------------------------------------------------

  async function handleSelectDocument(document) {

    setDocumentInfo(document);
    setConversationInfo(null);
    setMessages([]);
    setError("");

    // Load the selected document's previous conversations.
    const previousConversations = await fetchConversations(
      document.document_id
    );

    // Reopen the most recently updated conversation, if one exists.
    if (previousConversations.length > 0) {

      await openConversation(previousConversations[0].id);

    }
  }


  // --------------------------------------------------
  // PDF UPLOAD
  // --------------------------------------------------

  function handleFileSelect(event) {

    const file = event.target.files?.[0];

    if (!file) return;

    setError("");

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {

      setError("Please select a PDF file.");

      return;
    }

    if (file.size > 20 * 1024 * 1024) {

      setError("File size must be less than 20 MB.");

      return;
    }

    setSelectedFile(file);
  }


  async function handleUpload() {

    if (!selectedFile) return;

    setUploading(true);
    setError("");

    const formData = new FormData();

    formData.append("file", selectedFile);

    try {

      // Upload the PDF and wait for backend processing.
      const response = await fetch(
        `${API_URL}/api/documents/upload`,
        {
          method: "POST",
          body: formData
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to upload PDF.");
      }

      // Refresh the document library.
      await fetchDocuments();

      // Select the newly uploaded document.
      setDocumentInfo(data);

      setSelectedFile(null);

      // Clear the file input so the same PDF can be selected again.
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      // Create the first conversation for this PDF.
      await createNewConversation(data.document_id);

    } catch (err) {

      setError(err.message);

    } finally {

      setUploading(false);
    }
  }


  // --------------------------------------------------
  // DOCUMENT DELETION
  // --------------------------------------------------

  async function handleDeleteDocument(event, document) {

    event.stopPropagation();

    const confirmed = window.confirm(
      `Delete "${document.filename}" and its stored document chunks?`
    );

    if (!confirmed) return;

    try {

      const response = await fetch(
        `${API_URL}/api/documents/${document.document_id}`,
        {
          method: "DELETE"
        }
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Unable to delete document.");
      }

      // Remove the PDF from the local document list.
      setDocuments((previous) =>
        previous.filter(
          (item) => item.document_id !== document.document_id
        )
      );

      // Clear the active chat if its PDF was deleted.
      if (documentInfo?.document_id === document.document_id) {

        setDocumentInfo(null);
        setConversationInfo(null);
        setConversations([]);
        setMessages([]);
      }

    } catch (err) {

      setError(err.message);
    }
  }


  // --------------------------------------------------
  // NEW CONVERSATION
  // --------------------------------------------------

  async function handleNewConversation() {

    if (!documentInfo) {
      setError("Select a document before creating a conversation.");
      return;
    }

    await createNewConversation(documentInfo.document_id);
  }


  // --------------------------------------------------
  // STREAMING CHAT
  // --------------------------------------------------

  async function handleAskQuestion(event) {

    event.preventDefault();

    const trimmedQuestion = question.trim();

    if (!trimmedQuestion || !documentInfo || streaming) return;

    setQuestion("");
    setError("");
    setStreaming(true);

    // Create a conversation automatically if one is not selected.
    let activeConversation = conversationInfo;

    if (!activeConversation) {

      activeConversation = await createNewConversation(
        documentInfo.document_id
      );

      if (!activeConversation) {
        setStreaming(false);
        return;
      }
    }

    // Add the user question immediately to the visible chat.
    const userMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmedQuestion,
      sources: []
    };

    // Add an empty assistant message that will receive streamed tokens.
    const assistantMessageId = `assistant-${Date.now()}`;

    const assistantMessage = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      sources: []
    };

    setMessages((previous) => [
      ...previous,
      userMessage,
      assistantMessage
    ]);

    try {

      // Start the streaming HTTP request.
      const response = await fetch(
        `${API_URL}/api/chat/stream`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            conversation_id: activeConversation.id,
            question: trimmedQuestion
          })
        }
      );

      if (!response.ok) {

        const data = await response.json();

        throw new Error(
          data.detail || "Unable to generate an answer."
        );
      }

      if (!response.body) {
        throw new Error("Streaming is not supported by this browser.");
      }

      // Read the response as a continuous stream.
      const reader = response.body.getReader();

      const decoder = new TextDecoder();

      let buffer = "";
      let streamFinished = false;

      while (!streamFinished) {

        const { value, done } = await reader.read();

        if (done) break;

        // Decode incoming bytes and append them to the buffer.
        buffer += decoder.decode(value, {
          stream: true
        });

        // SSE events are separated by a blank line.
        const events = buffer.split("\n\n");

        // Keep the unfinished event for the next incoming chunk.
        buffer = events.pop() || "";

        for (const eventText of events) {

          const dataLine = eventText
            .split("\n")
            .find((line) => line.startsWith("data: "));

          if (!dataLine) continue;

          const eventData = JSON.parse(
            dataLine.substring(6)
          );

          // Append every generated token to the assistant message.
          if (eventData.type === "token") {

            setMessages((previous) =>
              previous.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      content: message.content + eventData.content
                    }
                  : message
              )
            );
          }

          // Attach source information after generation completes.
          if (eventData.type === "done") {

            setMessages((previous) =>
              previous.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      sources: eventData.sources || [],
                      id: eventData.message_id || message.id
                    }
                  : message
              )
            );

            streamFinished = true;
            break;
          }

          if (eventData.type === "error") {

            throw new Error(eventData.message);
          }
        }
      }

      // Refresh the conversation list so its title and update time appear.
      await fetchConversations(documentInfo.document_id);

    } catch (err) {

      setError(err.message);

      // Replace the unfinished assistant message with an error message.
      setMessages((previous) =>
        previous.map((message) =>
          message.id === assistantMessageId &&
          !message.content
            ? {
                ...message,
                content: "Sorry, I could not generate an answer."
              }
            : message
        )
      );

    } finally {

      setStreaming(false);

      setTimeout(() => {

        chatEndRef.current?.scrollIntoView({
          behavior: "smooth"
        });

      }, 100);
    }
  }


  // --------------------------------------------------
  // RENDER UI
  // --------------------------------------------------

  return (
    <div className="documind-workspace">
      {/* DocuMind-specific sidebar: PDF library and chats for the selected PDF. */}
      <aside className="documind-sidebar">
        <div className="documind-sidebar-heading">
          <div className="documind-sidebar-icon"><BookOpen size={18} /></div>
          <div>
            <strong>DocuMind Library</strong>
            <span>Your documents and chats</span>
          </div>
        </div>

        {/* Uploaded PDF list. Selecting a PDF loads its saved conversations. */}
        <section className="documind-sidebar-section">
          <div className="documind-section-heading">
            <span>DOCUMENT LIBRARY</span>
            <button
              className="documind-add-button"
              type="button"
              title="Upload PDF"
              onClick={() => fileInputRef.current?.click()}
            >
              <Plus size={15} />
            </button>
          </div>

          <div className="documind-document-list">
            {documents.map((document) => (
              <div
                key={document.document_id}
                className={`documind-document-item ${
                  documentInfo?.document_id === document.document_id ? "active" : ""
                }`}
                onClick={() => handleSelectDocument(document)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleSelectDocument(document);
                  }
                }}
              >
                <div className="documind-document-label">
                  <FileText size={16} />
                  <div>
                    <strong title={document.filename}>{document.filename}</strong>
                    <span>{document.total_chunks} chunks</span>
                  </div>
                </div>
                <button
                  className="documind-delete-button"
                  type="button"
                  title="Delete document"
                  onClick={(event) => handleDeleteDocument(event, document)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}

            {documents.length === 0 && (
              <p className="documind-empty-state">No documents uploaded yet.</p>
            )}
          </div>
        </section>

        {/* Conversations are scoped to whichever PDF is selected above. */}
        <section className="documind-sidebar-section documind-history-section">
          <div className="documind-section-heading">
            <span>CHAT HISTORY</span>
            {documentInfo && (
              <button
                className="documind-add-button"
                type="button"
                title="New conversation"
                onClick={handleNewConversation}
              >
                <Plus size={15} />
              </button>
            )}
          </div>

          {documentInfo ? (
            <div className="documind-conversation-list">
              {conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className={`documind-conversation-item ${
                    conversationInfo?.id === conversation.id ? "active" : ""
                  }`}
                  onClick={() => openConversation(conversation.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openConversation(conversation.id);
                    }
                  }}
                >
                  <div className="documind-conversation-label">
                    <MessageSquare size={14} />
                    <span title={conversation.title}>{conversation.title}</span>
                  </div>
                  <button
                    className="documind-delete-button"
                    type="button"
                    title="Delete conversation"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDeleteConversation(conversation.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}

              {conversations.length === 0 && (
                <p className="documind-empty-state">No conversations for this PDF yet.</p>
              )}
            </div>
          ) : (
            <p className="documind-empty-state">Select a PDF to view its chats.</p>
          )}
        </section>

        <div className="documind-sidebar-footer">
          <span className="status-dot" />
          <span>Local AI · Ollama</span>
        </div>
      </aside>

      <main className="main-content">

        <header className="topbar">

          <div>

            <h3>
              {conversationInfo?.title || "Document Q&A"}
            </h3>

            <p>
              {documentInfo
                ? documentInfo.filename
                : "Select or upload a PDF to get started"}
            </p>

          </div>

          {documentInfo && (

            <button
              className="new-conversation-button"
              onClick={handleNewConversation}
            >
              <Plus size={16} />
              New chat
            </button>

          )}

        </header>


        {!documentInfo ? (

          /* Initial upload screen. */

          <section className="upload-screen">

            <div className="welcome-icon">
              <Sparkles size={30} />
            </div>

            <h1>Chat with your documents</h1>

            <p className="welcome-description">
              Upload a PDF and use AI to explore its contents,
              understand important concepts and find information.
            </p>


            <div className="upload-card">

              <div className="upload-icon">
                <Upload size={28} />
              </div>

              <h3>Upload a new PDF</h3>

              <p>
                Choose a document from your computer.
              </p>


              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileSelect}
                hidden
              />


              <button
                className="choose-file-button"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={17} />
                Choose PDF
              </button>


              {selectedFile && (

                <div className="selected-file">

                  <FileText size={19} />

                  <span>{selectedFile.name}</span>

                </div>

              )}


              {selectedFile && (

                <button
                  className="upload-button"
                  onClick={handleUpload}
                  disabled={uploading}
                >

                  {uploading ? (
                    <>
                      <LoaderCircle className="spin" size={18} />
                      Processing PDF...
                    </>
                  ) : (
                    "Upload and process"
                  )}

                </button>

              )}


              <span className="file-limit">
                PDF only · Maximum size 20 MB
              </span>

            </div>

          </section>

        ) : (

          /* Chat screen. */

          <section className="chat-screen">

            <div className="chat-messages">

              {loadingMessages && (

                <div className="loading-history">
                  <LoaderCircle className="spin" size={20} />
                  Loading conversation...
                </div>

              )}


              {!loadingMessages && messages.length === 0 && (

                <div className="chat-welcome">

                  <div className="welcome-icon">
                    <Sparkles size={25} />
                  </div>

                  <h2>Ask anything about your PDF</h2>

                  <p>
                    Your questions and answers will be saved
                    automatically in this conversation.
                  </p>

                </div>

              )}


              {messages.map((message) => (

                <div
                  key={message.id}
                  className={`message-row ${message.role}`}
                >

                  <div className="message-avatar">

                    {message.role === "assistant" ? (
                      <Bot size={19} />
                    ) : (
                      <User size={19} />
                    )}

                  </div>


                  <div className="message-content">

                    <div className="message-name">
                      {message.role === "assistant" ? "DocuMind" : "You"}
                    </div>


                    <div className="message-bubble markdown-content">

                      {message.role === "assistant" ? (

                        message.content ? (

                          <ReactMarkdown>
                            {message.content}
                          </ReactMarkdown>

                        ) : (

                          <span className="streaming-indicator">
                            <LoaderCircle className="spin" size={16} />
                            Generating answer...
                          </span>

                        )

                      ) : (

                        message.content

                      )}

                    </div>


                    {/* Display sources after the streamed answer completes. */}

                    {message.sources?.length > 0 && (

                      <div className="sources">

                        <strong>Sources</strong>

                        {message.sources.map((source, index) => (

                          <div
                            className="source-item"
                            key={`${source.filename}-${source.page_number}-${index}`}
                          >

                            <FileText size={15} />

                            <span>{source.filename}</span>

                            <span className="source-page">
                              Page {source.page_number}
                            </span>

                          </div>

                        ))}

                      </div>

                    )}

                  </div>

                </div>

              ))}

              <div ref={chatEndRef}></div>

            </div>


            {/* Chat input. */}

            <div className="chat-input-area">

              {error && (
                <div className="error-message">
                  {error}
                </div>
              )}

              <form
                className="chat-form"
                onSubmit={handleAskQuestion}
              >

                <input
                  type="text"
                  placeholder="Ask something about your PDF..."
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  disabled={streaming || loadingMessages}
                />

                <button
                  type="submit"
                  disabled={!question.trim() || streaming || loadingMessages}
                >

                  {streaming ? (
                    <LoaderCircle className="spin" size={19} />
                  ) : (
                    <Send size={19} />
                  )}

                </button>

              </form>

              <p className="input-disclaimer">
                AI-generated answers may contain mistakes.
                Verify important information using the cited pages.
              </p>

            </div>

          </section>

        )}

      </main>
    </div>
  );
}
