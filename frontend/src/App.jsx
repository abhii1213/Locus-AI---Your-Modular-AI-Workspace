import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import DocuMind from "./pages/DocuMind/DocuMind";
import LLMChat from "./pages/LLMChat/LLMChat";
import WebSearch from "./pages/WebSearch/WebSearch";
import Agents from "./pages/Agents/Agents";
import "./App.css";

// The application shell stays mounted while the selected workspace changes.
function AppLayout() {
  return (
    <div className="app">
      <Sidebar />
      <div className="workspace-area">
        <Routes>
          <Route path="/documind" element={<DocuMind />} />
          <Route path="/llm-chat" element={<LLMChat />} />
          <Route path="/web-search" element={<WebSearch />} />
          <Route path="/agents" element={<Agents />} />
          <Route path="*" element={<Navigate to="/documind" replace />} />
        </Routes>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppLayout />
    </BrowserRouter>
  );
}
