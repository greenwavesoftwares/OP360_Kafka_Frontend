import React, { useEffect, useRef } from "react";
import { Client } from "@stomp/stompjs";
import SockJS from "sockjs-client";

// Utility: Parses cell CSS string into a React style object
const parseCssString = (cssString) => {
  const toCamelCase = (str) =>
    str.replace(/-([a-z])/g, (g) => g[1].toUpperCase());

  return cssString
    ? cssString.split(";").reduce((acc, rule) => {
        const [property, value] = rule.split(":");
        if (property && value) {
          const key = toCamelCase(property.trim());
          let val = value.trim();

          if (key === "fontSize") {
            if (val.endsWith("px")) val = parseInt(val, 10);
            else if (!isNaN(Number(val))) val = Number(val);
          }
          if (key === "fontWeight") {
            if (!isNaN(Number(val))) val = Number(val);
          }
          acc[key] = val;
        }
        return acc;
      }, {})
    : {};
};

// Utility: Safely extracts values from incoming payloads
const extractValueFromPayload = (data, dataKey) => {
  if (data === null || data === undefined) return "";
  if (typeof data !== "string") {
    data = String(data);
  }

  try {
    const parsed = JSON.parse(data);

    if (typeof parsed !== "object" || parsed === null) {
      return String(parsed);
    }

    // Supports dot notation and strips trailing dots (e.g. "taskId.")
    if (dataKey && typeof dataKey === "string" && dataKey.trim()) {
      const keys = dataKey.trim().split(".").filter(Boolean);
      let current = parsed;
      for (const k of keys) {
        if (current && typeof current === "object" && k in current) {
          current = current[k];
        } else {
          current = undefined;
          break;
        }
      }
      if (current !== undefined) {
        return typeof current === "object" ? JSON.stringify(current) : String(current);
      }
    }

    // Fallback: First value of JSON object
    const values = Object.values(parsed);
    if (values.length > 0) {
      const firstVal = values[0];
      return typeof firstVal === "object" ? JSON.stringify(firstVal) : String(firstVal);
    }

    return JSON.stringify(parsed);
  } catch (e) {
    return data;
  }
};

// Utility: Extracts all {{cellId}} or { { cellId } } tokens referenced in expressions
const extractReferencedCellIds = (str) => {
  if (!str || typeof str !== "string") return [];
  const matches = str.match(/\{\s*\{\s*([a-zA-Z0-9_]+)\s*\}\s*\}/g);
  if (!matches) return [];
  return matches.map((m) => m.replace(/[\{\}\s]/g, "").trim());
};

function LabelStream({
  elem,
  gridDataTest,
  setGridDataTest,
  findSQL,
  onDependentCellUpdate,
}) {
  const parsedStyles = parseCssString(elem.cellCSS);

  const elemRef = useRef(elem);
  elemRef.current = elem;

  const gridDataRef = useRef(gridDataTest);
  gridDataRef.current = gridDataTest;

  const onDependentCellUpdateRef = useRef(onDependentCellUpdate);
  onDependentCellUpdateRef.current = onDependentCellUpdate;

  // Connection & subscription references
  const stompClientRef = useRef(null);
  const stompSubscriptionRef = useRef(null);
  const currentSubscribedTopicRef = useRef(null);
  const wsInstanceRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);

  // Updates streaming cell and cascades sequentially to all dependent fields (e.g. _2_2)
  const updateCellStreamValue = async (newValue) => {
    const baseGrid = gridDataRef.current || [];
    let updatedCell = null;

    // 1. Update the streaming cell value in the grid
    let currentGrid = baseGrid.map((row) => ({
      ...row,
      cellData: row.cellData.map((cell) => {
        if (cell.cellId === elem.cellId) {
          updatedCell = {
            ...cell,
            value: newValue,
          };
          return updatedCell;
        }
        return { ...cell };
      }),
    }));

    // Update streaming cell UI immediately
    setGridDataTest(currentGrid);

    // 2. Cascade to dependent fields (matching onCellValueChange Step 4)
    const depFields =
      updatedCell?.dependentFields ||
      elemRef.current?.dependentFields ||
      [];

    if (
      onDependentCellUpdateRef.current &&
      Array.isArray(depFields) &&
      depFields.length > 0
    ) {
      try {
        console.log(
          `🌊 [LabelStream ${elem.cellId}] Cascading message "${newValue}" to ${depFields.length} dependent field(s):`,
          depFields.map((d) => d.cellId).join(", ")
        );

        for (let i = 0; i < depFields.length; i++) {
          const dep = depFields[i];
          if (!dep?.cellId || dep.cellId === elem.cellId) continue;

          console.log(`🔄 [LabelStream ${elem.cellId}] Updating dependent cell: ${dep.cellId}`);

          const resultGrid = await onDependentCellUpdateRef.current(
            dep,
            currentGrid,
            () => {},
            [elem.cellId],
            false
          );

          if (Array.isArray(resultGrid) && resultGrid.length > 0) {
            currentGrid = resultGrid;
          }
        }

        // 3. Final state update with all cascaded changes (e.g. _2_2 populated with T1231)
        setGridDataTest(currentGrid);
        console.log(`✅ [LabelStream ${elem.cellId}] Downward cascade completed successfully.`);
      } catch (err) {
        console.error(`❌ [LabelStream ${elem.cellId}] Error cascading dependent fields:`, err);
      }
    }
  };

  // Helper: Evaluates dynamic stream topic safely and strips quotes
  const resolveCurrentTopic = async () => {
    let rawTopic = elemRef.current.streamTopic || "";
    if (!rawTopic || typeof rawTopic !== "string") return "";

    // 1. Direct substitution of {{cellId}} or { { cellId } } tokens from gridData
    const tokens = extractReferencedCellIds(rawTopic);
    if (tokens.length > 0) {
      let substituted = rawTopic;
      for (const refId of tokens) {
        let cellVal = "";
        for (const row of gridDataRef.current || []) {
          const found = row.cellData?.find((c) => c.cellId === refId);
          if (found) {
            cellVal = found.value;
            if (cellVal && typeof cellVal === "object" && cellVal.result !== undefined) {
              cellVal = cellVal.result;
            }
            break;
          }
        }
        substituted = substituted.replace(
          new RegExp(`\\{\\s*\\{\\s*${refId}\\s*\\}\\s*\\}`, "g"),
          cellVal !== null && cellVal !== undefined ? String(cellVal) : ""
        );
      }
      rawTopic = substituted;
    }

    // 2. If it is a SQL query (starts with SELECT), execute findSQL
    if (findSQL && rawTopic.trim().toLowerCase().startsWith("select")) {
      try {
        const sqlRes = await findSQL(rawTopic, elemRef.current, gridDataRef.current);
        if (sqlRes !== undefined && sqlRes !== null) {
          if (typeof sqlRes === "object") {
            rawTopic =
              sqlRes.result !== undefined
                ? sqlRes.result
                : sqlRes.value !== undefined
                ? sqlRes.value
                : Object.values(sqlRes)[0];
          } else {
            rawTopic = String(sqlRes);
          }
        }
      } catch (err) {
        console.error(`[LabelStream ${elem.cellId}] Error in findSQL for topic:`, err);
      }
    }

    // 3. Unnest if object
    if (rawTopic && typeof rawTopic === "object") {
      rawTopic =
        rawTopic.result !== undefined
          ? rawTopic.result
          : rawTopic.value !== undefined
          ? rawTopic.value
          : Object.values(rawTopic)[0];
    }

    // 4. Strip quotes and clean
    let cleaned = String(rawTopic || "")
      .trim()
      .replace(/['"]/g, "")
      .trim();

    if (!cleaned || cleaned === "null" || cleaned === "undefined") {
      return "";
    }
    return cleaned;
  };

  // Helper: Subscribes STOMP to clean destination
  const subscribeStompToTopic = (client, topic) => {
    if (!client || !client.connected) return;

    // 1. Unsubscribe previous topic
    if (stompSubscriptionRef.current) {
      console.log(
        `[LabelStream ${elem.cellId}] Unsubscribing from old topic: ${currentSubscribedTopicRef.current}`
      );
      try {
        stompSubscriptionRef.current.unsubscribe();
      } catch (e) {
        console.warn(`[LabelStream ${elem.cellId}] Error during unsubscribe:`, e);
      }
      stompSubscriptionRef.current = null;
      currentSubscribedTopicRef.current = null;
    }

    if (!topic) {
      console.log(`[LabelStream ${elem.cellId}] No topic selected. Waiting for dependency selection.`);
      return;
    }

    // 2. Format STOMP destination
    let cleanTopic = topic.replace(/['"]/g, "").trim();
    let destination = cleanTopic;
    if (
      !destination.startsWith("/") &&
      !destination.startsWith("/topic/") &&
      !destination.startsWith("/queue/")
    ) {
      destination = `/topic/${destination}`;
    }

    console.log(`📡 [LabelStream ${elem.cellId}] Subscribing to clean destination: ${destination}`);

    // 3. Subscribe
    const sub = client.subscribe(destination, async (message) => {
      console.log(`📥 [LabelStream ${elem.cellId}] Raw Message Received on ${destination}:`, message.body);
      const extracted = extractValueFromPayload(message.body, elemRef.current.streamDataKey);
      console.log(`✅ [LabelStream ${elem.cellId}] Extracted Value:`, extracted);
      await updateCellStreamValue(extracted);
    });

    stompSubscriptionRef.current = sub;
    currentSubscribedTopicRef.current = cleanTopic;
  };

  // --------------------------------------------------------------------------
  // EFFECT 1: Connection Lifecycle (STOMP / SockJS Connection)
  // --------------------------------------------------------------------------
  useEffect(() => {
    let isSubscribed = true;
    const protocol = elem.streamProtocol || "WebSocket";

    const initConnection = async () => {
      let resolvedUrl = elem.streamUrl || "";
      if (findSQL && resolvedUrl.includes("{{")) {
        try {
          resolvedUrl = await findSQL(resolvedUrl, elem, gridDataRef.current);
          if (resolvedUrl && typeof resolvedUrl === "object") {
            resolvedUrl = resolvedUrl.result || Object.values(resolvedUrl)[0];
          }
        } catch (err) {
          console.error(`[LabelStream ${elem.cellId}] Error resolving streamUrl:`, err);
        }
      }

      resolvedUrl = String(resolvedUrl || "").trim().replace(/['"]/g, "").trim();

      if (!resolvedUrl) {
        console.warn(`[LabelStream ${elem.cellId}] Connection skipped: No streamUrl provided.`);
        return;
      }

      if (!isSubscribed) return;

      // CASE A: KAFKA (STOMP over SockJS)
      if (protocol === "Kafka") {
        console.log(`[LabelStream ${elem.cellId}] Connecting STOMP to: ${resolvedUrl}`);

        const client = new Client({
          webSocketFactory: () => new SockJS(resolvedUrl),
          reconnectDelay: elem.streamAutoReconnect !== false ? 5000 : 0,
          debug: (str) => {
            // console.log("[STOMP Debug]:", str);
          },
          onConnect: async () => {
            if (!isSubscribed) return;
            console.log(`[LabelStream ${elem.cellId}] STOMP Connected Successfully!`);
            stompClientRef.current = client;

            const targetTopic = await resolveCurrentTopic();
            subscribeStompToTopic(client, targetTopic);
          },
          onDisconnect: () => {
            console.log(`[LabelStream ${elem.cellId}] STOMP Disconnected.`);
            stompSubscriptionRef.current = null;
            currentSubscribedTopicRef.current = null;
          },
          onStompError: (frame) => {
            console.error(`[LabelStream ${elem.cellId}] Broker error:`, frame.headers["message"], frame.body);
          },
        });

        client.activate();
        stompClientRef.current = client;
      }

      // CASE B: NATIVE WEBSOCKET
      else {
        try {
          const ws = new WebSocket(resolvedUrl);
          wsInstanceRef.current = ws;

          ws.onopen = async () => {
            if (!isSubscribed) return;
            console.log(`[LabelStream ${elem.cellId}] Native WebSocket opened.`);

            const targetTopic = await resolveCurrentTopic();
            currentSubscribedTopicRef.current = targetTopic;

            if (elemRef.current.streamSubPayload) {
              let payload = elemRef.current.streamSubPayload;
              if (payload.includes("{{topic}}")) {
                payload = payload.replace("{{topic}}", targetTopic);
              }
              ws.send(payload);
            }
          };

          ws.onmessage = async (event) => {
            if (!isSubscribed) return;
            console.log(`📥 [LabelStream ${elem.cellId}] WebSocket Message:`, event.data);
            const extracted = extractValueFromPayload(event.data, elemRef.current.streamDataKey);
            await updateCellStreamValue(extracted);
          };

          ws.onclose = () => {
            if (isSubscribed && elemRef.current.streamAutoReconnect !== false) {
              reconnectTimeoutRef.current = setTimeout(initConnection, 5000);
            }
          };
        } catch (err) {
          console.error(`[LabelStream ${elem.cellId}] WebSocket failed:`, err);
        }
      }
    };

    initConnection();

    return () => {
      isSubscribed = false;
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);

      if (stompSubscriptionRef.current) {
        try {
          stompSubscriptionRef.current.unsubscribe();
        } catch (e) {}
      }
      if (stompClientRef.current) {
        try {
          stompClientRef.current.deactivate();
        } catch (e) {}
      }
      if (wsInstanceRef.current) {
        try {
          wsInstanceRef.current.close();
        } catch (e) {}
      }
    };
  }, [elem.cellId, elem.streamProtocol, elem.streamUrl, elem.streamAutoReconnect]);

  // --------------------------------------------------------------------------
  // EFFECT 2: Dependency Watching (Watches referenced Dropdown cells)
  // --------------------------------------------------------------------------
  const referencedCellIds = extractReferencedCellIds(elem.streamTopic);

  const depValuesKey = referencedCellIds
    .map((refId) => {
      for (const row of gridDataTest || []) {
        const found = row.cellData?.find((c) => c.cellId === refId);
        if (found) {
          const val =
            found.value && typeof found.value === "object" && found.value.result !== undefined
              ? found.value.result
              : found.value;
          return `${refId}:${val}`;
        }
      }
      return `${refId}:undefined`;
    })
    .join("|");

  useEffect(() => {
    let isCancelled = false;

    const handleTopicChange = async () => {
      const newTopic = await resolveCurrentTopic();

      if (newTopic !== currentSubscribedTopicRef.current) {
        console.log(
          `🔄 [LabelStream ${elem.cellId}] Topic changed from "${currentSubscribedTopicRef.current}" to "${newTopic}".`
        );

        // Clear cell value while waiting for messages on new topic and clear dependents
        await updateCellStreamValue("");

        if (elem.streamProtocol === "Kafka" && stompClientRef.current) {
          if (!isCancelled) {
            subscribeStompToTopic(stompClientRef.current, newTopic);
          }
        } else if (
          elem.streamProtocol === "WebSocket" &&
          wsInstanceRef.current?.readyState === WebSocket.OPEN
        ) {
          currentSubscribedTopicRef.current = newTopic;
          if (elemRef.current.streamSubPayload) {
            let payload = elemRef.current.streamSubPayload.replace("{{topic}}", newTopic);
            wsInstanceRef.current.send(payload);
          }
        }
      }
    };

    handleTopicChange();

    return () => {
      isCancelled = true;
    };
  }, [depValuesKey, elem.streamTopic]);

  // Value rendering
  const renderValue =
    elem.value && typeof elem.value === "object" && elem.value.result !== undefined
      ? elem.value.result
      : elem.value !== undefined && elem.value !== null && elem.value !== ""
      ? elem.value
      : elem.aliasId || "";

  return (
    <span
      style={{
        fontWeight: parsedStyles.fontWeight || 500,
        fontSize: parsedStyles.fontSize || "0.95rem",
        ...parsedStyles,
      }}
    >
      {renderValue}
    </span>
  );
}

export default LabelStream;