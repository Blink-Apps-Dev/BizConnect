/**
 * M10.2B.1 — where the session-refresh middleware runs.
 *
 * The matcher is defined once and consumed twice: by `src/middleware.ts` for
 * Next.js and by the tests, so the tested rule and the shipped rule cannot
 * drift apart.
 */

/** File extensions that never need a session refresh. */
export const STATIC_EXTENSIONS: readonly string[] = [
  "svg",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "ico",
  "css",
  "js",
  "mjs",
  "map",
  "txt",
  "xml",
  "json",
  "webmanifest",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "mp4",
  "webm",
  "mp3",
  "pdf",
];

/** Path prefixes owned by Next.js internals or by static hosting. */
export const EXCLUDED_PREFIXES: readonly string[] = [
  "/_next/static",
  "/_next/image",
];

/** Exact paths that are static assets, not application routes. */
export const EXCLUDED_PATHS: readonly string[] = ["/favicon.ico"];

/**
 * Next.js middleware matcher. Everything is matched except Next internals,
 * the favicon and static asset requests, so the demo page and its hot reload
 * keep working while API/route traffic still gets a session refresh.
 */
export const MIDDLEWARE_MATCHER =
  "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|mjs|map|txt|xml|json|webmanifest|woff|woff2|ttf|otf|eot|mp4|webm|mp3|pdf)$).*)";

function hasStaticExtension(pathname: string): boolean {
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  const dot = lastSegment.lastIndexOf(".");
  if (dot <= 0 || dot === lastSegment.length - 1) return false;
  const extension = lastSegment.slice(dot + 1).toLowerCase();
  return STATIC_EXTENSIONS.includes(extension);
}

/** True when the path is a static asset or a Next.js internal asset. */
export function isStaticAsset(pathname: string): boolean {
  const path = pathname.split("?")[0].split("#")[0];
  if (EXCLUDED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
    return true;
  }
  if (EXCLUDED_PATHS.includes(path)) return true;
  return hasStaticExtension(path);
}

/** True when the session-refresh middleware should handle this path. */
export function shouldHandleRequest(pathname: string): boolean {
  return !isStaticAsset(pathname.trim());
}

/** Evaluates the exported matcher the way Next.js does (anchored, full path). */
export function matchesMiddlewareMatcher(pathname: string): boolean {
  return new RegExp(`^${MIDDLEWARE_MATCHER}$`).test(pathname);
}
