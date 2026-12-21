import React from "react";
import GreenWaveLoader from "../../components/shared/loader/GreenWaveLoader";
import "./SectionLoader.css";

// In-page loader for a section of the board (jobs grid, activities panel).
// Wraps the shared GreenWaveLoader in a card sized for inline use, so the
// full-size brand loader is only used by the full-screen overlay.
export default function SectionLoader({ text = "Loading…", size = 110 }) {
  return (
    <div className="jab-section-loader" role="status" aria-live="polite">
      {/* label={null}: the visible caption below is what's announced, once */}
      <GreenWaveLoader size={size} label={null} />
      <p className="jab-section-loader__text">{text}</p>
    </div>
  );
}
