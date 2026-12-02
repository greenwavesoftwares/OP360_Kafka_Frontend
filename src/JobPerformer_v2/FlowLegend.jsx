import React from "react";

/** Colour key for the node accents. Shown over the canvas by default; a host (the popup) can render it itself.
// Kept in its own file so a host can use it without pulling in React Flow. */
export default function FlowLegend({ className = "" }) {
  return (
    <ul className={`jab-flow__legend ${className}`.trim()} aria-hidden="true">
      <li><span className="jab-flow__swatch jab-flow__swatch--done" />Completed</li>
      <li><span className="jab-flow__swatch jab-flow__swatch--running" />In progress</li>
      <li><span className="jab-flow__swatch jab-flow__swatch--pending" />Not started</li>
      <li><span className="jab-flow__swatch jab-flow__swatch--failed" />Rejected / aborted</li>
    </ul>
  );
}
