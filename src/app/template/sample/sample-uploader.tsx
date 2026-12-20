"use client";

import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DOCUMENT_LABEL } from "@/config/brand";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  MAX_SAMPLES_PER_VENDOR,
  SAMPLE_BUCKET,
  checkSampleFile,
  formatBytes,
} from "@/lib/templates/sample-rules";
import {
  beginSampleUploadAction,
  cancelSampleUploadAction,
  completeSampleUploadAction,
  removeSampleAction,
} from "./actions";

export type SampleView = { id: string; uploadedOn: string; size: string };

type Props = {
  /** Only the business owner can add or remove samples. */
  canUpload: boolean;
  samples: SampleView[];
  slotsLeft: number;
};

type Phase = "idle" | "preparing" | "uploading" | "checking";

const PHASE_TEXT: Record<Exclude<Phase, "idle">, string> = {
  preparing: "Preparing your upload…",
  uploading: `Uploading your ${DOCUMENT_LABEL.singular}…`,
  checking: "Checking the file…",
};

const GENERIC_ERROR = "Something went wrong. Check your connection and try again.";

export function SampleUploader({ canUpload, samples, slotsLeft }: Props) {
  const router = useRouter();
  const { getToken } = useAuth();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const busy = phase !== "idle";
  const full = slotsLeft <= 0;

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

    const check = checkSampleFile(picked);
    if (!check.ok) {
      setFile(null);
      setPreviewUrl(null);
      setError(check.message);
      return;
    }
    setError(null);
    setFile(picked);
    // Most browsers cannot show HEIC, so it gets the file details instead of a picture.
    setPreviewUrl(check.mime === "image/heic" ? null : URL.createObjectURL(picked));
  }

  function clearChoice() {
    setFile(null);
    setPreviewUrl(null);
    setError(null);
  }

  async function upload() {
    if (!file || busy) return;
    const check = checkSampleFile(file);
    if (!check.ok) {
      setError(check.message);
      return;
    }

    setError(null);
    setNotice(null);
    setPhase("preparing");
    let sampleId: string | null = null;
    try {
      const begun = await beginSampleUploadAction({
        mimeType: check.mime,
        sizeBytes: file.size,
      });
      if (!begun.ok) {
        setError(begun.message);
        return;
      }
      sampleId = begun.sampleId;

      setPhase("uploading");
      const supabase = createSupabaseBrowserClient(() => getToken());
      const { error: uploadError } = await supabase.storage
        .from(SAMPLE_BUCKET)
        .uploadToSignedUrl(begun.path, begun.token, file, { contentType: check.mime });
      if (uploadError) {
        // Close the pending upload so it does not count towards the limit.
        await cancelSampleUploadAction(begun.sampleId).catch(() => undefined);
        setError("The upload did not finish. Check your connection and try again.");
        return;
      }

      setPhase("checking");
      const done = await completeSampleUploadAction(begun.sampleId);
      if (!done.ok) {
        setError(done.message);
        return;
      }

      clearChoice();
      setNotice(`Your ${DOCUMENT_LABEL.singular} sample was uploaded.`);
      router.refresh();
    } catch {
      if (sampleId) await cancelSampleUploadAction(sampleId).catch(() => undefined);
      setError(GENERIC_ERROR);
    } finally {
      setPhase("idle");
    }
  }

  async function remove(id: string) {
    setRemovingId(id);
    setError(null);
    setNotice(null);
    try {
      const result = await removeSampleAction(id);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setNotice("The sample was removed.");
      router.refresh();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setRemovingId(null);
      setConfirmRemoveId(null);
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

      {canUpload ? (
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground">Add a sample</h2>
          <p className="mt-1 text-sm text-muted">
            JPEG, PNG, WebP or HEIC, up to 10 MB. Lay the {DOCUMENT_LABEL.singular} flat in good
            light so every line is readable.
          </p>

          {full ? (
            <p className="mt-4 text-sm text-foreground">
              You have {MAX_SAMPLES_PER_VENDOR} samples, which is the most you can keep. Remove
              one to add another.
            </p>
          ) : (
            <>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => cameraInput.current?.click()}
                  className="w-full sm:w-auto"
                >
                  Take a photo
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => galleryInput.current?.click()}
                  className="w-full sm:w-auto"
                >
                  Choose from gallery or files
                </Button>
              </div>
              <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                tabIndex={-1}
                aria-label={`Take a photo of an ${DOCUMENT_LABEL.singular}`}
                onChange={choose}
              />
              <input
                ref={galleryInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,.heic"
                className="sr-only"
                tabIndex={-1}
                aria-label={`Choose an ${DOCUMENT_LABEL.singular} photo from your gallery or files`}
                onChange={choose}
              />

              {file ? (
                <div className="mt-4 flex flex-col gap-3">
                  {previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local blob preview; next/image cannot optimise it
                    <img
                      src={previewUrl}
                      alt={`Preview of the ${DOCUMENT_LABEL.singular} you chose`}
                      className="max-h-80 w-full rounded-lg border border-border bg-background object-contain"
                    />
                  ) : (
                    <p className="rounded-lg border border-border bg-background px-3 py-6 text-center text-sm text-muted">
                      Preview is not available for this file type, but it can still be uploaded.
                    </p>
                  )}
                  <p className="text-sm text-muted">
                    {formatBytes(file.size)} ready to upload
                  </p>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button
                      loading={busy}
                      onClick={upload}
                      className="w-full sm:w-auto"
                    >
                      {error ? "Try again" : "Upload sample"}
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
                <p role="status" className="mt-3 text-sm text-muted">
                  {PHASE_TEXT[phase]}
                </p>
              ) : null}
            </>
          )}
        </Card>
      ) : (
        <p className="text-sm text-muted">
          Only the business owner can add or remove {DOCUMENT_LABEL.singular} samples.
        </p>
      )}

      <Card className="p-6">
        <h2 className="text-lg font-semibold text-foreground">Your samples</h2>
        {samples.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No samples yet. Add one above to get started.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-border">
            {samples.map((sample) => (
              <li key={sample.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Uploaded {sample.uploadedOn}
                    </p>
                    <p className="text-sm text-muted">{sample.size}</p>
                  </div>
                  {canUpload && confirmRemoveId !== sample.id ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy || removingId !== null}
                      onClick={() => setConfirmRemoveId(sample.id)}
                    >
                      Remove
                    </Button>
                  ) : null}
                </div>
                {canUpload && confirmRemoveId === sample.id ? (
                  <div
                    role="group"
                    aria-label="Confirm removing this sample"
                    className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3"
                  >
                    <p className="text-sm text-foreground">
                      Remove this sample? The stored image is deleted and this cannot be undone.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        loading={removingId === sample.id}
                        onClick={() => remove(sample.id)}
                      >
                        Yes, remove
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={removingId !== null}
                        onClick={() => setConfirmRemoveId(null)}
                      >
                        Keep it
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
