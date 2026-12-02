import React from "react";
import "./Loader.css";

// Shared loader: animated wave bars with an optional label.
//  - variant "card"   : bordered card sized for in-page areas (jobs grid, activities panel)
//  - variant "bare"   : just bars + label, e.g. inside the full-screen overlay
export default function Loader({ text = "Loading…", variant = "card", className = "" }) {
  return (
    <div
      className={`jab-loader jab-loader--${variant} ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <div className="jab-loader__bars" aria-hidden="true">
        <span /><span /><span /><span /><span />
      </div>
      {text && <p className="jab-loader__text">{text}</p>}
    </div>
  );
}
