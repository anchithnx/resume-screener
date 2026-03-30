/**
 * XAIVisualization.jsx
 * ====================
 * Recharts bar chart for LIME keyword importance weights.
 *
 * Visual encoding:
 *   - Positive weight (green) → word is pulling the score TOWARDS "Match"
 *   - Negative weight (red)   → word is pulling the score AWAY from "Match"
 *   - Bar length              → magnitude of influence
 *   - Sort order              → most influential words first
 *
 * The chart is horizontal so long keyword tokens don't overflow.
 */

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ReferenceLine,
} from "recharts";

// ── Colour palette ────────────────────────────────────────────────────────────
const COLOR_MATCH    = "#34d399"; // emerald-400  — positive influence
const COLOR_MISMATCH = "#f87171"; // red-400      — negative influence
const COLOR_NEUTRAL  = "#94a3b8"; // slate-400    — ~zero weight

function weightToColor(weight) {
  if (weight > 0.005)  return COLOR_MATCH;
  if (weight < -0.005) return COLOR_MISMATCH;
  return COLOR_NEUTRAL;
}


// ── Custom Tooltip ─────────────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const isPositive = d.weight > 0;

  return (
    <div
      style={{
        background: "rgba(15, 23, 42, 0.97)",
        border: `1px solid ${isPositive ? COLOR_MATCH : COLOR_MISMATCH}`,
        borderRadius: "8px",
        padding: "10px 14px",
        fontFamily: "'DM Mono', monospace",
        fontSize: 13,
        boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
      }}
    >
      <p style={{ color: "#e2e8f0", marginBottom: 4, fontWeight: 600 }}>
        {d.word}
      </p>
      <p style={{ color: isPositive ? COLOR_MATCH : COLOR_MISMATCH, margin: 0 }}>
        Weight: {d.weight > 0 ? "+" : ""}{d.weight.toFixed(5)}
      </p>
      <p style={{ color: "#64748b", margin: "4px 0 0", fontSize: 11 }}>
        {isPositive
          ? "↑ Pushes towards Match"
          : "↓ Pushes towards Rejection"}
      </p>
    </div>
  );
};


// ── Custom Y-Axis Tick ─────────────────────────────────────────────────────────
// Truncate long words and colour them by their weight polarity
const CustomYTick = ({ x, y, payload, data }) => {
  const entry = data.find((d) => d.word === payload.value);
  const color = entry ? weightToColor(entry.weight) : "#94a3b8";
  const label = payload.value.length > 16
    ? payload.value.slice(0, 14) + "…"
    : payload.value;

  return (
    <text
      x={x - 8}
      y={y}
      dy={4}
      textAnchor="end"
      fill={color}
      fontSize={12}
      fontFamily="'DM Mono', monospace"
      fontWeight={500}
    >
      {label}
    </text>
  );
};


// ── Main Component ─────────────────────────────────────────────────────────────
export default function XAIVisualization({ explanation }) {
  if (!explanation || explanation.length === 0) return null;

  // Sort by absolute weight descending for most-impactful-first display
  const sorted = [...explanation].sort(
    (a, b) => Math.abs(b.weight) - Math.abs(a.weight)
  );

  // Recharts needs the domain to include both negative and positive
  const maxAbs = Math.max(...sorted.map((d) => Math.abs(d.weight)));
  const domain = [-maxAbs * 1.15, maxAbs * 1.15];

  const matchCount    = sorted.filter((d) => d.weight > 0.005).length;
  const mismatchCount = sorted.filter((d) => d.weight < -0.005).length;

  return (
    <div
      style={{
        background: "rgba(15, 23, 42, 0.6)",
        border: "1px solid rgba(51, 65, 85, 0.8)",
        borderRadius: 16,
        padding: "28px 24px 20px",
        backdropFilter: "blur(8px)",
      }}
    >
      {/* ── Header ── */}
      <div style={{ marginBottom: 20 }}>
        <h3
          style={{
            fontFamily: "'Syne', sans-serif",
            fontSize: 17,
            fontWeight: 700,
            color: "#f1f5f9",
            margin: "0 0 6px",
            letterSpacing: "-0.3px",
          }}
        >
          LIME Keyword Importance
        </h3>
        <p
          style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: 12,
            color: "#64748b",
            margin: 0,
          }}
        >
          Top {sorted.length} features driving the match score
        </p>

        {/* Legend pills */}
        <div style={{ display: "flex", gap: 16, marginTop: 12 }}>
          {[
            { color: COLOR_MATCH,    label: `${matchCount} Match signals` },
            { color: COLOR_MISMATCH, label: `${mismatchCount} Mismatch signals` },
          ].map(({ color, label }) => (
            <div
              key={label}
              style={{ display: "flex", alignItems: "center", gap: 6 }}
            >
              <span
                style={{
                  width: 10, height: 10,
                  borderRadius: 2,
                  background: color,
                  display: "inline-block",
                }}
              />
              <span
                style={{
                  fontFamily: "'DM Mono', monospace",
                  fontSize: 11,
                  color: "#94a3b8",
                }}
              >
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Chart ── */}
      <ResponsiveContainer width="100%" height={sorted.length * 38 + 20}>
        <BarChart
          data={sorted}
          layout="vertical"
          margin={{ top: 0, right: 24, left: 100, bottom: 0 }}
          barSize={18}
        >
          {/* Subtle grid lines on X-axis only */}
          <CartesianGrid
            horizontal={false}
            strokeDasharray="3 3"
            stroke="rgba(51,65,85,0.5)"
          />

          {/* X Axis — weight values */}
          <XAxis
            type="number"
            domain={domain}
            tickFormatter={(v) => v.toFixed(3)}
            tick={{
              fill: "#475569",
              fontSize: 10,
              fontFamily: "'DM Mono', monospace",
            }}
            axisLine={{ stroke: "rgba(51,65,85,0.6)" }}
            tickLine={false}
          />

          {/* Y Axis — keyword labels */}
          <YAxis
            type="category"
            dataKey="word"
            width={100}
            tick={<CustomYTick data={sorted} />}
            axisLine={false}
            tickLine={false}
          />

          {/* Zero reference line */}
          <ReferenceLine
            x={0}
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />

          <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />

          <Bar dataKey="weight" radius={[0, 4, 4, 0]}>
            {sorted.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={weightToColor(entry.weight)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      {/* ── Footer note ── */}
      <p
        style={{
          fontFamily: "'DM Mono', monospace",
          fontSize: 10,
          color: "#334155",
          marginTop: 16,
          marginBottom: 0,
          textAlign: "center",
        }}
      >
        LIME surrogate model · {500} perturbation samples · bag-of-words tokenisation
      </p>
    </div>
  );
}
