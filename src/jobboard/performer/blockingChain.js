// Works out WHY an activity cannot start: which earlier activities are still unfinished.
//
// Connections are { sourceId, targetId } edges meaning "source must finish before target".
// An activity is blocked by every unfinished activity upstream of it (direct or indirect), not only by its
// immediate predecessors, so the chain is walked back through the graph. The result is grouped into steps:
// step 0 holds the activities that can be worked on right now (nothing unfinished before them), the last step
// holds the ones directly in front of the blocked activity. Activities inside one step can run in parallel.
//
// When the job has no usable connections, plain `sequence` order is the fallback: every unfinished activity
// with a lower sequence number blocks it.

import { cleanConnections } from "../shared/activityFlowLayout";

const FINISHED = new Set(["completed", "aborted"]);
const norm = (s) => (s || "").trim().toLowerCase();
const isFinished = (a) => FINISHED.has(norm(a?.activityStatus ?? a?.status));
const bySequence = (a, b) =>
  (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER);

/**
 * @returns {{
 *   steps: Array<Array<Object>>,   // blocking activities, earliest step first
 *   directIds: Set<string>,        // the ones immediately in front of `activity`
 *   source: "connections" | "sequence"
 * }}
 */
export function getBlockingChain(activity, activities, connections) {
  const list = activities ?? [];
  const byId = new Map(list.map((a) => [a.activityId, a]));
  const links = cleanConnections(list, connections);

  const hasIncoming = links.some((c) => c.targetId === activity.activityId);
  if (!links.length || !hasIncoming) return fromSequence(activity, list);

  const preds = new Map(); // activityId -> [predecessor ids]
  links.forEach(({ sourceId, targetId }) => {
    if (!preds.has(targetId)) preds.set(targetId, []);
    preds.get(targetId).push(sourceId);
  });

  // Every unfinished activity upstream of the target. Finished ones are skipped, but the walk still continues
  // through them: a finished activity never blocks, and anything before it is irrelevant to the target
  // unless it is reachable by another path.
  const blocking = new Set();
  const visited = new Set([activity.activityId]);
  const stack = [...(preds.get(activity.activityId) ?? [])];
  while (stack.length) {
    const id = stack.pop();
    if (visited.has(id)) continue;
    visited.add(id);
    if (isFinished(byId.get(id))) continue;
    blocking.add(id);
    (preds.get(id) ?? []).forEach((p) => stack.push(p));
  }

  // Step number = longest chain of unfinished blockers in front of the node. Cycle-safe through the cap.
  const level = new Map([...blocking].map((id) => [id, 0]));
  for (let pass = 0; pass <= blocking.size; pass++) {
    let changed = false;
    links.forEach(({ sourceId, targetId }) => {
      if (!blocking.has(sourceId) || !blocking.has(targetId)) return;
      const want = level.get(sourceId) + 1;
      if (want > level.get(targetId) && want <= blocking.size) {
        level.set(targetId, want);
        changed = true;
      }
    });
    if (!changed) break;
  }

  const steps = [];
  [...blocking].forEach((id) => {
    const l = level.get(id);
    (steps[l] ??= []).push(byId.get(id));
  });
  const ordered = steps.filter(Boolean).map((s) => s.sort(bySequence));

  const directIds = new Set((preds.get(activity.activityId) ?? []).filter((id) => blocking.has(id)));
  return { steps: ordered, directIds, source: "connections" };
}

function fromSequence(activity, list) {
  const mySeq = activity.sequence;
  const earlier = list
    .filter((a) => a.activityId !== activity.activityId && !isFinished(a) && (a.sequence ?? Infinity) < (mySeq ?? -Infinity))
    .sort(bySequence);
  // One step per distinct sequence number: equal numbers are treated as parallel work.
  const steps = [];
  earlier.forEach((a) => {
    const last = steps[steps.length - 1];
    if (last && last[0].sequence === a.sequence) last.push(a);
    else steps.push([a]);
  });
  const directIds = new Set((steps[steps.length - 1] ?? []).map((a) => a.activityId));
  return { steps, directIds, source: "sequence" };
}
