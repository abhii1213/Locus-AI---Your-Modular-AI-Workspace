import { useNavigate } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";

// Temporary workspace landing page. Its real chat workflow will be added next.
export default function Agents() {
  const navigate = useNavigate();
  return (
    <main className="placeholder-workspace">
      <div className="placeholder-icon"><Sparkles size={30} /></div>
      <p className="eyebrow">AI WORKSPACE</p>
      <h1>AI Agents</h1>
      <p className="placeholder-description">A future workspace for LangGraph agents and tool-based workflows.</p>
      <div className="placeholder-note">
        <strong>This workspace is ready for the next development stage.</strong>
        <span>The shared navigation is working. We will connect its backend workflow next.</span>
      </div>
      <button className="back-to-documind" onClick={() => navigate("/documind")}>
        Open DocuMind <ArrowRight size={16} />
      </button>
    </main>
  );
}
