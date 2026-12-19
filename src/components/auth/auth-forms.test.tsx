import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/actions", () => ({
  loginAction: vi.fn(),
  registerAction: vi.fn(),
}));

import { LoginForm } from "./login-form";
import { CheckEmailNotice, RegisterForm } from "./register-form";

describe("LoginForm", () => {
  const html = renderToStaticMarkup(<LoginForm />);

  it("has labelled email and password fields with the right autocomplete", () => {
    expect(html).toContain("Email");
    expect(html).toContain('autoComplete="email"'.toLowerCase());
    expect(html).toContain('autocomplete="current-password"');
  });

  it("has a submit button and a link to registration", () => {
    expect(html).toContain('type="submit"');
    expect(html).toContain('href="/register"');
  });

  it("carries a sanitised next path in a hidden field", () => {
    const withNext = renderToStaticMarkup(<LoginForm next="/receipts" />);
    expect(withNext).toContain('name="next"');
    expect(withNext).toContain('value="/receipts"');
    expect(html).not.toContain('name="next"');
  });

  it("announces a notice", () => {
    const withNotice = renderToStaticMarkup(<LoginForm notice="Link expired" />);
    expect(withNotice).toContain('role="status"');
    expect(withNotice).toContain("Link expired");
  });
});

describe("RegisterForm", () => {
  const html = renderToStaticMarkup(<RegisterForm />);

  it("uses new-password autocomplete and shows the length hint", () => {
    expect(html).toContain('autocomplete="new-password"');
    expect(html).toContain("At least 8 characters.");
  });

  it("has a submit button and a link to login", () => {
    expect(html).toContain('type="submit"');
    expect(html).toContain('href="/login"');
  });
});

describe("CheckEmailNotice", () => {
  it("tells the user to confirm by email", () => {
    const html = renderToStaticMarkup(<CheckEmailNotice email="a@b.co" />);
    expect(html).toContain("Check your email");
    expect(html).toContain("a@b.co");
  });
});
