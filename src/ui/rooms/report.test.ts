import { afterEach, describe, expect, it } from "vitest";
import { CONTACT_ADDRESS, formatReportClock, formatReportTime, reportMailto, reportableLines } from "./report";

const ORIGINAL_TZ = process.env["TZ"];

describe("reporting a chat line", () => {
  afterEach(() => {
    if (ORIGINAL_TZ === undefined) delete process.env["TZ"];
    else process.env["TZ"] = ORIGINAL_TZ;
  });
  const line = {
    type: "chat" as const,
    id: "one",
    name: "Ala",
    number: 1,
    nowMs: 1_000,
    text: "Cześć",
  };

  it("uses the one contact address and lists a person's lines only", () => {
    expect(CONTACT_ADDRESS).toBe("visvaya@disroot.org");
    const lines = reportableLines(
      [line, { type: "event", kind: "joined", id: "one", name: "Ala" }, { ...line, id: "two", text: "Inna" }],
      "one",
    );
    expect(lines).toEqual([line]);
  });

  it("makes a mailto link with the code, sender, time and line, all encoded", () => {
    const time = formatReportTime(1_000);
    const url = reportMailto({ code: "ACDEFG", senderName: "Ala", line: "Cześć", time });
    expect(url.startsWith(`mailto:${CONTACT_ADDRESS}?subject=`)).toBe(true);
    const [subject, body] = url.slice(url.indexOf("?") + 1).split("&body=");
    expect(decodeURIComponent((subject ?? "").slice("subject=".length))).toContain("ACDEFG");
    const text = decodeURIComponent(body ?? "");
    expect(text).toContain("ACDEFG");
    expect(text).toContain("Ala");
    expect(text).toContain(time);
    expect(text).toContain("Cześć");
  });

  it("keeps markup and right-to-left marks as plain text and lets no extra mail header in", () => {
    const evil = "<b>Ola</b>\u202e\r\nBcc: evil@example.test";
    const url = reportMailto({
      code: "ACDEFG",
      senderName: evil,
      line: `hi\r\nX-Injected: 1 &subject=bad`,
      time: "2026-12-29T12:00:00.000Z\r\nCc: evil@example.test",
    });
    expect(url).not.toMatch(/[\r\n]/u);
    expect(url).not.toContain("evil@example.test");
    expect(url).not.toContain("&subject=bad");
    const query = url.slice(url.indexOf("?") + 1);
    expect(query.split("&")).toHaveLength(2);
    expect(query).toMatch(/^subject=[^&]+&body=[\s\S]+$/u);
    const body = decodeURIComponent(query.slice(query.indexOf("&body=") + 6));
    expect(body).toContain("<b>Ola</b>");
    expect(body).toContain("\u202e");
    expect(body.split("\n")).toHaveLength(4);
  });

  it("writes the report time as an unambiguous UTC time", () => {
    expect(formatReportTime(Date.UTC(2026, 11, 29, 12, 0, 0))).toBe("2026-12-29T12:00:00.000Z");
  });

  it("shows the player's local hour and minute in the list, while the mail keeps the full time", () => {
    process.env["TZ"] = "Europe/Warsaw";
    const at = Date.UTC(2026, 11, 29, 12, 30, 0);
    expect(formatReportClock(at)).toBe("13:30");
    expect(formatReportTime(at)).toBe("2026-12-29T12:30:00.000Z");
  });
});
