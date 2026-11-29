import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  LOCAL_VIDEO_ACCEPT,
  localVideoPlaybackErrorMessage,
  validateLocalVideoFile,
  type LocalVideoFile,
} from "../src/lib/media/localVideo";

const REPO_ROOT = path.resolve(__dirname, "../..");
const PREVIEW_SOURCE = fs.readFileSync(
  path.join(REPO_ROOT, "src/app/components/ai/LocalVideoPreview.tsx"),
  "utf8"
);
const HELPER_SOURCE = fs.readFileSync(
  path.join(REPO_ROOT, "src/lib/media/localVideo.ts"),
  "utf8"
);
const HUB_SOURCE = fs.readFileSync(
  path.join(REPO_ROOT, "src/app/components/views/AIHubView.tsx"),
  "utf8"
);

function file(name: string, type: string, size = 10): LocalVideoFile {
  return { name, type, size };
}

describe("local video file validation", () => {
  it("accepts MP4 and WebM MIME types", () => {
    const mp4 = validateLocalVideoFile(file("clip.mp4", "video/mp4"));
    assert.ok(mp4.ok);
    assert.equal(mp4.kind, "mp4");

    const webm = validateLocalVideoFile(file("clip.webm", "video/webm"));
    assert.ok(webm.ok);
    assert.equal(webm.kind, "webm");
  });

  it("normalises MIME casing and whitespace", () => {
    const result = validateLocalVideoFile(file("clip.mp4", "  VIDEO/MP4  "));
    assert.ok(result.ok);
    assert.equal(result.kind, "mp4");
  });

  it("uses an extension only when the browser supplies no MIME type", () => {
    const mp4 = validateLocalVideoFile(file("CLIP.MP4", ""));
    assert.ok(mp4.ok);
    assert.equal(mp4.kind, "mp4");

    const webm = validateLocalVideoFile(file("clip.WeBm", ""));
    assert.ok(webm.ok);
    assert.equal(webm.kind, "webm");
  });

  it("rejects unsupported files even when they have a supported extension", () => {
    for (const candidate of [
      file("clip.mov", "video/quicktime"),
      file("image.png", "image/png"),
      file("notes.txt", "text/plain"),
      file("mislabeled.mp4", "application/octet-stream"),
      file("clip.mov", ""),
    ]) {
      const result = validateLocalVideoFile(candidate);
      assert.ok(!result.ok, candidate.name);
      assert.equal(result.reason, "unsupported");
      assert.match(result.message, /MP4 or WebM/);
    }
  });

  it("rejects missing and empty files with distinct reasons", () => {
    const missing = validateLocalVideoFile(null);
    assert.ok(!missing.ok);
    assert.equal(missing.reason, "missing");

    const empty = validateLocalVideoFile(file("empty.mp4", "video/mp4", 0));
    assert.ok(!empty.ok);
    assert.equal(empty.reason, "empty");
    assert.match(empty.message, /empty/);
  });

  it("offers only MP4 and WebM through the native accept list", () => {
    assert.equal(LOCAL_VIDEO_ACCEPT, "video/mp4,video/webm,.mp4,.webm");
  });
});

describe("local video playback errors", () => {
  it("explains unsupported codecs separately from damaged video data", () => {
    assert.match(localVideoPlaybackErrorMessage(3), /format or codecs/i);
    assert.match(localVideoPlaybackErrorMessage(4), /decode|damaged/i);
  });

  it("provides a retry path for interrupted loading and a safe fallback", () => {
    assert.match(localVideoPlaybackErrorMessage(1), /try playing it again/i);
    assert.match(localVideoPlaybackErrorMessage(2), /try playing it again/i);
    assert.match(localVideoPlaybackErrorMessage(undefined), /try another MP4 or WebM/i);
  });
});

describe("Template AI Hub local video preview source guards", () => {
  it("mounts the preview after the warning and before the transcript", () => {
    const warning = HUB_SOURCE.indexOf("Template preview only");
    const preview = HUB_SOURCE.indexOf("<LocalVideoPreview />");
    const transcript = HUB_SOURCE.indexOf("{messages.map");

    assert.ok(warning >= 0);
    assert.ok(preview > warning);
    assert.ok(transcript > preview);
    assert.match(HUB_SOURCE, /import \{ LocalVideoPreview \}/);
  });

  it("distinguishes local playback from generation, export and upload", () => {
    assert.match(HUB_SOURCE, /no provider request, generation, export or upload/);
    assert.match(HUB_SOURCE, /selected video is played only in this browser/);
    assert.match(HUB_SOURCE, /nothing is posted, messaged or deployed/);
  });

  it("uses a labelled native single-file input with hint and error semantics", () => {
    assert.match(PREVIEW_SOURCE, /<label\s+htmlFor=\{inputId\}/);
    assert.match(PREVIEW_SOURCE, /type="file"/);
    assert.match(PREVIEW_SOURCE, /accept=\{LOCAL_VIDEO_ACCEPT\}/);
    assert.match(PREVIEW_SOURCE, /multiple=\{false\}/);
    assert.match(PREVIEW_SOURCE, /files\?\.\[0\]/);
    assert.match(PREVIEW_SOURCE, /aria-describedby=\{/);
    assert.match(PREVIEW_SOURCE, /aria-invalid=\{/);
    assert.match(PREVIEW_SOURCE, /role="alert"/);
    assert.match(
      PREVIEW_SOURCE,
      /Local video preview — not uploaded or published\./
    );
  });

  it("renders responsive native controls without autoplay", () => {
    assert.match(PREVIEW_SOURCE, /<video/);
    assert.match(PREVIEW_SOURCE, /\scontrols\s/);
    assert.match(PREVIEW_SOURCE, /\splaysInline\s/);
    assert.match(PREVIEW_SOURCE, /preload="metadata"/);
    assert.match(PREVIEW_SOURCE, /w-full/);
    assert.match(PREVIEW_SOURCE, /max-h-64/);
    assert.doesNotMatch(PREVIEW_SOURCE, /autoPlay/i);
  });

  it("creates the URL in a File effect and revokes that exact URL in cleanup", () => {
    assert.match(
      PREVIEW_SOURCE,
      /useEffect\(\(\) => \{[\s\S]*?URL\.createObjectURL\(selectedFile\)[\s\S]*?return \(\) => URL\.revokeObjectURL\(objectUrl\);[\s\S]*?\}, \[selectedFile\]\);/
    );
    assert.match(PREVIEW_SOURCE, /preview\?\.file === selectedFile/);
  });

  it("handles decode errors and exposes clear replace and remove actions", () => {
    assert.match(PREVIEW_SOURCE, /onError=\{/);
    assert.match(PREVIEW_SOURCE, /localVideoPlaybackErrorMessage/);
    assert.match(PREVIEW_SOURCE, />\s*Replace video\s*<\/button>/);
    assert.match(PREVIEW_SOURCE, />\s*Remove video\s*<\/button>/);
    assert.match(PREVIEW_SOURCE, />\s*No video selected\.\s*<\/p>/);
  });

  it("reports clipboard failures without showing a false success state", () => {
    assert.match(HUB_SOURCE, /await navigator\.clipboard\.writeText\(text\)/);
    assert.match(HUB_SOURCE, /setCopiedIdx\(idx\);[\s\S]*?catch \{[\s\S]*?setCopiedIdx\(null\);/);
    assert.match(HUB_SOURCE, /setCopyError\("The response could not be copied/);
    assert.match(HUB_SOURCE, /role="alert"[^>]*>\s*\{copyError\}/);
  });

  it("does not upload, persist, fetch or consume AI quota", () => {
    for (const forbidden of [
      "fetch(",
      "XMLHttpRequest",
      "FormData",
      "navigator.sendBeacon",
      "localStorage",
      "sessionStorage",
      "indexedDB",
      "document.cookie",
      "consumeAiCredit",
      "useWorkspace",
    ]) {
      assert.ok(!PREVIEW_SOURCE.includes(forbidden), forbidden);
      assert.ok(!HELPER_SOURCE.includes(forbidden), forbidden);
    }
  });
});
