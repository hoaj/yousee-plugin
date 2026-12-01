// Bill and usage dates: the day in Denmark, not in UTC (#5).
import { describe, expect, test } from "bun:test";
import { toDanishDate } from "../src/lib/format";

describe("toDanishDate", () => {
  for (const [input, expected] of [
    ["2025-12-31T23:00:00Z", "2026-01-01"], // midnight in winter
    ["2026-06-30T22:00:00Z", "2026-07-01"], // midnight in summer
    ["2026-07-31T21:59:59Z", "2026-07-31"], // the last second of a summer month
    ["2026-01-31T22:59:59Z", "2026-01-31"], // the last second of a winter month
  ] as const)
    test(`${input} is ${expected} (#5)`, () => expect(toDanishDate(input)).toBe(expected));

  test("nothing is null", () => {
    expect(toDanishDate(null)).toBeNull();
    expect(toDanishDate(undefined)).toBeNull();
    expect(toDanishDate("")).toBeNull();
  });
});
