const MAX_POINTS = 20;
const MAX_POINT_LENGTH = 500;

function readClock(raw, error) {
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) {
    return { value: null };
  }
  if (typeof raw !== "string" || !raw.includes("T")) {
    return { error };
  }
  const time = Date.parse(raw);
  if (!Number.isFinite(time)) return { error };
  return { value: new Date(time).toISOString() };
}

export function readVisibility(body) {
  if (!body || typeof body !== "object") {
    return { provided: false, status: "published" };
  }

  const hasStatus = Object.prototype.hasOwnProperty.call(body, "status");
  const hasPublished = Object.prototype.hasOwnProperty.call(body, "published");
  if (!hasStatus && !hasPublished) {
    return { provided: false, status: "published" };
  }

  if (hasStatus) {
    if (body.status === "draft" || body.status === "published") {
      return { provided: true, status: body.status };
    }
    return { provided: true, error: "Төлөв буруу байна" };
  }

  if (typeof body.published === "boolean") {
    return {
      provided: true,
      status: body.published ? "published" : "draft",
    };
  }

  return { provided: true, error: "Төлөв буруу байна" };
}

function pointsFrom(raw) {
  if (raw == null || raw === "") return { points: [] };

  let items;
  if (Array.isArray(raw)) items = raw;
  else if (typeof raw === "string") items = raw.split(/\n+/);
  else return { error: "keyPoints буруу байна" };

  const points = [];
  for (const item of items) {
    if (typeof item !== "string") return { error: "keyPoints буруу байна" };
    const text = item.trim();
    if (!text) continue;
    points.push(text.slice(0, MAX_POINT_LENGTH));
    if (points.length >= MAX_POINTS) break;
  }
  return { points };
}

export function readKeyPoints(body) {
  if (!body || typeof body !== "object") {
    return { provided: false, value: [] };
  }

  const hasCamel = Object.prototype.hasOwnProperty.call(body, "keyPoints");
  const hasSnake = Object.prototype.hasOwnProperty.call(body, "key_points");
  if (!hasCamel && !hasSnake) return { provided: false, value: [] };

  const parsed = pointsFrom(hasCamel ? body.keyPoints : body.key_points);
  if (parsed.error) return { provided: true, error: parsed.error };
  return { provided: true, value: parsed.points };
}

/**
 * Hero pin window. Sending null (or omitting a value) clears that side.
 * A pin with no end time is not active, so featuredAt is cleared with it.
 */
export function readFeatureUpdate(body) {
  const source = body && typeof body === "object" ? body : {};
  const until = readClock(source.featuredUntil, "Онцлох хугацаа буруу байна");
  if (until.error) return until;
  const at = readClock(source.featuredAt, "Онцлох цаг буруу байна");
  if (at.error) return at;

  if (!until.value) {
    return { featuredUntil: null, featuredAt: null };
  }

  return {
    featuredUntil: until.value,
    featuredAt: at.value || new Date().toISOString(),
  };
}
