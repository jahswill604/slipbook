/**
 * Turns a template definition into plain rows a vendor can read and check. Pure code: the
 * screen renders these rows, so what is shown can be tested without a browser.
 *
 * Nothing is invented here. Text is shown exactly as it is in the definition; everything
 * else is wording for the kind of element.
 */
import {
  pageSizeMm,
  type Binding,
  type ColumnKind,
  type CustomerFieldKind,
  type ElementSource,
  type PagePreset,
  type TemplateDefinition,
  type TextElement,
  type TextRole,
  type TotalKind,
} from "./definition";

export type ReviewRow = {
  key: string;
  title: string;
  detail: string;
  /** Where the element came from. Null for facts that are not elements, such as the page size. */
  source: ElementSource | null;
  needsConfirmation: boolean;
};

export type ReviewSection = { id: string; heading: string; rows: ReviewRow[] };

export const SOURCE_LABELS: Record<ElementSource, string> = {
  seen: "Read from your sample",
  inferred: "Best guess",
  fallback: "Standard layout",
};

const ROLE_LABELS: Record<TextRole, string> = {
  title: "Title",
  business_name: "Business name",
  tagline: "Tagline",
  address: "Address",
  phone: "Phone number",
  email: "Email",
  serial_number: "Invoice number",
  fixed_text: "Printed wording",
  other: "Other text",
};

const BINDING_LABELS: Record<Binding, string> = {
  vendor_name: "business name",
  vendor_address: "business address",
  vendor_phone: "business phone number",
  vendor_email: "business email",
  invoice_number: "invoice number",
};

const FIELD_KIND_LABELS: Record<CustomerFieldKind, string> = {
  text: "Text",
  address: "Address",
  date: "Date",
  phone: "Phone number",
  email: "Email",
};

const COLUMN_KIND_LABELS: Record<ColumnKind, string> = {
  quantity: "Quantity",
  description: "Description",
  unit_price: "Unit price",
  amount: "Amount",
  discount: "Discount",
  tax: "Tax",
  other: "Other",
};

const TOTAL_KIND_LABELS: Record<TotalKind, string> = {
  subtotal: "Subtotal",
  discount: "Discount",
  tax: "Tax",
  delivery: "Delivery",
  total: "Total",
  amount_paid: "Amount paid",
  balance: "Balance",
  amount_in_words: "Amount in words",
  other: "Other",
};

const PAGE_LABELS: Record<Exclude<PagePreset, "custom">, string> = {
  a4_portrait: "A4 portrait",
  a4_landscape: "A4 landscape",
  a5_portrait: "A5 portrait",
  a5_landscape: "A5 landscape",
};

function textRow(element: TextElement): ReviewRow {
  const detail =
    element.text !== undefined
      ? element.text
      : `Filled in from your ${element.binding ? BINDING_LABELS[element.binding] : "details"}`;
  return {
    key: element.key,
    title: ROLE_LABELS[element.role],
    detail,
    source: element.provenance.source,
    needsConfirmation: element.provenance.needsConfirmation,
  };
}

function pageLabel(definition: TemplateDefinition): string {
  if (definition.page.preset !== "custom") return PAGE_LABELS[definition.page.preset];
  const { widthMm, heightMm } = pageSizeMm(definition.page);
  return `${widthMm} × ${heightMm} mm`;
}

export function describeDefinition(definition: TemplateDefinition): ReviewSection[] {
  const overview: ReviewSection = {
    id: "overview",
    heading: "Overview",
    rows: [
      { key: "name", title: "Name", detail: definition.name, source: null, needsConfirmation: false },
      { key: "page", title: "Page", detail: pageLabel(definition), source: null, needsConfirmation: false },
      {
        key: "currency",
        title: "Currency",
        detail: `${definition.currency}. Check this is your currency: it is a default when none is printed on the invoice.`,
        source: null,
        needsConfirmation: false,
      },
    ],
  };

  const header: ReviewSection = {
    id: "header",
    heading: "Header",
    rows: definition.header.map((element) =>
      element.kind === "logo"
        ? {
            key: element.key,
            title: "Logo",
            detail: "Taken from a marked area of your sample",
            source: element.provenance.source,
            needsConfirmation: element.provenance.needsConfirmation,
          }
        : textRow(element),
    ),
  };

  const customer: ReviewSection = {
    id: "customer",
    heading: "Customer details",
    rows: definition.customerFields.map((field) => ({
      key: field.key,
      title: field.label,
      detail: `${FIELD_KIND_LABELS[field.fieldKind]}${field.required ? ", required" : ""}`,
      source: field.provenance.source,
      needsConfirmation: field.provenance.needsConfirmation,
    })),
  };

  const table = definition.itemTable;
  const items: ReviewSection = {
    id: "items",
    heading: "Item table",
    rows: [
      {
        key: "itemTable",
        title: "Table",
        detail: `${table.rowCount} rows, ${table.columns.length} columns${table.showRuledLines ? ", ruled lines" : ""}`,
        source: table.provenance.source,
        needsConfirmation: table.provenance.needsConfirmation,
      },
      ...table.columns.map((column) => ({
        key: column.key,
        title:
          column.splitMinorUnit && column.minorLabel
            ? `${column.label} (${column.minorLabel})`
            : column.label,
        detail: `${COLUMN_KIND_LABELS[column.columnKind]}, ${Math.round(column.widthRatio * 100)}% of the width${column.splitMinorUnit ? ", amount printed in two parts" : ""}`,
        source: column.provenance.source,
        needsConfirmation: column.provenance.needsConfirmation,
      })),
    ],
  };

  const totals: ReviewSection = {
    id: "totals",
    heading: "Totals",
    rows: definition.totals.map((line) => ({
      key: line.key,
      title: line.label,
      detail: TOTAL_KIND_LABELS[line.totalKind],
      source: line.provenance.source,
      needsConfirmation: line.provenance.needsConfirmation,
    })),
  };

  const footer: ReviewSection = {
    id: "footer",
    heading: "Footer",
    rows: definition.footer.map((element) =>
      element.kind === "signature_line"
        ? {
            key: element.key,
            title: element.label,
            detail: "Signature line",
            source: element.provenance.source,
            needsConfirmation: element.provenance.needsConfirmation,
          }
        : textRow(element),
    ),
  };

  return [overview, header, customer, items, totals, footer];
}

/** How many rows the vendor is asked to check. */
export function countNeedingConfirmation(sections: ReviewSection[]): number {
  return sections.reduce(
    (sum, section) => sum + section.rows.filter((row) => row.needsConfirmation).length,
    0,
  );
}
