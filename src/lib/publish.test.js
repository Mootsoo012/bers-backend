import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPubliclyVisible, PUBLIC_NEWS_PREDICATE, readPublishAt } from "./publish.js";

const NOW = Date.parse("2026-12-07T18:00:00.000Z");

describe("readPublishAt", () => {
  it("leaves existing rows alone when the field is omitted", () => {
    assert.deepEqual(readPublishAt({ date: "2026-12-01" }), {
      provided: false,
      value: null,
    });
    assert.deepEqual(readPublishAt(undefined), { provided: false, value: null });
  });

  it("publishes immediately when the time is empty", () => {
    assert.deepEqual(readPublishAt({ publishAt: null }), {
      provided: true,
      value: null,
    });
    assert.deepEqual(readPublishAt({ publishAt: "  " }), {
      provided: true,
      value: null,
    });
  });

  it("stores a real timestamp", () => {
    const result = readPublishAt({ publishAt: "2026-12-08T16:00:00.000Z" });
    assert.equal(result.provided, true);
    assert.equal(result.value, "2026-12-08T16:00:00.000Z");
  });

  it("rejects a date with no time", () => {
    const result = readPublishAt({ publishAt: "2026-12-08" });
    assert.equal(result.error, "Нийтлэх цаг буруу байна");
  });
});

describe("isPubliclyVisible", () => {
  it("shows rows with no schedule and rows whose time has arrived", () => {
    assert.equal(isPubliclyVisible(null, NOW), true);
    assert.equal(isPubliclyVisible("", NOW), true);
    assert.equal(isPubliclyVisible("2026-12-07T18:00:00.000Z", NOW), true);
    assert.equal(isPubliclyVisible("2026-12-07T17:59:00.000Z", NOW), true);
  });

  it("hides a future timestamp", () => {
    assert.equal(isPubliclyVisible("2026-12-07T18:00:01.000Z", NOW), false);
  });
});

describe("PUBLIC_NEWS_PREDICATE", () => {
  it("hides drafts and future rows", () => {
    assert.match(PUBLIC_NEWS_PREDICATE, /n\.status = 'published'/);
    assert.match(
      PUBLIC_NEWS_PREDICATE,
      /n\.publish_at IS NULL OR n\.publish_at <= NOW\(\)/
    );
  });
});
