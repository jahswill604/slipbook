import { describe, expect, it } from "vitest";
import { FALLBACK_TEMPLATE } from "./definition";
import { repairModelOutput, validateModelOutput } from "./definition-repair";
import { validateTemplateDefinition } from "./definition-validate";

type Json = Record<string, unknown>;

function base(): Json {
  return structuredClone(FALLBACK_TEMPLATE) as unknown as Json;
}

function seen(x: number, y: number, w: number, h: number): Json {
  return { source: "seen", confidence: 0.95, sourceRegion: { x, y, w, h } };
}

const BOX = { x: 0.05, y: 0.02, w: 0.5, h: 0.03 };

function emptyText(key: string): Json {
  return { key, kind: "text", role: "other", box: BOX, provenance: seen(0.05, 0.02, 0.5, 0.03) };
}

function fixedText(key: string): Json {
  return {
    key,
    kind: "text",
    role: "fixed_text",
    text: "Thank you",
    box: BOX,
    provenance: seen(0.05, 0.02, 0.5, 0.03),
  };
}

function withWidths(widths: number[]): Json {
  const d = base();
  const kinds = ["quantity", "description", "amount"];
  d.itemTable = {
    ...(d.itemTable as Json),
    columns: widths.map((widthRatio, i) => ({
      key: `col${i}`,
      label: `Col ${i}`,
      columnKind: kinds[i % kinds.length],
      widthRatio,
      provenance: seen(0.05, 0.25, 0.1, 0.04),
    })),
  };
  return d;
}

function widthsOf(value: { itemTable: { columns: { widthRatio: number }[] } }): number[] {
  return value.itemTable.columns.map((c) => c.widthRatio);
}

describe("dropping text elements with nothing to draw", () => {
  it("drops a header text element with neither text nor binding", () => {
    const d = base();
    const header = d.header as Json[];
    const before = header.length;
    header[0] = emptyText("stray_empty");

    // The strict validator still refuses it.
    expect(validateTemplateDefinition(d).ok).toBe(false);

    const result = validateModelOutput(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.header).toHaveLength(before - 1);
    expect(result.value.header.map((e) => e.key)).not.toContain("stray_empty");
  });

  it("drops one that has null for both", () => {
    const d = base();
    const header = d.header as Json[];
    header[0] = { ...emptyText("stray_null"), text: null, binding: null };
    const result = validateModelOutput(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.header.map((e) => e.key)).not.toContain("stray_null");
  });

  it("drops a footer text element with neither text nor binding and keeps the rest", () => {
    const d = base();
    d.footer = [emptyText("stray_footer"), fixedText("thanks")];
    const result = validateModelOutput(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.footer.map((e) => e.key)).toEqual(["thanks"]);
  });

  it("keeps text and bound elements unchanged", () => {
    const d = base();
    const before = (d.header as Json[]).length;
    const result = validateModelOutput(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.header).toHaveLength(before);
  });

  it("still fails an element that has text but is otherwise broken", () => {
    const d = base();
    const header = d.header as Json[];
    header[0] = { ...fixedText("broken"), box: { x: 2, y: 0, w: 0.5, h: 0.03 } };
    const result = validateModelOutput(d);
    expect(result.ok).toBe(false);
  });
});

describe("scaling column widths", () => {
  it("scales widths that miss 1 by a moderate amount, keeping the proportions", () => {
    const result = validateModelOutput(withWidths([0.5, 0.5, 0.5]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const widths = widthsOf(result.value);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    for (const w of widths) expect(w).toBeCloseTo(1 / 3, 6);
  });

  it("keeps unequal proportions", () => {
    const result = validateModelOutput(withWidths([0.2, 0.4, 0.6]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [a, b, c] = widthsOf(result.value);
    expect(b! / a!).toBeCloseTo(2, 6);
    expect(c! / a!).toBeCloseTo(3, 6);
  });

  it("marks the table for the vendor to confirm when it scales", () => {
    const result = validateTemplateDefinition(repairModelOutput(withWidths([0.5, 0.5, 0.5])));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.flaggedKeys).toContain("itemTable");
    expect(result.definition.itemTable.provenance.needsConfirmation).toBe(true);
  });

  it("leaves widths that already add up to 1 alone, and does not flag the table", () => {
    const result = validateTemplateDefinition(repairModelOutput(withWidths([0.5, 0.3, 0.2])));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.definition.itemTable.columns.map((c) => c.widthRatio)).toEqual([0.5, 0.3, 0.2]);
    expect(result.flaggedKeys).not.toContain("itemTable");
  });

  it("does not hide a table that was badly misread (sum far above 1)", () => {
    const result = validateModelOutput(withWidths([1, 1, 1]));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some((i) => i.startsWith("itemTable.columns"))).toBe(true);
  });

  it("does not hide a table that was badly misread (sum far below 1)", () => {
    const result = validateModelOutput(withWidths([0.05, 0.05, 0.05]));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some((i) => i.startsWith("itemTable.columns"))).toBe(true);
  });

  it("does not touch columns that have a non-numeric width", () => {
    const d = withWidths([0.5, 0.5, 0.5]);
    const columns = (d.itemTable as Json).columns as Json[];
    columns[0]!.widthRatio = "0.5";
    const result = validateModelOutput(d);
    expect(result.ok).toBe(false);
  });
});

describe("safety of the repair itself", () => {
  it("does not change its input", () => {
    const d = withWidths([0.5, 0.5, 0.5]);
    (d.header as Json[])[0] = emptyText("stray_empty");
    const before = JSON.stringify(d);
    repairModelOutput(d);
    expect(JSON.stringify(d)).toBe(before);
  });

  it("returns anything that is not an object unchanged", () => {
    expect(repairModelOutput(null)).toBeNull();
    expect(repairModelOutput("text")).toBe("text");
    expect(repairModelOutput([1, 2])).toEqual([1, 2]);
    expect(validateModelOutput(null).ok).toBe(false);
  });

  it("does not crash when header, footer or the table are missing or the wrong type", () => {
    const d = base();
    d.header = "nope";
    d.footer = null;
    d.itemTable = 5;
    expect(validateModelOutput(d).ok).toBe(false);
  });

  it("does not let a __proto__ key pollute objects", () => {
    const d = withWidths([0.5, 0.5, 0.5]);
    const column = ((d.itemTable as Json).columns as Json[])[0]!;
    Object.defineProperty(column, "__proto__", {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
      writable: true,
    });
    validateModelOutput(d);
    expect(({} as Json).polluted).toBeUndefined();
  });
});
