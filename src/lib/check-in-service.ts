import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ProjectNotFoundError } from "./project-service";
import { getProjectCalendar } from "./project-calendar";
import {
  checkInSchema,
  checkInPageSchema,
  CHECK_IN_PAGE_SIZE,
  weekStartForDate,
} from "./check-in-validation";
export class CheckInConflictError extends Error {
  constructor(
    message = "Your check-in changed in another request. Refresh before saving again.",
  ) {
    super(message);
  }
}
const fields = {
  id: true,
  authorId: true,
  weekStart: true,
  progress: true,
  blockers: true,
  help: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { name: true } },
} as const;
type StoredCheckIn = Prisma.CheckInGetPayload<{ select: typeof fields }>;
function publicCheckIn({ author, weekStart, ...entry }: StoredCheckIn) {
  return {
    ...entry,
    weekStart: weekStart.toISOString().slice(0, 10),
    authorName: author?.name ?? "Former user",
  };
}
async function membership(
  tx: Prisma.TransactionClient,
  userId: string,
  projectId: string,
) {
  const user = await tx.$queryRaw<
    { id: string }[]
  >`SELECT "id" FROM "User" WHERE "id"=${userId} AND "isActive"=true FOR KEY SHARE`;
  if (!user.length) throw new ProjectNotFoundError();
  const project = await tx.$queryRaw<
    { id: string }[]
  >`SELECT p."id" FROM "Project" p JOIN "ProjectMember" m ON m."projectId"=p."id" WHERE p."id"=${projectId} AND m."userId"=${userId} FOR KEY SHARE OF p`;
  if (!project.length) throw new ProjectNotFoundError();
  const member = await tx.$queryRaw<
    { userId: string }[]
  >`SELECT "userId" FROM "ProjectMember" WHERE "projectId"=${projectId} AND "userId"=${userId} FOR KEY SHARE`;
  if (!member.length) throw new ProjectNotFoundError();
}
export function createCheckInService(
  db: PrismaClient,
  now: () => Date = () => new Date(),
) {
  return {
    async list(userId: string, projectId: string, input: unknown = 1) {
      const requestedPage = checkInPageSchema.parse(input);
      const calendar = getProjectCalendar(now()),
        weekStart = weekStartForDate(calendar.today),
        date = new Date(weekStart + "T00:00:00.000Z");
      return db.$transaction(async (tx) => {
        await membership(tx, userId, projectId);
        const total = await tx.checkIn.count({ where: { projectId } }),
          pageCount = Math.max(1, Math.ceil(total / CHECK_IN_PAGE_SIZE)),
          page = Math.min(requestedPage, pageCount);
        const own = await tx.checkIn.findUnique({
          where: {
            projectId_authorId_weekStart: {
              projectId,
              authorId: userId,
              weekStart: date,
            },
          },
          select: fields,
        });
        const items = await tx.checkIn.findMany({
          where: { projectId },
          select: fields,
          orderBy: [
            { weekStart: "desc" },
            { createdAt: "desc" },
            { id: "desc" },
          ],
          take: CHECK_IN_PAGE_SIZE,
          skip: (page - 1) * CHECK_IN_PAGE_SIZE,
        });
        return {
          weekStart,
          calendarLabel: calendar.label,
          own: own ? publicCheckIn(own) : null,
          items: items.map(publicCheckIn),
          total,
          page,
          pageCount,
        };
      });
    },
    async save(userId: string, projectId: string, input: unknown) {
      const { weekStart, version, ...data } = checkInSchema.parse(input);
      return db.$transaction(async (tx) => {
        await membership(tx, userId, projectId);
        const currentWeek = weekStartForDate(getProjectCalendar(now()).today);
        if (weekStart !== currentWeek)
          throw new CheckInConflictError(
            "Only the current week can be updated. Refresh to start this week's check-in.",
          );
        const date = new Date(weekStart + "T00:00:00.000Z"),
          where = { projectId, authorId: userId, weekStart: date };
        if (version === null) {
          const created = await tx.checkIn.createMany({
            data: [{ ...where, ...data }],
            skipDuplicates: true,
          });
          if (created.count !== 1) throw new CheckInConflictError();
        } else {
          const changed = await tx.checkIn.updateMany({
            where: { ...where, version },
            data: { ...data, version: { increment: 1 } },
          });
          if (changed.count !== 1) throw new CheckInConflictError();
        }
        return publicCheckIn(
          await tx.checkIn.findUniqueOrThrow({
            where: { projectId_authorId_weekStart: where },
            select: fields,
          }),
        );
      });
    },
  };
}
