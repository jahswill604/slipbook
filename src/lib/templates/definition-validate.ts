/**
 * Validator for template definitions. The input is untrusted (model output or a
 * vendor edit), so every field is checked and the result is rebuilt from the
 * known fields only. Unknown properties are dropped, not copied.
 *
 * Issue messages name a field and a problem. They never contain the offending
 * value, because the value may be document text.
 */
import {
  BINDINGS,
  COLUMN_KINDS,
  CUSTOMER_FIELD_KINDS,
  ELEMENT_SOURCES,
  FONT_FAMILIES,
  LIMITS,
  MONEY_COLUMN_KINDS,
  PAGE_PRESETS,
  TEMPLATE_DOCUMENT_TYPE,
  TEMPLATE_SCHEMA_VERSION,
  TEXT_ALIGNS,
  TEXT_ROLES,
  TOTAL_KINDS,
} from "./definition";
import type {
  Binding,
  CustomerField,
  FooterElement,
  HeaderElement,
  ItemTable,
  LogoElement,
  PageSpec,
  Palette,
  Provenance,
  Region,
  SignatureElement,
  TableColumn,
  TemplateDefinition,
  TextElement,
  TextStyle,
  TotalLine,
} from "./definition";
import type { ValidationResult } from "@/integrations/ai/types";

export type DefinitionIssue = { path: string; message: string };

export type DefinitionResult =
  | {
      ok: true;
      definition: TemplateDefinition;
      /** Keys of elements the vendor must confirm before approving. */
      flaggedKeys: string[];
    }
  | { ok: false; issues: DefinitionIssue[] };

type Ctx = {
  issues: DefinitionIssue[];
  keys: Set<string>;
  flagged: string[];
  elements: number;
};

type Obj = Record<string, unknown>;

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;
const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const LINK_PATTERN = /\b(?:https?|ftp|file|javascript|data|vbscript|mailto):/i;
const WWW_PATTERN = /\bwww\./i;
const EDGE_TOLERANCE = 1e-9;

/* ------------------------------ small helpers ------------------------------ */

function add(ctx: Ctx, path: string, message: string): void {
  if (ctx.issues.length < LIMITS.maxIssues) ctx.issues.push({ path, message });
}

function isRecord(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Own property only. `null` counts as absent, because the AI prompt asks for null when unsure. */
function get(obj: Obj, field: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(obj, field)) return undefined;
  const value = obj[field];
  return value === null ? undefined : value;
}

function join(path: string, field: string): string {
  return path === "" ? field : `${path}.${field}`;
}

function isInvisible(code: number): boolean {
  return (
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/**
 * Text that will be drawn into a PDF: control characters become spaces,
 * invisible and direction-changing characters are removed, and spaces are
 * collapsed.
 */
export function cleanText(raw: string): string {
  let out = "";
  for (const ch of raw.normalize("NFC")) {
    const code = ch.codePointAt(0) ?? 0;
    if (isInvisible(code)) continue;
    out += code < 32 || (code >= 127 && code <= 159) ? " " : ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

function readText(
  ctx: Ctx,
  value: unknown,
  path: string,
  maxLength: number,
): string | undefined {
  if (typeof value !== "string") {
    add(ctx, path, "must be text");
    return undefined;
  }
  const text = cleanText(value);
  if (text === "") {
    add(ctx, path, "must not be empty");
    return undefined;
  }
  if (text.length > maxLength) {
    add(ctx, path, `is longer than ${maxLength} characters`);
    return undefined;
  }
  if (text.includes("<") || text.includes(">")) {
    add(ctx, path, "must not contain markup characters");
    return undefined;
  }
  if (LINK_PATTERN.test(text) || WWW_PATTERN.test(text)) {
    add(ctx, path, "must not contain links");
    return undefined;
  }
  return text;
}

function readEnum<T extends string>(
  ctx: Ctx,
  obj: Obj,
  field: string,
  path: string,
  allowed: readonly T[],
): T | undefined {
  const value = get(obj, field);
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  add(ctx, join(path, field), `must be one of: ${allowed.join(", ")}`);
  return undefined;
}

function readOptionalEnum<T extends string>(
  ctx: Ctx,
  obj: Obj,
  field: string,
  path: string,
  allowed: readonly T[],
): T | undefined {
  if (get(obj, field) === undefined) return undefined;
  return readEnum(ctx, obj, field, path, allowed);
}

function readNumber(
  ctx: Ctx,
  obj: Obj,
  field: string,
  path: string,
  min: number,
  max: number,
): number | undefined {
  const value = get(obj, field);
  if (typeof value !== "number" || !Number.isFinite(value)) {
    add(ctx, join(path, field), "must be a number");
    return undefined;
  }
  if (value < min || value > max) {
    add(ctx, join(path, field), `must be between ${min} and ${max}`);
    return undefined;
  }
  return value;
}

function readOptionalBoolean(
  ctx: Ctx,
  obj: Obj,
  field: string,
  path: string,
  fallback: boolean,
): boolean {
  const value = get(obj, field);
  if (value === undefined) return fallback;
  if (typeof value === "boolean") return value;
  add(ctx, join(path, field), "must be true or false");
  return fallback;
}

function readHex(ctx: Ctx, value: unknown, path: string): string | undefined {
  if (typeof value === "string" && HEX_PATTERN.test(value)) return value.toLowerCase();
  add(ctx, path, "must be a hex colour such as #0b1f4b");
  return undefined;
}

function readList(
  ctx: Ctx,
  root: Obj,
  path: string,
  field: string,
  max: number,
  min: number,
): unknown[] | undefined {
  const where = join(path, field);
  const value = get(root, field);
  if (!Array.isArray(value)) {
    add(ctx, where, "must be a list");
    return undefined;
  }
  if (value.length > max) {
    add(ctx, where, `has ${value.length} entries; the limit is ${max}`);
    return undefined;
  }
  if (value.length < min) {
    add(ctx, where, `needs at least ${min} ${min === 1 ? "entry" : "entries"}`);
    return undefined;
  }
  return value;
}

/* ------------------------------ shared pieces ------------------------------ */

function readRegion(ctx: Ctx, value: unknown, path: string): Region | undefined {
  if (!isRecord(value)) {
    add(ctx, path, "must be an object with x, y, w and h");
    return undefined;
  }
  const x = readNumber(ctx, value, "x", path, 0, 1);
  const y = readNumber(ctx, value, "y", path, 0, 1);
  const w = readNumber(ctx, value, "w", path, 0.001, 1);
  const h = readNumber(ctx, value, "h", path, 0.001, 1);
  if (x === undefined || y === undefined || w === undefined || h === undefined) {
    return undefined;
  }
  if (x + w > 1 + EDGE_TOLERANCE || y + h > 1 + EDGE_TOLERANCE) {
    add(ctx, path, "extends past the edge of the page");
    return undefined;
  }
  return { x, y, w, h };
}

function readKey(ctx: Ctx, obj: Obj, path: string): string | undefined {
  const value = get(obj, "key");
  if (typeof value !== "string" || !KEY_PATTERN.test(value)) {
    add(
      ctx,
      join(path, "key"),
      "must start with a lowercase letter and use only lowercase letters, digits and underscores (40 characters at most)",
    );
    return undefined;
  }
  if (ctx.keys.has(value)) {
    add(ctx, join(path, "key"), "is used more than once");
    return undefined;
  }
  ctx.keys.add(value);
  return value;
}

function readProvenance(
  ctx: Ctx,
  value: unknown,
  path: string,
): Provenance | undefined {
  if (!isRecord(value)) {
    add(ctx, path, "must be an object with source and confidence");
    return undefined;
  }
  const source = readEnum(ctx, value, "source", path, ELEMENT_SOURCES);
  const confidence = readNumber(ctx, value, "confidence", path, 0, 1);
  const declared = readOptionalBoolean(ctx, value, "needsConfirmation", path, false);

  const regionValue = get(value, "sourceRegion");
  let sourceRegion: Region | undefined;
  if (regionValue !== undefined) {
    sourceRegion = readRegion(ctx, regionValue, join(path, "sourceRegion"));
  } else if (source === "seen") {
    add(
      ctx,
      join(path, "sourceRegion"),
      "is required for anything seen on the sample",
    );
  }
  if (source === undefined || confidence === undefined) return undefined;

  const needsConfirmation =
    declared || source === "inferred" || confidence < LIMITS.confidenceThreshold;
  return {
    source,
    confidence,
    needsConfirmation,
    ...(sourceRegion ? { sourceRegion } : {}),
  };
}

type Base = { key: string; box: Region; provenance: Provenance };

/** key, box and provenance, shared by every placed element. */
function readBase(ctx: Ctx, raw: Obj, path: string): Base | undefined {
  ctx.elements += 1;
  const key = readKey(ctx, raw, path);
  const box = readRegion(ctx, get(raw, "box"), join(path, "box"));
  const provenance = readProvenance(ctx, get(raw, "provenance"), join(path, "provenance"));
  if (key === undefined || box === undefined || provenance === undefined) {
    return undefined;
  }
  if (provenance.needsConfirmation) ctx.flagged.push(key);
  return { key, box, provenance };
}

function readStyle(ctx: Ctx, value: unknown, path: string): TextStyle {
  if (value === undefined) return {};
  if (!isRecord(value)) {
    add(ctx, path, "must be an object");
    return {};
  }
  const style: TextStyle = {};
  if (get(value, "fontSize") !== undefined) {
    const size = readNumber(
      ctx,
      value,
      "fontSize",
      path,
      LIMITS.fontSizePt.min,
      LIMITS.fontSizePt.max,
    );
    if (size !== undefined) style.fontSize = size;
  }
  if (get(value, "bold") !== undefined) {
    style.bold = readOptionalBoolean(ctx, value, "bold", path, false);
  }
  if (get(value, "italic") !== undefined) {
    style.italic = readOptionalBoolean(ctx, value, "italic", path, false);
  }
  const align = readOptionalEnum(ctx, value, "align", path, TEXT_ALIGNS);
  if (align) style.align = align;
  const fontFamily = readOptionalEnum(ctx, value, "fontFamily", path, FONT_FAMILIES);
  if (fontFamily) style.fontFamily = fontFamily;
  if (get(value, "color") !== undefined) {
    const color = readHex(ctx, get(value, "color"), join(path, "color"));
    if (color) style.color = color;
  }
  return style;
}

/* ------------------------------ elements ------------------------------ */

function readTextElement(ctx: Ctx, raw: Obj, path: string): TextElement | undefined {
  const base = readBase(ctx, raw, path);
  const role = readEnum(ctx, raw, "role", path, TEXT_ROLES);
  const rawText = get(raw, "text");
  const rawBinding = get(raw, "binding");

  let text: string | undefined;
  let binding: Binding | undefined;
  if (rawText !== undefined && rawBinding !== undefined) {
    add(ctx, path, "must have either text or a binding, not both");
  } else if (rawText === undefined && rawBinding === undefined) {
    add(ctx, path, "needs text copied from the invoice or a binding");
  } else if (rawText !== undefined) {
    text = readText(ctx, rawText, join(path, "text"), LIMITS.maxTextLength);
  } else {
    binding = readEnum(ctx, raw, "binding", path, BINDINGS);
  }
  const style = readStyle(ctx, get(raw, "style"), join(path, "style"));

  if (!base || !role) return undefined;
  if (text === undefined && binding === undefined) return undefined;
  return {
    kind: "text",
    role,
    ...(text !== undefined ? { text } : {}),
    ...(binding !== undefined ? { binding } : {}),
    style,
    ...base,
  };
}

function readLogo(ctx: Ctx, raw: Obj, path: string): LogoElement | undefined {
  const base = readBase(ctx, raw, path);
  if (!base) return undefined;
  if (base.provenance.source !== "seen") {
    add(
      ctx,
      join(path, "provenance.source"),
      "a logo must be a region seen on the sample, never generated",
    );
    return undefined;
  }
  return { kind: "logo", ...base };
}

function readSignature(
  ctx: Ctx,
  raw: Obj,
  path: string,
): SignatureElement | undefined {
  const base = readBase(ctx, raw, path);
  const label = readText(ctx, get(raw, "label"), join(path, "label"), LIMITS.maxLabelLength);
  if (!base || label === undefined) return undefined;
  return { kind: "signature_line", label, ...base };
}

function readHeaderItem(ctx: Ctx, item: Obj, path: string): HeaderElement | undefined {
  const kind = get(item, "kind");
  if (kind === "text") return readTextElement(ctx, item, path);
  if (kind === "logo") return readLogo(ctx, item, path);
  add(ctx, join(path, "kind"), "must be one of: text, logo");
  return undefined;
}

function readFooterItem(ctx: Ctx, item: Obj, path: string): FooterElement | undefined {
  const kind = get(item, "kind");
  if (kind === "text") return readTextElement(ctx, item, path);
  if (kind === "signature_line") return readSignature(ctx, item, path);
  add(ctx, join(path, "kind"), "must be one of: text, signature_line");
  return undefined;
}

function readHeader(ctx: Ctx, root: Obj): HeaderElement[] | undefined {
  const list = readList(ctx, root, "", "header", LIMITS.maxHeaderElements, 0);
  if (!list) return undefined;
  const out: HeaderElement[] = [];
  list.forEach((item, index) => {
    const path = `header[${index}]`;
    if (!isRecord(item)) {
      add(ctx, path, "must be an object");
      return;
    }
    const element = readHeaderItem(ctx, item, path);
    if (element) out.push(element);
  });
  return out;
}

function readFooter(ctx: Ctx, root: Obj): FooterElement[] | undefined {
  const list = readList(ctx, root, "", "footer", LIMITS.maxFooterElements, 0);
  if (!list) return undefined;
  const out: FooterElement[] = [];
  list.forEach((item, index) => {
    const path = `footer[${index}]`;
    if (!isRecord(item)) {
      add(ctx, path, "must be an object");
      return;
    }
    const element = readFooterItem(ctx, item, path);
    if (element) out.push(element);
  });
  return out;
}

function readCustomerFields(ctx: Ctx, root: Obj): CustomerField[] | undefined {
  const list = readList(ctx, root, "", "customerFields", LIMITS.maxCustomerFields, 0);
  if (!list) return undefined;
  const out: CustomerField[] = [];
  list.forEach((item, index) => {
    const path = `customerFields[${index}]`;
    if (!isRecord(item)) {
      add(ctx, path, "must be an object");
      return;
    }
    const base = readBase(ctx, item, path);
    const label = readText(ctx, get(item, "label"), join(path, "label"), LIMITS.maxLabelLength);
    const fieldKind = readEnum(ctx, item, "fieldKind", path, CUSTOMER_FIELD_KINDS);
    const required = readOptionalBoolean(ctx, item, "required", path, false);
    if (base && label !== undefined && fieldKind) {
      out.push({ label, fieldKind, required, ...base });
    }
  });
  return out;
}

function readTotals(ctx: Ctx, root: Obj): TotalLine[] | undefined {
  const list = readList(ctx, root, "", "totals", LIMITS.maxTotalLines, 1);
  if (!list) return undefined;
  const out: TotalLine[] = [];
  list.forEach((item, index) => {
    const path = `totals[${index}]`;
    if (!isRecord(item)) {
      add(ctx, path, "must be an object");
      return;
    }
    const base = readBase(ctx, item, path);
    const label = readText(ctx, get(item, "label"), join(path, "label"), LIMITS.maxLabelLength);
    const totalKind = readEnum(ctx, item, "totalKind", path, TOTAL_KINDS);
    if (base && label !== undefined && totalKind) {
      out.push({ label, totalKind, ...base });
    }
  });
  if (out.length === list.length && !out.some((line) => line.totalKind === "total")) {
    add(ctx, "totals", "must include a line of kind total");
  }
  return out;
}

function readColumn(ctx: Ctx, raw: unknown, path: string): TableColumn | undefined {
  if (!isRecord(raw)) {
    add(ctx, path, "must be an object");
    return undefined;
  }
  ctx.elements += 1;
  const key = readKey(ctx, raw, path);
  const label = readText(ctx, get(raw, "label"), join(path, "label"), LIMITS.maxLabelLength);
  const columnKind = readEnum(ctx, raw, "columnKind", path, COLUMN_KINDS);
  const widthRatio = readNumber(ctx, raw, "widthRatio", path, 0.02, 1);
  const align = readOptionalEnum(ctx, raw, "align", path, TEXT_ALIGNS) ?? "left";
  const splitMinorUnit = readOptionalBoolean(ctx, raw, "splitMinorUnit", path, false);
  const provenance = readProvenance(ctx, get(raw, "provenance"), join(path, "provenance"));

  let minorLabel: string | undefined;
  if (splitMinorUnit) {
    if (columnKind && !MONEY_COLUMN_KINDS.includes(columnKind)) {
      add(ctx, join(path, "splitMinorUnit"), "only applies to money columns");
    }
    if (get(raw, "minorLabel") !== undefined) {
      minorLabel = readText(
        ctx,
        get(raw, "minorLabel"),
        join(path, "minorLabel"),
        LIMITS.maxLabelLength,
      );
    }
  } else if (get(raw, "minorLabel") !== undefined) {
    add(ctx, join(path, "minorLabel"), "is only allowed with splitMinorUnit");
  }

  if (!key || label === undefined || !columnKind || widthRatio === undefined || !provenance) {
    return undefined;
  }
  if (provenance.needsConfirmation) ctx.flagged.push(key);
  return {
    key,
    label,
    columnKind,
    widthRatio,
    align,
    splitMinorUnit,
    ...(minorLabel !== undefined ? { minorLabel } : {}),
    provenance,
  };
}

function readItemTable(ctx: Ctx, root: Obj): ItemTable | undefined {
  const raw = get(root, "itemTable");
  if (!isRecord(raw)) {
    add(ctx, "itemTable", "must be an object");
    return undefined;
  }
  const path = "itemTable";
  const box = readRegion(ctx, get(raw, "box"), join(path, "box"));
  const provenance = readProvenance(ctx, get(raw, "provenance"), join(path, "provenance"));
  const rowCount = readNumber(ctx, raw, "rowCount", path, LIMITS.minRows, LIMITS.maxRows);
  if (rowCount !== undefined && !Number.isInteger(rowCount)) {
    add(ctx, join(path, "rowCount"), "must be a whole number");
  }
  const showRuledLines = readOptionalBoolean(ctx, raw, "showRuledLines", path, true);

  const list = readList(ctx, raw, path, "columns", LIMITS.maxColumns, 1);
  const columns: TableColumn[] = [];
  if (list) {
    list.forEach((item, index) => {
      const column = readColumn(ctx, item, `${path}.columns[${index}]`);
      if (column) columns.push(column);
    });
    if (columns.length === list.length) {
      const total = columns.reduce((sum, column) => sum + column.widthRatio, 0);
      if (Math.abs(total - 1) > LIMITS.columnWidthTolerance) {
        add(ctx, join(path, "columns"), "widthRatio values must add up to 1");
      }
    }
  }
  if (provenance?.needsConfirmation) ctx.flagged.push("itemTable");
  if (!box || !provenance || rowCount === undefined || !list) return undefined;
  return { box, columns, rowCount, showRuledLines, provenance };
}

/* ------------------------------ page, palette, top level ------------------------------ */

function readPage(ctx: Ctx, root: Obj): PageSpec | undefined {
  const raw = get(root, "page");
  if (!isRecord(raw)) {
    add(ctx, "page", "must be an object");
    return undefined;
  }
  const preset = readEnum(ctx, raw, "preset", "page", PAGE_PRESETS);
  if (!preset) return undefined;
  const { min, max } = LIMITS.customPageMm;
  if (preset === "custom") {
    const widthMm = readNumber(ctx, raw, "widthMm", "page", min, max);
    const heightMm = readNumber(ctx, raw, "heightMm", "page", min, max);
    if (widthMm === undefined || heightMm === undefined) return undefined;
    return { preset, widthMm, heightMm };
  }
  if (get(raw, "widthMm") !== undefined || get(raw, "heightMm") !== undefined) {
    add(ctx, "page", "widthMm and heightMm are only allowed with the custom preset");
    return undefined;
  }
  return { preset };
}

function readPalette(ctx: Ctx, root: Obj): Palette | undefined {
  const raw = get(root, "palette");
  if (!isRecord(raw)) {
    add(ctx, "palette", "must be an object");
    return undefined;
  }
  const primary = readHex(ctx, get(raw, "primary"), "palette.primary");
  const text = readHex(ctx, get(raw, "text"), "palette.text");
  const background = readHex(ctx, get(raw, "background"), "palette.background");
  const accent =
    get(raw, "accent") !== undefined
      ? readHex(ctx, get(raw, "accent"), "palette.accent")
      : undefined;
  const border =
    get(raw, "border") !== undefined
      ? readHex(ctx, get(raw, "border"), "palette.border")
      : undefined;
  if (!primary || !text || !background) return undefined;
  return {
    primary,
    text,
    background,
    ...(accent ? { accent } : {}),
    ...(border ? { border } : {}),
  };
}

/** Checks untrusted input and returns a rebuilt, safe definition or field-level issues. */
export function validateTemplateDefinition(input: unknown): DefinitionResult {
  const ctx: Ctx = { issues: [], keys: new Set(), flagged: [], elements: 0 };
  if (!isRecord(input)) {
    return { ok: false, issues: [{ path: "", message: "must be an object" }] };
  }

  if (get(input, "schemaVersion") !== TEMPLATE_SCHEMA_VERSION) {
    add(
      ctx,
      "schemaVersion",
      `must be ${TEMPLATE_SCHEMA_VERSION}; this build does not understand other versions`,
    );
  }
  if (get(input, "documentType") !== TEMPLATE_DOCUMENT_TYPE) {
    add(ctx, "documentType", `must be ${TEMPLATE_DOCUMENT_TYPE}`);
  }

  const name = readText(ctx, get(input, "name"), "name", LIMITS.maxNameLength);
  const page = readPage(ctx, input);
  const currencyValue = get(input, "currency");
  let currency: string | undefined;
  if (typeof currencyValue === "string" && CURRENCY_PATTERN.test(currencyValue)) {
    currency = currencyValue;
  } else {
    add(ctx, "currency", "must be a three-letter currency code such as NGN");
  }
  const palette = readPalette(ctx, input);
  const header = readHeader(ctx, input);
  const customerFields = readCustomerFields(ctx, input);
  const itemTable = readItemTable(ctx, input);
  const totals = readTotals(ctx, input);
  const footer = readFooter(ctx, input);

  if (ctx.elements > LIMITS.maxElements) {
    add(ctx, "", `has ${ctx.elements} elements; the limit is ${LIMITS.maxElements}`);
  }

  if (
    ctx.issues.length > 0 ||
    name === undefined ||
    !page ||
    currency === undefined ||
    !palette ||
    !header ||
    !customerFields ||
    !itemTable ||
    !totals ||
    !footer
  ) {
    if (ctx.issues.length === 0) add(ctx, "", "is not a complete template definition");
    return { ok: false, issues: ctx.issues };
  }

  return {
    ok: true,
    flaggedKeys: ctx.flagged,
    definition: {
      schemaVersion: TEMPLATE_SCHEMA_VERSION,
      documentType: TEMPLATE_DOCUMENT_TYPE,
      name,
      page,
      currency,
      palette,
      header,
      customerFields,
      itemTable,
      totals,
      footer,
    },
  };
}

/** Plugs the validator into the AI adapter's `validate` hook. */
export function validateForAdapter(
  data: unknown,
): ValidationResult<TemplateDefinition> {
  const result = validateTemplateDefinition(data);
  if (result.ok) return { ok: true, value: result.definition };
  return {
    ok: false,
    issues: result.issues.map((issue) =>
      issue.path === "" ? issue.message : `${issue.path}: ${issue.message}`,
    ),
  };
}
