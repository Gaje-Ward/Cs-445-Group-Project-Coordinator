import { z } from "zod";
import { calendarDateSchema } from "./project-validation";
export const CHECK_IN_PAGE_SIZE = 25;
export const checkInPageSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(1000000)
  .default(1);
export function weekStartForDate(today: string) {
  const date = new Date(calendarDateSchema.parse(today) + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
const weekStart = calendarDateSchema.pipe(
  z
    .string()
    .refine(
      (value) => weekStartForDate(value) === value,
      "Choose the Monday that starts the week.",
    ),
);
export const checkInSchema = z
  .object({
    weekStart,
    progress: z
      .string()
      .trim()
      .min(1, "Describe your progress before saving.")
      .max(2000, "Keep progress to 2,000 characters or fewer."),
    blockers: z
      .string()
      .trim()
      .max(2000, "Keep blockers to 2,000 characters or fewer."),
    help: z
      .string()
      .trim()
      .max(2000, "Keep help requests to 2,000 characters or fewer."),
    version: z.number().int().min(0).nullable(),
  })
  .strict();
