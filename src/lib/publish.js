/**
 * Scheduled publishing and public visibility.
 *
 * `publish_at` is null, or at/before now: the article is public.
 * A future `publish_at` stays hidden until the next read, with no cron.
 * Existing rows have a null `publish_at` and stay public.
 * Drafts (`status = 'draft'`) stay off every public read. Existing rows
 * default to published.
 */

export const PUBLIC_NEWS_PREDICATE =
  "(n.status = 'published' AND (n.publish_at IS NULL OR n.publish_at <= NOW()))";

export function readPublishAt(body) {
  if (
    !body ||
    typeof body !== "object" ||
    !Object.prototype.hasOwnProperty.call(body, "publishAt")
  ) {
    return { provided: false, value: null };
  }

  const raw = body.publishAt;
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) {
    return { provided: true, value: null };
  }

  if (typeof raw !== "string" || !raw.includes("T")) {
    return { provided: true, error: "Нийтлэх цаг буруу байна" };
  }

  const time = Date.parse(raw);
  if (!Number.isFinite(time)) {
    return { provided: true, error: "Нийтлэх цаг буруу байна" };
  }

  return { provided: true, value: new Date(time).toISOString() };
}

export function isPubliclyVisible(publishAt, now = Date.now()) {
  if (publishAt == null || publishAt === "") return true;
  const time =
    publishAt instanceof Date ? publishAt.getTime() : Date.parse(String(publishAt));
  if (!Number.isFinite(time)) return false;
  const current = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(current)) return false;
  return time <= current;
}
