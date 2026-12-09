import { describe, expect, it } from "vitest";
import { formatTimestamp, toFaDigits, toLatinDigits } from "./digits";

describe("digits", () => {
  it("converts both ways", () => {
    expect(toFaDigits(2026)).toBe("۲۰۲۶");
    expect(toLatinDigits("دقیقه ۱۵ و ٣")).toBe("دقیقه 15 و 3");
  });
  it("formats timestamps", () => {
    expect(formatTimestamp(0)).toBe("0:00");
    expect(formatTimestamp(754_000)).toBe("12:34");
    expect(formatTimestamp(3_754_999)).toBe("1:02:34");
  });
});
