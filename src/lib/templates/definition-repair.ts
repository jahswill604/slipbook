/**
 * Safe repairs for the model's answer, applied before the validator runs.
 *
 * The model sometimes returns an answer that is nearly right: a text element with no
 * text and no binding, or column widths that do not quite add up to 1. Failing the whole
 * analysis for those wastes one of the vendor's attempts, so two repairs are made here.
 * Neither invents anything:
 *
 * - A text element with neither text nor a binding has nothing to draw, so it is dropped.
 * - Column widths that are off by a moderate amount are scaled so they add up to 1. The
 *   proportions between columns stay as the model read them, and the table is marked
 *   for the vendor to confirm.
 *
 * These repairs apply to model output only. The strict validator still handles vendor
 * edits and the final check in analysis.ts. The input is never changed; a repaired copy
 * is returned.
 */
import type { ValidationResult } from "@/integrations/ai/types";
import { LIMITS, type TemplateDefinition } from "./definition";
import { validateForAdapter } from "./definition-validate";

type Obj = Record<string, unknown>;

/**
 * Column widths are only scaled when their sum is this close to 1. A sum far outside the
 * range means the table was misread, and that should fail instead of being hidden.
 */
const RESCALE_MIN_SUM = 0.5;
const RESCALE_MAX_SUM = 2;

function isRecord(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Own property that is neither missing nor null (the prompt asks for null when unsure). */
function present(obj: Obj, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, field) && obj[field] != null;
}

function isEmptyTextElement(item: unknown): boolean {
  return (
    isRecord(item) &&
    item.kind === "text" &&
    !present(item, "text") &&
    !present(item, "binding")
  );
}

function dropEmptyText(list: unknown): unknown {
  if (!Array.isArray(list)) return list;
  return list.filter((item) => !isEmptyTextElement(item));
}

function rescaleColumns(table: unknown): unknown {
  if (!isRecord(table) || !Array.isArray(table.columns) || table.columns.length === 0) {
    return table;
  }
  let total = 0;
  for (const column of table.columns) {
    if (
      !isRecord(column) ||
      typeof column.widthRatio !== "number" ||
      !Number.isFinite(column.widthRatio) ||
      column.widthRatio <= 0
    ) {
      return table;
    }
    total += column.widthRatio;
  }
  if (Math.abs(total - 1) <= LIMITS.columnWidthTolerance) return table;
  if (total < RESCALE_MIN_SUM || total > RESCALE_MAX_SUM) return table;

  const columns = table.columns.map((column: Obj) => ({
    ...column,
    widthRatio: (column.widthRatio as number) / total,
  }));
  const provenance = isRecord(table.provenance)
    ? { ...table.provenance, needsConfirmation: true }
    : table.provenance;
  return { ...table, columns, provenance };
}

/** Returns a repaired copy of the model's answer. Anything that is not an object is returned as is. */
export function repairModelOutput(data: unknown): unknown {
  if (!isRecord(data)) return data;
  return {
    ...data,
    header: dropEmptyText(data.header),
    footer: dropEmptyText(data.footer),
    itemTable: rescaleColumns(data.itemTable),
  };
}

/** Plugs repair plus the validator into the AI adapter's `validate` hook. */
export function validateModelOutput(data: unknown): ValidationResult<TemplateDefinition> {
  return validateForAdapter(repairModelOutput(data));
}
