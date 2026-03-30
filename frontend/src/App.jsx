/**
 * App.jsx
 * =======
 * Resume Screening Dashboard
 *
 * Aesthetic: Dark industrial / data terminal
 *   - Deep slate backgrounds with subtle blue-black gradients
 *   - Monospaced accents (DM Mono) for data values
 *   - Syne for display headings — geometric, authoritative
 *   - Vivid emerald / red accent colours for match / rejection signals
 *   - Animated score gauge, drag-and-drop upload zone
 *   - History sidebar with collapsible records
 */

import { useState, useCallback, useEffect, useRef } from "react";
import axios from "axios";
import {
  Upload,
  FileText,
  Zap,
  Clock,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  MinusCircle,
  XCircle,
  RefreshCw,
  Database,
  Brain,
} from "lucide-react";
import XAIVisualization from "./components/XAIVisualization";

const API = "/api";

// ── Verdict config ────────────────────────────────────────────────────────────
const VERDICT_CONFIG = {
  Shortlist: { color: "#34d399", bg: "rgba(52,211,153,0.12)", Icon: CheckCircle2, label: "SHORTLIST" },
  Review:    { color: "#fbbf24", bg: "rgba(251,191,36,0.12)",  Icon: MinusCircle,  label: "REVIEW"     },
  Reject:    { color: "#f87171", bg: "rgba(248,113,113,0.12)", Icon: XCircle,      label: "REJECT"     },
};

// ══════════════════════════════════════════════════════════════════════════════
// Score Gauge (SVG arc)
// ══════════════════════════════════════════════════════════════════════════════
function ScoreGauge({ score }) {
  const pct    = score ?? 0;
  const deg    = pct * 180;                     // 0° = leftmost, 180° = rightmost
  const r      = 70;
  const cx     = 90;
  const cy     = 90;
  const startX = cx - r;
  const startY = cy;
  // Arc endpoint from angle
  const rad   = ((deg - 180) * Math.PI) / 180;
  const endX  = cx + r * Math.cos(rad);
  const endY  = cy + r * Math.sin(rad);
  const large = deg > 180 ? 1 : 0;

  const color =
    pct >= 0.75 ? "#34d399" :
    pct >= 0.50 ? "#fbbf24" :
    "#f87171";

  // Animate on mount
  const [displayed, setDisplayed] = useState(0);
  useEffect(() => {
    let start = 0;
    const end = pct;
    const step = end / 40;
    const timer = setInterval(() => {
      start = Math.min(start + step, end);
      setDisplayed(start);
      if (start >= end) clearInterval(timer);
    }, 16);
    return () => clearInterval(timer);
  }, [pct]);

  const dRad  = ((displayed * 180 - 180) * Math.PI) / 180;
  const dEndX = cx + r * Math.cos(dRad);
  const dEndY = cy + r * Math.sin(dRad);
  const dLarge = displayed * 180 > 180 ? 1 : 0;

  return (
    <div style={{ textAlign: "center" }}>
      <svg width={180} height={100} viewBox="0 0 180 100">
        {/* Track arc */}
        <path
          d={`M ${startX} ${startY} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="rgba(51,65,85,0.8)"
          strokeWidth={12}
          strokeLinecap="round"
        />
        {/* Value arc */}
        {displayed > 0 && (
          <path
            d={`M ${startX} ${startY} A ${r} ${r} 0 ${dLarge} 1 ${dEndX} ${dEndY}`}
            fill="none"
            stroke={color}
            strokeWidth={12}
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 6px ${color}88)` }}
          />
        )}
        {/* Needle dot */}
        {displayed > 0 && (
          <circle cx={dEndX} cy={dEndY} r={5} fill={color} />
        )}
        {/* Centre value */}
        <text
          x={cx}
          y={cy - 6}
          textAnchor="middle"
          fill={color}
          fontSize={26}
          fontWeight={700}
          fontFamily="'DM Mono', monospace"
        >
          {(displayed * 100).toFixed(1)}
        </text>
        <text
          x={cx}
          y={cy + 12}
          textAnchor="middle"
          fill="#475569"
          fontSize={10}
          fontFamily="'DM Mono', monospace"
        >
          MATCH SCORE
        </text>
        {/* Scale labels */}
        <text x={startX - 2} y={cy + 16} fill="#334155" fontSize={9} fontFamily="'DM Mono', monospace">0</text>
        <text x={cx + r - 4} y={cy + 16} fill="#334155" fontSize={9} fontFamily="'DM Mono', monospace">100</text>
      </svg>
    </div>
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// Upload Zone
// ══════════════════════════════════════════════════════════════════════════════
function UploadZone({ file, onFile }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped && dropped.type === "application/pdf") onFile(dropped);
  }, [onFile]);

  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      style={{
        border: `2px dashed ${dragging ? "#34d399" : file ? "#34d39966" : "rgba(71,85,105,0.7)"}`,
        borderRadius: 12,
        padding: "28px 20px",
        textAlign: "center",
        cursor: "pointer",
        background: dragging
          ? "rgba(52,211,153,0.06)"
          : file
          ? "rgba(52,211,153,0.04)"
          : "rgba(15,23,42,0.4)",
        transition: "all 0.2s ease",
        backdropFilter: "blur(4px)",
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf"
        style={{ display: "none" }}
        onChange={(e) => e.target.files[0] && onFile(e.target.files[0])}
      />

      {file ? (
        <>
          <FileText size={32} color="#34d399" style={{ margin: "0 auto 8px" }} />
          <p style={{ color: "#34d399", fontFamily: "'DM Mono', monospace", fontSize: 13, margin: "0 0 4px", fontWeight: 600 }}>
            {file.name}
          </p>
          <p style={{ color: "#475569", fontSize: 11, fontFamily: "'DM Mono', monospace", margin: 0 }}>
            {(file.size / 1024).toFixed(1)} KB · click to replace
          </p>
        </>
      ) : (
        <>
          <Upload size={32} color="#475569" style={{ margin: "0 auto 10px" }} />
          <p style={{ color: "#94a3b8", fontSize: 14, margin: "0 0 4px", fontFamily: "'Syne', sans-serif", fontWeight: 600 }}>
            Drop resume PDF here
          </p>
          <p style={{ color: "#334155", fontSize: 11, fontFamily: "'DM Mono', monospace", margin: 0 }}>
            or click to browse · max 10 MB
          </p>
        </>
      )}
    </div>
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// History Item
// ══════════════════════════════════════════════════════════════════════════════
function HistoryItem({ item }) {
  const [open, setOpen] = useState(false);
  const cfg = VERDICT_CONFIG[item.verdict] || VERDICT_CONFIG.Review;

  return (
    <div
      style={{
        borderRadius: 10,
        border: "1px solid rgba(51,65,85,0.6)",
        overflow: "hidden",
        marginBottom: 8,
      }}
    >
      <div
        onClick={() => setOpen(!open)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 14px",
          cursor: "pointer",
          background: "rgba(15,23,42,0.5)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <cfg.Icon size={14} color={cfg.color} />
          <span style={{ color: "#cbd5e1", fontSize: 12, fontFamily: "'DM Mono', monospace" }}>
            {item.filename}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: cfg.color, fontSize: 12, fontFamily: "'DM Mono', monospace", fontWeight: 700 }}>
            {(item.score * 100).toFixed(1)}%
          </span>
          {open ? <ChevronDown size={13} color="#475569" /> : <ChevronRight size={13} color="#475569" />}
        </div>
      </div>

      {open && item.explanation && (
        <div style={{ padding: "12px 14px", background: "rgba(2,6,23,0.4)", borderTop: "1px solid rgba(51,65,85,0.4)" }}>
          <XAIVisualization explanation={item.explanation} />
        </div>
      )}
    </div>
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// Main App
// ══════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [file, setFile]       = useState(null);
  const [jdText, setJdText]   = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult]   = useState(null);
  const [error, setError]     = useState(null);
  const [history, setHistory] = useState([]);
  const [histLoading, setHistLoading] = useState(false);

  // ── Load history on mount ──────────────────────────────────────────────────
  const loadHistory = useCallback(async () => {
    setHistLoading(true);
    try {
      const { data } = await axios.get(`${API}/history?limit=10`);
      setHistory(data.results || []);
    } catch {
      // History load failure is non-critical
    } finally {
      setHistLoading(false);
    }
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  // ── Submit analysis ────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!file || !jdText.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append("resume", file);
    formData.append("jd_text", jdText.trim());

    console.log("[ResumeIQ] Submitting analysis...", { filename: file.name, jdLength: jdText.trim().length });

    try {
      const { data } = await axios.post(`${API}/analyse`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 300_000,   // LIME can take 60-120s+ on CPU — generous timeout
      });
      console.log("[ResumeIQ] Analysis result:", data);
      setResult(data);
      await loadHistory();
    } catch (err) {
      console.error("[ResumeIQ] Analysis failed:", err);
      const detail = err.response?.data?.detail;
      const msg = typeof detail === "string" ? detail
        : err.response?.data?.message
        || err.message
        || "An unexpected error occurred.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const canSubmit = file && jdText.trim().length >= 50 && !loading;
  const verdict   = result ? (VERDICT_CONFIG[result.verdict] || VERDICT_CONFIG.Review) : null;

  return (
    <>
      {/* ── Google Fonts ── */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@600;700;800&family=DM+Mono:wght@400;500&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        body {
          background: #020617;
          color: #e2e8f0;
          min-height: 100vh;
          font-family: 'DM Mono', monospace;
        }

        /* Noise texture overlay */
        body::before {
          content: '';
          position: fixed;
          inset: 0;
          background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.04'/%3E%3C/svg%3E");
          pointer-events: none;
          z-index: 0;
        }

        textarea:focus { outline: none; }

        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: rgba(15,23,42,0.5); }
        ::-webkit-scrollbar-thumb { background: #1e3a5f; border-radius: 3px; }

        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .fade-up { animation: fadeUp 0.4s ease forwards; }
        .pulse-glow { animation: pulseGlow 2s ease-in-out infinite; }
        @keyframes pulseGlow {
          0%, 100% { box-shadow: 0 0 12px rgba(52,211,153,0.3); }
          50%       { box-shadow: 0 0 24px rgba(52,211,153,0.6); }
        }
      `}</style>

      <div style={{ position: "relative", zIndex: 1, minHeight: "100vh" }}>

        {/* ── Top Bar ── */}
        <header
          style={{
            borderBottom: "1px solid rgba(30,58,95,0.6)",
            padding: "16px 32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "rgba(2,6,23,0.8)",
            backdropFilter: "blur(12px)",
            position: "sticky",
            top: 0,
            zIndex: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Brain size={22} color="#34d399" />
            <span style={{ fontFamily: "'Syne', sans-serif", fontSize: 18, fontWeight: 800, letterSpacing: "-0.5px" }}>
              Resume<span style={{ color: "#34d399" }}>IQ</span>
            </span>
            <span
              style={{
                background: "rgba(52,211,153,0.1)",
                border: "1px solid rgba(52,211,153,0.3)",
                color: "#34d399",
                fontSize: 9,
                fontFamily: "'DM Mono', monospace",
                padding: "2px 7px",
                borderRadius: 4,
                letterSpacing: "1px",
              }}
            >
              BERT + LIME
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#334155", fontSize: 11 }}>
            <Database size={12} />
            <span>MongoDB · motor async</span>
          </div>
        </header>

        {/* ── Main Layout ── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 380px",
            gap: 0,
            maxWidth: 1280,
            margin: "0 auto",
            padding: "32px 32px 60px",
            gap: 28,
          }}
        >
          {/* ════════════════════════════════════════════════════════════════
              LEFT COLUMN — Input + Results
          ════════════════════════════════════════════════════════════════ */}
          <div>
            {/* Section label */}
            <p style={{ color: "#334155", fontSize: 10, letterSpacing: "2px", marginBottom: 20, fontWeight: 500 }}>
              ANALYSIS INPUT
            </p>

            {/* Upload Zone */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ color: "#64748b", fontSize: 11, display: "block", marginBottom: 8, letterSpacing: "0.5px" }}>
                01 · RESUME PDF
              </label>
              <UploadZone file={file} onFile={setFile} />
            </div>

            {/* JD Textarea */}
            <div style={{ marginBottom: 24 }}>
              <label style={{ color: "#64748b", fontSize: 11, display: "block", marginBottom: 8, letterSpacing: "0.5px" }}>
                02 · JOB DESCRIPTION
                <span style={{ color: "#334155", marginLeft: 8 }}>
                  ({jdText.length} chars{jdText.length < 50 ? ` · need ${50 - jdText.length} more` : " ✓"})
                </span>
              </label>
              <textarea
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Paste the full job description here. Include required skills, qualifications, and responsibilities for best LIME accuracy..."
                rows={8}
                style={{
                  width: "100%",
                  background: "rgba(15,23,42,0.6)",
                  border: "1px solid rgba(51,65,85,0.7)",
                  borderRadius: 12,
                  padding: "14px 16px",
                  color: "#cbd5e1",
                  fontSize: 13,
                  fontFamily: "'DM Mono', monospace",
                  lineHeight: 1.65,
                  resize: "vertical",
                  backdropFilter: "blur(4px)",
                  transition: "border-color 0.2s",
                }}
                onFocus={(e) => e.target.style.borderColor = "rgba(52,211,153,0.5)"}
                onBlur={(e)  => e.target.style.borderColor = "rgba(51,65,85,0.7)"}
              />
            </div>

            {/* Submit Button */}
            <button
              onClick={handleSubmit}
              disabled={!canSubmit}
              className={result && !loading ? "pulse-glow" : ""}
              style={{
                width: "100%",
                padding: "14px 24px",
                borderRadius: 12,
                border: "none",
                background: canSubmit
                  ? "linear-gradient(135deg, #059669, #34d399)"
                  : "rgba(30,41,59,0.6)",
                color: canSubmit ? "#fff" : "#334155",
                fontSize: 14,
                fontFamily: "'Syne', sans-serif",
                fontWeight: 700,
                cursor: canSubmit ? "pointer" : "not-allowed",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                letterSpacing: "0.5px",
                transition: "all 0.2s ease",
                boxShadow: canSubmit ? "0 4px 20px rgba(52,211,153,0.2)" : "none",
              }}
            >
              {loading ? (
                <>
                  <RefreshCw size={16} style={{ animation: "spin 1s linear infinite" }} />
                  Running BERT + LIME pipeline...
                </>
              ) : (
                <>
                  <Zap size={16} />
                  Analyse Resume
                </>
              )}
            </button>

            {/* LIME timing note */}
            {loading && (
              <p style={{ textAlign: "center", color: "#334155", fontSize: 11, marginTop: 10 }}>
                ⏳ LIME runs 500 perturbations — this takes 30–60s on CPU. Please wait.
              </p>
            )}

            {/* ── Error State ── */}
            {error && (
              <div
                className="fade-up"
                style={{
                  marginTop: 20,
                  padding: "14px 16px",
                  borderRadius: 10,
                  background: "rgba(248,113,113,0.08)",
                  border: "1px solid rgba(248,113,113,0.3)",
                  display: "flex",
                  gap: 10,
                  alignItems: "flex-start",
                }}
              >
                <AlertCircle size={16} color="#f87171" style={{ flexShrink: 0, marginTop: 1 }} />
                <p style={{ color: "#fca5a5", fontSize: 13, lineHeight: 1.5 }}>{error}</p>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════
                RESULT PANEL
            ═══════════════════════════════════════════════════════════════ */}
            {result && !loading && (
              <div
                className="fade-up"
                style={{
                  marginTop: 28,
                  background: "rgba(15,23,42,0.7)",
                  border: "1px solid rgba(51,65,85,0.8)",
                  borderRadius: 16,
                  overflow: "hidden",
                  backdropFilter: "blur(8px)",
                }}
              >
                {/* Result header */}
                <div
                  style={{
                    padding: "20px 24px",
                    background: "rgba(2,6,23,0.5)",
                    borderBottom: "1px solid rgba(51,65,85,0.5)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <p style={{ color: "#334155", fontSize: 10, letterSpacing: "2px", marginBottom: 4 }}>
                      ANALYSIS RESULT
                    </p>
                    <p style={{ color: "#cbd5e1", fontSize: 13, fontFamily: "'DM Mono', monospace" }}>
                      {result.filename}
                    </p>
                  </div>

                  {/* Verdict badge */}
                  <div
                    style={{
                      padding: "8px 16px",
                      borderRadius: 8,
                      background: verdict.bg,
                      border: `1px solid ${verdict.color}44`,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <verdict.Icon size={15} color={verdict.color} />
                    <span
                      style={{
                        color: verdict.color,
                        fontFamily: "'Syne', sans-serif",
                        fontWeight: 700,
                        fontSize: 13,
                        letterSpacing: "1px",
                      }}
                    >
                      {verdict.label}
                    </span>
                  </div>
                </div>

                <div style={{ padding: "24px" }}>
                  {/* Score Gauge */}
                  <ScoreGauge score={result.score} />

                  {/* Stats row */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 12,
                      marginTop: 20,
                      marginBottom: 28,
                    }}
                  >
                    {[
                      { label: "SIMILARITY", value: `${result.score_pct}%` },
                      { label: "VERDICT",    value: result.verdict },
                      { label: "KEYWORDS",   value: `${result.explanation?.length ?? 0} features` },
                    ].map(({ label, value }) => (
                      <div
                        key={label}
                        style={{
                          textAlign: "center",
                          padding: "12px",
                          background: "rgba(2,6,23,0.5)",
                          borderRadius: 8,
                          border: "1px solid rgba(30,41,59,0.8)",
                        }}
                      >
                        <p style={{ color: "#334155", fontSize: 9, letterSpacing: "1.5px", marginBottom: 4 }}>{label}</p>
                        <p style={{ color: "#94a3b8", fontSize: 13, fontWeight: 600, fontFamily: "'DM Mono', monospace" }}>{value}</p>
                      </div>
                    ))}
                  </div>

                  {/* LIME Visualization */}
                  {result.explanation?.length > 0 && (
                    <XAIVisualization explanation={result.explanation} />
                  )}

                  {/* Mongo ID */}
                  {result.id && (
                    <p style={{ color: "#1e3a5f", fontSize: 10, fontFamily: "'DM Mono', monospace", marginTop: 16, textAlign: "right" }}>
                      MongoDB ID: {result.id}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ════════════════════════════════════════════════════════════════
              RIGHT COLUMN — History Sidebar
          ════════════════════════════════════════════════════════════════ */}
          <div>
            <div
              style={{
                position: "sticky",
                top: 88,
                background: "rgba(15,23,42,0.6)",
                border: "1px solid rgba(51,65,85,0.6)",
                borderRadius: 16,
                overflow: "hidden",
                backdropFilter: "blur(8px)",
              }}
            >
              {/* Sidebar header */}
              <div
                style={{
                  padding: "16px 18px",
                  borderBottom: "1px solid rgba(51,65,85,0.5)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: "rgba(2,6,23,0.4)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Clock size={14} color="#64748b" />
                  <span style={{ color: "#94a3b8", fontSize: 12, fontFamily: "'Syne', sans-serif", fontWeight: 600, letterSpacing: "0.5px" }}>
                    Recent Analyses
                  </span>
                </div>
                <button
                  onClick={loadHistory}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "#475569",
                    padding: 2,
                  }}
                >
                  <RefreshCw
                    size={13}
                    style={{ animation: histLoading ? "spin 1s linear infinite" : "none" }}
                  />
                </button>
              </div>

              <div
                style={{
                  maxHeight: "calc(100vh - 200px)",
                  overflowY: "auto",
                  padding: 12,
                }}
              >
                {histLoading && history.length === 0 && (
                  <p style={{ color: "#334155", fontSize: 11, textAlign: "center", padding: "20px 0" }}>
                    Loading history...
                  </p>
                )}

                {!histLoading && history.length === 0 && (
                  <div style={{ textAlign: "center", padding: "32px 16px" }}>
                    <Database size={28} color="#1e3a5f" style={{ margin: "0 auto 10px" }} />
                    <p style={{ color: "#334155", fontSize: 12 }}>No analyses yet.</p>
                    <p style={{ color: "#1e293b", fontSize: 11, marginTop: 4 }}>
                      Upload a resume to get started.
                    </p>
                  </div>
                )}

                {history.map((item) => (
                  <HistoryItem key={item._id} item={item} />
                ))}
              </div>

              {/* Stats footer */}
              {history.length > 0 && (
                <div
                  style={{
                    padding: "10px 16px",
                    borderTop: "1px solid rgba(51,65,85,0.4)",
                    background: "rgba(2,6,23,0.4)",
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: 4,
                  }}
                >
                  {[
                    { label: "Total",     value: history.length },
                    { label: "Shortlist", value: history.filter(h => h.verdict === "Shortlist").length, color: "#34d399" },
                    { label: "Reject",    value: history.filter(h => h.verdict === "Reject").length,    color: "#f87171" },
                  ].map(({ label, value, color }) => (
                    <div key={label} style={{ textAlign: "center" }}>
                      <p style={{ color: color || "#64748b", fontSize: 14, fontWeight: 700, fontFamily: "'DM Mono', monospace" }}>{value}</p>
                      <p style={{ color: "#334155", fontSize: 9, letterSpacing: "1px" }}>{label.toUpperCase()}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
