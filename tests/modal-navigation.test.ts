/**
 * Source guards for the modal and mobile-navigation accessibility contract.
 *
 * These checks deliberately need no DOM or browser dependency: they protect
 * the focus/scroll lifecycle, keyboard trap and dialog semantics that are easy
 * to regress while changing the animated UI.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(process.cwd());
const LEGACY_MODAL = "src/components/ui/Modal.tsx";
const APP_MODAL = "src/app/components/ui/Modal.tsx";
const MOBILE_NAV = "src/app/components/layout/MobileNav.tsx";

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

function assertInitialAndRestoredFocus(source: string, triggerCapture: string): void {
  assert.match(source, /const panelRef = useRef</);
  assert.match(source, /const closeButtonRef = useRef</);
  assert.match(source, /const returnFocusRef = useRef</);
  assert.ok(
    source.replace(/\s+/g, " ").includes(triggerCapture),
    "captures the invoking control"
  );
  assert.ok(
    source.includes("(closeButtonRef.current ?? getFocusableElements()[0] ?? panel).focus();"),
    "moves focus inside immediately, with a panel fallback"
  );
  assert.ok(source.includes("if (returnFocusRef.current?.isConnected) returnFocusRef.current.focus();"));
}

function assertKeyboardTrap(source: string, eventName: "e" | "event", closeCall: string): void {
  assert.ok(source.includes(`if (${eventName}.key === "Escape")`), "handles Escape");
  assert.ok(source.includes(closeCall), "Escape invokes the close action");
  assert.ok(source.includes(`if (${eventName}.key !== "Tab") return;`), "only traps Tab");
  assert.ok(source.includes('button:not(:disabled)'), "discovers enabled buttons");
  assert.ok(source.includes('input:not(:disabled):not([type="hidden"])'), "discovers enabled inputs");
  assert.ok(source.includes('[tabindex]:not([tabindex="-1"])'), "discovers explicit tab stops");
  assert.ok(source.includes("const first = focusableInPanel[0];"));
  assert.ok(source.includes("const last = focusableInPanel[focusableInPanel.length - 1];"));
  assert.ok(source.includes("!panel.contains(activeElement)"), "recaptures focus that escaped");
  assert.ok(source.includes(`(${eventName}.shiftKey ? last : first).focus()`), "wraps in either direction");
  assert.ok(source.includes(`else if (${eventName}.shiftKey && activeElement === first)`));
  assert.ok(source.includes("last.focus();"), "Shift+Tab wraps to the last control");
  assert.ok(source.includes(`else if (!${eventName}.shiftKey && activeElement === last)`));
  assert.ok(source.includes("first.focus();"), "Tab wraps to the first control");
  assert.ok(source.includes("panel.focus();"), "contains focus even when no control is available");
}

function assertScrollLock(source: string): void {
  assert.ok(source.includes("const previousOverflow = document.body.style.overflow;"));
  assert.ok(source.includes('document.body.style.overflow = "hidden";'));
  assert.ok(source.includes("document.body.style.overflow = previousOverflow;"));
  assert.ok(source.includes('window.addEventListener("keydown", handleKeyDown);') ||
    source.includes('window.addEventListener("keydown", onKeyDown);'));
  assert.ok(source.includes('window.removeEventListener("keydown", handleKeyDown);') ||
    source.includes('window.removeEventListener("keydown", onKeyDown);'));
}

const MODALS = [
  { name: "legacy Modal", file: LEGACY_MODAL },
  { name: "app Modal", file: APP_MODAL },
];

describe("Modal accessibility source guards", () => {
  for (const modal of MODALS) {
    describe(modal.name, () => {
      it("preserves the public props and motion animations", () => {
        const source = readSource(modal.file);
        for (const prop of [
          "isOpen: boolean;",
          "onClose: () => void;",
          "children: ReactNode;",
          "className?: string;",
          "hideClose?: boolean;",
        ]) {
          assert.ok(source.includes(prop), prop);
        }
        assert.ok(source.includes("<AnimatePresence>"));
        assert.ok(source.includes("initial={{ opacity: 0, scale: 0.96, y: 16 }}"));
        assert.ok(source.includes("animate={{ opacity: 1, scale: 1, y: 0 }}"));
        assert.ok(source.includes("exit={{ opacity: 0, scale: 0.96, y: 16 }}"));
      });

      it("focuses inside on open and restores the trigger on close", () => {
        assertInitialAndRestoredFocus(
          readSource(modal.file),
          "document.activeElement instanceof HTMLElement ? document.activeElement : null"
        );
      });

      it("contains Tab and Shift+Tab and closes on Escape", () => {
        assertKeyboardTrap(readSource(modal.file), "e", "close();");
      });

      it("locks body scrolling only while open and removes its listener", () => {
        assertScrollLock(readSource(modal.file));
      });

      it("always exposes modal semantics and a safe accessible-name fallback", () => {
        const source = readSource(modal.file);
        assert.ok(source.includes('role="dialog"'));
        assert.ok(source.includes('aria-modal="true"'));
        assert.ok(source.includes("tabIndex={-1}"));
        assert.ok(
          source.includes('useState("Dialog")') ||
            source.includes('aria-label={dialogLabelId ? undefined : "Dialog"}'),
        );
        assert.match(source, /aria-label=\{[^\n]*(fallbackLabel|"Dialog")/);
      });
    });
  }

  it("labels the legacy Modal from its visible title when available", () => {
    const source = readSource(LEGACY_MODAL);
    assert.ok(source.includes("const titleId = useId();"));
    assert.ok(source.includes("const hasTitle = Boolean(title?.trim());"));
    assert.ok(source.includes("aria-labelledby={hasTitle ? titleId : contentLabelId}"));
    assert.ok(source.includes("aria-label={hasTitle || contentLabelId ? undefined : fallbackLabel}"));
    assert.ok(source.includes("const [contentLabelId, setContentLabelId] = useState<string | null>(null);"));
    assert.ok(source.includes('panelRef.current?.querySelector<HTMLElement>('));
    assert.ok(source.includes('"[data-modal-title], h1, h2, h3"'));
    assert.ok(source.includes("if (!heading.id) heading.id = `${titleId}-content`;"));
    assert.ok(source.includes('<h2 id={titleId}'));
    assert.ok(source.includes("title?: string;"));
    assert.ok(source.includes("subtitle?: string;"));
    assert.ok(source.includes("maxWidth?: string;"));
  });

  it("uses the app Modal caller's heading id, with Dialog as the fallback", () => {
    const source = readSource(APP_MODAL);
    assert.ok(source.includes("labelId?: string;"));
    assert.ok(source.includes("const dialogLabelId = labelId?.trim();"));
    assert.ok(source.includes("aria-labelledby={dialogLabelId || undefined}"));
    assert.ok(source.includes('aria-label={dialogLabelId ? undefined : "Dialog"}'));
  });
});

describe("MobileNav More-sheet accessibility source guards", () => {
  it("is a named modal dialog with initial and restored focus", () => {
    const source = readSource(MOBILE_NAV);
    assert.ok(source.includes('role="dialog"'));
    assert.ok(source.includes('aria-modal="true"'));
    assert.ok(source.includes("aria-labelledby={MORE_TITLE_ID}"));
    assert.ok(source.includes('<h2 id={MORE_TITLE_ID}'));
    assert.ok(source.includes("tabIndex={-1}"));
    assertInitialAndRestoredFocus(
      source,
      "moreButtonRef.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)"
    );
  });

  it("contains Tab and Shift+Tab and closes on Escape", () => {
    assertKeyboardTrap(readSource(MOBILE_NAV), "event", "setMoreOpen(false);");
  });

  it("locks body scrolling only while the sheet is open", () => {
    assertScrollLock(readSource(MOBILE_NAV));
  });

  it("keeps Profile only in the separate You control", () => {
    const source = readSource(MOBILE_NAV);
    const start = source.indexOf("const MORE_SECTIONS");
    const end = source.indexOf("const HIDDEN_BY_MORE");
    assert.ok(start >= 0 && end > start);
    const sections = source.slice(start, end);
    assert.doesNotMatch(sections, /id:\s*"profile"/);
    assert.doesNotMatch(sections, /label:\s*"Profile"/);
    assert.ok(source.includes('onClick={() => setActiveView("profile")}'));
    assert.ok(source.includes('aria-label="You"'));
  });

  it("keeps active secondary sections and all controls identifiable", () => {
    const source = readSource(MOBILE_NAV);
    assert.ok(source.includes("HIDDEN_BY_MORE.has(activeView)"), "More reflects a secondary view");
    assert.ok(source.includes('aria-current={active ? "page" : undefined}'), "active sheet item is announced");
    assert.ok(source.includes('aria-current={activeView === "profile" ? "page" : undefined}'));
    assert.ok(source.includes('aria-label="Close menu"'), "icon-only close controls are named");
    assert.ok(source.includes('aria-label="Primary navigation"'));
    assert.ok(source.includes('aria-haspopup="dialog"'));
    assert.ok(source.includes("aria-expanded={moreOpen}"));
    assert.ok(source.includes("aria-controls={moreOpen ? MORE_DIALOG_ID : undefined}"));
    assert.ok(source.includes('aria-label="You"'));
  });
});
