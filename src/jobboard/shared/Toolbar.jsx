import React, { useEffect, useRef, useState } from "react";
import { RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { useBoardRole } from "./BoardRoleContext";
import "./Toolbar.css";

// The status chips ("To do" for a performer, "Awaiting review" for a reviewer) come from the role: see role.statusFilters.

// Presets for the "Filters" popover, keyed against JobDetails.scheduledJobStartTime.
export const MONTH_FILTER_PRESETS = [
  { key: "today", label: "Today" },
  { key: "current", label: "Current month" },
  { key: "last", label: "Last month" },
  { key: "upcoming", label: "Upcoming month" },
  { key: "custom", label: "Custom" },
];

// There is no "All" any more: the scheduled-date filter always has a range, and it starts on the current month.
export const DEFAULT_MONTH_FILTER = { preset: "current", from: "", to: "" };
// Kept so older imports keep working; it is the same as the default now.
export const EMPTY_MONTH_FILTER = DEFAULT_MONTH_FILTER;

// Defensive: works for undefined, null, or a well-formed filter object,
// so a parent that hasn't been updated to pass monthFilter yet can't
// crash this (or anything that imports this helper).
export function isMonthFilterActive(monthFilter) {
  if (!monthFilter || !monthFilter.preset || monthFilter.preset === "all") return false;
  // A custom range with neither date filled in isn't restricting anything yet.
  if (monthFilter.preset === "custom") return !!(monthFilter.from || monthFilter.to);
  return true;
}

export default function Toolbar({
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  monthFilter,
  onMonthFilterChange,
  onRefresh,
  refreshing = false,
  dateOnly = false, // self job review: no status filter, and the date filter starts on "All dates"
}) {
  const { statusFilters } = useBoardRole();
  // Normalized once, up front, so every reference below — state reads,
  // handlers, JSX — is guaranteed a real object even if the parent passes
  // undefined/null/omits the prop entirely (e.g. not updated yet).
  const safeMonthFilter = monthFilter && typeof monthFilter === "object" ? monthFilter : DEFAULT_MONTH_FILTER;
  const safeOnMonthFilterChange =
    typeof onMonthFilterChange === "function"
      ? onMonthFilterChange
      : () => {
          // Loud on purpose: silently no-op-ing here is exactly what makes a
          // disconnected parent look like "the filter doesn't work" with zero
          // error and zero visual feedback. If you see this, whatever renders
          // <Toolbar> isn't passing onMonthFilterChange (and probably not
          // monthFilter either) — wire both through from the parent's state.
          console.warn(
            "[Toolbar] onMonthFilterChange prop is missing or not a function — " +
              "month filter clicks are being silently ignored.",
          );
        };

  const [isOpen, setIsOpen] = useState(false);
  const wrapRef = useRef(null);
  // The current month is the starting point, not something the user applied, so it does not count as "active".
  const dateActive = isMonthFilterActive(safeMonthFilter) && (dateOnly || safeMonthFilter.preset !== DEFAULT_MONTH_FILTER.preset);
  const statusActive = !dateOnly && statusFilter !== "All";
  const presets = dateOnly ? [{ key: "all", label: "All dates" }, ...MONTH_FILTER_PRESETS] : MONTH_FILTER_PRESETS;
  const active = dateActive || statusActive; // any filter applied
  const activeCount = (dateActive ? 1 : 0) + (statusActive ? 1 : 0);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setIsOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const selectPreset = (key) => safeOnMonthFilterChange({ ...safeMonthFilter, preset: key });
  const setCustomDate = (field, value) => safeOnMonthFilterChange({ ...safeMonthFilter, preset: "custom", [field]: value });
  const clearAllFilters = () => {
    safeOnMonthFilterChange(dateOnly ? { preset: "all", from: "", to: "" } : DEFAULT_MONTH_FILTER);
    if (!dateOnly) onStatusFilterChange("All");
  };

  const radio = (group, checked, onChange, label) => (
    <label key={label} className="jab-toolbar__radio-row">
      <input type="radio" name={group} className="jab-toolbar__radio-input" checked={checked} onChange={onChange} />
      <span className={`jab-toolbar__radio-dot${checked ? " jab-toolbar__radio-dot--checked" : ""}`} aria-hidden="true" />
      <span>{label}</span>
    </label>
  );

  return (
    <div className="jab-toolbar">
      <div className="jab-toolbar__search">
        <Search size={14} className="jab-toolbar__search-icon" />
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search by job, ID or instrument"
          className="jab-toolbar__input"
        />
      </div>

      <span className="jab-toolbar__more-wrap" ref={wrapRef}>
        <button
          type="button"
          className={`jab-toolbar__more${active ? " jab-toolbar__more--active" : ""}`}
          onClick={() => setIsOpen((v) => !v)}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
        >
          <SlidersHorizontal size={13} />
          Filters
          {active && <span className="jab-toolbar__count">{activeCount}</span>}
        </button>

        {isOpen && (
          <div className="jab-toolbar__popover" role="dialog" aria-label="Filters">
            <div className="jab-toolbar__popover-header">
              <span>Filters</span>
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Close">
                <X size={14} />
              </button>
            </div>

            <div className="jab-toolbar__popover-body">
              {!dateOnly && (
                <div className="jab-toolbar__section">
                  <p className="jab-toolbar__section-title">Status</p>
                  <div className="jab-toolbar__options">
                    {statusFilters.map((st) =>
                      radio("jab-status-filter", statusFilter === st, () => onStatusFilterChange(st), st),
                    )}
                  </div>
                </div>
              )}

              <div className="jab-toolbar__section">
                <p className="jab-toolbar__section-title">{dateOnly ? "Start date" : "Scheduled date"}</p>
                <div className="jab-toolbar__options">
                  {presets.map(({ key, label }) =>
                    radio("jab-month-filter", safeMonthFilter.preset === key, () => selectPreset(key), label),
                  )}
                </div>

                {safeMonthFilter.preset === "custom" && (
                  <div className="jab-toolbar__custom-range">
                    <label>
                      From
                      <input
                        type="date"
                        value={safeMonthFilter.from || ""}
                        max={safeMonthFilter.to || undefined}
                        onChange={(e) => setCustomDate("from", e.target.value)}
                      />
                    </label>
                    <label>
                      To
                      <input
                        type="date"
                        value={safeMonthFilter.to || ""}
                        min={safeMonthFilter.from || undefined}
                        onChange={(e) => setCustomDate("to", e.target.value)}
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div className="jab-toolbar__popover-footer">
              <button type="button" className="jab-toolbar__clear" onClick={clearAllFilters} disabled={!active}>
                <X size={12} />
                Clear all
              </button>
            </div>
          </div>
        )}
      </span>

      {onRefresh && (
        <button
          type="button"
          className="jab-toolbar__more jab-toolbar__refresh"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh jobs"
          title="Refresh jobs"
        >
          <RefreshCw size={14} className={refreshing ? "jab-spin" : ""} />
        </button>
      )}
    </div>
  );
}
