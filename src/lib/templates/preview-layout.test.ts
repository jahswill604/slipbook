import { describe, expect, it } from "vitest";
import {
  FALLBACK_TEMPLATE,
  type LogoElement,
  type TemplateDefinition,
} from "./definition";
import { BINDING_PLACEHOLDERS, buildPreviewLayout } from "./preview-layout";

function fresh(): TemplateDefinition {
  return structuredClone(FALLBACK_TEMPLATE);
}

const linesWithPrefix = (prefix: string, definition: TemplateDefinition) =>
  buildPreviewLayout(definition).lines.filter((line) => line.key.startsWith(prefix));

describe("buildPreviewLayout", () => {
  it("uses the page size of the definition", () => {
    const layout = buildPreviewLayout(fresh());
    expect(layout.widthMm).toBe(210);
    expect(layout.heightMm).toBe(297);
  });

  it("marks binding text as a placeholder and copied text as real", () => {
    const layout = buildPreviewLayout(fresh());
    const name = layout.texts.find((t) => t.key === "business_name");
    const title = layout.texts.find((t) => t.key === "document_title");
    expect(name?.text).toBe(BINDING_PLACEHOLDERS.vendor_name);
    expect(name?.placeholder).toBe(true);
    expect(title?.text).toBe("INVOICE");
    expect(title?.placeholder).toBe(false);
  });

  it("fills a binding from the values it is given", () => {
    const layout = buildPreviewLayout(fresh(), { vendor_name: "Tecfone Gadgets" });
    const name = layout.texts.find((t) => t.key === "business_name");
    expect(name?.text).toBe("Tecfone Gadgets");
    expect(name?.placeholder).toBe(false);
  });

  it("draws one divider between each pair of columns and a rule under the header", () => {
    const definition = fresh();
    expect(linesWithPrefix("col-line:", definition)).toHaveLength(
      definition.itemTable.columns.length - 1,
    );
    expect(linesWithPrefix("table-header-bottom", definition)).toHaveLength(1);
  });

  it("draws a rule between rows only when ruled lines are on", () => {
    const definition = fresh();
    expect(linesWithPrefix("table-row:", definition)).toHaveLength(definition.itemTable.rowCount - 1);
    definition.itemTable.showRuledLines = false;
    expect(linesWithPrefix("table-row:", definition)).toHaveLength(0);
  });

  it("splits a money column into major and minor parts", () => {
    const definition = fresh();
    const amount = definition.itemTable.columns.find((c) => c.key === "amount");
    if (!amount) throw new Error("fixture column missing");
    amount.splitMinorUnit = true;
    amount.minorLabel = "K";
    const layout = buildPreviewLayout(definition);
    expect(layout.lines.filter((l) => l.key === "minor-line:amount")).toHaveLength(1);
    expect(layout.texts.find((t) => t.key === "minor:amount")?.text).toBe("K");
  });

  it("keeps every column divider inside the table box", () => {
    const layout = buildPreviewLayout(fresh());
    const table = layout.rects.find((r) => r.key === "item_table");
    if (!table) throw new Error("table missing");
    for (const line of layout.lines.filter((l) => l.key.startsWith("col-line:"))) {
      expect(line.x1).toBeGreaterThan(table.x);
      expect(line.x1).toBeLessThan(table.x + table.w);
    }
  });

  it("outlines an element that needs the vendor's check", () => {
    const definition = fresh();
    definition.header[0].provenance = {
      source: "inferred",
      confidence: 0.4,
      needsConfirmation: true,
    };
    const flags = buildPreviewLayout(definition).rects.filter((r) => r.kind === "flag");
    expect(flags.map((f) => f.key)).toEqual(["flag:business_name"]);
  });

  it("draws a logo as an empty marked area, never as an image", () => {
    const definition = fresh();
    const logo: LogoElement = {
      key: "logo",
      kind: "logo",
      box: { x: 0.05, y: 0.02, w: 0.1, h: 0.08 },
      provenance: {
        source: "seen",
        confidence: 0.9,
        needsConfirmation: false,
        sourceRegion: { x: 0, y: 0, w: 0.2, h: 0.1 },
      },
    };
    definition.header.push(logo);
    const layout = buildPreviewLayout(definition);
    expect(layout.rects.filter((r) => r.kind === "logo")).toHaveLength(1);
    expect(layout.texts.find((t) => t.key === "logo:label")?.placeholder).toBe(true);
  });

  it("falls back to safe colours when a colour is not a plain hex value", () => {
    const definition = fresh();
    definition.palette.primary = "red; background:url(x)";
    expect(buildPreviewLayout(definition).colors.primary).toBe("#0b1f4b");
  });

  it("shrinks long text to fit its box instead of overflowing", () => {
    const definition = fresh();
    const first = definition.header[0];
    if (first.kind !== "text") throw new Error("fixture changed");
    first.text = "A very long business name that cannot possibly fit in a narrow box ".repeat(3);
    first.binding = undefined;
    const layout = buildPreviewLayout(definition);
    const size = layout.texts.find((t) => t.key === first.key)?.fontSizeMm ?? 0;
    expect(size).toBeLessThan(first.style.fontSize! * 0.3528);
    expect(size).toBeGreaterThanOrEqual(1.4);
  });
});
