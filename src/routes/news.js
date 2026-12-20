import { Router } from "express";
import { query } from "../db/pool.js";
import { readEnglishFields, readFeatureUpdate, readKeyPoints, readVisibility } from "../lib/articleInput.js";
import { PUBLIC_NEWS_PREDICATE, readPublishAt } from "../lib/publish.js";
import { mapNews } from "../mappers.js";
import { optionalStaff, requireStaff } from "../middleware/auth.js";

const router = Router();

const NEWS_SELECT = `
  SELECT
    n.id,
    n.slug,
    n.title,
    n.summary,
    n.content,
    n.author,
    n.author_image,
    n.image,
    n.published_at,
    n.publish_at,
    n.published_time,
    n.created_at,
    n.updated_at,
    n.status,
    n.views,
    n.key_points,
    n.title_en,
    n.summary_en,
    n.content_en,
    n.key_points_en,
    n.featured_until,
    n.featured_at,
    c.name AS category_name,
    c.slug AS category_slug,
    c.english AS category_english
  FROM news n
  JOIN categories c ON c.id = n.category_id
`;

function readArticleFields(body) {
  const publish = readPublishAt(body);
  if (publish.error) return { error: publish.error };
  const visibility = readVisibility(body);
  if (visibility.error) return { error: visibility.error };
  const points = readKeyPoints(body);
  if (points.error) return { error: points.error };
  const english = readEnglishFields(body);
  if (english.error) return { error: english.error };
  return { publish, visibility, points, english };
}

function jsonOrNull(value) {
  return value == null ? null : JSON.stringify(value);
}

async function findNewsId(param) {
  const raw = String(param ?? "");
  if (/^\d+$/.test(raw)) {
    const byId = await query(`SELECT id FROM news WHERE id = $1`, [Number(raw)]);
    if (byId.rows[0]) return byId.rows[0].id;
  }
  const bySlug = await query(`SELECT id FROM news WHERE slug = $1`, [raw]);
  return bySlug.rows[0]?.id ?? null;
}

function hasOwn(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function listScope(req) {
  const staff = Boolean(req.user);
  const status = req.query.status === "draft" ? "draft" : "published";
  const includeScheduled = req.query.includeScheduled === "1" && staff;
  return { staff, status, includeScheduled };
}

router.get("/", optionalStaff, async (req, res) => {
  try {
    const { category, limit } = req.query;
    const { staff, status, includeScheduled } = listScope(req);

    if (status === "draft" && !staff) {
      return res.json({ data: [], meta: { statusFilter: "draft" } });
    }

    const params = [];
    const where = [];

    if (category) {
      params.push(category);
      where.push(`c.slug = $${params.length}`);
    }

    if (status === "draft") {
      where.push(`n.status = 'draft'`);
    } else if (includeScheduled) {
      where.push(`n.status = 'published'`);
    } else {
      where.push(PUBLIC_NEWS_PREDICATE);
    }

    let sql = NEWS_SELECT;
    if (where.length) sql += ` WHERE ${where.join(" AND ")}`;
    sql += " ORDER BY n.published_at DESC, n.id DESC";

    if (limit) {
      const parsed = Math.min(Math.max(parseInt(limit, 10) || 0, 1), 100);
      params.push(parsed);
      sql += ` LIMIT $${params.length}`;
    }

    const { rows } = await query(sql, params);
    res.json({
      data: rows.map(mapNews),
      meta: { statusFilter: status },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to fetch news" });
  }
});

router.get("/popular", async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 20);
    const { rows } = await query(
      `${NEWS_SELECT}
       WHERE ${PUBLIC_NEWS_PREDICATE}
       ORDER BY n.published_at DESC, n.id DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ data: rows.map(mapNews) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to fetch popular news" });
  }
});

router.post("/:slug/view", async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE news AS n
       SET views = n.views + 1
       WHERE n.slug = $1
         AND ${PUBLIC_NEWS_PREDICATE}
       RETURNING n.views`,
      [req.params.slug]
    );

    if (!rows[0]) {
      return res.status(404).json({ data: null, error: "News not found" });
    }

    res.json({ data: { views: Number(rows[0].views) } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to record view" });
  }
});

router.put("/:slug/feature", ...requireStaff, async (req, res) => {
  try {
    const feature = readFeatureUpdate(req.body || {});
    if (feature.error) {
      return res.status(400).json({ data: null, error: feature.error });
    }

    const { rows } = await query(
      `UPDATE news
       SET featured_until = $1, featured_at = $2
       WHERE slug = $3
       RETURNING id`,
      [feature.featuredUntil, feature.featuredAt, req.params.slug]
    );

    if (!rows[0]) {
      return res.status(404).json({ data: null, error: "News not found" });
    }

    const updated = await query(`${NEWS_SELECT} WHERE n.id = $1`, [rows[0].id]);
    res.json({ data: mapNews(updated.rows[0]) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to update feature window" });
  }
});

router.get("/:slug", optionalStaff, async (req, res) => {
  try {
    const id = await findNewsId(req.params.slug);
    if (!id) {
      return res.status(404).json({ data: null, error: "News not found" });
    }

    const visibility = req.user ? "" : ` AND ${PUBLIC_NEWS_PREDICATE}`;
    const { rows } = await query(
      `${NEWS_SELECT} WHERE n.id = $1${visibility}`,
      [id]
    );

    if (!rows[0]) {
      return res.status(404).json({ data: null, error: "News not found" });
    }

    res.json({ data: mapNews(rows[0]) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to fetch news item" });
  }
});

router.post("/", ...requireStaff, async (req, res) => {
  try {
    const fields = readArticleFields(req.body || {});
    if (fields.error) {
      return res.status(400).json({ data: null, error: fields.error });
    }

    const {
      slug,
      categorySlug,
      title,
      summary = "",
      content = "",
      image = "",
      date,
    } = req.body || {};

    if (!slug || !categorySlug || !title) {
      return res.status(400).json({
        data: null,
        error: "slug, categorySlug and title are required",
      });
    }

    const cat = await query(`SELECT id FROM categories WHERE slug = $1`, [
      categorySlug,
    ]);
    if (!cat.rows[0]) {
      return res.status(400).json({ data: null, error: "Invalid categorySlug" });
    }

    const author = req.user?.name || "";
    const authorImage = req.user?.image || "";
    const { publish, visibility, points, english } = fields;

    const { rows } = await query(
      `INSERT INTO news
        (slug, category_id, title, summary, content, author, author_image, image,
         published_at, publish_at, status, key_points, published_time,
         title_en, summary_en, content_en, key_points_en)
       VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8,
         COALESCE($9::date, CURRENT_DATE), $10, $11, $12::jsonb,
         CASE WHEN $11 = 'published' THEN COALESCE($10::timestamptz, NOW()) ELSE NULL END,
         $13, $14, $15, $16::jsonb
       )
       RETURNING id`,
      [
        slug,
        cat.rows[0].id,
        title,
        summary,
        content,
        author,
        authorImage,
        image,
        date || null,
        publish.value,
        visibility.status,
        JSON.stringify(points.value),
        english.titleEn.value,
        english.summaryEn.value,
        english.contentEn.value,
        jsonOrNull(english.keyPointsEn.value),
      ]
    );

    const created = await query(`${NEWS_SELECT} WHERE n.id = $1`, [rows[0].id]);
    res.status(201).json({ data: mapNews(created.rows[0]) });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ data: null, error: "Slug already exists" });
    }
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to create news" });
  }
});

router.put("/:slug", ...requireStaff, async (req, res) => {
  try {
    const id = await findNewsId(req.params.slug);
    if (!id) {
      return res.status(404).json({ data: null, error: "News not found" });
    }

    const fields = readArticleFields(req.body || {});
    if (fields.error) {
      return res.status(400).json({ data: null, error: fields.error });
    }

    const {
      slug,
      categorySlug,
      title,
      summary,
      content,
      image,
      date,
    } = req.body || {};

    if (!slug || !categorySlug || !title) {
      return res.status(400).json({
        data: null,
        error: "slug, categorySlug and title are required",
      });
    }

    const cat = await query(`SELECT id FROM categories WHERE slug = $1`, [
      categorySlug,
    ]);
    if (!cat.rows[0]) {
      return res.status(400).json({ data: null, error: "Invalid categorySlug" });
    }

    const { publish, visibility, points, english } = fields;

    await query(
      `UPDATE news SET
        slug = $1,
        category_id = $2,
        title = $3,
        summary = COALESCE($4, summary),
        content = COALESCE($5, content),
        image = COALESCE($6, image),
        published_at = COALESCE($7::date, published_at),
        publish_at = CASE WHEN $8::boolean THEN $9::timestamptz ELSE publish_at END,
        status = CASE WHEN $10::boolean THEN $11 ELSE status END,
        key_points = CASE WHEN $12::boolean THEN $13::jsonb ELSE key_points END,
        title_en = CASE WHEN $14::boolean THEN $15 ELSE title_en END,
        summary_en = CASE WHEN $16::boolean THEN $17 ELSE summary_en END,
        content_en = CASE WHEN $18::boolean THEN $19 ELSE content_en END,
        key_points_en = CASE WHEN $20::boolean THEN $21::jsonb ELSE key_points_en END,
        published_time = CASE
          WHEN (CASE WHEN $10::boolean THEN $11 ELSE status END) = 'draft' THEN NULL
          WHEN (CASE WHEN $10::boolean THEN $11 ELSE status END) = 'published'
               AND status IS DISTINCT FROM 'published'
            THEN COALESCE($9::timestamptz, NOW())
          WHEN $8::boolean AND $9::timestamptz IS NOT NULL THEN $9::timestamptz
          WHEN $8::boolean AND $9::timestamptz IS NULL
               AND publish_at IS NOT NULL AND publish_at > NOW() THEN NOW()
          WHEN published_time IS NULL THEN NOW()
          ELSE published_time
        END,
        updated_at = NOW()
       WHERE id = $22`,
      [
        slug,
        cat.rows[0].id,
        title,
        summary ?? null,
        content ?? null,
        image ?? null,
        date || null,
        publish.provided,
        publish.value,
        visibility.provided,
        visibility.status,
        points.provided,
        JSON.stringify(points.value),
        english.titleEn.provided,
        english.titleEn.value,
        english.summaryEn.provided,
        english.summaryEn.value,
        english.contentEn.provided,
        english.contentEn.value,
        english.keyPointsEn.provided,
        jsonOrNull(english.keyPointsEn.value),
        id,
      ]
    );

    const updated = await query(`${NEWS_SELECT} WHERE n.id = $1`, [id]);
    res.json({ data: mapNews(updated.rows[0]) });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ data: null, error: "Slug already exists" });
    }
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to update news" });
  }
});

function textPatch(body, key) {
  if (!hasOwn(body, key)) return { skip: true };
  const raw = body[key];
  if (raw == null) return { value: "" };
  if (typeof raw !== "string") return { error: `${key} буруу байна` };
  return { value: raw };
}

router.patch("/:slug", ...requireStaff, async (req, res) => {
  try {
    const id = await findNewsId(req.params.slug);
    if (!id) {
      return res.status(404).json({ data: null, error: "News not found" });
    }

    const body = req.body || {};
    if (typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ data: null, error: "Invalid body" });
    }

    const fields = readArticleFields(body);
    if (fields.error) {
      return res.status(400).json({ data: null, error: fields.error });
    }

    const sets = [];
    const params = [];
    const bind = (value) => {
      params.push(value);
      return `$${params.length}`;
    };

    if (hasOwn(body, "slug")) {
      if (typeof body.slug !== "string" || !body.slug.trim()) {
        return res.status(400).json({ data: null, error: "slug is required" });
      }
      sets.push(`slug = ${bind(body.slug)}`);
    }

    if (hasOwn(body, "categorySlug")) {
      if (typeof body.categorySlug !== "string" || !body.categorySlug) {
        return res.status(400).json({ data: null, error: "Invalid categorySlug" });
      }
      const cat = await query(`SELECT id FROM categories WHERE slug = $1`, [
        body.categorySlug,
      ]);
      if (!cat.rows[0]) {
        return res.status(400).json({ data: null, error: "Invalid categorySlug" });
      }
      sets.push(`category_id = ${bind(cat.rows[0].id)}`);
    }

    if (hasOwn(body, "title")) {
      if (typeof body.title !== "string" || !body.title.trim()) {
        return res.status(400).json({ data: null, error: "title is required" });
      }
      sets.push(`title = ${bind(body.title)}`);
    }

    for (const key of ["summary", "content", "image"]) {
      const patch = textPatch(body, key);
      if (patch.error) {
        return res.status(400).json({ data: null, error: patch.error });
      }
      if (!patch.skip) sets.push(`${key} = ${bind(patch.value)}`);
    }

    if (hasOwn(body, "date") && body.date) {
      if (typeof body.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
        return res.status(400).json({ data: null, error: "date буруу байна" });
      }
      sets.push(`published_at = ${bind(body.date)}::date`);
    }

    const { publish, visibility, points, english } = fields;

    if (points.provided) {
      sets.push(`key_points = ${bind(JSON.stringify(points.value))}::jsonb`);
    }
    if (english.titleEn.provided) {
      sets.push(`title_en = ${bind(english.titleEn.value)}`);
    }
    if (english.summaryEn.provided) {
      sets.push(`summary_en = ${bind(english.summaryEn.value)}`);
    }
    if (english.contentEn.provided) {
      sets.push(`content_en = ${bind(english.contentEn.value)}`);
    }
    if (english.keyPointsEn.provided) {
      sets.push(`key_points_en = ${bind(jsonOrNull(english.keyPointsEn.value))}::jsonb`);
    }

    if (publish.provided || visibility.provided) {
      const pFlag = bind(publish.provided);
      const pValue = bind(publish.value);
      const vFlag = bind(visibility.provided);
      const vStatus = bind(visibility.status);
      sets.push(
        `publish_at = CASE WHEN ${pFlag}::boolean THEN ${pValue}::timestamptz ELSE publish_at END`
      );
      sets.push(
        `status = CASE WHEN ${vFlag}::boolean THEN ${vStatus} ELSE status END`
      );
      sets.push(`published_time = CASE
          WHEN (CASE WHEN ${vFlag}::boolean THEN ${vStatus} ELSE status END) = 'draft' THEN NULL
          WHEN (CASE WHEN ${vFlag}::boolean THEN ${vStatus} ELSE status END) = 'published'
               AND status IS DISTINCT FROM 'published'
            THEN COALESCE(${pValue}::timestamptz, NOW())
          WHEN ${pFlag}::boolean AND ${pValue}::timestamptz IS NOT NULL THEN ${pValue}::timestamptz
          WHEN ${pFlag}::boolean AND ${pValue}::timestamptz IS NULL
               AND publish_at IS NOT NULL AND publish_at > NOW() THEN NOW()
          WHEN published_time IS NULL THEN NOW()
          ELSE published_time
        END`);
    }

    if (sets.length) {
      sets.push(`updated_at = NOW()`);
      params.push(id);
      await query(
        `UPDATE news SET ${sets.join(",\n")} WHERE id = $${params.length}`,
        params
      );
    }

    const updated = await query(`${NEWS_SELECT} WHERE n.id = $1`, [id]);
    res.json({ data: mapNews(updated.rows[0]) });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ data: null, error: "Slug already exists" });
    }
    if (err.code === "22007" || err.code === "22008") {
      return res.status(400).json({ data: null, error: "date буруу байна" });
    }
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to update news" });
  }
});

router.delete("/:slug", ...requireStaff, async (req, res) => {
  try {
    const id = await findNewsId(req.params.slug);
    if (!id) {
      return res.status(404).json({ data: null, error: "News not found" });
    }
    await query(`DELETE FROM news WHERE id = $1`, [id]);
    res.json({ data: { ok: true } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Failed to delete news" });
  }
});

export default router;
