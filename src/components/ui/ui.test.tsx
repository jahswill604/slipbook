import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card } from "./card";
import { Input } from "./input";
import { cn } from "@/lib/cn";

describe("cn", () => {
  it("skips falsy values", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });
});

describe("Button", () => {
  it("defaults to type=button so it never submits a form by accident", () => {
    expect(renderToStaticMarkup(<Button>Save</Button>)).toContain('type="button"');
  });

  it("is disabled and busy while loading", () => {
    const html = renderToStaticMarkup(<Button loading>Save</Button>);
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
  });

  it("is not busy when idle", () => {
    expect(renderToStaticMarkup(<Button>Save</Button>)).not.toContain("aria-busy");
  });

  it("respects an explicit submit type", () => {
    expect(renderToStaticMarkup(<Button type="submit">Go</Button>)).toContain(
      'type="submit"',
    );
  });
});

describe("Input", () => {
  it("links the label to the input", () => {
    const html = renderToStaticMarkup(<Input label="Email" id="email" />);
    expect(html).toContain('for="email"');
    expect(html).toContain('id="email"');
  });

  it("announces errors and marks the field invalid", () => {
    const html = renderToStaticMarkup(
      <Input label="Email" id="email" error="Enter a valid email" />,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="email-error"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("Enter a valid email");
  });

  it("describes the field with both hint and error", () => {
    const html = renderToStaticMarkup(
      <Input label="Phone" id="p" hint="Include country code" error="Required" />,
    );
    expect(html).toContain('aria-describedby="p-hint p-error"');
  });

  it("is not marked invalid without an error", () => {
    expect(renderToStaticMarkup(<Input label="Name" id="n" />)).not.toContain(
      "aria-invalid",
    );
  });
});

describe("Card and Badge", () => {
  it("renders children", () => {
    expect(renderToStaticMarkup(<Card>Hello</Card>)).toContain("Hello");
  });

  it("renders badge text so status never relies on colour alone", () => {
    expect(renderToStaticMarkup(<Badge tone="success">Approved</Badge>)).toContain(
      "Approved",
    );
  });
});
