import { describe, expect, it } from "vitest";
import { shownTableDay } from "./challenge-calendar";

describe("the day whose table is shown", () => {
  it("is the day of the table itself, not the day chosen while its table is still loading", () => {
    expect(shownTableDay({ day: "2027-01-15" }, "2027-01-15")).toBeUndefined();
    expect(shownTableDay({ day: "2027-01-14" }, "2027-01-15")).toBe("2027-01-14");
    expect(shownTableDay(null, "2027-01-15")).toBeUndefined();
  });
});
