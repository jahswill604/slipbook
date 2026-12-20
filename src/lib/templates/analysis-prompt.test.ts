import { describe, expect, it } from "vitest";
import { TEXT_ROLES } from "./definition";
import { TEMPLATE_ANALYSIS_PROMPT } from "./analysis-prompt";

describe("TEMPLATE_ANALYSIS_PROMPT", () => {
  it("lists every allowed text role so the model cannot invent one", () => {
    for (const role of TEXT_ROLES) {
      expect(TEMPLATE_ANALYSIS_PROMPT).toContain(role);
    }
  });

  it("states the fields the validator requires on every element", () => {
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/MUST have a role/);
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/exactly one of: text/);
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/provenance\.sourceRegion/);
  });

  it("still forbids inventing text, logos and handwritten content", () => {
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/Never guess or invent/);
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/Ignore everything written or typed/);
  });

  it("shows an example with placeholder values, not real business details", () => {
    expect(TEMPLATE_ANALYSIS_PROMPT).toContain("<the printed name>");
  });
});
