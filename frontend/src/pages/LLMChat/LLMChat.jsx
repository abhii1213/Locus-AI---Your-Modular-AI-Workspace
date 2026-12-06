import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  Bot, MessageCircle, Plus, Send, Trash2, User,
  LoaderCircle, Sparkles, MessageSquare
} from "lucide-react";

const API_URL = "http://localhost:8000";

export default function LLMChat() {
  const [conversations, setConversations] = useState([]);
  const [conversationInfo, setConversationInfo] = useState(null);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load this workspace's saved conversations when it is opened.
  useEffect(() => {
    loadConversations(true);
  }, []);

  async function loadConversations(openLatest = false) {
    try {
      const response = await fetch(`${API_URL}/api/llm/conversations`);
      if (!response.ok) throw new Error("Unable to load LLM Chat history.");
      const data = await response.json();
      setConversations(data.conversations || []);

      if (openLatest && data.conversations?.length) {
        await openConversation(data.conversations[0].id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingHistory(false);
    }
  }

  async function createNewConversation() {
    setError("");
    try {
      const response = await fetch(`${API_URL}/api/llm/conversations`, {
        method: "POST"
      });
      if (!response.ok) throw new Error("Unable to create a new chat.");
      const conversation = await response.json();
      setConversationInfo(conversation);
      setMessages([]);
      await loadConversations(false);
      return conversation;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }

  async function openConversation(conversationId) {
    setLoadingHistory(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/api/llm/conversations/${conversationId}`);
      if (!response.ok) throw new Error("Unable to open this conversation.");
      const data = await response.json();
      setConversationInfo(data.conversation);
      setMessages(data.messages || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingHistory(false);
    }
  }

  async function deleteConversation(event, conversationId) {
    event.stopPropagation();
    if (!window.confirm("Delete this conversation and its chat history?")) return;

    try {
      const response = await fetch(`${API_URL}/api/llm/conversations/${conversationId}`, {
        method: "DELETE"
      });
      if (!response.ok) throw new Error("Unable to delete this conversation.");
      setConversations((items) => items.filter((item) => item.id !== conversationId));
      if (conversationInfo?.id === conversationId) {
        setConversationInfo(null);
        setMessages([]);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSend(event) {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || streaming || loadingHistory) return;

    setQuestion("");
    setError("");
    setStreaming(true);

    let activeConversation = conversationInfo;
    if (!activeConversation) {
      activeConversation = await createNewConversation();
      if (!activeConversation) {
        setStreaming(false);
        return;
      }
    }

    const userMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmedQuestion,
      sources: []
    };
    const assistantMessageId = `assistant-${Date.now()}`;
    setMessages((items) => [
      ...items,
      userMessage,
      { id: assistantMessageId, role: "assistant", content: "", sources: [] }
    ]);

    try {
      const response = await fetch(`${API_URL}/api/llm/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeConversation.id,
          question: trimmedQuestion
        })
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Unable to generate a response.");
      }
      if (!response.body) throw new Error("Streaming is not supported by this browser.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;

      while (!finished) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const eventText of events) {
          const line = eventText.split("\n").find((item) => item.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));

          if (payload.type === "token") {
            setMessages((items) => items.map((message) =>
              message.id === assistantMessageId
                ? { ...message, content: message.content + payload.content }
                : message
            ));
          } else if (payload.type === "done") {
            finished = true;
          } else if (payload.type === "error") {
            throw new Error(payload.message || "Response generation failed.");
          }
        }
      }

      await loadConversations(false);
      // Refresh from SQLite so the UI receives the final persisted message IDs.
      await openConversation(activeConversation.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setStreaming(false);
    }
  }

  return (
    <div className="llm-workspace">
      <aside className="llm-sidebar">
        <div className="llm-sidebar-heading">
          <div className="llm-sidebar-icon"><MessageCircle size={18} /></div>
          <div><strong>LLM Chat</strong><span>General AI conversations</span></div>
        </div>

        <button className="llm-new-chat" onClick={createNewConversation} disabled={streaming}>
          <Plus size={16} /> New chat
        </button>

        <div className="llm-history-heading">RECENT CHATS</div>
        <div className="llm-history-list">
          {conversations.length === 0 && !loadingHistory && (
            <p className="llm-empty-history">Your conversations will appear here.</p>
          )}
          {conversations.map((conversation) => (
            <div
              key={conversation.id}
              className={`llm-history-item ${conversationInfo?.id === conversation.id ? "active" : ""}`}
              onClick={() => !streaming && openConversation(conversation.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !streaming) openConversation(conversation.id);
              }}
            >
              <MessageSquare size={15} />
              <span title={conversation.title}>{conversation.title}</span>
              <button
                className="llm-delete-chat"
                title="Delete conversation"
                onClick={(event) => deleteConversation(event, conversation.id)}
                disabled={streaming}
              ><Trash2 size={14} /></button>
            </div>
          ))}
        </div>

        <div className="llm-sidebar-footer"><span className="status-dot" /> Local model · Ollama</div>
      </aside>

      <main className="llm-main">
        <header className="llm-topbar">
          <div><span className="llm-topbar-kicker">WORKSPACE</span><h1>LLM Chat</h1></div>
          <div className="llm-model-pill"><span className="status-dot" /> llama3.2:3b</div>
        </header>

        <section className="llm-chat-area">
          <div className="llm-messages">
            {loadingHistory ? (
              <div className="llm-centered-state"><LoaderCircle className="spin" size={22} /> Loading conversation...</div>
            ) : messages.length === 0 ? (
              <div className="llm-welcome">
                <div className="llm-welcome-icon"><Sparkles size={25} /></div>
                <h2>What would you like to explore?</h2>
                <p>Ask questions, brainstorm ideas, write code, or learn something new.</p>
                <div className="llm-suggestions">
                  <button onClick={() => setQuestion("Explain how RAG works in simple terms.")}>Explain RAG simply</button>
                  <button onClick={() => setQuestion("Help me write a Python function to read a CSV file.")}>Write Python code</button>
                  <button onClick={() => setQuestion("Give me a roadmap to learn LangGraph.")}>Learn LangGraph</button>
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div className={`llm-message-row ${message.role}`} key={message.id}>
                  <div className="llm-message-avatar">
                    {message.role === "assistant" ? <Bot size={18} /> : <User size={18} />}
                  </div>
                  <div className="llm-message-body">
                    <div className="llm-message-name">{message.role === "assistant" ? "Assistant" : "You"}</div>
                    <div className="llm-message-text">
                      {message.role === "assistant" ? (
                        message.content ? <ReactMarkdown>{message.content}</ReactMarkdown> :
                          <span className="llm-generating"><LoaderCircle className="spin" size={15} /> Thinking...</span>
                      ) : message.content}
                    </div>
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="llm-composer-wrap">
            {error && <div className="llm-error">{error}</div>}
            <form className="llm-composer" onSubmit={handleSend}>
              <textarea
                rows={1}
                value={question}
                placeholder="Message the assistant..."
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form.requestSubmit();
                  }
                }}
                disabled={streaming || loadingHistory}
              />
              <button type="submit" disabled={!question.trim() || streaming || loadingHistory} title="Send message">
                {streaming ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}
              </button>
            </form>
            <p className="llm-disclaimer">AI-generated responses may contain mistakes. Verify important information.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
