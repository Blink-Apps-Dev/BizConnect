/**
 * M10.2B.1 — Supabase SSR foundation.
 *
 * Covers environment validation, the server cookie adapter, middleware
 * cookie propagation, the static-asset exclusions, the server/client import
 * boundary and the prohibition on service-role keys. Nothing here performs a
 * network request: the Supabase client itself is never constructed.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  AUTH_MODE_ENV,
  DEFAULT_AUTH_MODE,
  SUPABASE_PUBLISHABLE_KEY_ENV,
  SUPABASE_URL_ENV,
  SupabaseConfigError,
  inspectSupabaseConfig,
  isSupabaseAuthEnabled,
  isUnsafeSupabaseKey,
  parseAuthMode,
  requireSupabaseConfig,
} from "../src/lib/supabase/config";
import {
  applyResponseHeaders,
  createServerCookieMethods,
  readCookies,
  syncSessionCookies,
  type CookieRecord,
  type CookieResponse,
  type CookieSetOptions,
  type CookieWriteStore,
  type HeaderWriter,
} from "../src/lib/supabase/cookies";
import {
  MIDDLEWARE_MATCHER,
  isStaticAsset,
  matchesMiddlewareMatcher,
  shouldHandleRequest,
} from "../src/lib/supabase/routing";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VALID_URL = "https://example-project.supabase.co";
const VALID_KEY = "sb_publishable_placeholder_for_tests";

function jwt(payload: Record<string, unknown>): string {
  const encode = (value: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.signature`;
}

class FakeReadStore {
  constructor(private readonly cookies: CookieRecord[]) {}

  getAll(): CookieRecord[] {
    return this.cookies;
  }
}

class FakeWriteStore implements CookieWriteStore {
  readonly writes: { name: string; value: string; options?: CookieSetOptions }[] = [];

  set(name: string, value: string, options?: CookieSetOptions): void {
    this.writes.push({ name, value, options });
  }

  names(): string[] {
    return this.writes.map((write) => write.name);
  }
}

class FakeHeaders implements HeaderWriter {
  readonly headers = new Map<string, string>();

  set(name: string, value: string): void {
    this.headers.set(name, value);
  }
}

function fakeResponse(): CookieResponse & { cookies: FakeWriteStore; headers: FakeHeaders } {
  return { cookies: new FakeWriteStore(), headers: new FakeHeaders() };
}

function walk(dir: string, extensions = [".ts", ".tsx"]): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full, extensions));
    } else if (extensions.some((extension) => entry.name.endsWith(extension))) {
      files.push(full);
    }
  }

  return files;
}

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

function appSources(): { relative: string; source: string }[] {
  // `src/app/api` holds server Route Handlers, which legitimately use the
  // server client; the boundary being asserted is the Client Component tree.
  return ["src/app", "src/components"].flatMap((root) =>
    walk(path.join(REPO_ROOT, root))
      .filter((file) => !path.relative(REPO_ROOT, file).split(path.sep).join("/").startsWith("src/app/api/"))
      .map((file) => ({
        relative: path.relative(REPO_ROOT, file).split(path.sep).join("/"),
        source: fs.readFileSync(file, "utf8"),
      })),
  );
}

describe("M10.2B.1 environment configuration", () => {
  it("defaults AUTH_MODE to local when nothing is configured", () => {
    assert.equal(DEFAULT_AUTH_MODE, "local");
    const result = inspectSupabaseConfig({});
    assert.equal(result.authMode, "local");
    assert.equal(result.configured, false);
    assert.equal(result.config, null);
    assert.deepEqual(result.issues, []);
    assert.equal(isSupabaseAuthEnabled({}), false);
  });

  it("treats an unknown AUTH_MODE as local instead of failing the demo", () => {
    assert.equal(parseAuthMode(undefined), "local");
    assert.equal(parseAuthMode(""), "local");
    assert.equal(parseAuthMode("LOCAL"), "local");
    assert.equal(parseAuthMode("something-else"), "local");
    assert.equal(parseAuthMode(" Supabase "), "supabase");
  });

  it("accepts a complete, public configuration", () => {
    const result = inspectSupabaseConfig({
      [AUTH_MODE_ENV]: "supabase",
      [SUPABASE_URL_ENV]: VALID_URL,
      [SUPABASE_PUBLISHABLE_KEY_ENV]: VALID_KEY,
    });

    assert.equal(result.authMode, "supabase");
    assert.equal(result.configured, true);
    assert.deepEqual(result.issues, []);
    assert.equal(result.config?.url, VALID_URL);
    assert.equal(result.config?.publishableKey, VALID_KEY);
  });

  it("ignores Supabase variables while AUTH_MODE is local", () => {
    const result = inspectSupabaseConfig({
      [AUTH_MODE_ENV]: "local",
      [SUPABASE_URL_ENV]: VALID_URL,
      [SUPABASE_PUBLISHABLE_KEY_ENV]: VALID_KEY,
    });

    assert.equal(result.configured, false);
    assert.equal(result.config, null);
  });

  it("reports missing variables by name in supabase mode", () => {
    const result = inspectSupabaseConfig({ [AUTH_MODE_ENV]: "supabase" });

    assert.equal(result.configured, false);
    assert.deepEqual(
      result.issues.map((issue) => [issue.variable, issue.reason]),
      [
        [SUPABASE_URL_ENV, "missing"],
        [SUPABASE_PUBLISHABLE_KEY_ENV, "missing"],
      ],
    );
  });

  it("rejects a malformed project URL", () => {
    const result = inspectSupabaseConfig({
      [AUTH_MODE_ENV]: "supabase",
      [SUPABASE_URL_ENV]: "not-a-url",
      [SUPABASE_PUBLISHABLE_KEY_ENV]: VALID_KEY,
    });

    assert.equal(result.configured, false);
    assert.deepEqual(
      result.issues.map((issue) => [issue.variable, issue.reason]),
      [[SUPABASE_URL_ENV, "invalid"]],
    );
  });

  it("rejects secret and service-role keys instead of using them", () => {
    assert.equal(isUnsafeSupabaseKey("sb_secret_abcdef"), true);
    assert.equal(isUnsafeSupabaseKey("sbp_personalaccess"), true);
    assert.equal(isUnsafeSupabaseKey(jwt({ role: "service_role" })), true);
    assert.equal(isUnsafeSupabaseKey(jwt({ role: "anon" })), false);
    assert.equal(isUnsafeSupabaseKey(VALID_KEY), false);

    const result = inspectSupabaseConfig({
      [AUTH_MODE_ENV]: "supabase",
      [SUPABASE_URL_ENV]: VALID_URL,
      [SUPABASE_PUBLISHABLE_KEY_ENV]: jwt({ role: "service_role" }),
    });

    assert.equal(result.configured, false);
    assert.deepEqual(
      result.issues.map((issue) => [issue.variable, issue.reason]),
      [[SUPABASE_PUBLISHABLE_KEY_ENV, "unsafe"]],
    );
  });

  it("never puts an environment value into a configuration error", () => {
    const secret = "sb_secret_do_not_print_this_value";

    assert.throws(
      () =>
        requireSupabaseConfig({
          [AUTH_MODE_ENV]: "supabase",
          [SUPABASE_URL_ENV]: VALID_URL,
          [SUPABASE_PUBLISHABLE_KEY_ENV]: secret,
        }),
      (error: unknown) => {
        assert.ok(error instanceof SupabaseConfigError);
        assert.ok(error.message.includes(SUPABASE_PUBLISHABLE_KEY_ENV));
        assert.ok(!error.message.includes(secret));
        return true;
      },
    );
  });

  it("refuses to build server configuration in local mode", () => {
    assert.throws(
      () => requireSupabaseConfig({}),
      (error: unknown) => {
        assert.ok(error instanceof SupabaseConfigError);
        assert.ok(error.message.includes(AUTH_MODE_ENV));
        return true;
      },
    );
  });
});

describe("M10.2B.1 server cookie adapter", () => {
  it("returns every request cookie so chunked auth cookies survive", () => {
    const store = new FakeReadStore([
      { name: "sb-project-auth-token.0", value: "part-one" },
      { name: "sb-project-auth-token.1", value: "part-two" },
      { name: "unrelated", value: "kept" },
    ]);

    assert.deepEqual(readCookies(store), store.getAll());
  });

  it("writes each refreshed cookie with its original options", () => {
    const write = new FakeWriteStore();
    const methods = createServerCookieMethods(new FakeReadStore([]), write);

    methods.setAll([
      { name: "sb-a", value: "1", options: { path: "/", httpOnly: true } },
      { name: "sb-b", value: "2", options: { path: "/", maxAge: 60 } },
    ]);

    assert.deepEqual(write.names(), ["sb-a", "sb-b"]);
    assert.deepEqual(write.writes[0].options, { path: "/", httpOnly: true });
    assert.equal(write.writes[1].options?.maxAge, 60);
  });

  it("survives a read-only cookie store without throwing", () => {
    const refused = new Error("Cookies can only be modified in a Server Action or Route Handler");
    const readOnly: CookieWriteStore = {
      set() {
        throw refused;
      },
    };
    const seen: unknown[] = [];
    const methods = createServerCookieMethods(new FakeReadStore([]), readOnly, {
      onWriteError: (error) => seen.push(error),
    });

    assert.doesNotThrow(() => methods.setAll([{ name: "sb-a", value: "1" }]));
    assert.equal(seen.length, 1);
    assert.equal(seen[0], refused);
  });

  it("tolerates an empty refresh and a missing write store", () => {
    const write = new FakeWriteStore();
    createServerCookieMethods(new FakeReadStore([]), write).setAll([]);
    assert.deepEqual(write.writes, []);

    const withoutWrite = createServerCookieMethods(new FakeReadStore([]), null);
    assert.doesNotThrow(() => withoutWrite.setAll([{ name: "sb-a", value: "1" }]));
    assert.deepEqual(withoutWrite.getAll(), []);
  });
});

describe("M10.2B.1 middleware cookie propagation", () => {
  it("mirrors refreshed cookies to the request and the response", () => {
    const request = new FakeWriteStore();
    const response = fakeResponse();

    const result = syncSessionCookies({
      requestCookies: request,
      createResponse: () => response,
      cookiesToSet: [
        { name: "sb-access-token", value: "abc", options: { path: "/" } },
        { name: "sb-refresh-token", value: "def", options: { path: "/" } },
      ],
    });

    assert.equal(result, response);
    assert.deepEqual(request.names(), ["sb-access-token", "sb-refresh-token"]);
    assert.deepEqual(response.cookies.names(), ["sb-access-token", "sb-refresh-token"]);
    assert.deepEqual(response.cookies.writes[0], {
      name: "sb-access-token",
      value: "abc",
      options: { path: "/" },
    });
  });

  it("builds the response after the request cookies are updated", () => {
    const request = new FakeWriteStore();
    let seenOnResponseBuild = -1;

    syncSessionCookies({
      requestCookies: request,
      createResponse: () => {
        seenOnResponseBuild = request.writes.length;
        return fakeResponse();
      },
      cookiesToSet: [{ name: "sb-access-token", value: "abc" }],
    });

    assert.equal(seenOnResponseBuild, 1);
  });

  it("forwards the library's cache headers to the response", () => {
    const response = fakeResponse();

    syncSessionCookies({
      requestCookies: new FakeWriteStore(),
      createResponse: () => response,
      cookiesToSet: [],
      headers: {
        "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
        Expires: "0",
        Pragma: "no-cache",
      },
    });

    assert.equal(response.cookies.writes.length, 0);
    assert.equal(
      response.headers.headers.get("Cache-Control"),
      "private, no-cache, no-store, must-revalidate, max-age=0",
    );
    assert.equal(response.headers.headers.get("Pragma"), "no-cache");
  });

  it("adds no headers when the library supplies none", () => {
    const response = fakeResponse();
    applyResponseHeaders(response.headers, undefined);
    assert.equal(response.headers.headers.size, 0);
  });
});

describe("M10.2B.1 middleware static asset exclusions", () => {
  it("excludes Next.js internals and the favicon", () => {
    assert.equal(isStaticAsset("/_next/static/chunks/main.js"), true);
    assert.equal(isStaticAsset("/_next/image"), true);
    assert.equal(isStaticAsset("/favicon.ico"), true);
    assert.equal(shouldHandleRequest("/_next/static/chunks/main.js"), false);
  });

  it("excludes common static file requests", () => {
    for (const pathname of [
      "/logo.png",
      "/hero.webp",
      "/styles/globals.css",
      "/fonts/inter.woff2",
      "/docs/brief.pdf",
      "/sitemap.xml",
      "/icons/icon.svg?v=2",
    ]) {
      assert.equal(isStaticAsset(pathname), true, pathname);
    }
  });

  it("still handles application routes", () => {
    for (const pathname of ["/", "/feed", "/marketplace/item-1", "/api/health", "/dashboard"]) {
      assert.equal(isStaticAsset(pathname), false, pathname);
      assert.equal(shouldHandleRequest(pathname), true, pathname);
    }
  });

  it("evaluates the exported matcher exactly as Next.js does", () => {
    assert.ok(MIDDLEWARE_MATCHER.startsWith("/"));

    for (const pathname of ["/", "/feed", "/api/health", "/marketplace/item-1"]) {
      assert.equal(matchesMiddlewareMatcher(pathname), true, pathname);
    }

    for (const pathname of [
      "/_next/static/chunks/main.js",
      "/_next/image",
      "/favicon.ico",
      "/logo.png",
      "/styles/globals.css",
    ]) {
      assert.equal(matchesMiddlewareMatcher(pathname), false, pathname);
      assert.equal(isStaticAsset(pathname), true, pathname);
    }
  });
});

describe("M10.2B.1 security boundaries", () => {
  it("keeps server-only Supabase code out of the app and component trees", () => {
    const violations = appSources().filter(
      ({ source }) =>
        /from\s+["'][^"']*lib\/supabase\/server["']/.test(source) ||
        /from\s+["']@supabase\/ssr["']/.test(source) ||
        /from\s+["']next\/headers["']/.test(source),
    );

    assert.deepEqual(violations.map((entry) => entry.relative), []);
  });

  it("marks the server client server-only and builds a fresh client per call", () => {
    const source = readSource("src/lib/supabase/server.ts");

    assert.match(source, /from\s+["']next\/headers["']/);
    assert.match(source, /await\s+cookies\(\)/);
    assert.match(source, /getAll/);
    assert.match(source, /setAll/);
    assert.match(source, /typeof window !== ["']undefined["']/);
    assert.doesNotMatch(source, /["']use client["']/);
  });

  it("does not keep a module-level authenticated client", () => {
    for (const file of ["src/lib/supabase/server.ts", "src/lib/supabase/middleware.ts"]) {
      const source = readSource(file);
      assert.doesNotMatch(source, /^(const|let|var)\s+\w*supabase\w*\s*=/im, file);
    }
  });

  it("refreshes sessions with getClaims instead of trusting getSession", () => {
    const source = readSource("src/lib/supabase/middleware.ts");

    assert.match(source, /createServerClient/);
    assert.match(source, /getClaims\(\)/);
    assert.doesNotMatch(source, /\.auth\.getSession\(/);
    assert.match(source, /request\.cookies/);
    // M10.2B.3 adds route protection to this module. A redirect may only be
    // built from the tested policy decision, never from a literal URL here.
    assert.match(source, /NextResponse\.redirect\(new URL\(decision\.location, request\.url\)\)/);
    assert.doesNotMatch(source, /https?:\/\/(?!bizconnect\.invalid)/);
  });

  it("uses the Next 15 middleware convention", () => {
    const source = readSource("src/middleware.ts");

    assert.match(source, /export async function middleware/);
    assert.match(source, /updateSession/);
    assert.match(source, /export const config/);
    assert.equal(fs.existsSync(path.join(REPO_ROOT, "src/proxy.ts")), false);
  });

  it("keeps the literal matcher identical to the tested routing policy", () => {
    // Next.js cannot statically analyse an imported identifier in `config`,
    // so the literal is duplicated in src/middleware.ts and pinned here.
    const source = readSource("src/middleware.ts");
    const matcher = source.match(/matcher:\s*\[\s*"([^"]+)"/);

    assert.ok(matcher, "matcher literal not found");
    // The file holds a TypeScript string literal, so unescape it before comparing.
    const literal = matcher[1].replace(/\\\\/g, "\\");
    assert.equal(literal, MIDDLEWARE_MATCHER);
  });

  it("never ships a service-role key or secret to client code", () => {
    for (const { relative, source } of appSources()) {
      assert.doesNotMatch(source, /service_role/i, relative);
      assert.doesNotMatch(source, /sb_secret_/, relative);
      assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/, relative);
    }
  });

  it("never reads a service-role or secret environment variable", () => {
    for (const file of walk(path.join(REPO_ROOT, "src"))) {
      const source = fs.readFileSync(file, "utf8");
      const relative = path.relative(REPO_ROOT, file);
      assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/, relative);
      assert.doesNotMatch(source, /sb_secret_[A-Za-z0-9]/, relative);

      // The only permitted mention of the claim is the config guard that rejects it.
      if (relative !== path.join("src", "lib", "supabase", "config.ts")) {
        assert.doesNotMatch(source, /service_role/i, relative);
      }
    }
  });

  it("keeps auth tokens out of localStorage and console output", () => {
    for (const file of walk(path.join(REPO_ROOT, "src", "lib", "supabase"))) {
      const source = fs.readFileSync(file, "utf8");
      const relative = path.relative(REPO_ROOT, file);
      assert.doesNotMatch(source, /localStorage/, relative);
      assert.doesNotMatch(source, /sessionStorage/, relative);
      assert.doesNotMatch(source, /console\.(log|warn|error|debug)/, relative);
    }
  });

  it("does not register a browser Supabase client for this milestone", () => {
    assert.equal(fs.existsSync(path.join(REPO_ROOT, "src/lib/supabase/client.ts")), false);

    for (const file of walk(path.join(REPO_ROOT, "src"))) {
      assert.doesNotMatch(fs.readFileSync(file, "utf8"), /createBrowserClient/);
    }
  });
});

describe("M10.2B.1 environment documentation", () => {
  const example = readSource(".env.example");

  it("documents the three supported variables with local defaults", () => {
    assert.match(example, /^AUTH_MODE=local$/m);
    assert.match(example, new RegExp(`^${SUPABASE_URL_ENV}=$`, "m"));
    assert.match(example, new RegExp(`^${SUPABASE_PUBLISHABLE_KEY_ENV}=$`, "m"));
  });

  it("contains no credentials or secret values", () => {
    // A prose mention of the prefix is documentation; a real key value is not.
    assert.doesNotMatch(example, /sb_secret_[A-Za-z0-9]{6,}/);
    assert.doesNotMatch(example, /service_role/i);
    assert.doesNotMatch(example, /eyJ[A-Za-z0-9_-]{10,}/);
    assert.doesNotMatch(example, new RegExp(`^${SUPABASE_URL_ENV}=https?://`, "m"));
  });

  it("is committed to the repository rather than ignored", () => {
    assert.equal(fs.existsSync(path.join(REPO_ROOT, ".env.example")), true);
    assert.equal(fs.existsSync(path.join(REPO_ROOT, ".env.local")), false);
  });
});
