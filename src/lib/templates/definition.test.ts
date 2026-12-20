import { describe, expect, it } from "vitest";
import {
  BINDINGS,
  FALLBACK_TEMPLATE,
  LIMITS,
  PAGE_PRESETS,
  pageSizeMm,
  TOTAL_KINDS,
} from "./definition";
import { TEMPLATE_DEFINITION_JSON_SCHEMA } from "./definition-schema";
import {
  cleanText,
  validateForAdapter,
  validateTemplateDefinition,
} from "./definition-validate";

type Json = Record<string, unknown>;

function seen(x: number, y: number, w: number, h: number, confidence = 0.95): Json {
  return { source: "seen", confidence, sourceRegion: { x, y, w, h } };
}

/**
 * A definition modelled on a real carbon-copy invoice book: script business name,
 * printed serial number, Name / Address / Date (no phone), QTY / DESCRIPTION OF GOODS /
 * RATE / AMOUNT with the amount split into naira and kobo, a TOTAL, "Amount in Words",
 * a fixed returns line, a signature line and a printer's line. Business details are
 * made up. The shape is the test, not the content.
 */
function example(): Json {
  return {
    schemaVersion: 1,
    documentType: "invoice",
    name: "Shop invoice book",
    page: { preset: "a5_landscape" },
    currency: "NGN",
    palette: { primary: "#1d4ed8", text: "#111827", background: "#ffffff" },
    header: [
      {
        key: "logo",
        kind: "logo",
        box: { x: 0.05, y: 0.03, w: 0.12, h: 0.08 },
        provenance: seen(0.04, 0.02, 0.14, 0.1),
      },
      {
        key: "business_name",
        kind: "text",
        role: "business_name",
        text: "Sample Kiddies Shop",
        style: { fontSize: 22, fontFamily: "script", color: "#1d4ed8" },
        box: { x: 0.2, y: 0.03, w: 0.5, h: 0.06 },
        provenance: seen(0.2, 0.02, 0.5, 0.07),
      },
      {
        key: "business_address",
        kind: "text",
        role: "address",
        text: "12 Example Road, Sample City",
        box: { x: 0.2, y: 0.09, w: 0.5, h: 0.03 },
        provenance: seen(0.2, 0.09, 0.5, 0.03),
      },
      {
        key: "business_phone",
        kind: "text",
        role: "phone",
        text: "0800 000 0000",
        box: { x: 0.2, y: 0.12, w: 0.5, h: 0.03 },
        provenance: seen(0.2, 0.12, 0.5, 0.03),
      },
      {
        key: "serial_number",
        kind: "text",
        role: "serial_number",
        binding: "invoice_number",
        box: { x: 0.75, y: 0.03, w: 0.2, h: 0.04 },
        provenance: seen(0.75, 0.03, 0.2, 0.04),
      },
      {
        key: "printed_title",
        kind: "text",
        role: "title",
        text: "Sales Receipt",
        box: { x: 0.75, y: 0.08, w: 0.2, h: 0.04 },
        provenance: seen(0.75, 0.08, 0.2, 0.04),
      },
    ],
    customerFields: [
      {
        key: "customer_name",
        label: "Name",
        fieldKind: "text",
        required: true,
        box: { x: 0.05, y: 0.17, w: 0.6, h: 0.03 },
        provenance: seen(0.05, 0.17, 0.6, 0.03),
      },
      {
        key: "customer_address",
        label: "Address",
        fieldKind: "address",
        box: { x: 0.05, y: 0.2, w: 0.6, h: 0.03 },
        provenance: seen(0.05, 0.2, 0.6, 0.03),
      },
      {
        key: "invoice_date",
        label: "Date",
        fieldKind: "date",
        required: true,
        box: { x: 0.7, y: 0.17, w: 0.25, h: 0.03 },
        provenance: seen(0.7, 0.17, 0.25, 0.03),
      },
    ],
    itemTable: {
      box: { x: 0.05, y: 0.25, w: 0.9, h: 0.5 },
      rowCount: 20,
      showRuledLines: true,
      provenance: seen(0.05, 0.25, 0.9, 0.5),
      columns: [
        {
          key: "qty",
          label: "QTY",
          columnKind: "quantity",
          widthRatio: 0.1,
          align: "center",
          provenance: seen(0.05, 0.25, 0.09, 0.04),
        },
        {
          key: "description",
          label: "DESCRIPTION OF GOODS",
          columnKind: "description",
          widthRatio: 0.5,
          provenance: seen(0.14, 0.25, 0.45, 0.04),
        },
        {
          key: "rate",
          label: "RATE",
          columnKind: "unit_price",
          widthRatio: 0.15,
          align: "right",
          provenance: seen(0.59, 0.25, 0.14, 0.04),
        },
        {
          key: "amount",
          label: "AMOUNT",
          columnKind: "amount",
          widthRatio: 0.25,
          align: "right",
          splitMinorUnit: true,
          minorLabel: "K",
          provenance: seen(0.73, 0.25, 0.22, 0.04),
        },
      ],
    },
    totals: [
      {
        key: "total",
        label: "TOTAL",
        totalKind: "total",
        box: { x: 0.55, y: 0.76, w: 0.4, h: 0.04 },
        provenance: seen(0.55, 0.76, 0.4, 0.04),
      },
      {
        key: "amount_in_words",
        label: "Amount in Words",
        totalKind: "amount_in_words",
        box: { x: 0.05, y: 0.8, w: 0.9, h: 0.04 },
        provenance: seen(0.05, 0.8, 0.9, 0.04),
      },
    ],
    footer: [
      {
        key: "returns_policy",
        kind: "text",
        role: "fixed_text",
        text: "Goods sold in good condition are not returnable",
        box: { x: 0.05, y: 0.86, w: 0.9, h: 0.03 },
        provenance: seen(0.05, 0.86, 0.9, 0.03),
      },
      {
        key: "customer_signature",
        kind: "signature_line",
        label: "Customer's Signature",
        box: { x: 0.05, y: 0.9, w: 0.4, h: 0.04 },
        provenance: seen(0.05, 0.9, 0.4, 0.04),
      },
      {
        key: "printer_line",
        kind: "text",
        role: "fixed_text",
        text: "Printed by Example Press",
        box: { x: 0.55, y: 0.95, w: 0.4, h: 0.03 },
        provenance: seen(0.55, 0.95, 0.4, 0.03),
      },
    ],
  };
}

function list(d: Json, name: string): Json[] {
  return d[name] as Json[];
}

function child(o: Json, name: string): Json {
  return o[name] as Json;
}

function paths(input: unknown): string[] {
  const result = validateTemplateDefinition(input);
  return result.ok ? [] : result.issues.map((issue) => issue.path);
}

describe("valid definitions", () => {
  it("accepts a definition modelled on a real invoice book", () => {
    const result = validateTemplateDefinition(example());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.definition.documentType).toBe("invoice");
    expect(result.flaggedKeys).toEqual([]);
    const amount = result.definition.itemTable.columns[3];
    expect(amount?.splitMinorUnit).toBe(true);
    expect(amount?.minorLabel).toBe("K");
  });

  it("keeps a printed title such as Sales Receipt as seen text, with document type invoice", () => {
    const result = validateTemplateDefinition(example());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const title = result.definition.header.find((e) => e.key === "printed_title");
    expect(title && "text" in title ? title.text : undefined).toBe("Sales Receipt");
    expect(result.definition.documentType).toBe("invoice");
  });

  it("accepts the standard fallback template", () => {
    const result = validateTemplateDefinition(FALLBACK_TEMPLATE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.flaggedKeys).toEqual([]);
  });

  it("fallback has no logo and no invented business details", () => {
    expect(FALLBACK_TEMPLATE.header.some((e) => e.kind === "logo")).toBe(false);
    for (const element of FALLBACK_TEMPLATE.header) {
      if (element.kind !== "text") continue;
      const isStaticLabel = element.role === "title";
      expect(isStaticLabel || element.binding !== undefined).toBe(true);
    }
  });

  it("accepts null for optional fields, because the AI prompt asks for null when unsure", () => {
    const d = example();
    list(d, "header")[1]!.style = null;
    child(list(d, "header")[1]!, "provenance").needsConfirmation = null;
    list(child(d, "itemTable"), "columns");
    expect(validateTemplateDefinition(d).ok).toBe(true);
  });

  it("drops unknown properties instead of copying them", () => {
    const d = example();
    d.extra = "x";
    list(d, "header")[1]!.extra = "y";
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect("extra" in result.definition).toBe(false);
    expect("extra" in result.definition.header[1]!).toBe(false);
  });

  it("does not let a __proto__ key pollute objects", () => {
    const d = example();
    list(d, "header")[1]!.style = JSON.parse('{"__proto__":{"polluted":true},"bold":true}');
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(true);
    expect(({} as Json).polluted).toBeUndefined();
    if (!result.ok) return;
    const element = result.definition.header[1];
    expect(element && "style" in element ? element.style : undefined).toEqual({ bold: true });
  });
});

describe("structure", () => {
  it.each([null, undefined, "text", 5, []])("rejects %j", (input) => {
    expect(validateTemplateDefinition(input).ok).toBe(false);
  });

  it("rejects an unsupported schemaVersion", () => {
    const d = example();
    d.schemaVersion = 2;
    expect(paths(d)).toContain("schemaVersion");
  });

  it("rejects any document type other than invoice", () => {
    const d = example();
    d.documentType = "receipt";
    expect(paths(d)).toContain("documentType");
  });

  it("rejects a bad currency code", () => {
    const d = example();
    d.currency = "naira";
    expect(paths(d)).toContain("currency");
  });

  it("rejects a header item with an unknown kind", () => {
    const d = example();
    list(d, "header")[1]!.kind = "script";
    expect(paths(d)).toContain("header[1].kind");
  });

  it("rejects a logo in the footer", () => {
    const d = example();
    list(d, "footer")[0]!.kind = "logo";
    expect(paths(d)).toContain("footer[0].kind");
  });
});

describe("numbers, colours and sizes", () => {
  it("rejects a region value outside 0 to 1", () => {
    const d = example();
    child(list(d, "header")[1]!, "box").x = 1.5;
    expect(paths(d)).toContain("header[1].box.x");
  });

  it("rejects a box that runs past the page edge", () => {
    const d = example();
    child(list(d, "header")[1]!, "box").x = 0.9;
    expect(paths(d)).toContain("header[1].box");
  });

  it("rejects non-numeric and non-finite numbers", () => {
    const d = example();
    child(list(d, "header")[1]!, "box").y = "0.1";
    expect(paths(d)).toContain("header[1].box.y");
    const e = example();
    e.itemTable = { ...child(e, "itemTable"), rowCount: Number.POSITIVE_INFINITY };
    expect(paths(e)).toContain("itemTable.rowCount");
  });

  it("rejects bad hex colours", () => {
    const d = example();
    child(d, "palette").primary = "red";
    expect(paths(d)).toContain("palette.primary");
    const e = example();
    list(e, "header")[1]!.style = { color: "#12" };
    expect(paths(e)).toContain("header[1].style.color");
  });

  it("rejects a font size outside the allowed range", () => {
    const d = example();
    list(d, "header")[1]!.style = { fontSize: 500 };
    expect(paths(d)).toContain("header[1].style.fontSize");
  });

  it.each([0, 61, 2.5])("rejects a row count of %s", (rowCount) => {
    const d = example();
    child(d, "itemTable").rowCount = rowCount;
    expect(paths(d).some((p) => p === "itemTable.rowCount")).toBe(true);
  });

  it("checks page presets and custom sizes", () => {
    for (const preset of PAGE_PRESETS.filter((p) => p !== "custom")) {
      const d = example();
      d.page = { preset };
      expect(validateTemplateDefinition(d).ok).toBe(true);
    }
    const custom = example();
    custom.page = { preset: "custom", widthMm: 100, heightMm: 200 };
    expect(validateTemplateDefinition(custom).ok).toBe(true);

    const missing = example();
    missing.page = { preset: "custom" };
    expect(paths(missing)).toEqual(
      expect.arrayContaining(["page.widthMm", "page.heightMm"]),
    );

    const tiny = example();
    tiny.page = { preset: "custom", widthMm: 50, heightMm: 200 };
    expect(paths(tiny)).toContain("page.widthMm");

    const huge = example();
    huge.page = { preset: "custom", widthMm: 100, heightMm: 5000 };
    expect(paths(huge)).toContain("page.heightMm");

    const stray = example();
    stray.page = { preset: "a4_portrait", widthMm: 100 };
    expect(paths(stray)).toContain("page");

    const unknown = example();
    unknown.page = { preset: "letter" };
    expect(paths(unknown)).toContain("page.preset");
  });

  it("returns page sizes in millimetres", () => {
    expect(pageSizeMm({ preset: "a4_portrait" })).toEqual({ widthMm: 210, heightMm: 297 });
    expect(pageSizeMm({ preset: "a5_landscape" })).toEqual({ widthMm: 210, heightMm: 148 });
    expect(pageSizeMm({ preset: "custom", widthMm: 120, heightMm: 180 })).toEqual({
      widthMm: 120,
      heightMm: 180,
    });
  });
});

describe("keys and limits", () => {
  it("rejects duplicate keys", () => {
    const d = example();
    list(d, "header")[2]!.key = "business_name";
    expect(paths(d)).toContain("header[2].key");
  });

  it("rejects a key with the wrong format", () => {
    const d = example();
    list(d, "header")[2]!.key = "Bad Key";
    expect(paths(d)).toContain("header[2].key");
  });

  it("rejects an oversize header list", () => {
    const d = example();
    const item = list(d, "header")[2]!;
    d.header = Array.from({ length: LIMITS.maxHeaderElements + 1 }, (_, i) => ({
      ...item,
      key: `h${i}`,
    }));
    expect(paths(d)).toContain("header");
  });

  it("rejects text longer than the limit", () => {
    const d = example();
    list(d, "header")[2]!.text = "a".repeat(LIMITS.maxTextLength + 1);
    expect(paths(d)).toContain("header[2].text");
  });

  it("rejects a definition with too many elements overall", () => {
    const d = example();
    const text = (key: string): Json => ({
      key,
      kind: "text",
      role: "other",
      text: "Line",
      box: { x: 0.05, y: 0.02, w: 0.5, h: 0.02 },
      provenance: seen(0.05, 0.02, 0.5, 0.02),
    });
    const field = (key: string): Json => ({
      key,
      label: "Field",
      fieldKind: "text",
      box: { x: 0.05, y: 0.02, w: 0.5, h: 0.02 },
      provenance: seen(0.05, 0.02, 0.5, 0.02),
    });
    d.header = Array.from({ length: 20 }, (_, i) => text(`h${i}`));
    d.footer = Array.from({ length: 20 }, (_, i) => text(`f${i}`));
    d.customerFields = Array.from({ length: 10 }, (_, i) => field(`c${i}`));
    d.totals = Array.from({ length: 10 }, (_, i) => ({
      key: `t${i}`,
      label: "Total",
      totalKind: i === 0 ? "total" : "other",
      box: { x: 0.05, y: 0.02, w: 0.5, h: 0.02 },
      provenance: seen(0.05, 0.02, 0.5, 0.02),
    }));
    d.itemTable = {
      ...child(d, "itemTable"),
      columns: Array.from({ length: 12 }, (_, i) => ({
        key: `k${i}`,
        label: "Col",
        columnKind: "other",
        widthRatio: 1 / 12,
        provenance: seen(0.05, 0.25, 0.05, 0.04),
      })),
    };
    expect(paths(d)).toContain("");
  });

  it("caps the number of reported issues", () => {
    const d = example();
    d.header = Array.from({ length: 20 }, () => ({ kind: "text" }));
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.length).toBeLessThanOrEqual(LIMITS.maxIssues);
  });
});

describe("text safety", () => {
  it("rejects markup", () => {
    const d = example();
    list(d, "header")[2]!.text = "<b>Hi</b>";
    expect(paths(d)).toContain("header[2].text");
  });

  it("rejects links", () => {
    for (const text of ["see https://example.com", "www.example.com", "javascript:alert(1)"]) {
      const d = example();
      list(d, "header")[2]!.text = text;
      expect(paths(d)).toContain("header[2].text");
    }
  });

  it("accepts a plain email address", () => {
    const d = example();
    list(d, "header")[2]!.text = "shop@example.com";
    expect(validateTemplateDefinition(d).ok).toBe(true);
  });

  it("turns control characters into spaces and removes invisible ones", () => {
    expect(cleanText("A\u0000B\u202EC")).toBe("A BC");
    expect(cleanText("  Two   spaces\tand\ttabs ")).toBe("Two spaces and tabs");
    const d = example();
    list(d, "header")[2]!.text = "12 Example\u0007 Road";
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const element = result.definition.header[2];
    expect(element && "text" in element ? element.text : undefined).toBe("12 Example Road");
  });

  it("rejects text that is empty after cleaning", () => {
    const d = example();
    list(d, "header")[2]!.text = "\u0000\u200B  ";
    expect(paths(d)).toContain("header[2].text");
  });

  it("never puts the offending value in an issue message", () => {
    const d = example();
    list(d, "header")[2]!.text = "<script>secret-value</script>";
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(JSON.stringify(result.issues)).not.toContain("secret-value");
  });

  it("needs exactly one of text and binding", () => {
    const both = example();
    list(both, "header")[4]!.text = "0001";
    expect(paths(both)).toContain("header[4]");

    const neither = example();
    delete list(neither, "header")[4]!.binding;
    expect(paths(neither)).toContain("header[4]");

    const unknown = example();
    list(unknown, "header")[4]!.binding = "vendor_secret";
    expect(paths(unknown)).toContain("header[4].binding");
  });

  it("knows every binding the fallback uses", () => {
    for (const element of FALLBACK_TEMPLATE.header) {
      if (element.kind === "text" && element.binding) {
        expect(BINDINGS).toContain(element.binding);
      }
    }
  });
});

describe("never invent: provenance and flags", () => {
  it("requires a source region for anything seen on the sample", () => {
    const d = example();
    delete child(list(d, "header")[1]!, "provenance").sourceRegion;
    expect(paths(d)).toContain("header[1].provenance.sourceRegion");
  });

  it("only allows a logo that was seen on the sample", () => {
    const d = example();
    child(list(d, "header")[0]!, "provenance").source = "inferred";
    expect(paths(d)).toContain("header[0].provenance.source");
    const e = example();
    child(list(e, "header")[0]!, "provenance").source = "fallback";
    expect(paths(e)).toContain("header[0].provenance.source");
  });

  it("forces confirmation for low confidence, even when the model says it is not needed", () => {
    const d = example();
    const provenance = child(list(d, "header")[1]!, "provenance");
    provenance.confidence = 0.4;
    provenance.needsConfirmation = false;
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.flaggedKeys).toEqual(["business_name"]);
    expect(result.definition.header[1]!.provenance.needsConfirmation).toBe(true);
  });

  it("forces confirmation for inferred elements", () => {
    const d = example();
    child(list(d, "customerFields")[1]!, "provenance").source = "inferred";
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.flaggedKeys).toEqual(["customer_address"]);
  });

  it("keeps a flag the model set on its own", () => {
    const d = example();
    list(child(d, "itemTable"), "columns")[0]!.provenance = {
      ...seen(0.05, 0.25, 0.09, 0.04),
      needsConfirmation: true,
    };
    const result = validateTemplateDefinition(d);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.flaggedKeys).toEqual(["qty"]);
  });
});

describe("item table and totals", () => {
  it("requires column widths to add up to about 1", () => {
    const d = example();
    list(child(d, "itemTable"), "columns")[0]!.widthRatio = 0.3;
    expect(paths(d)).toContain("itemTable.columns");
  });

  it("allows a small rounding difference in column widths", () => {
    const d = example();
    list(child(d, "itemTable"), "columns")[0]!.widthRatio = 0.11;
    list(child(d, "itemTable"), "columns")[1]!.widthRatio = 0.49;
    expect(validateTemplateDefinition(d).ok).toBe(true);
  });

  it("allows a single amount column, with tax and discount optional", () => {
    const d = example();
    const columns = list(child(d, "itemTable"), "columns");
    columns[3]!.splitMinorUnit = false;
    delete columns[3]!.minorLabel;
    expect(validateTemplateDefinition(d).ok).toBe(true);
  });

  it("only allows a minor-unit split on money columns", () => {
    const d = example();
    list(child(d, "itemTable"), "columns")[0]!.splitMinorUnit = true;
    expect(paths(d)).toContain("itemTable.columns[0].splitMinorUnit");
  });

  it("only allows a minor label together with a split", () => {
    const d = example();
    list(child(d, "itemTable"), "columns")[2]!.minorLabel = "K";
    expect(paths(d)).toContain("itemTable.columns[2].minorLabel");
  });

  it("needs at least one column", () => {
    const d = example();
    child(d, "itemTable").columns = [];
    expect(paths(d)).toContain("itemTable.columns");
  });

  it("needs a total line", () => {
    const d = example();
    list(d, "totals")[0]!.totalKind = "subtotal";
    expect(paths(d)).toContain("totals");
    const e = example();
    e.totals = [];
    expect(paths(e)).toContain("totals");
  });

  it("accepts every total kind", () => {
    for (const totalKind of TOTAL_KINDS) {
      const d = example();
      list(d, "totals")[1]!.totalKind = totalKind;
      expect(validateTemplateDefinition(d).ok).toBe(true);
    }
  });

  it("works without any customer fields", () => {
    const d = example();
    d.customerFields = [];
    expect(validateTemplateDefinition(d).ok).toBe(true);
  });
});

describe("adapter hook and JSON Schema", () => {
  it("returns the definition when valid", () => {
    const result = validateForAdapter(example());
    expect(result.ok).toBe(true);
  });

  it("returns field-level issues as strings when invalid", () => {
    const d = example();
    child(d, "palette").primary = "red";
    const result = validateForAdapter(d);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some((issue) => issue.startsWith("palette.primary: "))).toBe(true);
  });

  it("describes every top-level field of a definition", () => {
    const schema = TEMPLATE_DEFINITION_JSON_SCHEMA;
    const properties = Object.keys(schema.properties as Json).sort();
    expect(properties).toEqual(Object.keys(FALLBACK_TEMPLATE).sort());
    expect([...(schema.required as string[])].sort()).toEqual(properties);
  });

  it("is plain JSON", () => {
    const text = JSON.stringify(TEMPLATE_DEFINITION_JSON_SCHEMA);
    expect(JSON.parse(text)).toEqual(TEMPLATE_DEFINITION_JSON_SCHEMA);
  });

  it("lists the same page presets and total kinds as the types", () => {
    const text = JSON.stringify(TEMPLATE_DEFINITION_JSON_SCHEMA);
    for (const preset of PAGE_PRESETS) expect(text).toContain(`"${preset}"`);
    for (const kind of TOTAL_KINDS) expect(text).toContain(`"${kind}"`);
  });
});
