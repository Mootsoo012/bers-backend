import express from "express";
import assert from "node:assert/strict";
import { test } from "node:test";

const DATABASE_URL = "postgresql:///bers_news_test?host=/var/run/postgresql";
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const OLD_SCHEMA = `
  CREATE TABLE categories (
    id          SERIAL PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    english     TEXT NOT NULL,
    slug        TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    sort_order  INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE news (
    id           SERIAL PRIMARY KEY,
    slug         TEXT NOT NULL UNIQUE,
    category_id  INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    title        TEXT NOT NULL,
    summary      TEXT NOT NULL DEFAULT '',
    content      TEXT NOT NULL DEFAULT '',
    author       TEXT NOT NULL DEFAULT '',
    author_image TEXT NOT NULL DEFAULT '',
    image        TEXT NOT NULL DEFAULT '',
    published_at DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

function api(port, path, { method = "GET", token, body } = {}) {
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).then(async (res) => ({ status: res.status, json: await res.json() }));
}

test("migrations upgrade an old database and the news API matches the client", async (t) => {
  process.env.DATABASE_URL = DATABASE_URL;
  let pool;
  let server;

  try {
    try {
      ({ pool } = await import("./pool.js"));
      await pool.query("SELECT 1");
    } catch (err) {
      if (
        err.code === "ECONNREFUSED" ||
        err.code === "ENOTFOUND" ||
        err.code === "ENOENT" ||
        err.code === "3D000"
      ) {
        t.skip(`Postgres unavailable: ${err.message}`);
        return;
      }
      throw err;
    }

    const current = await pool.query("SELECT current_database() AS name");
    assert.equal(current.rows[0].name, "bers_news_test");

    await pool.query("DROP SCHEMA public CASCADE");
    await pool.query("CREATE SCHEMA public");
    await pool.query("GRANT ALL ON SCHEMA public TO public");
    await pool.query(OLD_SCHEMA);
    await pool.query(
      `INSERT INTO categories (name, english, slug, description, sort_order)
       VALUES ('Хууль', 'Law', 'law-policy', '', 1)`
    );
    await pool.query(
      `INSERT INTO news (slug, category_id, title, summary, content, author, image, published_at)
       SELECT 'legacy-story', id, 'Хуучин мэдээ', 'Товч', 'Агуулга', 'Нэр', '', '2026-07-20'
       FROM categories WHERE slug = 'law-policy'`
    );

    const { prepareDatabase } = await import("./migrate.js");
    await prepareDatabase();
    await prepareDatabase();

    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'news'`
    );
    const names = new Set(columns.rows.map((row) => row.column_name));
    for (const name of [
      "publish_at",
      "published_time",
      "status",
      "views",
      "key_points",
      "title_en",
      "summary_en",
      "content_en",
      "key_points_en",
      "featured_until",
      "featured_at",
    ]) {
      assert.ok(names.has(name), `missing column ${name}`);
    }

    const englishColumns = await pool.query(
      `SELECT column_name, is_nullable, data_type
       FROM information_schema.columns
       WHERE table_name = 'news'
         AND column_name IN ('title_en', 'summary_en', 'content_en', 'key_points_en')
       ORDER BY column_name`
    );
    assert.deepEqual(
      englishColumns.rows.map((row) => [row.column_name, row.is_nullable, row.data_type]),
      [
        ["content_en", "YES", "text"],
        ["key_points_en", "YES", "jsonb"],
        ["summary_en", "YES", "text"],
        ["title_en", "YES", "text"],
      ]
    );

    const legacyRow = await pool.query(
      `SELECT title, status, views, key_points, publish_at, published_time, created_at
       FROM news WHERE slug = 'legacy-story'`
    );
    assert.equal(legacyRow.rows[0].title, "Хуучин мэдээ");
    assert.equal(legacyRow.rows[0].status, "published");
    assert.equal(legacyRow.rows[0].views, 0);
    assert.deepEqual(legacyRow.rows[0].key_points, []);
    assert.equal(legacyRow.rows[0].publish_at, null);
    assert.equal(
      new Date(legacyRow.rows[0].published_time).toISOString(),
      new Date(legacyRow.rows[0].created_at).toISOString()
    );
    const legacyEnglish = await pool.query(
      `SELECT title_en, summary_en, content_en, key_points_en, title
       FROM news WHERE slug = 'legacy-story'`
    );
    assert.equal(legacyEnglish.rows[0].title, "Хуучин мэдээ");
    assert.equal(legacyEnglish.rows[0].title_en, null);
    assert.equal(legacyEnglish.rows[0].summary_en, null);
    assert.equal(legacyEnglish.rows[0].content_en, null);
    assert.equal(legacyEnglish.rows[0].key_points_en, null);

    const { hashPassword, createSession } = await import("../lib/auth.js");
    const passwordHash = await hashPassword("test-pass");
    const user = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Админ', 'admin@test.local', $1, 'admin')
       RETURNING id`,
      [passwordHash]
    );
    const session = await createSession(user.rows[0].id);
    const token = session.token;

    const { default: newsRouter } = await import("../routes/news.js");
    const { default: commentsRouter } = await import("../routes/comments.js");
    const app = express();
    app.use(express.json());
    app.use("/api/news/:slug/comments", commentsRouter);
    app.use("/api/news", newsRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const port = server.address().port;
    const call = (path, options) => api(port, path, options);

    const anonymous = await call("/api/news", {
      method: "POST",
      body: { slug: "nope", categorySlug: "law-policy", title: "Үгүй" },
    });
    assert.equal(anonymous.status, 401);

    const badTime = await call("/api/news", {
      method: "POST",
      token,
      body: {
        slug: "bad-time",
        categorySlug: "law-policy",
        title: "Буруу",
        publishAt: "2099-01-01",
      },
    });
    assert.equal(badTime.status, 400);

    const live = await call("/api/news", {
      method: "POST",
      token,
      body: {
        slug: "live-story",
        categorySlug: "law-policy",
        title: "Шинэ",
        summary: "Товч",
        content: "Дэлгэрэнгүй",
        date: "2026-12-09",
        keyPoints: "Нэг\nХоёр",
        status: "published",
        published: true,
        publishAt: null,
      },
    });
    assert.equal(live.status, 201);
    assert.equal(live.json.data.status, "published");
    assert.equal(live.json.data.published, true);
    assert.deepEqual(live.json.data.keyPoints, ["Нэг", "Хоёр"]);
    assert.equal(live.json.data.publishAt, null);
    assert.match(live.json.data.createdAt, ISO);
    assert.match(live.json.data.publishedAt, ISO);
    assert.match(live.json.data.updatedAt, ISO);
    assert.equal(live.json.data.date, "2026-12-09");
    assert.ok(Math.abs(Date.now() - Date.parse(live.json.data.publishedAt)) < 120000);
    assert.equal(live.json.data.views, 0);
    assert.equal(live.json.data.featuredUntil, null);
    assert.equal(Object.hasOwn(live.json.data, "featuredAt"), true);
    assert.equal(live.json.data.titleEn, null);
    assert.equal(live.json.data.summaryEn, null);
    assert.equal(live.json.data.contentEn, null);
    assert.equal(live.json.data.keyPointsEn, null);

    const draft = await call("/api/news", {
      method: "POST",
      token,
      body: {
        slug: "draft-story",
        categorySlug: "law-policy",
        title: "Ноорог",
        status: "draft",
        published: false,
        publishAt: null,
      },
    });
    assert.equal(draft.status, 201);
    assert.equal(draft.json.data.status, "draft");
    assert.equal(draft.json.data.published, false);

    const futureStamp = "2099-01-01T15:00:00.000Z";
    const future = await call("/api/news", {
      method: "POST",
      token,
      body: {
        slug: "future-story",
        categorySlug: "law-policy",
        title: "Товлосон",
        date: "2099-01-01",
        status: "published",
        published: true,
        publishAt: futureStamp,
      },
    });
    assert.equal(future.status, 201);
    assert.equal(future.json.data.publishAt, futureStamp);
    assert.equal(future.json.data.publishedAt, futureStamp);

    const publicList = await call("/api/news");
    const publicSlugs = publicList.json.data.map((item) => item.slug);
    assert.equal(publicList.json.meta.statusFilter, "published");
    assert.ok(publicSlugs.includes("legacy-story"));
    assert.ok(publicSlugs.includes("live-story"));
    assert.ok(!publicSlugs.includes("draft-story"));
    assert.ok(!publicSlugs.includes("future-story"));

    const leaked = await call("/api/news?includeScheduled=1");
    assert.ok(!leaked.json.data.some((item) => item.slug === "future-story"));

    const staffList = await call("/api/news?includeScheduled=1", { token });
    assert.ok(staffList.json.data.some((item) => item.slug === "future-story"));
    assert.ok(!staffList.json.data.some((item) => item.slug === "draft-story"));
    const legacy = staffList.json.data.find((item) => item.slug === "legacy-story");
    assert.match(legacy.createdAt, ISO);
    assert.match(legacy.publishedAt, ISO);
    assert.equal(legacy.date, "2026-07-20");
    assert.equal(legacy.views, 0);
    assert.deepEqual(legacy.keyPoints, []);
    assert.equal(legacy.titleEn, null);
    assert.equal(legacy.summaryEn, null);
    assert.equal(legacy.contentEn, null);
    assert.equal(legacy.keyPointsEn, null);

    const anonDrafts = await call("/api/news?status=draft&limit=1");
    assert.equal(anonDrafts.status, 200);
    assert.deepEqual(anonDrafts.json.data, []);
    assert.equal(anonDrafts.json.meta.statusFilter, "draft");

    const staffDrafts = await call("/api/news?status=draft", { token });
    assert.deepEqual(
      staffDrafts.json.data.map((item) => item.slug),
      ["draft-story"]
    );

    assert.equal((await call("/api/news/draft-story")).status, 404);
    assert.equal((await call("/api/news/future-story")).status, 404);
    const staffFuture = await call("/api/news/future-story", { token });
    assert.equal(staffFuture.status, 200);
    assert.equal(staffFuture.json.data.publishAt, futureStamp);
    const staffDraft = await call("/api/news/draft-story", { token });
    assert.equal(staffDraft.status, 200);
    assert.equal(staffDraft.json.data.status, "draft");

    const detail = await call("/api/news/live-story");
    assert.deepEqual(detail.json.data.keyPoints, ["Нэг", "Хоёр"]);

    const popular = await call("/api/news/popular?limit=20");
    const popularSlugs = popular.json.data.map((item) => item.slug);
    assert.ok(!popularSlugs.includes("draft-story"));
    assert.ok(!popularSlugs.includes("future-story"));

    assert.equal((await call("/api/news/future-story/comments")).status, 404);
    assert.equal((await call("/api/news/draft-story/comments")).status, 404);
    const comments = await call("/api/news/live-story/comments");
    assert.equal(comments.status, 200);
    assert.equal(comments.json.data.total, 0);

    const viewed = await call("/api/news/live-story/view", {
      method: "POST",
      body: { visitorId: "visitor-1" },
    });
    assert.equal(viewed.status, 200);
    assert.equal(viewed.json.data.views, 1);
    const viewedAgain = await call("/api/news/live-story/view", {
      method: "POST",
      body: { visitorId: "visitor-1" },
    });
    assert.equal(viewedAgain.json.data.views, 2);
    assert.equal((await call("/api/news/future-story/view", { method: "POST", body: {} })).status, 404);
    assert.equal((await call("/api/news/draft-story/view", { method: "POST", body: {} })).status, 404);
    const afterViews = await call("/api/news?includeScheduled=1", { token });
    assert.equal(
      afterViews.json.data.find((item) => item.slug === "live-story").views,
      2
    );

    const deniedPin = await call("/api/news/live-story/feature", {
      method: "PUT",
      body: {
        featuredUntil: "2099-06-01T00:00:00.000Z",
        featuredAt: "2026-12-09T00:00:00.000Z",
      },
    });
    assert.equal(deniedPin.status, 401);

    const pinned = await call("/api/news/live-story/feature", {
      method: "PUT",
      token,
      body: {
        featuredUntil: "2099-06-01T00:00:00.000Z",
        featuredAt: "2026-12-09T00:00:00.000Z",
      },
    });
    assert.equal(pinned.status, 200);
    assert.equal(pinned.json.data.featuredUntil, "2099-06-01T00:00:00.000Z");
    assert.equal(pinned.json.data.featuredAt, "2026-12-09T00:00:00.000Z");
    assert.equal(pinned.json.data.title, "Шинэ");
    assert.deepEqual(pinned.json.data.keyPoints, ["Нэг", "Хоёр"]);

    const listedPin = await call("/api/news/live-story");
    assert.equal(listedPin.json.data.featuredUntil, "2099-06-01T00:00:00.000Z");

    const unpinned = await call("/api/news/live-story/feature", {
      method: "PUT",
      token,
      body: { featuredUntil: null, featuredAt: null },
    });
    assert.equal(unpinned.json.data.featuredUntil, null);
    assert.equal(unpinned.json.data.featuredAt, null);

    const keptPoints = await call("/api/news/live-story", {
      method: "PUT",
      token,
      body: {
        slug: "live-story",
        categorySlug: "law-policy",
        title: "Шинэ",
        summary: "Товч",
        content: "Дэлгэрэнгүй",
        date: "2026-12-09",
      },
    });
    assert.equal(keptPoints.status, 200);
    assert.deepEqual(keptPoints.json.data.keyPoints, ["Нэг", "Хоёр"]);
    assert.equal(keptPoints.json.data.publishAt, null);
    assert.equal(keptPoints.json.data.titleEn, null);
    assert.equal(keptPoints.json.data.keyPointsEn, null);

    const bilingual = await call("/api/news", {
      method: "POST",
      token,
      body: {
        slug: "bilingual-story",
        categorySlug: "law-policy",
        title: "Хоёр хэл",
        summary: "Товч",
        content: "Агуулга",
        keyPoints: ["Монгол"],
        titleEn: "Two languages",
        summaryEn: "Short",
        contentEn: "Body",
        keyPointsEn: ["English point"],
      },
    });
    assert.equal(bilingual.status, 201);
    assert.equal(bilingual.json.data.title, "Хоёр хэл");
    assert.deepEqual(bilingual.json.data.keyPoints, ["Монгол"]);
    assert.equal(bilingual.json.data.titleEn, "Two languages");
    assert.equal(bilingual.json.data.summaryEn, "Short");
    assert.equal(bilingual.json.data.contentEn, "Body");
    assert.deepEqual(bilingual.json.data.keyPointsEn, ["English point"]);

    const backfill = await call(`/api/news/${live.json.data.id}`, {
      method: "PATCH",
      token,
      body: {
        titleEn: "English title",
        summaryEn: "English summary",
        contentEn: "English body",
        keyPointsEn: "One\nTwo",
      },
    });
    assert.equal(backfill.status, 200);
    assert.equal(backfill.json.data.title, "Шинэ");
    assert.equal(backfill.json.data.summary, "Товч");
    assert.equal(backfill.json.data.content, "Дэлгэрэнгүй");
    assert.deepEqual(backfill.json.data.keyPoints, ["Нэг", "Хоёр"]);
    assert.equal(backfill.json.data.slug, "live-story");
    assert.equal(backfill.json.data.titleEn, "English title");
    assert.equal(backfill.json.data.summaryEn, "English summary");
    assert.equal(backfill.json.data.contentEn, "English body");
    assert.deepEqual(backfill.json.data.keyPointsEn, ["One", "Two"]);

    const byId = await call(`/api/news/${live.json.data.id}`);
    assert.equal(byId.status, 200);
    assert.equal(byId.json.data.slug, "live-story");
    assert.equal(byId.json.data.titleEn, "English title");

    const keptEnglish = await call("/api/news/live-story", {
      method: "PUT",
      token,
      body: {
        slug: "live-story",
        categorySlug: "law-policy",
        title: "Шинэ",
        summary: "Товч",
        content: "Дэлгэрэнгүй",
      },
    });
    assert.equal(keptEnglish.status, 200);
    assert.equal(keptEnglish.json.data.title, "Шинэ");
    assert.deepEqual(keptEnglish.json.data.keyPoints, ["Нэг", "Хоёр"]);
    assert.equal(keptEnglish.json.data.titleEn, "English title");
    assert.deepEqual(keptEnglish.json.data.keyPointsEn, ["One", "Two"]);

    const clearedTitle = await call("/api/news/live-story", {
      method: "PATCH",
      token,
      body: { titleEn: null },
    });
    assert.equal(clearedTitle.status, 200);
    assert.equal(clearedTitle.json.data.title, "Шинэ");
    assert.equal(clearedTitle.json.data.titleEn, null);
    assert.equal(clearedTitle.json.data.summaryEn, "English summary");
    assert.deepEqual(clearedTitle.json.data.keyPointsEn, ["One", "Two"]);

    const badPoints = await call("/api/news/live-story", {
      method: "PATCH",
      token,
      body: { keyPointsEn: [{ text: "x" }] },
    });
    assert.equal(badPoints.status, 400);
    const unchanged = await call("/api/news/live-story");
    assert.equal(unchanged.json.data.title, "Шинэ");
    assert.deepEqual(unchanged.json.data.keyPointsEn, ["One", "Two"]);

    const anonPatch = await call("/api/news/live-story", {
      method: "PATCH",
      body: { titleEn: "Nope" },
    });
    assert.equal(anonPatch.status, 401);

    await pool.query(
      `UPDATE news
       SET created_at = NOW() - INTERVAL '3 days', published_time = NULL
       WHERE slug = 'draft-story'`
    );
    const publishedDraft = await call("/api/news/draft-story", {
      method: "PUT",
      token,
      body: {
        slug: "draft-story",
        categorySlug: "law-policy",
        title: "Ноорог",
        status: "published",
        published: true,
        publishAt: null,
        date: "2026-12-09",
      },
    });
    assert.equal(publishedDraft.status, 200);
    assert.equal(publishedDraft.json.data.status, "published");
    assert.equal(publishedDraft.json.data.published, true);
    assert.ok(Math.abs(Date.now() - Date.parse(publishedDraft.json.data.publishedAt)) < 120000);
    assert.ok(Date.now() - Date.parse(publishedDraft.json.data.createdAt) > 2 * 24 * 60 * 60 * 1000);
    assert.equal((await call("/api/news/draft-story")).status, 200);

    const cleared = await call("/api/news/future-story", {
      method: "PUT",
      token,
      body: {
        slug: "future-story",
        categorySlug: "law-policy",
        title: "Товлосон",
        publishAt: null,
        status: "published",
        published: true,
      },
    });
    assert.equal(cleared.json.data.publishAt, null);
    assert.ok(Math.abs(Date.now() - Date.parse(cleared.json.data.publishedAt)) < 120000);
    assert.equal((await call("/api/news/future-story")).status, 200);

    const { app: apiApp } = await import("../index.js");
    assert.equal(apiApp.get("trust proxy"), 1);

    await pool.query(
      `UPDATE news
       SET image = 'http://www.bers.mn/uploads/story.jpg',
           author_image = 'http://bers.mn/uploads/author.jpg'
       WHERE slug = 'legacy-story'`
    );
    await pool.query(
      `UPDATE news
       SET image = 'https://images.unsplash.com/photo-1?w=800'
       WHERE slug = 'live-story'`
    );
    await pool.query(
      `UPDATE news
       SET image = 'https://bers.mn/uploads/already.jpg'
       WHERE slug = 'future-story'`
    );
    await pool.query(
      `INSERT INTO ads (slot, image) VALUES ('topBanner', 'http://bers.mn/uploads/ad.jpg')`
    );
    await pool.query(
      `UPDATE users SET image = 'http://www.bers.mn/uploads/user.jpg' WHERE email = 'admin@test.local'`
    );

    await prepareDatabase();
    await prepareDatabase();

    const rewritten = await pool.query(
      `SELECT slug, image, author_image FROM news
       WHERE slug IN ('legacy-story', 'live-story', 'future-story')
       ORDER BY slug`
    );
    const bySlug = Object.fromEntries(rewritten.rows.map((row) => [row.slug, row]));
    assert.equal(bySlug["legacy-story"].image, "https://www.bers.mn/uploads/story.jpg");
    assert.equal(bySlug["legacy-story"].author_image, "https://www.bers.mn/uploads/author.jpg");
    assert.equal(bySlug["live-story"].image, "https://images.unsplash.com/photo-1?w=800");
    assert.equal(bySlug["future-story"].image, "https://bers.mn/uploads/already.jpg");

    const ad = await pool.query(`SELECT image FROM ads WHERE slot = 'topBanner'`);
    assert.equal(ad.rows[0].image, "https://www.bers.mn/uploads/ad.jpg");
    const avatar = await pool.query(
      `SELECT image FROM users WHERE email = 'admin@test.local'`
    );
    assert.equal(avatar.rows[0].image, "https://www.bers.mn/uploads/user.jpg");

    const removed = await call("/api/news/draft-story", { method: "DELETE", token });
    assert.equal(removed.status, 200);
    assert.equal((await call("/api/news/draft-story")).status, 404);
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    if (pool) await pool.end();
  }
});
