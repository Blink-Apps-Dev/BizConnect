import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { validateHours } from "../src/lib/domain/hours";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

describe("local workspace hours validation", () => {
  it("accepts valid HH:mm values with an earlier opening time", () => {
    assert.equal(validateHours("09:00", "20:00"), null);
    assert.equal(validateHours("00:00", "23:59"), null);
  });

  it("rejects blank and malformed opening times", () => {
    for (const open of ["", "9:00", "24:00", "12:60", "09:00:30"]) {
      assert.equal(validateHours(open, "20:00")?.field, "open", open);
    }
  });

  it("rejects blank and malformed closing times", () => {
    for (const close of ["", "9:00", "24:00", "20:60"]) {
      assert.equal(validateHours("09:00", close)?.field, "close", close);
    }
  });

  it("rejects equal or reversed fixed hours", () => {
    assert.equal(validateHours("20:00", "20:00")?.field, "range");
    assert.equal(validateHours("20:00", "09:00")?.field, "range");
  });

  it("requires a valid opening time but permits flexible closing", () => {
    assert.equal(validateHours("09:00", "", true), null);
    assert.equal(validateHours("09:00", "08:00", true), null);
    assert.equal(validateHours("", "", true)?.field, "open");
  });
});

describe("shell and profile interaction wiring", () => {
  it("passes the optional onboarding display name through with a linked label", () => {
    const source = readSource("src/app/components/onboarding/OnboardingModal.tsx");
    assert.match(source, /displayName:\s*name/);
    assert.match(source, /htmlFor=\{displayNameId\}/);
    assert.match(source, /id=\{displayNameId\}/);
    assert.match(source, /maxLength=\{60\}/);
    assert.match(source, /local workspace profile settings/i);
    assert.doesNotMatch(source, /24\/7|Offline Store Agent|scheduled around|powers your/i);
  });

  it("keeps header search contextual and clears it on unsupported screens", () => {
    const source = readSource("src/app/components/layout/Header.tsx");
    for (const view of ["feed", "marketplace", "leads", "knowledge"]) {
      assert.match(source, new RegExp(`${view}: \\{`));
    }
    assert.match(source, /disabled=\{!searchAvailable\}/);
    assert.match(source, /aria-description=/);
    assert.match(source, /if \(!searchAvailable && searchQuery\) setSearchQuery\(""\)/);
    assert.match(source, /relative min-w-0 flex-1/);
  });

  it("keeps invalid hours open and confirms the combined local reset", () => {
    const source = readSource("src/app/components/views/ProfileSettingsView.tsx");
    assert.match(source, /validateHours\(openTime, closeTime, flexible\)/);
    assert.match(source, /if \(error\) return;/);
    assert.match(source, /role="alert"/);
    assert.match(source, /title="Reset both local stores\?"/);
    assert.match(source, /setResetConfirmOpen\(true\)/);
    assert.match(source, /resetDemo\(\);\s*resetWorkspace\(\);/);
    assert.match(source, /Nothing hosted is deleted\./);
    assert.doesNotMatch(source, /window\.confirm/);
  });

  it("associates the account card's visible field labels", () => {
    const source = readSource("src/app/components/account/AccountSettingsCard.tsx");
    assert.match(source, /htmlFor=\{nameId\}[\s\S]*?id=\{nameId\}/);
    assert.match(source, /htmlFor=\{emailId\}[\s\S]*?id=\{emailId\}/);
  });
});
