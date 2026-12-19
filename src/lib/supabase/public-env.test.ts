import { describe, expect, it } from "vitest";
import { EnvError } from "../env";
import { parsePublicSupabaseEnv } from "./public-env";

function jwt(role: string): string {
  const b64 = (o: object) =>
    btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role })}.signature`;
}

const URL_OK = "https://abc.supabase.co";
const KEY_OK = "sb_publishable_abc123";

function problemsFor(raw: Record<string, string | undefined>): string[] {
  try {
    parsePublicSupabaseEnv(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(EnvError);
    return (error as EnvError).problems;
  }
  return [];
}

describe("parsePublicSupabaseEnv", () => {
  it("accepts a valid url and publishable key", () => {
    expect(
      parsePublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: `${URL_OK}/`,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY_OK,
      }),
    ).toEqual({ url: URL_OK, publishableKey: KEY_OK });
  });

  it("accepts a legacy anon key", () => {
    const key = jwt("anon");
    expect(
      parsePublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: URL_OK,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      }).publishableKey,
    ).toBe(key);
  });

  it("allows http only for localhost", () => {
    expect(
      parsePublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY_OK,
      }).url,
    ).toBe("http://127.0.0.1:54321");
    expect(
      problemsFor({
        NEXT_PUBLIC_SUPABASE_URL: "http://abc.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY_OK,
      }).join(" "),
    ).toContain("https");
  });

  it("reports both variables when missing", () => {
    const problems = problemsFor({});
    expect(problems).toHaveLength(2);
    expect(problems.join(" ")).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(problems.join(" ")).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  });

  it("rejects a new-style secret key without echoing it", () => {
    const secret = "sb_secret_do-not-leak";
    const problems = problemsFor({
      NEXT_PUBLIC_SUPABASE_URL: URL_OK,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: secret,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("not a secret");
    expect(problems.join(" ")).not.toContain("do-not-leak");
  });

  it("rejects a legacy service_role key", () => {
    const problems = problemsFor({
      NEXT_PUBLIC_SUPABASE_URL: URL_OK,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt("service_role"),
    });
    expect(problems.join(" ")).toContain("not a secret or service-role");
  });

  it("rejects unrecognised keys, bad URLs and URLs with credentials", () => {
    expect(
      problemsFor({
        NEXT_PUBLIC_SUPABASE_URL: URL_OK,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "random-string",
      }).join(" "),
    ).toContain("publishable");
    expect(
      problemsFor({
        NEXT_PUBLIC_SUPABASE_URL: "not a url",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY_OK,
      }).join(" "),
    ).toContain("valid URL");
    expect(
      problemsFor({
        NEXT_PUBLIC_SUPABASE_URL: "https://user:pass@abc.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY_OK,
      }).join(" "),
    ).toContain("credentials");
  });
});
