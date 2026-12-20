import { describe, expect, it } from "vitest";
import { FALLBACK_TEMPLATE } from "./definition";
import {
  DESIGN_SCHEMA_VERSION,
  contrastRatio,
  createStandardDesign,
  migrateV1ToV2,
  missingProfileFields,
  validateInvoiceDesign,
  type BusinessProfile,
  type InvoiceDesign,
} from "./design-v2";

const PROFILE: BusinessProfile = {
  name: "Test Shop",
  addressLines: ["1 Test Street"],
  phones: ["000 000 0000"],
  email: "shop@example.com",
};

function validDesign(): InvoiceDesign {
  return createStandardDesign(PROFILE, "seed-1");
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("createStandardDesign", () => {
  it("produces a design the validator accepts", () => {
    const result = validateInvoiceDesign(validDesign());
    expect(result.ok).toBe(true);
  });

  it("uses schema version 2 and the invoice document type", () => {
    const design = validDesign();
    expect(design.schemaVersion).toBe(DESIGN_SCHEMA_VERSION);
    expect(design.documentType).toBe("invoice");
  });

  it("works with only a business name and invents nothing", () => {
    const design = createStandardDesign({ name: "Only Name", addressLines: [], phones: [] });
    expect(validateInvoiceDesign(design).ok).toBe(true);
    expect(design.profile.addressLines).toEqual([]);
    expect(design.profile.phones).toEqual([]);
    expect(design.profile.email).toBeUndefined();
    expect(design.profile.logo).toBeUndefined();
  });
});

describe("migrateV1ToV2", () => {
  it("migrates the standard v1 template into a valid v2 design", () => {
    const { design } = migrateV1ToV2(FALLBACK_TEMPLATE, PROFILE, "seed-1");
    expect(validateInvoiceDesign(design).ok).toBe(true);
    expect(design.body.columns).toHaveLength(FALLBACK_TEMPLATE.itemTable.columns.length);
    expect(design.body.totalLines.some((line) => line.totalKind === "total")).toBe(true);
    expect(design.style.tableStyle).toBe("ruled");
  });

  it("drops sample positions and provenance", () => {
    const { design } = migrateV1ToV2(FALLBACK_TEMPLATE, PROFILE, "seed-1");
    expect(JSON.stringify(design)).not.toContain("sourceRegion");
    expect(JSON.stringify(design)).not.toContain("provenance");
  });

  it("fills a blank profile only from text the old template printed", () => {
    const v1 = clone(FALLBACK_TEMPLATE);
    v1.header.push({
      key: "printed_address",
      kind: "text",
      role: "address",
      text: "Printed Road",
      box: { x: 0, y: 0, w: 0.1, h: 0.1 },
      style: {},
      provenance: { source: "seen", confidence: 1, needsConfirmation: false },
    });
    const { design } = migrateV1ToV2(v1, { name: "Shop", addressLines: [], phones: [] }, "s");
    expect(design.profile.addressLines).toEqual(["Printed Road"]);
    expect(design.profile.phones).toEqual([]);
  });

  it("tells the vendor to upload a logo when v1 only marked a region", () => {
    const v1 = clone(FALLBACK_TEMPLATE);
    v1.header.push({
      key: "old_logo",
      kind: "logo",
      box: { x: 0, y: 0, w: 0.1, h: 0.1 },
      provenance: { source: "seen", confidence: 1, needsConfirmation: false },
    });
    const { design, notes } = migrateV1ToV2(v1, PROFILE, "s");
    expect(design.profile.logo).toBeUndefined();
    expect(notes.join(" ")).toMatch(/Upload your logo/);
  });
});

describe("validateInvoiceDesign", () => {
  function issuesFor(mutate: (design: InvoiceDesign) => void): string[] {
    const design = clone(validDesign());
    mutate(design);
    const result = validateInvoiceDesign(design);
    return result.ok ? [] : result.issues;
  }

  it("rejects something that is not an object", () => {
    expect(validateInvoiceDesign(null).ok).toBe(false);
    expect(validateInvoiceDesign("text").ok).toBe(false);
  });

  it("rejects a wrong schema version", () => {
    const issues = issuesFor((d) => {
      (d as { schemaVersion: number }).schemaVersion = 1;
    });
    expect(issues.join(" ")).toMatch(/schemaVersion/);
  });

  it("requires a business name", () => {
    const issues = issuesFor((d) => {
      d.profile.name = "  ";
    });
    expect(issues.join(" ")).toMatch(/profile.name/);
  });

  it("rejects bad colours", () => {
    const issues = issuesFor((d) => {
      d.style.palette.accent = "blue";
    });
    expect(issues.join(" ")).toMatch(/palette.accent/);
  });

  it("rejects text that cannot be read on the background", () => {
    const issues = issuesFor((d) => {
      d.style.palette.text = "#fafafa";
      d.style.palette.background = "#ffffff";
    });
    expect(issues.join(" ")).toMatch(/too close to the background/);
  });

  it("rejects a logo path that is a URL or climbs out of storage", () => {
    expect(
      issuesFor((d) => {
        d.profile.logo = { storagePath: "https://example.com/logo.png" };
      }).join(" "),
    ).toMatch(/storage path/);
    expect(
      issuesFor((d) => {
        d.profile.logo = { storagePath: "../secret.png" };
      }).join(" "),
    ).toMatch(/storage path/);
  });

  it("accepts a stored logo path and a logo watermark", () => {
    const issues = issuesFor((d) => {
      d.profile.logo = { storagePath: "vendor-1/logo.png" };
      d.watermark = { kind: "logo", opacity: 0.1, angleDeg: -20 };
    });
    expect(issues).toEqual([]);
  });

  it("rejects a logo watermark when there is no logo", () => {
    const issues = issuesFor((d) => {
      d.watermark = { kind: "logo", opacity: 0.1, angleDeg: 0 };
    });
    expect(issues.join(" ")).toMatch(/no logo/);
  });

  it("requires watermark text for a text watermark and limits opacity", () => {
    const missingText = issuesFor((d) => {
      d.watermark = { kind: "text", opacity: 0.1, angleDeg: 0 };
    });
    expect(missingText.join(" ")).toMatch(/watermark.text/);
    const tooStrong = issuesFor((d) => {
      d.watermark = { kind: "text", text: "PAID", opacity: 0.9, angleDeg: 0 };
    });
    expect(tooStrong.join(" ")).toMatch(/watermark.opacity/);
  });

  it("requires pattern and colours for pattern and gradient backgrounds", () => {
    const pattern = issuesFor((d) => {
      d.background = { kind: "pattern", opacity: 0.1 };
    });
    expect(pattern.join(" ")).toMatch(/background.pattern/);
    const gradient = issuesFor((d) => {
      d.background = { kind: "gradient", color: "#ffeedd", opacity: 0.1 };
    });
    expect(gradient.join(" ")).toMatch(/background.colorB/);
    const ok = issuesFor((d) => {
      d.background = { kind: "pattern", pattern: "dots", color: "#cccccc", opacity: 0.1 };
    });
    expect(ok).toEqual([]);
  });

  it("requires column widths to add up to 1 and unique keys", () => {
    const widths = issuesFor((d) => {
      d.body.columns[0].widthRatio = 0.5;
    });
    expect(widths.join(" ")).toMatch(/add up to 1/);
    const keys = issuesFor((d) => {
      d.body.columns[1].key = d.body.columns[0].key;
    });
    expect(keys.join(" ")).toMatch(/used twice/);
  });

  it("requires a total line", () => {
    const issues = issuesFor((d) => {
      d.body.totalLines = [{ key: "sub", label: "Subtotal", totalKind: "subtotal" }];
    });
    expect(issues.join(" ")).toMatch(/line of kind total/);
  });

  it("rejects unknown style options and bad row counts", () => {
    const issues = issuesFor((d) => {
      (d.style as { layoutVariant: string }).layoutVariant = "wild";
      d.body.rowCount = 0;
    });
    expect(issues.join(" ")).toMatch(/layoutVariant/);
    expect(issues.join(" ")).toMatch(/rowCount/);
  });
});

describe("missingProfileFields", () => {
  it("lists every header detail that is blank", () => {
    const missing = missingProfileFields({ name: "Shop", addressLines: [], phones: [] });
    expect(missing.map((item) => item.field)).toEqual(["logo", "addressLines", "phones", "email"]);
  });

  it("lists nothing when everything is given", () => {
    const missing = missingProfileFields({
      ...PROFILE,
      logo: { storagePath: "vendor-1/logo.png" },
    });
    expect(missing).toEqual([]);
  });
});

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for identical colours", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#336699", "#336699")).toBeCloseTo(1, 5);
  });
});
