// Turns a job's activities + connections into React Flow nodes and edges.
//
// Positions come from the database (ActivityCreation.Pos_X / Pos_Y, sent by the v4 API as `xPos` / `yPos`),
// i.e. the layout the task designer drew. Two cases are handled so the view is never broken:
//   1. Stored positions are tighter than our node size (the designer uses smaller boxes): the whole layout is
//      scaled up uniformly, keeping its shape, until every pair of nodes has at least a minimum gap.
//   2. Positions are missing / unusable: a left-to-right layered layout is computed from the connections.

export const NODE_WIDTH = 248;
export const NODE_HEIGHT = 132;

const GAP_X = 90;
const GAP_Y = 40;
// Stored layouts are scaled until every pair of nodes is at least this far apart (edge to edge), so two nodes
// can never touch and an arrow always has room to be drawn between them.
const MIN_GAP_X = 70;
const MIN_GAP_Y = 30;
const MAX_SCALE = 4;
const FINISHED = new Set(["completed", "aborted"]);

const norm = (s) => (s || "").trim().toLowerCase();
const isNum = (n) => typeof n === "number" && Number.isFinite(n);

/** Only keep edges whose two ends are activities of this job, without duplicates or self-loops. */
export function cleanConnections(activities, connections) {
  const ids = new Set(activities.map((a) => a.activityId));
  const seen = new Set();
  return (connections ?? []).filter((c) => {
    if (!c || !ids.has(c.sourceId) || !ids.has(c.targetId) || c.sourceId === c.targetId) return false;
    const key = `${c.sourceId}->${c.targetId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Left-to-right layers: a node sits one column right of its furthest predecessor. Cycle-safe. */
export function autoLayout(activities, edges) {
  const bySeq = [...activities].sort(
    (a, b) => (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER),
  );
  const layer = new Map(bySeq.map((a) => [a.activityId, 0]));

  // Relax at most n times; if a cycle keeps pushing nodes right, the cap stops it.
  for (let pass = 0; pass < bySeq.length; pass++) {
    let changed = false;
    edges.forEach(({ sourceId, targetId }) => {
      const want = layer.get(sourceId) + 1;
      if (want > layer.get(targetId) && want < bySeq.length) {
        layer.set(targetId, want);
        changed = true;
      }
    });
    if (!changed) break;
  }

  const columns = new Map();
  bySeq.forEach((a) => {
    const l = layer.get(a.activityId);
    if (!columns.has(l)) columns.set(l, []);
    columns.get(l).push(a);
  });

  const tallest = Math.max(...[...columns.values()].map((c) => c.length));
  const positions = new Map();
  columns.forEach((nodes, l) => {
    const offset = ((tallest - nodes.length) * (NODE_HEIGHT + GAP_Y)) / 2; // centre shorter columns
    nodes.forEach((a, i) =>
      positions.set(a.activityId, { x: l * (NODE_WIDTH + GAP_X), y: offset + i * (NODE_HEIGHT + GAP_Y) }),
    );
  });
  return positions;
}

const STEP_X = NODE_WIDTH + MIN_GAP_X; // centre-to-centre distance that leaves MIN_GAP_X between nodes
const STEP_Y = NODE_HEIGHT + MIN_GAP_Y;

function tooClose(points) {
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (Math.abs(points[i].x - points[j].x) < STEP_X - 1e-6 && Math.abs(points[i].y - points[j].y) < STEP_Y - 1e-6) {
        return true;
      }
    }
  }
  return false;
}

/** DB positions, shifted to the origin and scaled up if needed. Returns null when they cannot be used. */
export function storedLayout(activities) {
  if (!activities.length || !activities.every((a) => isNum(a.xPos) && isNum(a.yPos))) return null;

  const minX = Math.min(...activities.map((a) => a.xPos));
  const minY = Math.min(...activities.map((a) => a.yPos));
  const base = activities.map((a) => ({ id: a.activityId, x: a.xPos - minX, y: a.yPos - minY }));

  // Smallest uniform scale at which each pair is far enough apart horizontally or vertically.
  let scale = 1;
  for (let i = 0; i < base.length; i++) {
    for (let j = i + 1; j < base.length; j++) {
      const dx = Math.abs(base[i].x - base[j].x);
      const dy = Math.abs(base[i].y - base[j].y);
      if (dx >= STEP_X || dy >= STEP_Y) continue;
      if (dx === 0 && dy === 0) return null; // stacked on the same spot: scaling cannot separate them
      scale = Math.max(scale, Math.min(dx ? STEP_X / dx : Infinity, dy ? STEP_Y / dy : Infinity));
    }
  }
  if (scale > MAX_SCALE) return null;

  const scaled = base.map((p) => ({ id: p.id, x: p.x * scale, y: p.y * scale }));
  if (tooClose(scaled)) return null;
  return new Map(scaled.map((p) => [p.id, { x: p.x, y: p.y }]));
}

/** Tone of an edge, from the state of the activity it comes out of and the one it leads to. */
export function edgeState(source, target) {
  const s = norm(source?.activityStatus ?? source?.status);
  const t = norm(target?.activityStatus ?? target?.status);
  if (t === "started") return "active"; // the next step is running
  if (FINISHED.has(s)) return "done"; // predecessor finished
  return "waiting";
}

/**
 * @returns {{ nodes: Array, edges: Array, layout: "stored" | "auto" }}
 * Node `data` is just the activity; handlers and busy state reach the nodes through context, so
 * start/stop re-renders do not rebuild the graph.
 */
export function buildFlowGraph(activities, connections) {
  const list = activities ?? [];
  const links = cleanConnections(list, connections);
  const stored = storedLayout(list);
  const positions = stored ?? autoLayout(list, links);
  const byId = new Map(list.map((a) => [a.activityId, a]));

  const nodes = list.map((a) => ({
    id: a.activityId,
    type: "activity",
    position: positions.get(a.activityId) ?? { x: 0, y: 0 },
    data: { activity: a },
    draggable: false,
  }));

  const edges = links.map((c) => ({
    id: `${c.sourceId}->${c.targetId}`,
    source: c.sourceId,
    target: c.targetId,
    type: "smoothstep",
    data: { state: edgeState(byId.get(c.sourceId), byId.get(c.targetId)) },
  }));

  return { nodes, edges, layout: stored ? "stored" : "auto" };
}
