import React from "react";
import "./StatusBadge.css";

const STATUS_MAP = {
  "not started":       { label: "Not Started",       tone: "warning" },
  started:             { label: "Started",           tone: "info", pulse: true },
  "sent for approval": { label: "Sent For Approval", tone: "info" },
  "review started":    { label: "Review Started",    tone: "info", pulse: true },
  approved:            { label: "Approved",          tone: "success" },
  completed:           { label: "Completed",         tone: "success" },
  rejected:            { label: "Rejected",          tone: "danger" },
  aborted:             { label: "Aborted",           tone: "danger" },
};

const FALLBACK = { tone: "warning" };

export default function StatusBadge({ status }) {
  const key = (status || "").trim().toLowerCase();
  const entry = STATUS_MAP[key] || { ...FALLBACK, label: status || "Unknown" };

  return (
    <span className={`jab-status jab-status--${entry.tone}`}>
      <span className={`jab-status__dot ${entry.pulse ? "jab-status__dot--pulse" : ""}`} />
      {entry.label}
    </span>
  );
}