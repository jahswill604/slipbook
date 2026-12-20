import { describe, expect, it } from "vitest";
import { FALLBACK_TEMPLATE, type TemplateDefinition } from "./definition";
import { countNeedingConfirmation, describeDefinition } from "./review";

function clone(): TemplateDefinition {
  return structuredClone(FALLBACK_TEMPLATE);
}

function rowsOf(definition: TemplateDefinition, sectionId: string) {
  return describeDefinition(definition).find((section) => section.id === sectionId)?.rows ?? [];
}

describe("describeDefinition", () => {
  it("lists every section in reading order", () => {
    const ids = describeDefinition(clone()).map((section) => section.id);
    expect(ids).toEqual(["overview", "header", "customer", "items", "totals", "footer"]);
  });

  it("shows one row for each element and column", () => {
    const definition = clone();
    expect(rowsOf(definition, "header")).toHaveLength(definition.header.length);
    expect(rowsOf(definition, "customer")).toHaveLength(definition.customerFields.length);
    expect(rowsOf(definition, "items")).toHaveLength(1 + definition.itemTable.columns.length);
    expect(rowsOf(definition, "totals")).toHaveLength(definition.totals.length);
    expect(rowsOf(definition, "footer")).toHaveLength(definition.footer.length);
  });

  it("shows printed text exactly and describes a binding in words", () => {
    const header = rowsOf(clone(), "header");
    expect(header.find((row) => row.key === "document_title")?.detail).toBe("INVOICE");
    expect(header.find((row) => row.key === "business_name")?.detail).toBe(
      "Filled in from your business name",
    );
    expect(header.find((row) => row.key === "invoice_number")?.detail).toBe(
      "Filled in from your invoice number",
    );
  });

  it("labels a standard-layout element as such", () => {
    const row = rowsOf(clone(), "header")[0];
    expect(row?.source).toBe("fallback");
    expect(row?.needsConfirmation).toBe(false);
  });

  it("always tells the vendor to check the currency, which may be a default", () => {
    const currency = rowsOf(clone(), "overview").find((row) => row.key === "currency");
    expect(currency?.detail).toMatch(/NGN/);
    expect(currency?.detail).toMatch(/default/i);
  });

  it.each([
    [{ preset: "a4_portrait" as const }, "A4 portrait"],
    [{ preset: "a5_landscape" as const }, "A5 landscape"],
    [{ preset: "custom" as const, widthMm: 100, heightMm: 200 }, "100 \u00d7 200 mm"],
  ])("describes the page %j as %s", (page, expected) => {
    const definition = { ...clone(), page };
    const row = rowsOf(definition, "overview").find((item) => item.key === "page");
    expect(row?.detail).toBe(expected);
  });

  it("describes a logo as a marked area of the sample and never shows an image", () => {
    const definition = clone();
    definition.header = [
      ...definition.header,
      {
        key: "logo",
        kind: "logo",
        box: { x: 0.7, y: 0.02, w: 0.2, h: 0.08 },
        provenance: {
          source: "seen",
          confidence: 0.9,
          needsConfirmation: false,
          sourceRegion: { x: 0.1, y: 0.05, w: 0.2, h: 0.1 },
        },
      },
    ];
    const logo = rowsOf(definition, "header").find((row) => row.key === "logo");
    expect(logo?.title).toBe("Logo");
    expect(logo?.detail).toMatch(/marked area of your sample/i);
    expect(logo?.source).toBe("seen");
  });

  it("shows a split money column with both headings", () => {
    const definition = clone();
    definition.itemTable.columns = definition.itemTable.columns.map((column) =>
      column.key === "amount"
        ? { ...column, label: "Naira", splitMinorUnit: true, minorLabel: "Kobo" }
        : column,
    );
    const amount = rowsOf(definition, "items").find((row) => row.key === "amount");
    expect(amount?.title).toBe("Naira (Kobo)");
    expect(amount?.detail).toMatch(/two parts/);
  });

  it("does not turn markup in text into anything but text", () => {
    const definition = clone();
    definition.header = definition.header.map((element) =>
      element.kind === "text" && element.key === "document_title"
        ? { ...element, text: "<b>x</b>" }
        : element,
    );
    const row = rowsOf(definition, "header").find((item) => item.key === "document_title");
    // Shown as given. The screen renders it as plain text, so it cannot become markup.
    expect(row?.detail).toBe("<b>x</b>");
  });
});

describe("countNeedingConfirmation", () => {
  it("is zero for the standard layout", () => {
    expect(countNeedingConfirmation(describeDefinition(clone()))).toBe(0);
  });

  it("counts every element, column and the table that needs a check", () => {
    const definition = clone();
    const flagged = { source: "inferred" as const, confidence: 0.4, needsConfirmation: true };
    definition.header[0] = { ...definition.header[0]!, provenance: flagged };
    definition.itemTable.columns[0] = { ...definition.itemTable.columns[0]!, provenance: flagged };
    definition.itemTable.provenance = flagged;
    const sections = describeDefinition(definition);
    expect(countNeedingConfirmation(sections)).toBe(3);
    expect(rowsOf(definition, "header")[0]?.needsConfirmation).toBe(true);
    expect(rowsOf(definition, "items")[0]?.needsConfirmation).toBe(true);
  });
});
