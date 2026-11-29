import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const CHAT_VIEW = "src/app/components/views/ChatView.tsx";
const ORGS_VIEW = "src/app/components/views/OrgsView.tsx";
const REPO_ROOT = process.cwd();

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

const chat = readSource(CHAT_VIEW);
const orgs = readSource(ORGS_VIEW);

describe("Chat and Organisations interaction guards", () => {
  it("clears Chat drafts on recipient changes and mobile Back", () => {
    assert.match(
      chat,
      /useEffect\(\(\) => \{\s*setDraft\(""\);\s*\}, \[selectedId\]\);/
    );
    assert.match(chat, /setDraft\(""\);\s*setSelectedId\(c\.id\);/);
    assert.match(chat, /setDraft\(""\);\s*setSelectedId\(null\);/);
  });

  it("clears team drafts on team changes and mobile Back", () => {
    assert.match(
      orgs,
      /useEffect\(\(\) => \{\s*setDraft\(""\);\s*\}, \[selectedId\]\);/
    );
    assert.match(orgs, /setDraft\(""\);\s*setSelectedId\(t\.id\);/);
    assert.match(orgs, /setDraft\(""\);\s*setSelectedId\(null\);/);
  });

  it("subtracts mobile navigation and safe area while keeping desktop full height", () => {
    for (const source of [chat, orgs]) {
      assert.match(
        source,
        /h-\[calc\(100dvh-3\.5rem-4rem-env\(safe-area-inset-bottom\)\)\] lg:h-screen/
      );
      assert.doesNotMatch(source, /h-\[calc\(100dvh-3\.5rem\)\] lg:h-screen/);
    }
  });

  it("uses one accessible dialog focus lifecycle for the call and mobile planner", () => {
    assert.match(chat, /function useDialogFocus\(/);
    assert.match(chat, /document\.activeElement instanceof HTMLElement/);
    assert.match(chat, /document\.body\.style\.overflow = "hidden"/);
    assert.match(chat, /event\.key === "Escape"/);
    assert.match(chat, /event\.key !== "Tab"/);
    assert.match(chat, /event\.shiftKey && document\.activeElement === first/);
    assert.match(
      chat,
      /!event\.shiftKey && document\.activeElement === last/
    );
    assert.match(
      chat,
      /document\.body\.style\.overflow = previousOverflow/
    );
    assert.match(chat, /returnFocusRef\.current\?\.isConnected/);
    assert.match(chat, /returnFocusRef\.current\.focus\(\)/);
  });

  it("gives the demo call timer dialog semantics and wires its focus scope", () => {
    assert.match(
      chat,
      /isOpen: callOpen,\s*onClose: closeCall,\s*panelRef: callDialogRef,/
    );
    assert.match(
      chat,
      /ref=\{callDialogRef\}\s*role="dialog"\s*aria-modal="true"\s*aria-labelledby="demo-call-title"/
    );
    assert.match(chat, /aria-describedby="demo-call-description"/);
    assert.match(chat, /No microphone, camera, network connection or call service is used/);
  });

  it("makes only the mobile planner a focus-managed dialog", () => {
    assert.match(chat, /window\.matchMedia\("\(min-width: 1024px\)"\)/);
    assert.match(
      chat,
      /const plannerIsMobileDialog = drawerTab !== null && !isDesktopLayout;/
    );
    assert.match(
      chat,
      /role=\{plannerIsMobileDialog \? "dialog" : undefined\}/
    );
    assert.match(
      chat,
      /aria-modal=\{plannerIsMobileDialog \? true : undefined\}/
    );
    assert.match(chat, /aria-label="Session-only chat planner"/);
    assert.match(
      chat,
      /isOpen: plannerIsMobileDialog,[\s\S]*?initialFocusRef: plannerCloseButtonRef,/
    );
    assert.match(chat, /ref=\{plannerCloseButtonRef\}/);
    assert.match(chat, /aria-label="Close planner"/);
  });

  it("names planner and message icon controls", () => {
    for (const label of [
      'aria-label="Send message"',
      'aria-label="Reminder text"',
      'aria-label="Reminder due date"',
      'aria-label="Quick note"',
    ]) {
      assert.ok(chat.includes(label), label);
    }
    assert.match(chat, /aria-label=\{`Mark reminder/);
    assert.match(chat, /aria-label=\{`Delete reminder/);
    assert.match(chat, /aria-label=\{`Delete note:/);
    assert.match(orgs, /aria-label="Send team message"/);
    assert.match(orgs, /aria-label="Create demo team"/);
  });

  it("scrolls Organisations messages to the end on open, send and tab return", () => {
    assert.match(orgs, /const messagesEndRef = useRef<HTMLDivElement>\(null\);/);
    assert.match(
      orgs,
      /messagesEndRef\.current\?\.scrollIntoView\(\{ behavior: "smooth" \}\);\s*\}, \[selectedId, messageCount, tab\]\);/
    );
    assert.match(orgs, /<div ref=\{messagesEndRef\} \/>/);
  });

  it("shows Chat search-empty feedback and removes unsupported new-chat copy", () => {
    assert.match(chat, /const filteredChats = CHATS\.filter\(/);
    assert.match(chat, /filteredChats\.length === 0/);
    assert.match(chat, /No chats found/);
    assert.match(chat, /Try a different name or message\./);
    assert.doesNotMatch(chat, /start a new chat/i);
  });

  it("defaults new reminders to the local current date", () => {
    assert.match(chat, /function localDateKey\(date = new Date\(\)\)/);
    assert.match(chat, /date\.getFullYear\(\)/);
    assert.match(chat, /date\.getMonth\(\) \+ 1/);
    assert.match(chat, /date\.getDate\(\)/);
    assert.match(chat, /useState\(\(\) => localDateKey\(\)\)/);
    assert.doesNotMatch(chat, /useState\("2026-09-20"\)/);
  });

  it("states that component-local messages are lost on leaving either screen", () => {
    for (const source of [chat, orgs]) {
      assert.match(
        source,
        /component-local messages are lost when you leave this screen/
      );
    }
    assert.match(chat, /No external chat network is connected/);
    assert.match(chat, /Rule-based demo reply/);
    assert.match(orgs, /no notification or external message is sent/);
    assert.match(orgs, /Sample demo · session only/);
  });
});
