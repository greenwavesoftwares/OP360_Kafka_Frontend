import React, { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { ChevronLeft, ChevronRight, ClipboardCheck } from "lucide-react";
import StatusBadge from "./StatusBadge";
import "./JobsCalendar.css";
import SectionLoader from "./SectionLoader";

// Month calendar of the reviewer's jobs.
//
// A job occupies the days from its scheduled start to its scheduled end (end falls back to the start day when the
// server sends none). On wide screens each job is a bar across the days it spans, at most MAX_LANES per week, with a
// "+N more" button where the rest do not fit. On phones the cells are too narrow for bars, so each day shows dots
// instead. In both cases tapping a day lists that day's jobs below the grid, and tapping a job opens it exactly like
// a card in the list view does.
//
// Same component as the reviewer's calendar; only the colour rule (toneOf) and the "to do" wording differ.
const MAX_LANES = 3;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]; // week starts on Sunday
const dayKey = (d) => d.format("YYYY-MM-DD");

// Colour = what the performer needs to know at a glance. Amber wins: I still have activities to do in this job
// (remainingActivities counts MY activities that are not Completed / Aborted).
function toneOf(job) {
  const s = (job.jobStatus || "").trim().toLowerCase();
  const closed = s === "completed" || s === "rejected" || s === "aborted";
  if (!closed && (job.remainingActivities ?? 0) > 0) return "attention";
  if (s === "completed") return "success";
  if (s === "rejected" || s === "aborted") return "danger";
  if (s === "not started") return "neutral";
  return "info";
}

// The job's scheduled end. The summary the server sends for a job card may name it differently, so a few likely
// names are tried, then the latest scheduled end among the job's own activities (when they came with it).
const END_FIELDS = [
  "scheduledJobEndTime",
  "scheduledJobEndDate",
  "scheduledEndTime",
  "scheduledEndDate",
  "jobEndTime",
  "jobEndDate",
  "endTime",
  "endDate",
  "plannedEndTime",
  "dueDate",
];
const valid = (v) => Boolean(v) && dayjs(v).isValid();

export function jobEndOf(job) {
  for (const f of END_FIELDS) if (valid(job[f])) return job[f];
  const acts = job.activities ?? job.task?.activities;
  if (Array.isArray(acts)) {
    const ends = acts.map((a) => a.scheduledActivityEndTime).filter(valid);
    if (ends.length) return ends.reduce((a, b) => (dayjs(b).isAfter(a) ? b : a));
  }
  return null;
}

function spanOf(job) {
  const start = dayjs(job.scheduledJobStartTime);
  if (!job.scheduledJobStartTime || !start.isValid()) return null;
  const endValue = jobEndOf(job);
  const rawEnd = endValue ? dayjs(endValue) : start;
  const end = rawEnd.isValid() && !rawEnd.isBefore(start) ? rawEnd : start;
  return { start: start.startOf("day"), end: end.startOf("day") };
}

// Lay one week out: which jobs get which lane (row), and how many are hidden per day.
function layoutWeek(days, spans) {
  const first = days[0];
  const last = days[6];
  const segs = spans
    .filter((x) => !x.span.end.isBefore(first) && !x.span.start.isAfter(last))
    .map(({ job, span }) => {
      const from = span.start.isBefore(first) ? first : span.start;
      const to = span.end.isAfter(last) ? last : span.end;
      return {
        job,
        col: from.diff(first, "day"),
        len: to.diff(from, "day") + 1,
        continuesBefore: span.start.isBefore(first),
        continuesAfter: span.end.isAfter(last),
      };
    })
    // awaiting jobs first, then earliest start, then the longest bar
    .sort((a, b) => (toneOf(b.job) === "attention") - (toneOf(a.job) === "attention") || a.col - b.col || b.len - a.len);

  const lanes = []; // lanes[i] = segments already in that lane
  const shown = [];
  const hidden = Array(7).fill(0);
  segs.forEach((seg) => {
    let lane = lanes.findIndex((l) => l.every((o) => seg.col + seg.len <= o.col || o.col + o.len <= seg.col));
    if (lane === -1) lane = lanes.length;
    if (lane >= MAX_LANES) {
      for (let c = seg.col; c < seg.col + seg.len; c += 1) hidden[c] += 1;
      return;
    }
    (lanes[lane] ||= []).push(seg);
    shown.push({ ...seg, lane });
  });
  return { shown, hidden };
}

function formatSpan(job) {
  const fmt = (v) => (v && dayjs(v).isValid() ? dayjs(v).format("D MMM, h:mm A") : null);
  const a = fmt(job.scheduledJobStartTime);
  const b = fmt(jobEndOf(job));
  if (a && b) return `${a} – ${b}`;
  return a || "Not scheduled";
}

export default function JobsCalendar({ jobs, loading, selectedJobId, onSelectJob, focusDate, onMonthChange }) {
  const [month, setMonth] = useState(() => dayjs(focusDate ?? undefined).startOf("month"));
  const [selected, setSelected] = useState(() => dayjs().startOf("day"));
  const agendaRef = useRef(null);

  // A click on a day (or its "+N more") brings that day's job list into view - on a phone it sits below the whole
  // month grid. Month paging and filter-driven re-focusing select a day too, but must not scroll the page.
  const pickDay = (day) => {
    setSelected(day);
    requestAnimationFrame(() => {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      agendaRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  };

  // When the date filter changes (preset or custom range), jump to its month and select its first day.
  useEffect(() => {
    if (!focusDate) return;
    const day = dayjs(focusDate).startOf("day");
    setMonth(day.startOf("month"));
    setSelected(day);
  }, [focusDate]);

  // If no job carries an end date the bars can only be one day long: say why, once, with the field names to look at.
  useEffect(() => {
    if (!jobs.length || jobs.some((j) => jobEndOf(j))) return;
    console.warn(
      "[JobsCalendar] No end date found on any job, so every job is drawn on its start day only. " +
        "Date-like fields on the first job:",
      Object.keys(jobs[0]).filter((k) => /time|date|end/i.test(k)),
      "- add the right one to END_FIELDS in JobsCalendar.jsx.",
    );
  }, [jobs]);

  const spans = useMemo(() => jobs.map((job) => ({ job, span: spanOf(job) })).filter((x) => x.span), [jobs]);
  const unscheduled = jobs.length - spans.length;

  const weeks = useMemo(() => {
    const gridStart = month.startOf("week");
    const count = Math.ceil((month.daysInMonth() + month.diff(gridStart, "day")) / 7);
    return Array.from({ length: count }, (_, w) =>
      Array.from({ length: 7 }, (_, d) => gridStart.add(w * 7 + d, "day")),
    );
  }, [month]);

  const layouts = useMemo(() => weeks.map((days) => layoutWeek(days, spans)), [weeks, spans]);

  const jobsOn = (day) => spans.filter(({ span }) => !span.start.isAfter(day) && !span.end.isBefore(day)).map((x) => x.job);

  const today = dayjs().startOf("day");
  const goTo = (m) => {
    onMonthChange?.(m.toDate()); // the page turns the visible month into the "Scheduled date" filter
    setMonth(m);
    setSelected(m.isSame(today, "month") ? today : m);
  };

  const dayJobs = useMemo(
    () =>
      jobsOn(selected).sort(
        (a, b) =>
          (toneOf(b) === "attention") - (toneOf(a) === "attention") ||
          dayjs(a.scheduledJobStartTime).valueOf() - dayjs(b.scheduledJobStartTime).valueOf(),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, spans],
  );

  if (loading) {
    return (
      <div className="jab-cal">
        <SectionLoader text="Loading your jobs…" />
      </div>
    );
  }

  return (
    <div className="jab-cal">
      <div className="jab-cal__nav">
        <h2 className="jab-cal__month">{month.format("MMMM YYYY")}</h2>
        <div className="jab-cal__nav-btns">
          <button type="button" className="jab-cal__today" onClick={() => goTo(today.startOf("month"))}>
            Today
          </button>
          <button type="button" className="jab-cal__icon-btn" aria-label="Previous month" onClick={() => goTo(month.subtract(1, "month"))}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="jab-cal__icon-btn" aria-label="Next month" onClick={() => goTo(month.add(1, "month"))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="jab-cal__grid" role="grid" aria-label={month.format("MMMM YYYY")}>
        <div className="jab-cal__weekdays" role="row">
          {WEEKDAYS.map((w) => (
            <span key={w} role="columnheader">
              {w}
            </span>
          ))}
        </div>

        {weeks.map((days, w) => {
          const { shown, hidden } = layouts[w];
          return (
            <div className="jab-cal__week" key={dayKey(days[0])} role="row">
              {/* day cells: number, and (phones) dots */}
              <div className="jab-cal__days">
                {days.map((day) => {
                  const list = jobsOn(day);
                  const isToday = day.isSame(today, "day");
                  const isSel = day.isSame(selected, "day");
                  const cls = [
                    "jab-cal__day",
                    !day.isSame(month, "month") && "jab-cal__day--outside",
                    isSel && "jab-cal__day--selected",
                    isToday && "jab-cal__day--today",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <button
                      key={dayKey(day)}
                      type="button"
                      role="gridcell"
                      className={cls}
                      aria-selected={isSel}
                      aria-label={`${day.format("D MMMM")}, ${list.length} ${list.length === 1 ? "job" : "jobs"}`}
                      onClick={() => pickDay(day)}
                    >
                      <span className="jab-cal__num">{day.date()}</span>
                      {list.length > 0 && (
                        <span className="jab-cal__dots" aria-hidden="true">
                          {list.slice(0, 3).map((j) => (
                            <i key={j.jobID} className={`jab-cal__dot jab-cal__dot--${toneOf(j)}`} />
                          ))}
                          {list.length > 3 && <b>+{list.length - 3}</b>}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* wide screens: bars across the days a job spans */}
              <div className="jab-cal__bars">
                {shown.map((seg) => (
                  <button
                    key={`${seg.job.jobID}-${seg.lane}`}
                    type="button"
                    className={[
                      "jab-cal__bar",
                      `jab-cal__bar--${toneOf(seg.job)}`,
                      seg.continuesBefore && "jab-cal__bar--cont-before",
                      seg.continuesAfter && "jab-cal__bar--cont-after",
                      seg.job.jobID === selectedJobId && "jab-cal__bar--selected",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={{ gridColumn: `${seg.col + 1} / span ${seg.len}`, gridRow: seg.lane + 2 }}
                    title={`${seg.job.jobName} · ${seg.job.jobStatus}`}
                    onClick={() => onSelectJob(seg.job)}
                  >
                    <span>{seg.job.jobName}</span>
                  </button>
                ))}
                {hidden.map((n, c) =>
                  n > 0 ? (
                    <button
                      key={`more-${c}`}
                      type="button"
                      className="jab-cal__more"
                      style={{ gridColumn: c + 1, gridRow: MAX_LANES + 2 }}
                      onClick={() => pickDay(days[c])}
                    >
                      +{n} more
                    </button>
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>

      <section className="jab-cal__agenda" aria-live="polite" ref={agendaRef}>
        <h3 className="jab-cal__agenda-title">
          {selected.format("dddd, D MMMM")}
          <span>{dayJobs.length === 1 ? "1 job" : `${dayJobs.length} jobs`}</span>
        </h3>
        {dayJobs.length === 0 ? (
          <p className="jab-cal__agenda-empty">No jobs scheduled on this day.</p>
        ) : (
          <ul className="jab-cal__list">
            {dayJobs.map((job) => {
              const waiting = toneOf(job) === "attention" ? job.remainingActivities ?? 0 : 0;
              return (
                <li key={job.jobID}>
                  <button
                    type="button"
                    className={`jab-cal__item jab-cal__item--${toneOf(job)} ${job.jobID === selectedJobId ? "jab-cal__item--selected" : ""}`}
                    onClick={() => onSelectJob(job)}
                  >
                    <span className="jab-cal__item-main">
                      <span className="jab-cal__item-name">{job.jobName}</span>
                      <span className="jab-cal__item-id">{job.jobID}</span>
                      <span className="jab-cal__item-time">{formatSpan(job)}</span>
                    </span>
                    <span className="jab-cal__item-side">
                      <StatusBadge status={job.jobStatus} />
                      {waiting > 0 && (
                        <span className="jab-cal__waiting">
                          <ClipboardCheck size={11} />
                          {waiting} to do
                        </span>
                      )}
                    </span>
                    <ChevronRight size={16} className="jab-cal__item-open" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {unscheduled > 0 && (
          <p className="jab-cal__unscheduled">
            {unscheduled} {unscheduled === 1 ? "job has" : "jobs have"} no scheduled date and only appear in the list view.
          </p>
        )}
      </section>
    </div>
  );
}
