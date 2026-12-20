/**
 * Business-first invoice design (schema version 2).
 *
 * Version 1 tried to copy a photographed sample. Version 2 starts from the
 * business: its name, logo, address, phones and other header details. A unique
 * design is generated from those details plus a style (palette, fonts, layout,
 * background, watermark), and every part stays customisable.
 *
 * Pure code with no AI provider, database or screen dependency, so the
 * validator is provider-independent.
 *
 * Rules:
 * - Never invent. A missing detail stays blank and is reported by
 *   `missingProfileFields`, it is never filled with made-up text.
 * - A sample photo is never a background. The only image assets are the
 *   vendor's logo (a stored file path) and nothing else.
 * - A design is never described as an exact copy of a sample.
 * - `documentType` is always "invoice".
 */

import {
  COLUMN_KINDS,
  CUSTOMER_FIELD_KINDS,
  FALLBACK_TEMPLATE,
  FONT_FAMILIES,
  LIMITS,
  PAGE_PRESETS,
  TEMPLATE_DOCUMENT_TYPE,
  TEXT_ALIGNS,
  TOTAL_KINDS,
  type ColumnKind,
  type CustomerFieldKind,
  type FontFamily,
  type PageSpec,
  type TemplateDefinition,
  type TextAlign,
  type TextElement,
  type TextRole,
  type TotalKind,
} from "./definition";

export const DESIGN_SCHEMA_VERSION = 2;

export const DESIGN_LIMITS = {
  maxAddressLines: 5,
  maxPhones: 4,
  maxLineLength: 120,
  maxLongTextLength: 300,
  maxSeedLength: 64,
  maxWatermarkTextLength: 40,
  maxMinorLabelLength: 10,
  logoScale: { min: 0.5, max: 2 },
  backgroundOpacity: { min: 0, max: 0.3 },
  watermarkOpacity: { min: 0.03, max: 0.3 },
  watermarkAngleDeg: { min: -60, max: 60 },
  /** WCAG: body text against the page background. */
  minTextContrast: 4.5,
  /** WCAG: large headings against the page background. */
  minHeadingContrast: 3,
} as const;

/* ------------------------------ style options ------------------------------ */

export const LAYOUT_VARIANTS = [
  "classic",
  "modern",
  "bold_band",
  "split",
  "minimal",
] as const;
export type LayoutVariant = (typeof LAYOUT_VARIANTS)[number];

export const HEADER_STYLES = ["left_logo", "centered", "right_logo", "banner"] as const;
export type HeaderStyle = (typeof HEADER_STYLES)[number];

export const TABLE_STYLES = ["ruled", "striped", "boxed", "plain"] as const;
export type TableStyle = (typeof TABLE_STYLES)[number];

export const TOTALS_STYLES = ["right_stack", "boxed", "band"] as const;
export type TotalsStyle = (typeof TOTALS_STYLES)[number];

export const BACKGROUND_KINDS = ["none", "pattern", "gradient"] as const;
export type BackgroundKind = (typeof BACKGROUND_KINDS)[number];

export const BACKGROUND_PATTERNS = ["dots", "lines", "grid", "diagonal"] as const;
export type BackgroundPattern = (typeof BACKGROUND_PATTERNS)[number];

export const WATERMARK_KINDS = ["none", "text", "logo"] as const;
export type WatermarkKind = (typeof WATERMARK_KINDS)[number];

/* ------------------------------ the design ------------------------------ */

export type BusinessLogo = {
  /** Path of the vendor's own logo file in storage. Never the whole sample photo. */
  storagePath: string;
};

export type BusinessProfile = {
  name: string;
  logo?: BusinessLogo;
  addressLines: string[];
  phones: string[];
  email?: string;
  tagline?: string;
  taxId?: string;
  paymentDetails?: string;
  footerNote?: string;
};

export type DesignPalette = {
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  background: string;
  border: string;
};

export type DesignStyle = {
  /** Drives the generated defaults, so two businesses look different. */
  seed: string;
  palette: DesignPalette;
  headingFont: FontFamily;
  bodyFont: FontFamily;
  layoutVariant: LayoutVariant;
  headerStyle: HeaderStyle;
  tableStyle: TableStyle;
  totalsStyle: TotalsStyle;
  /** 0.5 to 2, relative to the default logo size. */
  logoScale: number;
  logoPosition: TextAlign;
};

export type DesignBackground = {
  kind: BackgroundKind;
  /** Required for `pattern` and `gradient`. */
  pattern?: BackgroundPattern;
  color?: string;
  /** Second colour, required for `gradient`. */
  colorB?: string;
  opacity: number;
};

export type DesignWatermark = {
  kind: WatermarkKind;
  /** Required when `kind` is `text`. For `logo`, the profile logo is used. */
  text?: string;
  opacity: number;
  angleDeg: number;
};

export type DesignColumn = {
  key: string;
  label: string;
  columnKind: ColumnKind;
  /** Share of the table width. All columns add up to 1. */
  widthRatio: number;
  align: TextAlign;
  /** True when the amount is printed as two columns, such as naira and kobo. */
  splitMinorUnit?: boolean;
  minorLabel?: string;
};

export type DesignCustomerField = {
  key: string;
  label: string;
  fieldKind: CustomerFieldKind;
  required: boolean;
};

export type DesignTotalLine = {
  key: string;
  label: string;
  totalKind: TotalKind;
};

export type DesignBody = {
  page: PageSpec;
  /** ISO 4217 code, for example NGN. */
  currency: string;
  customerFields: DesignCustomerField[];
  columns: DesignColumn[];
  rowCount: number;
  showRuledLines: boolean;
  totalLines: DesignTotalLine[];
};

export type InvoiceDesign = {
  schemaVersion: typeof DESIGN_SCHEMA_VERSION;
  documentType: typeof TEMPLATE_DOCUMENT_TYPE;
  name: string;
  profile: BusinessProfile;
  style: DesignStyle;
  background: DesignBackground;
  watermark: DesignWatermark;
  body: DesignBody;
};

/* ------------------------------ colour helpers ------------------------------ */

const HEX = /^#[0-9a-fA-F]{6}$/;
const KEY = /^[a-z0-9_]+$/;
const CURRENCY = /^[A-Z]{3}$/;

function channel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** Relative luminance of a `#rrggbb` colour. */
export function luminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two `#rrggbb` colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/* ------------------------------ missing details ------------------------------ */

export type MissingProfileField = {
  field: "logo" | "addressLines" | "phones" | "email";
  /** Shown to the vendor as "Add this". */
  label: string;
};

/** Header details the vendor has not given yet. Used to show "add this" prompts. Nothing is filled in. */
export function missingProfileFields(profile: BusinessProfile): MissingProfileField[] {
  const missing: MissingProfileField[] = [];
  if (!profile.logo) missing.push({ field: "logo", label: "Logo" });
  if (profile.addressLines.every((line) => line.trim() === "")) {
    missing.push({ field: "addressLines", label: "Address" });
  }
  if (profile.phones.every((phone) => phone.trim() === "")) {
    missing.push({ field: "phones", label: "Phone numbers" });
  }
  if (!profile.email || profile.email.trim() === "") {
    missing.push({ field: "email", label: "Email" });
  }
  return missing;
}

/* ------------------------------ validator ------------------------------ */

export type DesignValidation =
  | { ok: true; design: InvoiceDesign }
  | { ok: false; issues: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

/**
 * The real check for a v2 design. Accepts anything, returns the typed design or
 * a list of plain-language problems.
 */
export function validateInvoiceDesign(input: unknown): DesignValidation {
  const issues: string[] = [];
  const add = (message: string): void => {
    if (issues.length < LIMITS.maxIssues) issues.push(message);
  };

  const checkText = (
    value: unknown,
    path: string,
    max: number,
    required: boolean,
  ): void => {
    if (value === undefined) {
      if (required) add(`${path} is required`);
      return;
    }
    if (typeof value !== "string") {
      add(`${path} must be text`);
      return;
    }
    if (required && value.trim() === "") add(`${path} must not be empty`);
    if (value.length > max) add(`${path} is longer than ${max} characters`);
  };

  const checkNumber = (value: unknown, path: string, min: number, max: number): void => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
      add(`${path} must be a number from ${min} to ${max}`);
    }
  };

  const checkHex = (value: unknown, path: string): value is string => {
    if (typeof value !== "string" || !HEX.test(value)) {
      add(`${path} must be a colour like #0b1f4b`);
      return false;
    }
    return true;
  };

  const checkTextList = (
    value: unknown,
    path: string,
    maxItems: number,
    maxLength: number,
  ): void => {
    if (!Array.isArray(value)) {
      add(`${path} must be a list`);
      return;
    }
    if (value.length > maxItems) add(`${path} has more than ${maxItems} items`);
    value.forEach((item, index) => checkText(item, `${path}[${index}]`, maxLength, false));
  };

  if (!isRecord(input)) {
    return { ok: false, issues: ["The design must be an object."] };
  }

  if (input.schemaVersion !== DESIGN_SCHEMA_VERSION) {
    add(`schemaVersion must be ${DESIGN_SCHEMA_VERSION}`);
  }
  if (input.documentType !== TEMPLATE_DOCUMENT_TYPE) {
    add(`documentType must be "${TEMPLATE_DOCUMENT_TYPE}"`);
  }
  checkText(input.name, "name", LIMITS.maxNameLength, true);

  /* profile */
  let hasLogo = false;
  const profile = input.profile;
  if (!isRecord(profile)) {
    add("profile is required");
  } else {
    checkText(profile.name, "profile.name", LIMITS.maxNameLength, true);
    checkTextList(
      profile.addressLines,
      "profile.addressLines",
      DESIGN_LIMITS.maxAddressLines,
      DESIGN_LIMITS.maxLineLength,
    );
    checkTextList(
      profile.phones,
      "profile.phones",
      DESIGN_LIMITS.maxPhones,
      DESIGN_LIMITS.maxLineLength,
    );
    checkText(profile.email, "profile.email", DESIGN_LIMITS.maxLineLength, false);
    checkText(profile.tagline, "profile.tagline", DESIGN_LIMITS.maxLineLength, false);
    checkText(profile.taxId, "profile.taxId", DESIGN_LIMITS.maxLineLength, false);
    checkText(
      profile.paymentDetails,
      "profile.paymentDetails",
      DESIGN_LIMITS.maxLongTextLength,
      false,
    );
    checkText(
      profile.footerNote,
      "profile.footerNote",
      DESIGN_LIMITS.maxLongTextLength,
      false,
    );
    if (profile.logo !== undefined) {
      if (!isRecord(profile.logo)) {
        add("profile.logo must be an object");
      } else {
        const path = profile.logo.storagePath;
        if (typeof path !== "string" || path.trim() === "") {
          add("profile.logo.storagePath is required");
        } else if (
          path.includes("..") ||
          path.startsWith("/") ||
          /^[a-z][a-z0-9+.-]*:/i.test(path)
        ) {
          add("profile.logo.storagePath must be a storage path, not a URL");
        } else {
          hasLogo = true;
        }
      }
    }
  }

  /* style */
  let paletteText: string | null = null;
  let paletteBackground: string | null = null;
  let palettePrimary: string | null = null;
  const style = input.style;
  if (!isRecord(style)) {
    add("style is required");
  } else {
    checkText(style.seed, "style.seed", DESIGN_LIMITS.maxSeedLength, true);
    if (!isRecord(style.palette)) {
      add("style.palette is required");
    } else {
      const palette = style.palette;
      for (const slot of ["primary", "secondary", "accent", "text", "background", "border"]) {
        checkHex(palette[slot], `style.palette.${slot}`);
      }
      if (typeof palette.text === "string" && HEX.test(palette.text)) {
        paletteText = palette.text;
      }
      if (typeof palette.background === "string" && HEX.test(palette.background)) {
        paletteBackground = palette.background;
      }
      if (typeof palette.primary === "string" && HEX.test(palette.primary)) {
        palettePrimary = palette.primary;
      }
    }
    if (!oneOf(FONT_FAMILIES, style.headingFont)) add("style.headingFont is not an allowed font");
    if (!oneOf(FONT_FAMILIES, style.bodyFont)) add("style.bodyFont is not an allowed font");
    if (!oneOf(LAYOUT_VARIANTS, style.layoutVariant)) add("style.layoutVariant is not allowed");
    if (!oneOf(HEADER_STYLES, style.headerStyle)) add("style.headerStyle is not allowed");
    if (!oneOf(TABLE_STYLES, style.tableStyle)) add("style.tableStyle is not allowed");
    if (!oneOf(TOTALS_STYLES, style.totalsStyle)) add("style.totalsStyle is not allowed");
    checkNumber(
      style.logoScale,
      "style.logoScale",
      DESIGN_LIMITS.logoScale.min,
      DESIGN_LIMITS.logoScale.max,
    );
    if (!oneOf(TEXT_ALIGNS, style.logoPosition)) add("style.logoPosition is not allowed");
  }
  if (paletteText && paletteBackground) {
    if (contrastRatio(paletteText, paletteBackground) < DESIGN_LIMITS.minTextContrast) {
      add("style.palette: text is too close to the background colour to read");
    }
  }
  if (palettePrimary && paletteBackground) {
    if (contrastRatio(palettePrimary, paletteBackground) < DESIGN_LIMITS.minHeadingContrast) {
      add("style.palette: primary is too close to the background colour for headings");
    }
  }

  /* background */
  const background = input.background;
  if (!isRecord(background)) {
    add("background is required");
  } else {
    if (!oneOf(BACKGROUND_KINDS, background.kind)) {
      add("background.kind is not allowed");
    } else {
      checkNumber(
        background.opacity,
        "background.opacity",
        DESIGN_LIMITS.backgroundOpacity.min,
        DESIGN_LIMITS.backgroundOpacity.max,
      );
      if (background.kind === "pattern") {
        if (!oneOf(BACKGROUND_PATTERNS, background.pattern)) {
          add("background.pattern is required for a pattern background");
        }
        checkHex(background.color, "background.color");
      }
      if (background.kind === "gradient") {
        checkHex(background.color, "background.color");
        checkHex(background.colorB, "background.colorB");
      }
    }
  }

  /* watermark */
  const watermark = input.watermark;
  if (!isRecord(watermark)) {
    add("watermark is required");
  } else {
    if (!oneOf(WATERMARK_KINDS, watermark.kind)) {
      add("watermark.kind is not allowed");
    } else {
      checkNumber(
        watermark.opacity,
        "watermark.opacity",
        DESIGN_LIMITS.watermarkOpacity.min,
        DESIGN_LIMITS.watermarkOpacity.max,
      );
      checkNumber(
        watermark.angleDeg,
        "watermark.angleDeg",
        DESIGN_LIMITS.watermarkAngleDeg.min,
        DESIGN_LIMITS.watermarkAngleDeg.max,
      );
      if (watermark.kind === "text") {
        checkText(
          watermark.text,
          "watermark.text",
          DESIGN_LIMITS.maxWatermarkTextLength,
          true,
        );
      }
      if (watermark.kind === "logo" && !hasLogo) {
        add("watermark.kind is logo but the profile has no logo");
      }
    }
  }

  /* body */
  const body = input.body;
  if (!isRecord(body)) {
    add("body is required");
  } else {
    const page = body.page;
    if (!isRecord(page) || !oneOf(PAGE_PRESETS, page.preset)) {
      add("body.page.preset is not allowed");
    } else if (page.preset === "custom") {
      checkNumber(
        page.widthMm,
        "body.page.widthMm",
        LIMITS.customPageMm.min,
        LIMITS.customPageMm.max,
      );
      checkNumber(
        page.heightMm,
        "body.page.heightMm",
        LIMITS.customPageMm.min,
        LIMITS.customPageMm.max,
      );
    }

    if (typeof body.currency !== "string" || !CURRENCY.test(body.currency)) {
      add("body.currency must be a 3-letter code such as NGN");
    }

    if (
      typeof body.rowCount !== "number" ||
      !Number.isInteger(body.rowCount) ||
      body.rowCount < LIMITS.minRows ||
      body.rowCount > LIMITS.maxRows
    ) {
      add(`body.rowCount must be a whole number from ${LIMITS.minRows} to ${LIMITS.maxRows}`);
    }
    if (typeof body.showRuledLines !== "boolean") add("body.showRuledLines must be true or false");

    const seenKeys = new Set<string>();
    const checkKey = (value: unknown, path: string): void => {
      if (typeof value !== "string" || !KEY.test(value)) {
        add(`${path} must use lowercase letters, digits and underscores`);
        return;
      }
      if (seenKeys.has(value)) add(`${path} "${value}" is used twice`);
      seenKeys.add(value);
    };

    if (!Array.isArray(body.customerFields)) {
      add("body.customerFields must be a list");
    } else {
      if (body.customerFields.length > LIMITS.maxCustomerFields) {
        add(`body.customerFields has more than ${LIMITS.maxCustomerFields} items`);
      }
      body.customerFields.forEach((field: unknown, index: number) => {
        const path = `body.customerFields[${index}]`;
        if (!isRecord(field)) {
          add(`${path} must be an object`);
          return;
        }
        checkKey(field.key, `${path}.key`);
        checkText(field.label, `${path}.label`, LIMITS.maxLabelLength, true);
        if (!oneOf(CUSTOMER_FIELD_KINDS, field.fieldKind)) add(`${path}.fieldKind is not allowed`);
        if (typeof field.required !== "boolean") add(`${path}.required must be true or false`);
      });
    }

    if (!Array.isArray(body.columns) || body.columns.length === 0) {
      add("body.columns needs at least one column");
    } else {
      if (body.columns.length > LIMITS.maxColumns) {
        add(`body.columns has more than ${LIMITS.maxColumns} items`);
      }
      let widthTotal = 0;
      body.columns.forEach((column: unknown, index: number) => {
        const path = `body.columns[${index}]`;
        if (!isRecord(column)) {
          add(`${path} must be an object`);
          return;
        }
        checkKey(column.key, `${path}.key`);
        checkText(column.label, `${path}.label`, LIMITS.maxLabelLength, true);
        if (!oneOf(COLUMN_KINDS, column.columnKind)) add(`${path}.columnKind is not allowed`);
        if (!oneOf(TEXT_ALIGNS, column.align)) add(`${path}.align is not allowed`);
        if (
          typeof column.widthRatio !== "number" ||
          !Number.isFinite(column.widthRatio) ||
          column.widthRatio <= 0 ||
          column.widthRatio > 1
        ) {
          add(`${path}.widthRatio must be above 0 and at most 1`);
        } else {
          widthTotal += column.widthRatio;
        }
        if (column.splitMinorUnit !== undefined && typeof column.splitMinorUnit !== "boolean") {
          add(`${path}.splitMinorUnit must be true or false`);
        }
        checkText(column.minorLabel, `${path}.minorLabel`, DESIGN_LIMITS.maxMinorLabelLength, false);
      });
      if (Math.abs(widthTotal - 1) > LIMITS.columnWidthTolerance) {
        add("body.columns widths must add up to 1");
      }
    }

    if (!Array.isArray(body.totalLines) || body.totalLines.length === 0) {
      add("body.totalLines needs at least one line");
    } else {
      if (body.totalLines.length > LIMITS.maxTotalLines) {
        add(`body.totalLines has more than ${LIMITS.maxTotalLines} items`);
      }
      let hasTotal = false;
      body.totalLines.forEach((line: unknown, index: number) => {
        const path = `body.totalLines[${index}]`;
        if (!isRecord(line)) {
          add(`${path} must be an object`);
          return;
        }
        checkKey(line.key, `${path}.key`);
        checkText(line.label, `${path}.label`, LIMITS.maxLabelLength, true);
        if (!oneOf(TOTAL_KINDS, line.totalKind)) {
          add(`${path}.totalKind is not allowed`);
        } else if (line.totalKind === "total") {
          hasTotal = true;
        }
      });
      if (!hasTotal) add("body.totalLines must include a line of kind total");
    }
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, design: input as unknown as InvoiceDesign };
}

/* ------------------------------ version 1 migration ------------------------------ */

function literalHeaderText(v1: TemplateDefinition, role: TextRole): string | undefined {
  const found = v1.header.find(
    (element): element is TextElement =>
      element.kind === "text" &&
      element.role === role &&
      typeof element.text === "string" &&
      element.text.trim() !== "",
  );
  return found?.text;
}

export type DesignMigration = {
  design: InvoiceDesign;
  /** Plain-language notes for the vendor about what changed. */
  notes: string[];
};

/**
 * Turns a version 1 template into a version 2 design. Business details come
 * from the vendor `profile`. Blank profile fields are filled only from text the
 * v1 template already printed for that role, never invented. Positions from the
 * sample are dropped, because the layout is now generated from the style.
 */
export function migrateV1ToV2(
  v1: TemplateDefinition,
  profile: BusinessProfile,
  seed: string,
): DesignMigration {
  const notes: string[] = [
    "The layout is now generated from your style settings, not copied from a sample.",
  ];

  const address = literalHeaderText(v1, "address");
  const phone = literalHeaderText(v1, "phone");
  const mergedProfile: BusinessProfile = {
    ...profile,
    addressLines:
      profile.addressLines.length > 0 ? profile.addressLines : address ? [address] : [],
    phones: profile.phones.length > 0 ? profile.phones : phone ? [phone] : [],
    email: profile.email ?? literalHeaderText(v1, "email"),
    tagline: profile.tagline ?? literalHeaderText(v1, "tagline"),
  };

  const hadLogoRegion = v1.header.some((element) => element.kind === "logo");
  if (hadLogoRegion && !mergedProfile.logo) {
    notes.push("Your old template only marked where a logo was. Upload your logo to add it.");
  }

  const firstText = v1.header.find(
    (element): element is TextElement => element.kind === "text",
  );
  const font: FontFamily = firstText?.style.fontFamily ?? "sans";
  const accent = v1.palette.accent ?? v1.palette.primary;

  const design: InvoiceDesign = {
    schemaVersion: DESIGN_SCHEMA_VERSION,
    documentType: TEMPLATE_DOCUMENT_TYPE,
    name: v1.name,
    profile: mergedProfile,
    style: {
      seed,
      palette: {
        primary: v1.palette.primary,
        secondary: accent,
        accent,
        text: v1.palette.text,
        background: v1.palette.background,
        border: v1.palette.border ?? "#e5e7eb",
      },
      headingFont: font,
      bodyFont: font,
      layoutVariant: "classic",
      headerStyle: "left_logo",
      tableStyle: v1.itemTable.showRuledLines ? "ruled" : "plain",
      totalsStyle: "right_stack",
      logoScale: 1,
      logoPosition: "left",
    },
    background: { kind: "none", opacity: 0 },
    watermark: { kind: "none", opacity: 0.08, angleDeg: -30 },
    body: {
      page: v1.page,
      currency: v1.currency,
      customerFields: v1.customerFields.map((field) => ({
        key: field.key,
        label: field.label,
        fieldKind: field.fieldKind,
        required: field.required,
      })),
      columns: v1.itemTable.columns.map((column) => ({
        key: column.key,
        label: column.label,
        columnKind: column.columnKind,
        widthRatio: column.widthRatio,
        align: column.align,
        ...(column.splitMinorUnit
          ? { splitMinorUnit: true, minorLabel: column.minorLabel }
          : {}),
      })),
      rowCount: v1.itemTable.rowCount,
      showRuledLines: v1.itemTable.showRuledLines,
      totalLines: v1.totals.map((line) => ({
        key: line.key,
        label: line.label,
        totalKind: line.totalKind,
      })),
    },
  };

  return { design, notes };
}

/**
 * The standard design used when a vendor has given nothing but a business name.
 * It contains no invented details. The vendor can customise it like any other.
 */
export function createStandardDesign(profile: BusinessProfile, seed?: string): InvoiceDesign {
  const usedSeed = (seed ?? profile.name).trim().slice(0, DESIGN_LIMITS.maxSeedLength) || "standard";
  return migrateV1ToV2(FALLBACK_TEMPLATE, profile, usedSeed).design;
}
