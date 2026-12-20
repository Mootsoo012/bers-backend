import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  readEnglishFields,
  readFeatureUpdate,
  readKeyPoints,
  readVisibility,
} from "./articleInput.js";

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

describe("readEnglishFields", () => {
  it("leaves every English field untouched when the client omits them", () => {
    assert.deepEqual(readEnglishFields({ title: "Гарчиг", keyPoints: ["Нэг"] }), {
      titleEn: { provided: false, value: null },
      summaryEn: { provided: false, value: null },
      contentEn: { provided: false, value: null },
      keyPointsEn: { provided: false, value: null },
    });
  });

  it("reads text and the same point formats as keyPoints", () => {
    assert.deepEqual(
      readEnglishFields({
        titleEn: "Title",
        summaryEn: "Summary",
        contentEn: "Body",
        keyPointsEn: " One \n\nTwo\n",
      }),
      {
        titleEn: { provided: true, value: "Title" },
        summaryEn: { provided: true, value: "Summary" },
        contentEn: { provided: true, value: "Body" },
        keyPointsEn: { provided: true, value: ["One", "Two"] },
      }
    );
    assert.deepEqual(readEnglishFields({ key_points_en: ["One"] }).keyPointsEn, {
      provided: true,
      value: ["One"],
    });
  });

  it("clears a field with null or a blank string and rejects the wrong type", () => {
    assert.equal(readEnglishFields({ titleEn: null }).titleEn.value, null);
    assert.equal(readEnglishFields({ titleEn: "  " }).titleEn.value, null);
    assert.equal(readEnglishFields({ summary_en: "" }).summaryEn.value, null);
    assert.equal(readEnglishFields({ keyPointsEn: null }).keyPointsEn.value, null);
    assert.equal(readEnglishFields({ titleEn: 1 }).error, "titleEn буруу байна");
    assert.equal(
      readEnglishFields({ keyPointsEn: [{ text: "x" }] }).error,
      "keyPointsEn буруу байна"
    );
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
