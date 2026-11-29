import { afterEach, expect, it, vi } from "vitest";
import {
  checkInSchema,
  checkInPageSchema,
  weekStartForDate,
} from "@/lib/check-in-validation";
import { getProjectCalendar } from "@/lib/project-calendar";
afterEach(() => vi.unstubAllEnvs());
it("uses Monday weeks across year boundaries", () => {
  expect(weekStartForDate("2026-11-23")).toBe("2026-11-23");
  expect(weekStartForDate("2026-11-29")).toBe("2026-11-23");
  expect(weekStartForDate("2027-01-01")).toBe("2026-12-28");
});
it("follows the configured calendar at midnight and daylight-saving boundaries", () => {
  vi.stubEnv("APP_TIME_ZONE", "America/Chicago");
  for (const [instant, week] of [
    ["2026-11-30T05:59:59Z", "2026-11-23"],
    ["2026-11-30T06:00:00Z", "2026-11-30"],
    ["2026-03-09T04:59:59Z", "2026-03-02"],
    ["2026-03-09T05:00:00Z", "2026-03-09"],
  ])
    expect(weekStartForDate(getProjectCalendar(new Date(instant)).today)).toBe(
      week,
    );
  vi.stubEnv("APP_TIME_ZONE", "Asia/Tokyo");
  expect(
    weekStartForDate(
      getProjectCalendar(new Date("2026-11-29T15:00:00Z")).today,
    ),
  ).toBe("2026-11-30");
});
it("trims plain text, requires progress, and bounds fields and versions", () => {
  const input = {
    weekStart: "2026-11-23",
    progress: "  Finished the form  ",
    blockers: " ",
    help: " Review needed ",
    version: null,
  };
  expect(checkInSchema.parse(input)).toMatchObject({
    progress: "Finished the form",
    blockers: "",
    help: "Review needed",
  });
  for (const change of [
    { progress: " " },
    { progress: "x".repeat(2001) },
    { blockers: "x".repeat(2001) },
    { help: "x".repeat(2001) },
    { version: -1 },
    { version: 0.5 },
    { weekStart: "2026-11-24" },
    { weekStart: "2026-02-30" },
  ])
    expect(checkInSchema.safeParse({ ...input, ...change }).success).toBe(
      false,
    );
});
it("rejects supplied authors and bounds history pages", () => {
  expect(
    checkInSchema.safeParse({
      weekStart: "2026-11-23",
      progress: "Work done",
      blockers: "",
      help: "",
      version: null,
      authorId: "other",
    }).success,
  ).toBe(false);
  expect(checkInPageSchema.parse("2")).toBe(2);
  for (const page of [0, -1, 1.5, 1000001, "bad"])
    expect(checkInPageSchema.safeParse(page).success).toBe(false);
});
