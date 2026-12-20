"use client";

import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { LOGO_BUCKET, checkLogoFile } from "@/lib/templates/logo-rules";
import { formatBytes } from "@/lib/templates/sample-rules";
import {
  beginLogoUploadAction,
  completeLogoUploadAction,
  removeLogoAction,
} from "./logo-actions";

type Props = {
  /** Only the business owner can change the logo. */
  canEdit: boolean;
  /** A short-lived signed URL for the current logo, or null when there is none. */
  logoUrl: string | null;
};

type Phase = "idle" | "preparing" | "uploading" | "checking" | "removing";

const PHASE_TEXT: Record<Exclude<Phase, "idle">, string> = {
  preparing: "Preparing your upload…",
  uploading: "Uploading your logo…",
  checking: "Checking the file…",
  removing: "Removing your logo…",
};

const GENERIC_ERROR = "Something went wrong. Check your connection and try again.";

export function LogoUploader({ canEdit, logoUrl }: Props) {
  const router = useRouter();
  const { getToken } = useAuth();
  const fileInput = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const busy = phase !== "idle";

  // Release the preview's memory when it is replaced or the screen closes.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    // Clearing the input lets the same file be chosen again after an error.
    event.target.value = "";
    setNotice(null);
    if (!picked) return;

    const check = checkLogoFile(picked);
    if (!check.ok) {
      setFile(null);
      setPreviewUrl(null);
      setError(check.message);
      return;
    }
    setError(null);
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  }

  function clearChoice() {
    setFile(null);
    setPreviewUrl(null);
    setError(null);
  }

  async function upload() {
    if (!file || busy) return;
    const check = checkLogoFile(file);
    if (!check.ok) {
      setError(check.message);
      return;
    }

    setError(null);
    setNotice(null);
    setPhase("preparing");
    try {
      const begun = await beginLogoUploadAction({ mimeType: check.mime, sizeBytes: file.size });
      if (!begun.ok) {
        setError(begun.message);
        return;
      }

      setPhase("uploading");
      const supabase = createSupabaseBrowserClient(() => getToken());
      const { error: uploadError } = await supabase.storage
        .from(LOGO_BUCKET)
        .uploadToSignedUrl(begun.path, begun.token, file, { contentType: check.mime });
      if (uploadError) {
        setError("The upload did not finish. Check your connection and try again.");
        return;
      }

      setPhase("checking");
      const done = await completeLogoUploadAction(begun.path);
      if (!done.ok) {
        setError(done.message);
        return;
      }

      clearChoice();
      setNotice("Your logo was saved.");
      router.refresh();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPhase("idle");
    }
  }

  async function remove() {
    setPhase("removing");
    setError(null);
    setNotice(null);
    try {
      const result = await removeLogoAction();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setNotice("Your logo was removed.");
      router.refresh();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPhase("idle");
      setConfirmRemove(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {notice ? (
        <p
          role="status"
          className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success-text"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error-text"
        >
          {error}
        </p>
      ) : null}

      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL; next/image cannot optimise it
        <img
          src={logoUrl}
          alt="Your current business logo"
          className="max-h-32 w-full rounded-lg border border-border bg-white object-contain p-2"
        />
      ) : (
        <p className="rounded-lg border border-border bg-background px-3 py-6 text-center text-sm text-muted">
          No logo yet. Your invoices will show your business name until you add one.
        </p>
      )}

      {canEdit ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
              className="w-full sm:w-auto"
            >
              {logoUrl ? "Choose a new logo" : "Choose your logo"}
            </Button>
            {logoUrl && !confirmRemove ? (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirmRemove(true)}
                className="w-full sm:w-auto"
              >
                Remove logo
              </Button>
            ) : null}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose a logo image"
            onChange={choose}
          />
          <p className="text-sm text-muted">
            JPEG, PNG or WebP, up to 2 MB. A square or wide logo on a plain or transparent
            background works best.
          </p>

          {confirmRemove ? (
            <div
              role="group"
              aria-label="Confirm removing the logo"
              className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3"
            >
              <p className="text-sm text-foreground">
                Remove your logo? The stored image is deleted and this cannot be undone.
              </p>
              <div className="flex gap-2">
                <Button size="sm" loading={phase === "removing"} onClick={remove}>
                  Yes, remove
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={phase === "removing"}
                  onClick={() => setConfirmRemove(false)}
                >
                  Keep it
                </Button>
              </div>
            </div>
          ) : null}

          {file && previewUrl ? (
            <div className="flex flex-col gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local blob preview; next/image cannot optimise it */}
              <img
                src={previewUrl}
                alt="Preview of the logo you chose"
                className="max-h-32 w-full rounded-lg border border-border bg-white object-contain p-2"
              />
              <p className="text-sm text-muted">{formatBytes(file.size)} ready to upload</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button loading={busy && phase !== "removing"} onClick={upload} className="w-full sm:w-auto">
                  {error ? "Try again" : "Save logo"}
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={clearChoice}
                  className="w-full sm:w-auto"
                >
                  Choose a different file
                </Button>
              </div>
            </div>
          ) : null}

          {phase !== "idle" ? (
            <p role="status" className="text-sm text-muted">
              {PHASE_TEXT[phase]}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted">Only the business owner can change the logo.</p>
      )}
    </div>
  );
}
