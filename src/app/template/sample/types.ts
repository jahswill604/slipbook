export type BeginUploadResult =
  | { ok: true; sampleId: string; path: string; token: string }
  | { ok: false; message: string };

export type SampleActionResult = { ok: true } | { ok: false; message: string };
