import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  Bot, Globe, Plus, Send, Trash2, User, LoaderCircle,
  Sparkles, MessageSquare, ExternalLink, Search
} from "lucide-react";

const API_URL = "http://localhost:8000";

export default function WebSearch() {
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

  useEffect(() => {
    loadConversations(true);
  }, []);

  async function loadConversations(openLatest = false) {
    try {
      const response = await fetch(`${API_URL}/api/web-search/conversations`);
      if (!response.ok) throw new Error("Unable to load Web Search history.");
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
      const response = await fetch(`${API_URL}/api/web-search/conversations`, { method: "POST" });
      if (!response.ok) throw new Error("Unable to create a new research chat.");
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
      const response = await fetch(`${API_URL}/api/web-search/conversations/${conversationId}`);
      if (!response.ok) throw new Error("Unable to open this research conversation.");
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
    if (!window.confirm("Delete this research conversation and its saved sources?")) return;
    try {
      const response = await fetch(`${API_URL}/api/web-search/conversations/${conversationId}`, { method: "DELETE" });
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

    const userMessageId = `user-${Date.now()}`;
    const assistantMessageId = `assistant-${Date.now()}`;
    setMessages((items) => [
      ...items,
      { id: userMessageId, role: "user", content: trimmedQuestion, sources: [] },
      { id: assistantMessageId, role: "assistant", content: "", sources: [] }
    ]);

    try {
      const response = await fetch(`${API_URL}/api/web-search/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: activeConversation.id, question: trimmedQuestion })
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Unable to search the web.");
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

          if (payload.type === "sources") {
            setMessages((items) => items.map((message) =>
              message.id === assistantMessageId ? { ...message, sources: payload.sources || [] } : message
            ));
          } else if (payload.type === "token") {
            setMessages((items) => items.map((message) =>
              message.id === assistantMessageId ? { ...message, content: message.content + payload.content } : message
            ));
          } else if (payload.type === "done") {
            setMessages((items) => items.map((message) =>
              message.id === assistantMessageId
                ? { ...message, sources: payload.sources || message.sources, id: payload.message_id || message.id }
                : message
            ));
            finished = true;
            break;
          } else if (payload.type === "error") {
            throw new Error(payload.message || "Web search failed.");
          }
        }
      }

      await loadConversations(false);
      await openConversation(activeConversation.id);
    } catch (err) {
      setError(err.message);
      setMessages((items) => items.map((message) =>
        message.id === assistantMessageId && !message.content
          ? { ...message, content: "I couldn't complete this web search. Please check the error message and try again." }
          : message
      ));
    } finally {
      setStreaming(false);
    }
  }

  return (
    <div className="websearch-workspace">
      <aside className="websearch-sidebar">
        <div className="websearch-sidebar-heading">
          <div className="websearch-sidebar-icon"><Globe size={18} /></div>
          <div><strong>Web Search</strong><span>Research with live sources</span></div>
        </div>

        <button className="websearch-new-chat" onClick={createNewConversation} disabled={streaming}>
          <Plus size={16} /> New research
        </button>

        <div className="websearch-history-heading">RECENT SEARCHES</div>
        <div className="websearch-history-list">
          {conversations.length === 0 && !loadingHistory && (
            <p className="websearch-empty-history">Your research conversations will appear here.</p>
          )}
          {conversations.map((conversation) => (
            <div
              key={conversation.id}
              className={`websearch-history-item ${conversationInfo?.id === conversation.id ? "active" : ""}`}
              onClick={() => !streaming && openConversation(conversation.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !streaming) openConversation(conversation.id);
              }}
            >
              <MessageSquare size={15} />
              <span title={conversation.title}>{conversation.title}</span>
              <button className="websearch-delete-chat" title="Delete conversation" onClick={(event) => deleteConversation(event, conversation.id)} disabled={streaming}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        <div className="websearch-sidebar-footer"><span className="status-dot" /> Tavily Search · Ollama</div>
      </aside>

      <main className="websearch-main">
        <header className="websearch-topbar">
          <div><span className="websearch-topbar-kicker">AI WORKSPACE</span><h1>Web Search</h1></div>
          <div className="websearch-provider-pill"><span className="status-dot" /> Tavily + llama3.2:3b</div>
        </header>

        <section className="websearch-chat-area">
          <div className="websearch-messages">
            {loadingHistory ? (
              <div className="websearch-centered-state"><LoaderCircle className="spin" size={22} /> Loading research history...</div>
            ) : messages.length === 0 ? (
              <div className="websearch-welcome">
                <div className="websearch-welcome-icon"><Search size={25} /></div>
                <h2>What do you want to research?</h2>
                <p>Ask a question and I’ll search the web, summarize useful findings, and provide links to the sources.</p>
                <div className="websearch-suggestions">
                  <button onClick={() => setQuestion("What are the latest developments in generative AI?")}>Latest AI developments</button>
                  <button onClick={() => setQuestion("Compare LangChain and LlamaIndex for building RAG applications.")}>Compare technologies</button>
                  <button onClick={() => setQuestion("Find the official documentation for LangGraph and summarize its main concepts.")}>Research documentation</button>
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div className={`websearch-message-row ${message.role}`} key={message.id}>
                  <div className="websearch-message-avatar">
                    {message.role === "assistant" ? <Bot size={18} /> : <User size={18} />}
                  </div>
                  <div className="websearch-message-body">
                    <div className="websearch-message-name">{message.role === "assistant" ? "Research Assistant" : "You"}</div>
                    <div className="websearch-message-text">
                      {message.role === "assistant" ? (
                        message.content ? <ReactMarkdown>{message.content}</ReactMarkdown> :
                          <span className="websearch-generating"><LoaderCircle className="spin" size={15} /> Searching the web and preparing an answer...</span>
                      ) : message.content}
                    </div>
                    {message.role === "assistant" && message.sources?.length > 0 && (
                      <div className="websearch-sources">
                        <div className="websearch-sources-heading"><Globe size={15} /> Sources ({message.sources.length})</div>
                        {message.sources.map((source, index) => (
                          <a className="websearch-source-card" href={source.url} target="_blank" rel="noreferrer" key={`${source.url}-${index}`}>
                            <span className="websearch-source-number">{source.index || index + 1}</span>
                            <span className="websearch-source-info">
                              <strong>{source.title}</strong>
                              <small>{source.url}</small>
                              {source.content && <span>{source.content}</span>}
                            </span>
                            <ExternalLink size={15} />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="websearch-composer-wrap">
            {error && <div className="websearch-error">{error}</div>}
            <form className="websearch-composer" onSubmit={handleSend}>
              <textarea
                rows={1}
                value={question}
                placeholder="Ask a question to search the web..."
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form.requestSubmit();
                  }
                }}
                disabled={streaming || loadingHistory}
              />
              <button type="submit" disabled={!question.trim() || streaming || loadingHistory} title="Search the web">
                {streaming ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}
              </button>
            </form>
            <p className="websearch-disclaimer">Search results can be incomplete or outdated. Open the cited sources to verify important information.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
