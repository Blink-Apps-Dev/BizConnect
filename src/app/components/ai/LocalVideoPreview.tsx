"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import {
  LOCAL_VIDEO_ACCEPT,
  localVideoPlaybackErrorMessage,
  validateLocalVideoFile,
} from "@/lib/media/localVideo";

interface LocalPreview {
  file: File;
  url: string;
}

function fileSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LocalVideoPreview() {
  const inputId = useId();
  const titleId = `${inputId}-title`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<LocalPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreview(null);
      return;
    }

    let objectUrl: string;
    try {
      objectUrl = URL.createObjectURL(selectedFile);
    } catch {
      setError(
        "This browser could not create a local video preview. Choose another MP4 or WebM file."
      );
      setSelectedFile(null);
      setPreview(null);
      return;
    }

    setPreview({ file: selectedFile, url: objectUrl });
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  // Never render a replaced file with the previous file's URL while effects turn over.
  const activePreview = preview?.file === selectedFile ? preview : null;

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    // Allow choosing the same file again after a playback error.
    input.value = "";
    if (!file) return;

    const validation = validateLocalVideoFile(file);
    setError(validation.ok ? null : validation.message);
    setSelectedFile(validation.ok ? file : null);
  }

  function replaceVideo() {
    inputRef.current?.click();
  }

  function removeVideo() {
    setSelectedFile(null);
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.focus();
    }
  }

  return (
    <section
      aria-labelledby={titleId}
      className="shrink-0 border-b border-border bg-surface px-3 py-3 sm:px-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titleId} className="text-xs font-bold text-foreground-primary">
          Local video preview
        </h3>
        <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-[10px] font-semibold text-foreground-muted">
          Browser only
        </span>
      </div>

      <div className="mt-2">
        <label htmlFor={inputId} className="text-xs font-semibold text-foreground-secondary">
          Choose one local video
        </label>
        <p id={hintId} className="mt-0.5 text-[11px] leading-relaxed text-foreground-muted">
          Local video preview — not uploaded or published.
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={LOCAL_VIDEO_ACCEPT}
          multiple={false}
          onChange={selectFile}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          aria-invalid={error ? true : undefined}
          className={`mt-2 block w-full min-w-0 max-w-full cursor-pointer rounded-xl border bg-surface-sunken px-3 py-2 text-xs text-foreground-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent/30 ${
            error ? "border-danger" : "border-border"
          }`}
        />
      </div>

      {selectedFile && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0" aria-live="polite">
            <p className="truncate text-xs font-semibold text-foreground-primary" title={selectedFile.name}>
              {selectedFile.name}
            </p>
            <p className="mt-0.5 text-[10px] text-foreground-muted">
              {fileSizeLabel(selectedFile.size)} · stays in this tab
            </p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={replaceVideo}
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            >
              Replace video
            </button>
            <button
              type="button"
              onClick={removeVideo}
              className="rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1.5 text-[11px] font-semibold text-danger-text transition-colors hover:border-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/45"
            >
              Remove video
            </button>
          </div>
        </div>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-[11px] leading-relaxed text-danger-text"
        >
          {error}
        </p>
      )}

      <div className="mt-3">
        {activePreview ? (
          <video
            key={activePreview.url}
            src={activePreview.url}
            controls
            playsInline
            preload="metadata"
            aria-label={`Local video preview: ${activePreview.file.name}`}
            onError={event =>
              setError(localVideoPlaybackErrorMessage(event.currentTarget.error?.code))
            }
            onPlaying={() => setError(null)}
            className="block aspect-video max-h-64 w-full rounded-xl border border-border bg-black object-contain"
          />
        ) : selectedFile ? (
          <p role="status" className="text-[11px] text-foreground-muted">
            Preparing local preview…
          </p>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-canvas/20 px-3 py-3">
            <p className="text-xs font-semibold text-foreground-secondary">No video selected.</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-foreground-muted">
              Choose one MP4 or WebM file above. It will play only in this browser tab.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
