import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ limit: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ order: () => ({ limit: h.limit }) }) }),
    }),
  }),
}));

import { getAnalysisState } from "./analysis-runs";
import { FALLBACK_TEMPLATE } from "./definition";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const RECENT = "2026-12-20T11:58:00Z";
const OLD = "2026-12-20T11:00:00Z";

function run(overrides: Record<string, unknown> = {}) {
  return {
    status: "succeeded",
    failure_code: null,
    result: structuredClone(FALLBACK_TEMPLATE),
    created_at: RECENT,
    finished_at: "2026-12-20T11:58:30Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.limit.mockResolvedValue({ data: [], error: null });
});

describe("getAnalysisState", () => {
  it("reports nothing when the sample has never been analysed", async () => {
    expect(await getAnalysisState("s", NOW)).toEqual({
      running: false,
      success: null,
      lastFailure: null,
    });
  });

  it("returns the latest validated definition", async () => {
    h.limit.mockResolvedValue({ data: [run()], error: null });
    const state = await getAnalysisState("s", NOW);
    expect(state.success?.definition).toEqual(FALLBACK_TEMPLATE);
    expect(state.success?.finishedAt).toBe("2026-12-20T11:58:30Z");
    expect(state.lastFailure).toBeNull();
    expect(state.running).toBe(false);
  });

  it("never returns a stored result that fails the validator", async () => {
    h.limit.mockResolvedValue({
      data: [run({ result: { ...FALLBACK_TEMPLATE, documentType: "receipt" } })],
      error: null,
    });
    const state = await getAnalysisState("s", NOW);
    expect(state.success).toBeNull();
  });

  it("skips a damaged result and uses an older valid one", async () => {
    h.limit.mockResolvedValue({
      data: [run({ result: { broken: true } }), run({ created_at: OLD })],
      error: null,
    });
    const state = await getAnalysisState("s", NOW);
    expect(state.success?.definition).toEqual(FALLBACK_TEMPLATE);
  });

  it("reports the failure code when the newest run failed, and keeps an older success", async () => {
    h.limit.mockResolvedValue({
      data: [
        run({ status: "failed", failure_code: "timeout", result: null }),
        run({ created_at: OLD }),
      ],
      error: null,
    });
    const state = await getAnalysisState("s", NOW);
    expect(state.lastFailure).toBe("timeout");
    expect(state.success).not.toBeNull();
  });

  it("treats an unknown stored failure code as a provider error", async () => {
    h.limit.mockResolvedValue({
      data: [run({ status: "failed", failure_code: "mystery", result: null })],
      error: null,
    });
    expect((await getAnalysisState("s", NOW)).lastFailure).toBe("provider_error");
  });

  it("reports a recent run still in progress as running", async () => {
    h.limit.mockResolvedValue({
      data: [run({ status: "running", result: null, finished_at: null })],
      error: null,
    });
    expect((await getAnalysisState("s", NOW)).running).toBe(true);
  });

  it("does not wait on a run that has been running for more than five minutes", async () => {
    h.limit.mockResolvedValue({
      data: [run({ status: "running", result: null, finished_at: null, created_at: OLD })],
      error: null,
    });
    expect((await getAnalysisState("s", NOW)).running).toBe(false);
  });

  it("throws when the query fails, so an error never looks like not analysed yet", async () => {
    h.limit.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(getAnalysisState("s", NOW)).rejects.toThrow(/Could not load/);
  });
});
