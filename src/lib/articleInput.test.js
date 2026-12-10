import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFeatureUpdate, readKeyPoints, readVisibility } from "./articleInput.js";

describe("readVisibility", () => {
  it("defaults existing clients to published when the field is omitted", () => {
    assert.deepEqual(readVisibility({ title: "Гарчиг" }), {
      provided: false,
      status: "published",
    });
    assert.deepEqual(readVisibility(undefined), {
      provided: false,
      status: "published",
    });
  });

  it("reads status and the published boolean", () => {
    assert.deepEqual(readVisibility({ status: "draft", published: true }), {
      provided: true,
      status: "draft",
    });
    assert.deepEqual(readVisibility({ published: false }), {
      provided: true,
      status: "draft",
    });
    assert.deepEqual(readVisibility({ published: true }), {
      provided: true,
      status: "published",
    });
  });

  it("rejects an unknown status", () => {
    assert.equal(readVisibility({ status: "secret" }).error, "Төлөв буруу байна");
  });
});

describe("readKeyPoints", () => {
  it("splits a textarea into trimmed strings and keeps an array", () => {
    assert.deepEqual(readKeyPoints({ keyPoints: " Нэг \n\nХоёр\n" }), {
      provided: true,
      value: ["Нэг", "Хоёр"],
    });
    assert.deepEqual(readKeyPoints({ keyPoints: ["Нэг", "Хоёр"] }), {
      provided: true,
      value: ["Нэг", "Хоёр"],
    });
  });

  it("leaves stored points alone when the field is omitted", () => {
    assert.deepEqual(readKeyPoints({ title: "x" }), {
      provided: false,
      value: [],
    });
  });

  it("clears points when the field is empty and rejects objects", () => {
    assert.deepEqual(readKeyPoints({ keyPoints: "" }), {
      provided: true,
      value: [],
    });
    assert.equal(readKeyPoints({ keyPoints: [{ text: "x" }] }).error, "keyPoints буруу байна");
  });
});

describe("readFeatureUpdate", () => {
  it("stores the pin window and clears it", () => {
    assert.deepEqual(
      readFeatureUpdate({
        featuredUntil: "2026-12-20T00:00:00.000Z",
        featuredAt: "2026-12-09T00:00:00.000Z",
      }),
      {
        featuredUntil: "2026-12-20T00:00:00.000Z",
        featuredAt: "2026-12-09T00:00:00.000Z",
      }
    );
    assert.deepEqual(
      readFeatureUpdate({
        featuredUntil: null,
        featuredAt: "2026-12-09T00:00:00.000Z",
      }),
      { featuredUntil: null, featuredAt: null }
    );
  });

  it("rejects a date with no time", () => {
    assert.equal(
      readFeatureUpdate({ featuredUntil: "2026-12-20" }).error,
      "Онцлох хугацаа буруу байна"
    );
  });
});
