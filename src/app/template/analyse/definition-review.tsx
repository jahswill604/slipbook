import { InvoicePreview } from "@/components/invoice/invoice-preview";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { TemplateDefinition } from "@/lib/templates/definition";
import {
  SOURCE_LABELS,
  countNeedingConfirmation,
  describeDefinition,
} from "@/lib/templates/review";

/**
 * The drawn invoice preview, then a read-only list of everything in a template definition.
 * Text is rendered as plain text (React escapes it), so nothing in a definition can inject
 * markup into the page.
 */
export function DefinitionReview({ definition }: { definition: TemplateDefinition }) {
  const sections = describeDefinition(definition);
  const toCheck = countNeedingConfirmation(sections);

  return (
    <div className="flex flex-col gap-4">
      {toCheck > 0 ? (
        <p
          role="status"
          className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-text"
        >
          {toCheck === 1 ? "1 item needs" : `${toCheck} items need`} your check. Look for the
          &ldquo;Check this&rdquo; label.
        </p>
      ) : null}
      <Card className="p-4">
        <h3 className="text-base font-semibold text-foreground">Preview</h3>
        <p className="mt-1 text-sm text-muted">
          Drawn from the layout we read. Dashed amber boxes need your check, grey slanted text is
          filled in from your business profile, and the logo area stays empty for now.
        </p>
        <div className="mt-3">
          <InvoicePreview definition={definition} />
        </div>
      </Card>
      {sections.map((section) => (
        <Card key={section.id} className="p-6">
          <h3 className="text-base font-semibold text-foreground">{section.heading}</h3>
          {section.rows.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Nothing here.</p>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {section.rows.map((row) => (
                <li key={row.key} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-foreground">{row.title}</p>
                    {row.needsConfirmation ? <Badge tone="warning">Check this</Badge> : null}
                  </div>
                  <p className="text-sm text-foreground">{row.detail}</p>
                  {row.source ? (
                    <p className="text-xs text-muted">{SOURCE_LABELS[row.source]}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}
