import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mapNews } from "./mappers.js";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function row(overrides = {}) {
  return {
    id: 1,
    slug: "story",
    title: "Гарчиг",
    summary: "Товч",
    content: "Дэлгэрэнгүй",
    author: "Нэр",
    author_image: "",
    image: "",
    published_at: "2026-12-09",
    publish_at: null,
    published_time: new Date("2026-12-09T18:30:00.000Z"),
    created_at: new Date("2026-12-09T18:00:00.000Z"),
    updated_at: new Date("2026-12-09T19:00:00.000Z"),
    status: "published",
    views: 4,
    key_points: ["Нэг", "Хоёр"],
    featured_until: null,
    featured_at: null,
    category_name: "Хууль",
    category_slug: "law-policy",
    category_english: "Law",
    ...overrides,
  };
}

describe("mapNews", () => {
  it("keeps the calendar date and returns clock times as full ISO", () => {
    const news = mapNews(row());
    assert.equal(news.date, "2026-12-09");
    assert.equal(news.publishedAt, "2026-12-09T18:30:00.000Z");
    assert.equal(news.createdAt, "2026-12-09T18:00:00.000Z");
    assert.equal(news.updatedAt, "2026-12-09T19:00:00.000Z");
    assert.match(news.publishedAt, ISO);
    assert.match(news.createdAt, ISO);
    assert.equal(news.publishAt, null);
  });

  it("uses the schedule instant as publishedAt when publish_at is set", () => {
    const news = mapNews(
      row({ publish_at: new Date("2026-12-10T16:00:00.000Z") })
    );
    assert.equal(news.publishAt, "2026-12-10T16:00:00.000Z");
    assert.equal(news.publishedAt, "2026-12-10T16:00:00.000Z");
  });

  it("does not turn a date-only value into a fake midnight timestamp", () => {
    const news = mapNews(
      row({
        publish_at: "2026-12-09",
        published_time: null,
        created_at: new Date("2026-12-09T18:00:00.000Z"),
      })
    );
    assert.equal(news.publishAt, null);
    assert.equal(news.publishedAt, "2026-12-09T18:00:00.000Z");
  });

  it("returns draft flags, views, key points, and pin fields", () => {
    const news = mapNews(
      row({
        status: "draft",
        views: 0,
        key_points: [],
        featured_until: new Date("2026-12-20T00:00:00.000Z"),
        featured_at: new Date("2026-12-09T00:00:00.000Z"),
      })
    );
    assert.equal(news.status, "draft");
    assert.equal(news.published, false);
    assert.equal(news.views, 0);
    assert.deepEqual(news.keyPoints, []);
    assert.equal(news.titleEn, null);
    assert.equal(news.summaryEn, null);
    assert.equal(news.contentEn, null);
    assert.equal(news.keyPointsEn, null);
    assert.equal(news.featuredUntil, "2026-12-20T00:00:00.000Z");
    assert.equal(news.featuredAt, "2026-12-09T00:00:00.000Z");
  });

  it("returns stored English fields beside the Mongolian article", () => {
    const news = mapNews(
      row({
        title_en: "English title",
        summary_en: "English summary",
        content_en: "English body",
        key_points_en: ["One", " Two "],
      })
    );
    assert.equal(news.title, "Гарчиг");
    assert.equal(news.titleEn, "English title");
    assert.equal(news.summaryEn, "English summary");
    assert.equal(news.contentEn, "English body");
    assert.deepEqual(news.keyPointsEn, ["One", "Two"]);
    assert.deepEqual(news.keyPoints, ["Нэг", "Хоёр"]);
  });
});
