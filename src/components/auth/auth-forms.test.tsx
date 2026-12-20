import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/actions", () => ({
  loginAction: vi.fn(),
  registerAction: vi.fn(),
}));

import { LoginForm } from "./login-form";
import { CheckEmailNotice, RegisterForm } from "./register-form";

/**
 * React's server renderer keeps camelCase attribute names such as
 * `autoComplete`; HTML attribute names are case-insensitive, so the attribute
 * assertions compare against a lower-cased copy of the markup.
 */
function render(element: React.ReactElement): { html: string; lower: string } {
  const html = renderToStaticMarkup(element);
  return { html, lower: html.toLowerCase() };
}

describe("LoginForm", () => {
  const { html, lower } = render(<LoginForm />);

  it("has labelled email and password fields with the right autocomplete", () => {
    expect(html).toContain("Email");
    expect(html).toContain("Password");
    expect(lower).toContain('autocomplete="email"');
    expect(lower).toContain('autocomplete="current-password"');
  });

  it("has a submit button and a link to registration", () => {
    expect(html).toContain('type="submit"');
    expect(html).toContain('href="/register"');
  });

  it("carries a sanitised next path in a hidden field", () => {
    const withNext = render(<LoginForm next="/receipts" />).html;
    expect(withNext).toContain('name="next"');
    expect(withNext).toContain('value="/receipts"');
    expect(html).not.toContain('name="next"');
  });

  it("announces a notice", () => {
    const withNotice = render(<LoginForm notice="Link expired" />).html;
    expect(withNotice).toContain('role="status"');
    expect(withNotice).toContain("Link expired");
  });
});

describe("RegisterForm", () => {
  const { html, lower } = render(<RegisterForm />);

  it("uses new-password autocomplete and shows the length hint", () => {
    expect(lower).toContain('autocomplete="new-password"');
    expect(html).toContain("At least 8 characters.");
  });

  it("has a submit button and a link to login", () => {
    expect(html).toContain('type="submit"');
    expect(html).toContain('href="/login"');
  });
});

describe("CheckEmailNotice", () => {
  it("tells the user to confirm by email", () => {
    const { html } = render(<CheckEmailNotice email="a@b.co" />);
    expect(html).toContain("Check your email");
    expect(html).toContain("a@b.co");
  });
});
