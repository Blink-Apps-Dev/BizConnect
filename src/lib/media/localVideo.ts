export const LOCAL_VIDEO_ACCEPT = "video/mp4,video/webm,.mp4,.webm";

export interface LocalVideoFile {
  name: string;
  type: string;
  size: number;
}

export type LocalVideoKind = "mp4" | "webm";

export type LocalVideoValidation =
  | { ok: true; kind: LocalVideoKind }
  | {
      ok: false;
      reason: "missing" | "empty" | "unsupported";
      message: string;
    };

/**
 * Validates the small amount of file metadata the browser exposes. A declared
 * MIME type takes precedence; the extension is only a fallback for browsers
 * that leave File.type empty.
 */
export function validateLocalVideoFile(
  file: LocalVideoFile | null | undefined
): LocalVideoValidation {
  if (!file) {
    return {
      ok: false,
      reason: "missing",
      message: "Choose one local MP4 or WebM video to preview.",
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      reason: "empty",
      message: "This file is empty. Choose an MP4 or WebM video that contains data.",
    };
  }

  const mime = file.type.trim().toLowerCase();
  if (mime === "video/mp4") return { ok: true, kind: "mp4" };
  if (mime === "video/webm") return { ok: true, kind: "webm" };

  if (!mime && /\.mp4$/i.test(file.name)) return { ok: true, kind: "mp4" };
  if (!mime && /\.webm$/i.test(file.name)) return { ok: true, kind: "webm" };

  return {
    ok: false,
    reason: "unsupported",
    message: "Choose an MP4 or WebM video. Other file types cannot be previewed.",
  };
}

const MEDIA_ERR_ABORTED = 1;
const MEDIA_ERR_NETWORK = 2;
const MEDIA_ERR_SRC_NOT_SUPPORTED = 3;
const MEDIA_ERR_DECODE = 4;

/** Maps native HTMLMediaError codes to a useful, local-only recovery message. */
export function localVideoPlaybackErrorMessage(
  code: number | null | undefined
): string {
  switch (code) {
    case MEDIA_ERR_ABORTED:
      return "Loading the local video was stopped. Try playing it again or choose another file.";
    case MEDIA_ERR_NETWORK:
      return "Reading the local video was interrupted. Try playing it again or choose another file.";
    case MEDIA_ERR_SRC_NOT_SUPPORTED:
      return "This browser cannot play the video's format or codecs. Try a different MP4 or WebM file.";
    case MEDIA_ERR_DECODE:
      return "The video could not be decoded. It may be damaged or incomplete; choose another MP4 or WebM file.";
    default:
      return "The local video could not be played. Try another MP4 or WebM file.";
  }
}
