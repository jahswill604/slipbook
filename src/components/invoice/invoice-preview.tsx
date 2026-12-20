import type { TemplateDefinition } from "@/lib/templates/definition";
import { buildPreviewLayout, type PreviewValues } from "@/lib/templates/preview-layout";

const FLAG_COLOUR = "#d97706";

/**
 * Draws a template definition as an invoice page: header, customer lines, the item grid
 * with its columns and ruled rows, totals and footer. It only draws what
 * `buildPreviewLayout` returns. Text is rendered as plain SVG text (React escapes it), so
 * nothing in a definition can inject markup. Needs no browser features, so it can render on
 * the server.
 */
export function InvoicePreview({
  definition,
  values,
}: {
  definition: TemplateDefinition;
  values?: PreviewValues;
}) {
  const layout = buildPreviewLayout(definition, values);
  const { widthMm, heightMm, colors } = layout;

  return (
    <svg
      viewBox={`0 0 ${widthMm} ${heightMm}`}
      role="img"
      aria-label={`Preview of the invoice layout named ${definition.name}`}
      className="h-auto w-full rounded-lg border border-border shadow-sm"
    >
      <rect x={0} y={0} width={widthMm} height={heightMm} fill={colors.background} />
      {layout.rects
        .filter((r) => r.kind === "tableHeader")
        .map((r) => (
          <rect
            key={r.key}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={colors.primary}
            fillOpacity={0.12}
          />
        ))}
      {layout.lines.map((line) => (
        <line
          key={line.key}
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          stroke={colors.text}
          strokeOpacity={0.55}
          strokeWidth={0.25}
          strokeDasharray={line.dashed ? "1 1" : undefined}
        />
      ))}
      {layout.rects
        .filter((r) => r.kind !== "tableHeader")
        .map((r) => (
          <rect
            key={r.key}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill="none"
            stroke={r.kind === "flag" ? FLAG_COLOUR : r.kind === "logo" ? colors.primary : colors.text}
            strokeOpacity={r.kind === "table" ? 0.7 : 1}
            strokeWidth={r.kind === "flag" ? 0.6 : 0.3}
            strokeDasharray={r.kind === "flag" || r.kind === "logo" ? "1.5 1" : undefined}
          />
        ))}
      {layout.texts.map((t) => (
        <text
          key={t.key}
          x={t.x}
          y={t.y}
          fontSize={t.fontSizeMm}
          fontWeight={t.bold ? 700 : 400}
          fontStyle={t.italic ? "italic" : "normal"}
          fontFamily={t.fontFamily}
          textAnchor={t.anchor}
          fill={t.color ?? colors.text}
          fillOpacity={t.placeholder ? 0.5 : 1}
        >
          {t.text}
        </text>
      ))}
    </svg>
  );
}
