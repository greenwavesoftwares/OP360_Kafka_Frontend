/**
 * Safely extracts a value from incoming stream payloads.
 * Handles JSON strings, nested dot-notation paths (e.g., "data.temperature"),
 * fallback to first object value, or direct primitive values.
 */
export const extractStreamValue = (rawData, dataKey) => {
  if (rawData === null || rawData === undefined) return "";

  let data = rawData;

  // 1. If payload is a string, attempt JSON parse
  if (typeof rawData === "string") {
    const trimmed = rawData.trim();
    if (
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    ) {
      try {
        data = JSON.parse(trimmed);
      } catch (err) {
        // Plain string/number that failed parse
        return rawData;
      }
    } else {
      // Plain text or primitive string
      return rawData;
    }
  }

  // 2. If it's a primitive type (number, boolean)
  if (typeof data !== "object" || data === null) {
    return String(data);
  }

  // 3. If dataKey is provided (supports dot notation e.g., "telemetry.sensors.temp")
  if (dataKey && typeof dataKey === "string" && dataKey.trim() !== "") {
    const keys = dataKey.trim().split(".");
    let current = data;

    for (const key of keys) {
      if (current && typeof current === "object" && key in current) {
        current = current[key];
      } else {
        current = undefined;
        break;
      }
    }

    if (current !== undefined && current !== null) {
      return typeof current === "object" ? JSON.stringify(current) : String(current);
    }
  }

  // 4. Fallback when dataKey is not configured:
  // If array, take the first element
  if (Array.isArray(data)) {
    const first = data[0];
    return typeof first === "object" ? JSON.stringify(first) : String(first ?? "");
  }

  // If object, take the first value (mirrors Object.values(restData)[0])
  const values = Object.values(data);
  if (values.length > 0) {
    const firstVal = values[0];
    return typeof firstVal === "object" ? JSON.stringify(firstVal) : String(firstVal ?? "");
  }

  return "";
};

/**
 * Converts CSS strings (e.g., "color: red; font-size: 14px;") into React style objects
 */
export const parseCssString = (cssString) => {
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