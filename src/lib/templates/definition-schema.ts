/**
 * JSON Schema for the template definition, sent to the AI adapter as
 * `jsonSchema`. It guides the model's output only. The real check is
 * `validateTemplateDefinition`, because the model's output is untrusted.
 *
 * Built from the same constants as the types, so the lists cannot drift apart.
 */
import {
  BINDINGS,
  COLUMN_KINDS,
  CUSTOMER_FIELD_KINDS,
  ELEMENT_SOURCES,
  FONT_FAMILIES,
  LIMITS,
  PAGE_PRESETS,
  TEMPLATE_DOCUMENT_TYPE,
  TEMPLATE_SCHEMA_VERSION,
  TEXT_ALIGNS,
  TEXT_ROLES,
  TOTAL_KINDS,
} from "./definition";

type Schema = Record<string, unknown>;

const fraction = (minimum = 0): Schema => ({ type: "number", minimum, maximum: 1 });

const region: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["x", "y", "w", "h"],
  properties: { x: fraction(), y: fraction(), w: fraction(0.001), h: fraction(0.001) },
  description: "Rectangle as fractions of the page width and height, between 0 and 1.",
};

const provenance: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["source", "confidence"],
  properties: {
    source: { type: "string", enum: [...ELEMENT_SOURCES] },
    confidence: fraction(),
    needsConfirmation: { type: "boolean" },
    sourceRegion: region,
  },
  description:
    "Use source seen only for what is visible on the sample, with its sourceRegion in the sample image. Use inferred when unsure. Lower the confidence when the text is hard to read.",
};

const hex: Schema = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
const key: Schema = { type: "string", pattern: "^[a-z][a-z0-9_]{0,39}$" };
const label = (): Schema => ({ type: "string", maxLength: LIMITS.maxLabelLength });

const style: Schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    fontSize: {
      type: "number",
      minimum: LIMITS.fontSizePt.min,
      maximum: LIMITS.fontSizePt.max,
    },
    bold: { type: "boolean" },
    italic: { type: "boolean" },
    align: { type: "string", enum: [...TEXT_ALIGNS] },
    fontFamily: { type: "string", enum: [...FONT_FAMILIES] },
    color: hex,
  },
};

/** One flat shape for header and footer items, so the model has a single form to fill in. */
function elementSchema(kinds: readonly string[], max: number): Schema {
  return {
    type: "array",
    maxItems: max,
    items: {
      type: "object",
      required: ["key", "kind", "box", "provenance"],
      properties: {
        key,
        kind: { type: "string", enum: [...kinds] },
        box: region,
        provenance,
        role: { type: "string", enum: [...TEXT_ROLES] },
        text: {
          type: "string",
          maxLength: LIMITS.maxTextLength,
          description:
            "Text copied exactly as printed. Omit when unsure. Never invent text, and never include links.",
        },
        binding: {
          type: "string",
          enum: [...BINDINGS],
          description:
            "Use invoice_number for a printed serial number instead of copying its digits. Use a vendor binding for the business's own details when they must come from the profile. Set either text or binding, not both.",
        },
        style,
        label: label(),
      },
    },
  };
}

export const TEMPLATE_DEFINITION_JSON_SCHEMA: Schema = {
  type: "object",
  additionalProperties: false,
  required: [
    "schemaVersion",
    "documentType",
    "name",
    "page",
    "currency",
    "palette",
    "header",
    "customerFields",
    "itemTable",
    "totals",
    "footer",
  ],
  properties: {
    schemaVersion: { type: "integer", enum: [TEMPLATE_SCHEMA_VERSION] },
    documentType: { type: "string", enum: [TEMPLATE_DOCUMENT_TYPE] },
    name: { type: "string", maxLength: LIMITS.maxNameLength },
    page: {
      type: "object",
      required: ["preset"],
      properties: {
        preset: { type: "string", enum: [...PAGE_PRESETS] },
        widthMm: {
          type: "number",
          minimum: LIMITS.customPageMm.min,
          maximum: LIMITS.customPageMm.max,
        },
        heightMm: {
          type: "number",
          minimum: LIMITS.customPageMm.min,
          maximum: LIMITS.customPageMm.max,
        },
      },
    },
    currency: { type: "string", pattern: "^[A-Z]{3}$" },
    palette: {
      type: "object",
      required: ["primary", "text", "background"],
      properties: {
        primary: hex,
        text: hex,
        background: hex,
        accent: hex,
        border: hex,
      },
    },
    header: elementSchema(["text", "logo"], LIMITS.maxHeaderElements),
    customerFields: {
      type: "array",
      maxItems: LIMITS.maxCustomerFields,
      items: {
        type: "object",
        required: ["key", "label", "fieldKind", "box", "provenance"],
        properties: {
          key,
          label: label(),
          fieldKind: { type: "string", enum: [...CUSTOMER_FIELD_KINDS] },
          required: { type: "boolean" },
          box: region,
          provenance,
        },
      },
    },
    itemTable: {
      type: "object",
      required: ["box", "columns", "rowCount", "provenance"],
      properties: {
        box: region,
        rowCount: { type: "integer", minimum: LIMITS.minRows, maximum: LIMITS.maxRows },
        showRuledLines: { type: "boolean" },
        provenance,
        columns: {
          type: "array",
          minItems: 1,
          maxItems: LIMITS.maxColumns,
          description: "widthRatio values must add up to 1.",
          items: {
            type: "object",
            required: ["key", "label", "columnKind", "widthRatio", "provenance"],
            properties: {
              key,
              label: label(),
              columnKind: { type: "string", enum: [...COLUMN_KINDS] },
              widthRatio: { type: "number", minimum: 0.02, maximum: 1 },
              align: { type: "string", enum: [...TEXT_ALIGNS] },
              splitMinorUnit: {
                type: "boolean",
                description:
                  "True when an amount is printed as two columns, such as naira and kobo.",
              },
              minorLabel: label(),
              provenance,
            },
          },
        },
      },
    },
    totals: {
      type: "array",
      minItems: 1,
      maxItems: LIMITS.maxTotalLines,
      items: {
        type: "object",
        required: ["key", "label", "totalKind", "box", "provenance"],
        properties: {
          key,
          label: label(),
          totalKind: { type: "string", enum: [...TOTAL_KINDS] },
          box: region,
          provenance,
        },
      },
    },
    footer: elementSchema(["text", "signature_line"], LIMITS.maxFooterElements),
  },
};
