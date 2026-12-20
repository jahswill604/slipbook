/**
 * Structured invoice template definition (schema version 1).
 *
 * A template is data, not a picture: the AI (or the vendor's editor) produces
 * this structure, the validator in `definition-validate.ts` checks it, and the
 * renderer (a later phase) draws the invoice and the PDF from it. Nothing here
 * depends on an AI provider, a database or a screen.
 *
 * Design rules:
 * - Generic. Header lines, customer fields, table columns and total lines are
 *   lists of typed elements, so one shop's layout is a test fixture, not the model.
 * - Never invent. Text is copied exactly as seen on the sample, or comes from
 *   the vendor profile through a `binding`. A logo is only a marked region of
 *   the sample, never generated.
 * - Every element records where it came from (`provenance`) so the vendor can
 *   confirm anything uncertain.
 * - `documentType` is always "invoice". A printed title such as "Sales Receipt"
 *   is stored as text exactly as seen and does not change the document type.
 */

export const TEMPLATE_SCHEMA_VERSION = 1;
export const TEMPLATE_DOCUMENT_TYPE = "invoice";

export const LIMITS = {
  maxIssues: 50,
  maxElements: 60,
  maxHeaderElements: 20,
  maxFooterElements: 20,
  maxCustomerFields: 10,
  maxColumns: 12,
  maxTotalLines: 10,
  minRows: 1,
  maxRows: 60,
  maxNameLength: 80,
  maxLabelLength: 60,
  maxTextLength: 300,
  /** Allowed custom page size, in millimetres. */
  customPageMm: { min: 80, max: 420 },
  /** Column width ratios must add up to 1, give or take this much. */
  columnWidthTolerance: 0.02,
  /** Below this confidence an element must be confirmed by the vendor. */
  confidenceThreshold: 0.7,
  fontSizePt: { min: 6, max: 72 },
} as const;

/* ------------------------------ page and colours ------------------------------ */

export const PAGE_PRESETS = [
  "a4_portrait",
  "a4_landscape",
  "a5_portrait",
  "a5_landscape",
  "custom",
] as const;
export type PagePreset = (typeof PAGE_PRESETS)[number];

export const PRESET_SIZES_MM = {
  a4_portrait: { widthMm: 210, heightMm: 297 },
  a4_landscape: { widthMm: 297, heightMm: 210 },
  a5_portrait: { widthMm: 148, heightMm: 210 },
  a5_landscape: { widthMm: 210, heightMm: 148 },
} as const;

export type PageSpec = {
  preset: PagePreset;
  /** Only for `custom`. */
  widthMm?: number;
  heightMm?: number;
};

export type PageSize = { widthMm: number; heightMm: number };

/** Page size in millimetres for any valid page spec. */
export function pageSizeMm(page: PageSpec): PageSize {
  if (page.preset === "custom") {
    return {
      widthMm: page.widthMm ?? PRESET_SIZES_MM.a4_portrait.widthMm,
      heightMm: page.heightMm ?? PRESET_SIZES_MM.a4_portrait.heightMm,
    };
  }
  return PRESET_SIZES_MM[page.preset];
}

export type Palette = {
  primary: string;
  text: string;
  background: string;
  accent?: string;
  border?: string;
};

/* ------------------------------ shared pieces ------------------------------ */

/** A rectangle with every value between 0 and 1, relative to the page or the sample image. */
export type Region = { x: number; y: number; w: number; h: number };

/** `seen` = read from the sample. `inferred` = the AI's best guess. `fallback` = from the standard template. */
export const ELEMENT_SOURCES = ["seen", "inferred", "fallback"] as const;
export type ElementSource = (typeof ELEMENT_SOURCES)[number];

export type Provenance = {
  source: ElementSource;
  /** 0 to 1. */
  confidence: number;
  /** True when the vendor must confirm this element. Forced on for low confidence or `inferred`. */
  needsConfirmation: boolean;
  /** Where on the sample image this was found. Required when `source` is `seen`. */
  sourceRegion?: Region;
};

export const FONT_FAMILIES = ["sans", "serif", "script", "mono"] as const;
export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];
export type TextAlign = (typeof TEXT_ALIGNS)[number];

export type TextStyle = {
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  align?: TextAlign;
  fontFamily?: FontFamily;
  color?: string;
};

type ElementBase = {
  /** Lowercase letters, digits and underscores. Unique across the whole definition. */
  key: string;
  /** Where the element sits on the output page. */
  box: Region;
  provenance: Provenance;
};

/* ------------------------------ header and footer ------------------------------ */

export const TEXT_ROLES = [
  "title",
  "business_name",
  "tagline",
  "address",
  "phone",
  "email",
  "serial_number",
  "fixed_text",
  "other",
] as const;
export type TextRole = (typeof TEXT_ROLES)[number];

/** Values filled in from the vendor profile or the invoice at render time, instead of copied text. */
export const BINDINGS = [
  "vendor_name",
  "vendor_address",
  "vendor_phone",
  "vendor_email",
  "invoice_number",
] as const;
export type Binding = (typeof BINDINGS)[number];

/** Exactly one of `text` and `binding` is set. */
export type TextElement = ElementBase & {
  kind: "text";
  role: TextRole;
  text?: string;
  binding?: Binding;
  style: TextStyle;
};

/** A marked region of the sample image. Never generated. */
export type LogoElement = ElementBase & { kind: "logo" };

export type SignatureElement = ElementBase & {
  kind: "signature_line";
  label: string;
};

export type HeaderElement = TextElement | LogoElement;
export type FooterElement = TextElement | SignatureElement;

/* ------------------------------ customer block ------------------------------ */

export const CUSTOMER_FIELD_KINDS = [
  "text",
  "address",
  "date",
  "phone",
  "email",
] as const;
export type CustomerFieldKind = (typeof CUSTOMER_FIELD_KINDS)[number];

export type CustomerField = ElementBase & {
  /** The label exactly as printed, for example "Name". */
  label: string;
  fieldKind: CustomerFieldKind;
  required: boolean;
};

/* ------------------------------ item table ------------------------------ */

export const COLUMN_KINDS = [
  "quantity",
  "description",
  "unit_price",
  "amount",
  "discount",
  "tax",
  "other",
] as const;
export type ColumnKind = (typeof COLUMN_KINDS)[number];

/** Columns that hold money and may be split into major and minor units. */
export const MONEY_COLUMN_KINDS: readonly ColumnKind[] = [
  "unit_price",
  "amount",
  "discount",
  "tax",
];

export type TableColumn = {
  key: string;
  /** The heading exactly as printed, for example "QTY". */
  label: string;
  columnKind: ColumnKind;
  /** Share of the table width. All columns add up to 1. */
  widthRatio: number;
  align: TextAlign;
  /** True when the amount is printed as two columns, such as naira and kobo. `label` is the major column. */
  splitMinorUnit: boolean;
  /** Heading of the minor-unit column, for example "K". Only with `splitMinorUnit`. */
  minorLabel?: string;
  provenance: Provenance;
};

export type ItemTable = {
  box: Region;
  columns: TableColumn[];
  rowCount: number;
  showRuledLines: boolean;
  provenance: Provenance;
};

/* ------------------------------ totals ------------------------------ */

export const TOTAL_KINDS = [
  "subtotal",
  "discount",
  "tax",
  "delivery",
  "total",
  "amount_paid",
  "balance",
  "amount_in_words",
  "other",
] as const;
export type TotalKind = (typeof TOTAL_KINDS)[number];

export type TotalLine = ElementBase & {
  label: string;
  totalKind: TotalKind;
};

/* ------------------------------ the definition ------------------------------ */

export type TemplateDefinition = {
  schemaVersion: typeof TEMPLATE_SCHEMA_VERSION;
  documentType: typeof TEMPLATE_DOCUMENT_TYPE;
  name: string;
  page: PageSpec;
  /** ISO 4217 code, for example NGN. */
  currency: string;
  palette: Palette;
  header: HeaderElement[];
  customerFields: CustomerField[];
  itemTable: ItemTable;
  totals: TotalLine[];
  footer: FooterElement[];
};

/* ------------------------------ standard fallback ------------------------------ */

const FALLBACK_PROVENANCE: Provenance = {
  source: "fallback",
  confidence: 1,
  needsConfirmation: false,
};

function fallbackText(
  key: string,
  role: TextRole,
  box: Region,
  content: { text: string } | { binding: Binding },
  style: TextStyle = {},
): TextElement {
  return {
    key,
    kind: "text",
    role,
    ...content,
    box,
    style,
    provenance: FALLBACK_PROVENANCE,
  };
}

function fallbackField(
  key: string,
  label: string,
  fieldKind: CustomerFieldKind,
  required: boolean,
  box: Region,
): CustomerField {
  return { key, label, fieldKind, required, box, provenance: FALLBACK_PROVENANCE };
}

function fallbackColumn(
  key: string,
  label: string,
  columnKind: ColumnKind,
  widthRatio: number,
  align: TextAlign,
): TableColumn {
  return {
    key,
    label,
    columnKind,
    widthRatio,
    align,
    splitMinorUnit: false,
    provenance: FALLBACK_PROVENANCE,
  };
}

/**
 * The standard template used when the AI cannot recreate a sample. It contains
 * no business details: names, addresses and numbers come from bindings, and it
 * has no logo. The vendor can edit it like any other template.
 */
export const FALLBACK_TEMPLATE: TemplateDefinition = {
  schemaVersion: TEMPLATE_SCHEMA_VERSION,
  documentType: TEMPLATE_DOCUMENT_TYPE,
  name: "Standard invoice",
  page: { preset: "a4_portrait" },
  currency: "NGN",
  palette: {
    primary: "#0b1f4b",
    text: "#0f172a",
    background: "#ffffff",
    accent: "#2563eb",
    border: "#e5e7eb",
  },
  header: [
    fallbackText(
      "business_name",
      "business_name",
      { x: 0.05, y: 0.04, w: 0.6, h: 0.06 },
      { binding: "vendor_name" },
      { fontSize: 20, bold: true, align: "left" },
    ),
    fallbackText(
      "business_address",
      "address",
      { x: 0.05, y: 0.1, w: 0.6, h: 0.04 },
      { binding: "vendor_address" },
      { fontSize: 10 },
    ),
    fallbackText(
      "business_phone",
      "phone",
      { x: 0.05, y: 0.14, w: 0.6, h: 0.03 },
      { binding: "vendor_phone" },
      { fontSize: 10 },
    ),
    fallbackText(
      "business_email",
      "email",
      { x: 0.05, y: 0.17, w: 0.6, h: 0.03 },
      { binding: "vendor_email" },
      { fontSize: 10 },
    ),
    fallbackText(
      "document_title",
      "title",
      { x: 0.65, y: 0.04, w: 0.3, h: 0.06 },
      { text: "INVOICE" },
      { fontSize: 20, bold: true, align: "right" },
    ),
    fallbackText(
      "invoice_number",
      "serial_number",
      { x: 0.65, y: 0.1, w: 0.3, h: 0.04 },
      { binding: "invoice_number" },
      { fontSize: 11, align: "right" },
    ),
  ],
  customerFields: [
    fallbackField("customer_name", "Name", "text", true, {
      x: 0.05,
      y: 0.22,
      w: 0.6,
      h: 0.035,
    }),
    fallbackField("customer_address", "Address", "address", false, {
      x: 0.05,
      y: 0.26,
      w: 0.6,
      h: 0.035,
    }),
    fallbackField("customer_phone", "Phone", "phone", false, {
      x: 0.05,
      y: 0.3,
      w: 0.6,
      h: 0.035,
    }),
    fallbackField("invoice_date", "Date", "date", true, {
      x: 0.65,
      y: 0.22,
      w: 0.3,
      h: 0.035,
    }),
  ],
  itemTable: {
    box: { x: 0.05, y: 0.36, w: 0.9, h: 0.46 },
    columns: [
      fallbackColumn("quantity", "Qty", "quantity", 0.1, "center"),
      fallbackColumn("description", "Description", "description", 0.5, "left"),
      fallbackColumn("unit_price", "Rate", "unit_price", 0.2, "right"),
      fallbackColumn("amount", "Amount", "amount", 0.2, "right"),
    ],
    rowCount: 15,
    showRuledLines: true,
    provenance: FALLBACK_PROVENANCE,
  },
  totals: [
    {
      key: "total",
      label: "Total",
      totalKind: "total",
      box: { x: 0.55, y: 0.83, w: 0.4, h: 0.04 },
      provenance: FALLBACK_PROVENANCE,
    },
  ],
  footer: [
    {
      key: "customer_signature",
      kind: "signature_line",
      label: "Customer's signature",
      box: { x: 0.05, y: 0.92, w: 0.4, h: 0.04 },
      provenance: FALLBACK_PROVENANCE,
    },
  ],
};
