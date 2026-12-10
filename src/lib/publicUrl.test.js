import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { publicBaseUrl, uploadFileUrl } from "./publicUrl.js";

describe("publicBaseUrl", () => {
  it("defaults to https://www.bers.mn", () => {
    assert.equal(publicBaseUrl({}), "https://www.bers.mn");
    assert.equal(publicBaseUrl({ PUBLIC_BASE_URL: "  " }), "https://www.bers.mn");
  });

  it("uses PUBLIC_BASE_URL and forces https", () => {
    assert.equal(
      publicBaseUrl({ PUBLIC_BASE_URL: "http://www.bers.mn" }),
      "https://www.bers.mn"
    );
    assert.equal(
      publicBaseUrl({ PUBLIC_BASE_URL: "https://cdn.example.com/" }),
      "https://cdn.example.com"
    );
    assert.equal(
      publicBaseUrl({ PUBLIC_BASE_URL: "media.bers.mn" }),
      "https://media.bers.mn"
    );
  });
});

describe("uploadFileUrl", () => {
  it("builds an https uploads URL", () => {
    assert.equal(
      uploadFileUrl("photo.jpg", {}),
      "https://www.bers.mn/uploads/photo.jpg"
    );
    assert.equal(
      uploadFileUrl("/photo.jpg", { PUBLIC_BASE_URL: "http://bers.mn/" }),
      "https://bers.mn/uploads/photo.jpg"
    );
  });
});
