function formatDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

export function isoDateTime(value) {
  if (value == null || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function mapKeyPoints(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return value
      .split(/\n+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function mapOptionalKeyPoints(value) {
  if (value == null) return null;
  return mapKeyPoints(value);
}

export function mapCategory(row) {
  return {
    id: row.id,
    name: row.name,
    english: row.english,
    slug: row.slug,
    description: row.description,
    sortOrder: row.sort_order,
  };
}

export function mapNews(row) {
  const status = row.status === "draft" ? "draft" : "published";
  const views = Number(row.views);
  const scheduledAt = isoDateTime(row.publish_at);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    content: row.content,
    author: row.author,
    authorImage: row.author_image || "",
    image: row.image,
    date: formatDate(row.published_at),
    publishAt: scheduledAt,
    publishedAt:
      scheduledAt || isoDateTime(row.published_time) || isoDateTime(row.created_at),
    createdAt: isoDateTime(row.created_at),
    updatedAt: isoDateTime(row.updated_at),
    status,
    published: status === "published",
    views: Number.isInteger(views) && views >= 0 ? views : 0,
    keyPoints: mapKeyPoints(row.key_points),
    titleEn: row.title_en ?? null,
    summaryEn: row.summary_en ?? null,
    contentEn: row.content_en ?? null,
    keyPointsEn: mapOptionalKeyPoints(row.key_points_en),
    featuredUntil: isoDateTime(row.featured_until),
    featuredAt: isoDateTime(row.featured_at),
    category: row.category_name,
    categorySlug: row.category_slug,
    categoryEnglish: row.category_english,
  };
}
