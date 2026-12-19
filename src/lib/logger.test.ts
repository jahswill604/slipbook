import { describe, expect, it } from "vitest";
import { createLogger, redact, REDACTED, type LogSink } from "./logger";

function capture() {
  const lines: Array<{ line: string; level: string }> = [];
  const sink: LogSink = (line, level) => lines.push({ line, level });
  const parsed = () => lines.map((l) => JSON.parse(l.line));
  return { sink, lines, parsed };
}

const fixedNow = () => new Date("2026-12-19T12:00:00.000Z");

describe("redact", () => {
  it("redacts sensitive keys at any depth", () => {
    const result = redact({
      jobId: "j1",
      customerName: "Chinedu Okafor",
      nested: { phone: "+234 803 123 4567", ok: 1 },
      list: [{ Email: "a@b.com", id: 2 }],
      headers: { Authorization: "Bearer abc", accept: "json" },
    });
    expect(result).toEqual({
      jobId: "j1",
      customerName: REDACTED,
      nested: { phone: REDACTED, ok: 1 },
      list: [{ Email: REDACTED, id: 2 }],
      headers: { Authorization: REDACTED, accept: "json" },
    });
  });

  it("keeps only the type of an Error, never its message", () => {
    const result = redact({ err: new TypeError("bad phone +234803") });
    expect(result).toEqual({ err: { name: "TypeError" } });
  });

  it("stops at a maximum depth", () => {
    let deep: Record<string, unknown> = { leaf: "x" };
    for (let i = 0; i < 10; i++) deep = { next: deep };
    expect(JSON.stringify(redact(deep))).toContain("[max-depth]");
  });

  it("leaves primitives alone", () => {
    expect(redact("text")).toBe("text");
    expect(redact(5)).toBe(5);
    expect(redact(null)).toBeNull();
  });
});

describe("createLogger", () => {
  it("writes one JSON line with time, level and message", () => {
    const { sink, parsed } = capture();
    createLogger({ level: "debug", sink, now: fixedNow }).info("hello", {
      receiptId: "r1",
    });
    expect(parsed()).toEqual([
      {
        time: "2026-12-19T12:00:00.000Z",
        level: "info",
        message: "hello",
        receiptId: "r1",
      },
    ]);
  });

  it("filters below the configured level", () => {
    const { sink, parsed } = capture();
    const log = createLogger({ level: "warn", sink, now: fixedNow });
    log.debug("d");
    log.info("i");
    log.warn("w");
    log.error("e");
    expect(parsed().map((l) => l.level)).toEqual(["warn", "error"]);
  });

  it("redacts fields passed per call and via child context", () => {
    const { sink, lines } = capture();
    const log = createLogger({ level: "info", sink, now: fixedNow }).child({
      customerPhone: "+234 803 123 4567",
      vendorId: "v1",
    });
    log.info("saved", { email: "a@b.com", total: 100 });
    expect(lines[0].line).not.toContain("234");
    expect(lines[0].line).not.toContain("a@b.com");
    const entry = JSON.parse(lines[0].line);
    expect(entry.vendorId).toBe("v1");
    expect(entry.total).toBe(100);
    expect(entry.customerPhone).toBe(REDACTED);
  });

  it("cannot be overridden into leaking via reserved-looking keys", () => {
    const { sink, parsed } = capture();
    createLogger({ level: "info", sink, now: fixedNow }).info("m", {
      password: "hunter2",
    });
    expect(parsed()[0].password).toBe(REDACTED);
  });

  it("passes the level to the sink", () => {
    const { sink, lines } = capture();
    createLogger({ level: "debug", sink, now: fixedNow }).error("boom");
    expect(lines[0].level).toBe("error");
  });
});
