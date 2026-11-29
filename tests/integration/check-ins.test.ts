import { beforeAll, afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import {
  createCheckInService,
  CheckInConflictError,
} from "@/lib/check-in-service";
import {
  createProjectService,
  ProjectNotFoundError,
} from "@/lib/project-service";
import { createMemberService } from "@/lib/member-service";
import { testDatabaseUrl } from "../../scripts/test-database";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: testDatabaseUrl() }),
});
const fixedNow = () => new Date("2026-11-25T18:00:00Z"),
  reports = createCheckInService(db, fixedNow),
  projects = createProjectService(db),
  members = createMemberService(db);
const users: { id: string; email: string }[] = [],
  projectIds: string[] = [];
const input = {
  weekStart: "2026-11-23",
  progress: "Completed the project form",
  blockers: "",
  help: "Please review",
  version: null,
};
beforeAll(async () => {
  for (const [index, name] of [
    "Check-in owner",
    "Check-in member",
    "Check-in peer",
    "Check-in outsider",
  ].entries())
    users.push(
      await db.user.create({
        data: {
          name,
          email: randomUUID() + "@example.com",
          passwordHash: "test-only",
          isAdmin: index === 3,
        },
        select: { id: true, email: true },
      }),
    );
});
afterAll(async () => {
  await db.project.deleteMany({ where: { id: { in: projectIds } } });
  await db.deletionRecord.deleteMany({
    where: { projectId: { in: projectIds } },
  });
  await db.user.deleteMany({
    where: { id: { in: users.map((user) => user.id) } },
  });
  await db.$disconnect();
});
async function project() {
  const p = await projects.create(users[0].id, {
    name: "Check-ins " + randomUUID(),
  });
  projectIds.push(p.id);
  for (const user of users.slice(1, 3))
    await members.add(users[0].id, p.id, { email: user.email });
  return p.id;
}
it("creates one safe, session-authored entry per member and updates only that entry", async () => {
  const id = await project(),
    saved = await reports.save(users[1].id, id, input);
  expect(saved).toMatchObject({
    authorId: users[1].id,
    authorName: "Check-in member",
    weekStart: input.weekStart,
    version: 0,
  });
  expect(saved).not.toHaveProperty("email");
  expect(saved).not.toHaveProperty("author");
  const changed = await reports.save(users[1].id, id, {
    ...input,
    progress: "New progress",
    version: 0,
  });
  expect(changed.id).toBe(saved.id);
  expect(changed.version).toBe(1);
  const owner = await reports.save(users[0].id, id, input);
  expect(owner.id).not.toBe(saved.id);
  expect((await reports.list(users[0].id, id)).own?.id).toBe(owner.id);
  expect((await reports.list(users[2].id, id)).own).toBeNull();
  expect((await reports.list(users[2].id, id)).total).toBe(2);
});
it("rejects stale saves and simultaneous duplicate submissions", async () => {
  const id = await project();
  const results = await Promise.allSettled([
    reports.save(users[1].id, id, input),
    reports.save(users[1].id, id, input),
  ]);
  expect(
    results.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  expect(await db.checkIn.count({ where: { projectId: id } })).toBe(1);
  const edits = await Promise.allSettled([
    reports.save(users[1].id, id, { ...input, version: 0, progress: "First" }),
    reports.save(users[1].id, id, { ...input, version: 0, progress: "Second" }),
  ]);
  expect(edits.filter((result) => result.status === "fulfilled")).toHaveLength(
    1,
  );
  const failed = edits.find((result) => result.status === "rejected");
  expect(
    failed?.status === "rejected" &&
      failed.reason instanceof CheckInConflictError,
  ).toBe(true);
});
it("blocks unrelated accounts including administrators and rejects forged identities", async () => {
  const id = await project(),
    other = await projects.create(users[0].id, { name: "Separate check-ins" });
  projectIds.push(other.id);
  await reports.save(users[1].id, id, input);
  for (const target of [id, other.id]) {
    await expect(reports.list(users[3].id, target)).rejects.toBeInstanceOf(
      ProjectNotFoundError,
    );
    await expect(
      reports.save(users[3].id, target, input),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
  }
  await expect(
    reports.save(users[1].id, other.id, input),
  ).rejects.toBeInstanceOf(ProjectNotFoundError);
  await expect(
    reports.save(users[0].id, id, { ...input, authorId: users[1].id }),
  ).rejects.toThrow();
  await expect(
    reports.save(users[0].id, id, { ...input, version: 0 }),
  ).rejects.toBeInstanceOf(CheckInConflictError);
});
it("rejects past/future weeks and a stale draft after the local week changes", async () => {
  const id = await project();
  for (const weekStart of ["2026-11-16", "2026-11-30"])
    await expect(
      reports.save(users[1].id, id, { ...input, weekStart }),
    ).rejects.toBeInstanceOf(CheckInConflictError);
  await reports.save(users[1].id, id, input);
  const nextWeek = createCheckInService(
    db,
    () => new Date("2026-11-30T18:00:00Z"),
  );
  await expect(
    nextWeek.save(users[1].id, id, { ...input, version: 0 }),
  ).rejects.toBeInstanceOf(CheckInConflictError);
  await nextWeek.save(users[1].id, id, { ...input, weekStart: "2026-11-30" });
  const listed = await nextWeek.list(users[1].id, id);
  expect(listed.total).toBe(2);
  expect(listed.own?.weekStart).toBe("2026-11-30");
  expect(listed.items[1].weekStart).toBe("2026-11-23");
});
it("revokes removed or disabled users while retaining shared history", async () => {
  const id = await project();
  await reports.save(users[1].id, id, input);
  await members.remove(users[0].id, id, { userId: users[1].id });
  await expect(
    reports.save(users[1].id, id, { ...input, version: 0 }),
  ).rejects.toBeInstanceOf(ProjectNotFoundError);
  expect((await reports.list(users[0].id, id)).total).toBe(1);
  await members.add(users[0].id, id, { email: users[1].email });
  expect((await reports.list(users[1].id, id)).own?.version).toBe(0);
  await db.user.update({
    where: { id: users[1].id },
    data: { isActive: false },
  });
  try {
    await expect(reports.list(users[1].id, id)).rejects.toBeInstanceOf(
      ProjectNotFoundError,
    );
    await expect(
      reports.save(users[1].id, id, { ...input, version: 0 }),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
  } finally {
    await db.user.update({
      where: { id: users[1].id },
      data: { isActive: true },
    });
  }
});
it("paginates history while always including the caller's current entry", async () => {
  const id = await project(),
    own = await reports.save(users[1].id, id, input);
  const monday = new Date("2026-11-16T00:00:00Z");
  await db.checkIn.createMany({
    data: Array.from({ length: 26 }, (_, i) => ({
      ...input,
      version: 0,
      projectId: id,
      authorId: users[1].id,
      weekStart: new Date(monday.getTime() - i * 7 * 86400000),
    })),
  });
  const page = await reports.list(users[1].id, id, 2);
  expect(page.items).toHaveLength(2);
  expect(page.own?.id).toBe(own.id);
  expect(page.total).toBe(27);
  expect((await reports.list(users[1].id, id, 999)).page).toBe(2);
});
it("keeps former authors' records and cascades project deletion", async () => {
  const id = await project(),
    former = await db.user.create({
      data: {
        name: "Former teammate",
        email: randomUUID() + "@example.com",
        passwordHash: "test-only",
      },
    });
  users.push(former);
  await members.add(users[0].id, id, { email: former.email });
  await reports.save(former.id, id, input);
  await db.projectMember.deleteMany({ where: { userId: former.id } });
  await db.user.delete({ where: { id: former.id } });
  expect((await reports.list(users[0].id, id)).items[0]).toMatchObject({
    authorId: null,
    authorName: "Former user",
    progress: input.progress,
  });
  await db.project.delete({ where: { id } });
  expect(await db.checkIn.count({ where: { projectId: id } })).toBe(0);
});
