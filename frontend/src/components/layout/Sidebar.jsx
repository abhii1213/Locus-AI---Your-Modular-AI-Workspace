import { NavLink } from "react-router-dom";
import {
  BookOpen, FileSearch, MessageCircle, Globe, Workflow, Database,
  Sparkles
} from "lucide-react";

// Shared navigation for all workspaces. Future modes can be added here.
export function Sidebar() {
  return (
    <aside className="app-sidebar">
      <div className="brand">
        <div className="brand-icon"><BookOpen size={22} /></div>
        <div>
          <h2>DocuMind AI</h2>
          <span>Your AI workspace</span>
        </div>
      </div>

      <div className="nav-section-label">WORKSPACES</div>
      <nav className="workspace-nav">
        <NavLink to="/documind" className={({ isActive }) => `workspace-nav-item ${isActive ? "active" : ""}`}>
          <FileSearch size={18} /><span>DocuMind</span>
        </NavLink>
        <NavLink to="/llm-chat" className={({ isActive }) => `workspace-nav-item ${isActive ? "active" : ""}`}>
          <MessageCircle size={18} /><span>LLM Chat</span>
        </NavLink>
        <NavLink to="/web-search" className={({ isActive }) => `workspace-nav-item ${isActive ? "active" : ""}`}>
          <Globe size={18} /><span>Web Search</span>
        </NavLink>
      </nav>

      <div className="nav-section-label future-label">COMING LATER</div>
      <div className="workspace-nav-item disabled" title="Planned for a future milestone">
        <Workflow size={18} /><span>AI Agents</span><small>Later</small>
      </div>
      <div className="workspace-nav-item disabled" title="Planned for a future milestone">
        <Database size={18} /><span>Data Assistant</span><small>Later</small>
      </div>

      <div className="sidebar-footer">
        <span className="status-dot" />
        <span>Local AI · Ollama</span>
      </div>
    </aside>
  );
}
