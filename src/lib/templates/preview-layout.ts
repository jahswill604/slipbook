import {
  pageSizeMm,
  type Binding,
  type FontFamily,
  type Region,
  type TemplateDefinition,
  type TextAlign,
  type TextStyle,
} from "./definition";

/**
 * Turns a template definition into plain drawing instructions (text, lines, boxes) in
 * millimetres on the page. The preview component only draws what this returns, so the
 * geometry can be tested without a browser. Nothing here reads a database or calls an AI.
 *
 * Text is never invented: it is the text in the definition, a value the caller passes for
 * a binding, or a clearly marked placeholder such as "Your business name".
 */

export const BINDING_PLACEHOLDERS: Record<Binding, string> = {
  vendor_name: "Your business name",
  vendor_address: "Your address",
  vendor_phone: "Your phone",
  vendor_email: "Your email",
  invoice_number: "No. 0000",
};

export type PreviewValues = Partial<Record<Binding, string>>;

export type PreviewText = {
  key: string;
  x: number;
  y: number;
  text: string;
  fontSizeMm: number;
  bold: boolean;
  italic: boolean;
  anchor: "start" | "middle" | "end";
  fontFamily: string;
  color: string | null;
  /** True when the text is a stand-in, not read from the sample or the vendor profile. */
  placeholder: boolean;
};

export type PreviewLine = {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
};

export type PreviewRect = {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "table" | "tableHeader" | "logo" | "flag";
};

export type PreviewLayout = {
  widthMm: number;
  heightMm: number;
  colors: { primary: string; text: string; background: string; border: string };
  texts: PreviewText[];
  lines: PreviewLine[];
  rects: PreviewRect[];
};

const MM_PER_PT = 0.3528;
const MIN_FONT_MM = 1.4;
/** Average character width as a share of the font size. */
const CHAR_WIDTH = 0.55;
const HEX_COLOUR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const DEFAULT_COLORS = {
  primary: "#0b1f4b",
  text: "#0f172a",
  background: "#ffffff",
  border: "#cbd5e1",
};

const FONT_STACKS: Record<FontFamily, string> = {
  sans: "Inter, system-ui, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  script: "'Brush Script MT', cursive",
  mono: "ui-monospace, Menlo, monospace",
};

type Box = { x: number; y: number; w: number; h: number };

const round = (n: number) => Math.round(n * 1000) / 1000;

function safeColour(value: string | undefined, fallback: string): string {
  return value !== undefined && HEX_COLOUR.test(value) ? value : fallback;
}

function toMm(region: Region, widthMm: number, heightMm: number): Box {
  return {
    x: round(region.x * widthMm),
    y: round(region.y * heightMm),
    w: round(region.w * widthMm),
    h: round(region.h * heightMm),
  };
}

/** The font size that fits the box: the wanted size, shrunk for a short box or a long line. */
function fitFontMm(text: string, wantedMm: number, box: Box): number {
  let size = Math.min(wantedMm, box.h * 0.85);
  if (text.length > 0 && text.length * size * CHAR_WIDTH > box.w) {
    size = box.w / (text.length * CHAR_WIDTH);
  }
  return round(Math.max(MIN_FONT_MM, size));
}

function anchorFor(align: TextAlign | undefined): "start" | "middle" | "end" {
  if (align === "center") return "middle";
  if (align === "right") return "end";
  return "start";
}

function anchorX(box: Box, anchor: "start" | "middle" | "end"): number {
  if (anchor === "middle") return round(box.x + box.w / 2);
  if (anchor === "end") return round(box.x + box.w);
  return box.x;
}

export function buildPreviewLayout(
  definition: TemplateDefinition,
  values: PreviewValues = {},
): PreviewLayout {
  const { widthMm, heightMm } = pageSizeMm(definition.page);
  const colors = {
    primary: safeColour(definition.palette.primary, DEFAULT_COLORS.primary),
    text: safeColour(definition.palette.text, DEFAULT_COLORS.text),
    background: safeColour(definition.palette.background, DEFAULT_COLORS.background),
    border: safeColour(definition.palette.border, DEFAULT_COLORS.border),
  };

  const texts: PreviewText[] = [];
  const lines: PreviewLine[] = [];
  const rects: PreviewRect[] = [];

  const addText = (
    key: string,
    text: string,
    box: Box,
    style: TextStyle | undefined,
    placeholder: boolean,
    defaultPt = 10,
  ) => {
    if (text.length === 0) return;
    const size = fitFontMm(text, (style?.fontSize ?? defaultPt) * MM_PER_PT, box);
    const anchor = anchorFor(style?.align);
    texts.push({
      key,
      x: anchorX(box, anchor),
      y: round(box.y + box.h / 2 + size * 0.35),
      text,
      fontSizeMm: size,
      bold: style?.bold === true,
      italic: style?.italic === true || placeholder,
      anchor,
      fontFamily: FONT_STACKS[style?.fontFamily ?? "sans"],
      color: style?.color !== undefined && HEX_COLOUR.test(style.color) ? style.color : null,
      placeholder,
    });
  };

  const addLine = (key: string, x1: number, y1: number, x2: number, y2: number, dashed = false) => {
    lines.push({ key, x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2), dashed });
  };

  const addFlag = (key: string, box: Box, needsConfirmation: boolean) => {
    if (needsConfirmation) rects.push({ key: `flag:${key}`, ...box, kind: "flag" });
  };

  const resolveText = (
    text: string | undefined,
    binding: Binding | undefined,
  ): { text: string; placeholder: boolean } | null => {
    if (text !== undefined) return { text, placeholder: false };
    if (binding !== undefined) {
      const value = values[binding];
      if (value !== undefined && value.length > 0) return { text: value, placeholder: false };
      return { text: BINDING_PLACEHOLDERS[binding], placeholder: true };
    }
    return null;
  };

  // Header: business details, title, serial number and the logo area.
  for (const el of definition.header) {
    const box = toMm(el.box, widthMm, heightMm);
    addFlag(el.key, box, el.provenance.needsConfirmation);
    if (el.kind === "logo") {
      rects.push({ key: el.key, ...box, kind: "logo" });
      addText(`${el.key}:label`, "Logo", box, { align: "center" }, true, 9);
      continue;
    }
    const resolved = resolveText(el.text, el.binding);
    if (resolved) addText(el.key, resolved.text, box, el.style, resolved.placeholder);
  }

  // Customer fields: the printed label with a writing line under it.
  for (const field of definition.customerFields) {
    const box = toMm(field.box, widthMm, heightMm);
    addFlag(field.key, box, field.provenance.needsConfirmation);
    addText(field.key, field.label, { ...box, w: round(box.w * 0.4) }, undefined, false);
    addLine(`field-line:${field.key}`, box.x, box.y + box.h, box.x + box.w, box.y + box.h);
  }

  // Item table: header band, column dividers and ruled rows.
  const table = definition.itemTable;
  const tableBox = toMm(table.box, widthMm, heightMm);
  const rowCount = Math.max(1, table.rowCount);
  const rowH = tableBox.h / (rowCount + 1);
  rects.push({ key: "item_table_header", ...tableBox, h: round(rowH), kind: "tableHeader" });
  rects.push({ key: "item_table", ...tableBox, kind: "table" });
  addFlag("item_table", tableBox, table.provenance.needsConfirmation);
  addLine(
    "table-header-bottom",
    tableBox.x,
    tableBox.y + rowH,
    tableBox.x + tableBox.w,
    tableBox.y + rowH,
  );
  if (table.showRuledLines) {
    for (let i = 2; i <= rowCount; i += 1) {
      const y = tableBox.y + rowH * i;
      addLine(`table-row:${i}`, tableBox.x, y, tableBox.x + tableBox.w, y);
    }
  }
  let cursor = tableBox.x;
  table.columns.forEach((column, index) => {
    const columnW = tableBox.w * column.widthRatio;
    const minorW = column.splitMinorUnit ? columnW * 0.22 : 0;
    const headerBox: Box = { x: cursor, y: tableBox.y, w: columnW - minorW, h: rowH };
    addText(`col:${column.key}`, column.label, toRounded(headerBox), { align: column.align, bold: true }, false, 9);
    if (column.splitMinorUnit) {
      const minorX = cursor + columnW - minorW;
      addLine(`minor-line:${column.key}`, minorX, tableBox.y, minorX, tableBox.y + tableBox.h, true);
      if (column.minorLabel) {
        addText(
          `minor:${column.key}`,
          column.minorLabel,
          toRounded({ x: minorX, y: tableBox.y, w: minorW, h: rowH }),
          { align: "center", bold: true },
          false,
          9,
        );
      }
    }
    addFlag(
      `col:${column.key}`,
      toRounded({ x: cursor, y: tableBox.y, w: columnW, h: tableBox.h }),
      column.provenance.needsConfirmation,
    );
    cursor += columnW;
    if (index < table.columns.length - 1) {
      addLine(`col-line:${index}`, cursor, tableBox.y, cursor, tableBox.y + tableBox.h);
    }
  });

  // Totals: each label with a rule under it.
  for (const total of definition.totals) {
    const box = toMm(total.box, widthMm, heightMm);
    addFlag(total.key, box, total.provenance.needsConfirmation);
    addText(total.key, total.label, { ...box, w: round(box.w * 0.5) }, { bold: total.totalKind === "total" }, false);
    addLine(`total-line:${total.key}`, box.x, box.y + box.h, box.x + box.w, box.y + box.h);
  }

  // Footer: fixed text and signature lines.
  for (const el of definition.footer) {
    const box = toMm(el.box, widthMm, heightMm);
    addFlag(el.key, box, el.provenance.needsConfirmation);
    if (el.kind === "signature_line") {
      const lineY = box.y + box.h * 0.6;
      addLine(`signature-line:${el.key}`, box.x, lineY, box.x + box.w, lineY);
      addText(
        el.key,
        el.label,
        { x: box.x, y: round(lineY), w: box.w, h: round(box.h * 0.4) },
        { fontSize: 8 },
        false,
        8,
      );
      continue;
    }
    const resolved = resolveText(el.text, el.binding);
    if (resolved) addText(el.key, resolved.text, box, el.style, resolved.placeholder);
  }

  return { widthMm, heightMm, colors, texts, lines, rects };
}

function toRounded(box: Box): Box {
  return { x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h) };
}
