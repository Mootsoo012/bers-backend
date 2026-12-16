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

function readNamedPoints(body, camel, snake) {
  if (!body || typeof body !== "object") {
    return { provided: false, value: [] };
  }

  const hasCamel = Object.prototype.hasOwnProperty.call(body, camel);
  const hasSnake = Object.prototype.hasOwnProperty.call(body, snake);
  if (!hasCamel && !hasSnake) return { provided: false, value: [] };

  const parsed = pointsFrom(hasCamel ? body[camel] : body[snake]);
  if (parsed.error) return { provided: true, error: `${camel} буруу байна` };
  return { provided: true, value: parsed.points };
}

export function readKeyPoints(body) {
  return readNamedPoints(body, "keyPoints", "key_points");
}

function readOptionalText(body, camel, snake) {
  if (!body || typeof body !== "object") {
    return { provided: false, value: null };
  }

  const hasCamel = Object.prototype.hasOwnProperty.call(body, camel);
  const hasSnake = Object.prototype.hasOwnProperty.call(body, snake);
  if (!hasCamel && !hasSnake) return { provided: false, value: null };

  const raw = hasCamel ? body[camel] : body[snake];
  if (raw == null) return { provided: true, value: null };
  if (typeof raw !== "string") {
    return { provided: true, error: `${camel} буруу байна` };
  }
  return { provided: true, value: raw.trim() === "" ? null : raw };
}

function readOptionalPoints(body, camel, snake) {
  if (!body || typeof body !== "object") {
    return { provided: false, value: null };
  }

  const hasCamel = Object.prototype.hasOwnProperty.call(body, camel);
  const hasSnake = Object.prototype.hasOwnProperty.call(body, snake);
  if (!hasCamel && !hasSnake) return { provided: false, value: null };

  const raw = hasCamel ? body[camel] : body[snake];
  if (raw == null || raw === "") return { provided: true, value: null };

  const parsed = pointsFrom(raw);
  if (parsed.error) return { provided: true, error: `${camel} буруу байна` };
  return { provided: true, value: parsed.points };
}

/**
 * Optional English copy of an article.
 * Omitted fields stay untouched. null or a blank string stores NULL.
 * keyPointsEn uses the same array or one-point-per-line string as keyPoints.
 */
export function readEnglishFields(body) {
  const titleEn = readOptionalText(body, "titleEn", "title_en");
  if (titleEn.error) return { error: titleEn.error };
  const summaryEn = readOptionalText(body, "summaryEn", "summary_en");
  if (summaryEn.error) return { error: summaryEn.error };
  const contentEn = readOptionalText(body, "contentEn", "content_en");
  if (contentEn.error) return { error: contentEn.error };
  const keyPointsEn = readOptionalPoints(body, "keyPointsEn", "key_points_en");
  if (keyPointsEn.error) return { error: keyPointsEn.error };
  return { titleEn, summaryEn, contentEn, keyPointsEn };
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
