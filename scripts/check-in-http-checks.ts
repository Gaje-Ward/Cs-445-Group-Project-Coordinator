import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import type { PrismaClient } from "../src/generated/prisma/client";
type Requester = (path: string, init?: RequestInit) => Promise<Response>;
export async function checkInHttpChecks(
  db: PrismaClient,
  base: string,
  owner: Requester,
  ownerId: string,
) {
  const password = "a long weekly check-in passphrase",
    passwordHash = await hash(password, 12),
    headers = { Origin: base, "Content-Type": "application/json" };
  const user = await db.user.create({
    data: {
      name: "Check-in HTTP member",
      email: randomUUID() + "@example.com",
      passwordHash,
    },
  });
  const projectIds: string[] = [];
  const jar = new Map<string, string>();
  async function member(path: string, init: RequestInit = {}) {
    const requestHeaders = new Headers(init.headers);
    if (jar.size)
      requestHeaders.set(
        "Cookie",
        [...jar].map(([key, value]) => key + "=" + value).join("; "),
      );
    const response = await fetch(base + path, {
      ...init,
      headers: requestHeaders,
      redirect: "manual",
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0],
        at = pair.indexOf("="),
        key = pair.slice(0, at),
        value = pair.slice(at + 1);
      if (value) jar.set(key, value);
      else jar.delete(key);
    }
    return response;
  }
  try {
    const csrfToken = (await (await member("/api/auth/csrf")).json()).csrfToken;
    assert.equal(
      (
        await member("/api/auth/callback/credentials", {
          method: "POST",
          headers: {
            Origin: base,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            csrfToken,
            email: user.email,
            password,
            callbackUrl: base + "/dashboard",
            json: "true",
          }),
        })
      ).status,
      200,
    );
    const project = await db.project.create({
      data: {
        name: "Weekly HTTP " + randomUUID(),
        memberships: {
          create: [
            { userId: ownerId, role: "OWNER" },
            { userId: user.id, role: "MEMBER" },
          ],
        },
      },
      select: { id: true },
    });
    projectIds.push(project.id);
    const other = await db.project.create({
      data: {
        name: "Other weekly HTTP " + randomUUID(),
        memberships: { create: { userId: ownerId, role: "OWNER" } },
      },
      select: { id: true },
    });
    projectIds.push(other.id);
    const path = "/api/projects/" + project.id + "/check-ins";
    const save = (request: Requester, input: object) =>
      request(path, { method: "PUT", headers, body: JSON.stringify(input) });
    const initial = await member(path);
    assert.equal(initial.status, 200);
    assert.match(initial.headers.get("cache-control")!, /no-store/);
    const listed = await initial.json();
    assert.equal(listed.own, null);
    const input = {
      weekStart: listed.weekStart,
      progress: "<img src=x onerror=alert(1)>\nFinished the form",
      blockers: "Waiting on review",
      help: "Please test",
      version: null,
    };
    assert.equal(
      (await member("/api/projects/" + other.id + "/check-ins")).status,
      404,
    );
    assert.equal(
      (
        await member("/api/projects/" + other.id + "/check-ins", {
          method: "PUT",
          headers,
          body: JSON.stringify(input),
        })
      ).status,
      404,
    );
    for (const change of [
      { progress: " " },
      { progress: "x".repeat(2001) },
      { blockers: "x".repeat(2001) },
      { help: "x".repeat(2001) },
      { authorId: ownerId },
      { weekStart: "2026-02-30" },
    ])
      assert.equal((await save(member, { ...input, ...change })).status, 400);
    const prior = new Date(input.weekStart + "T00:00:00Z");
    prior.setUTCDate(prior.getUTCDate() - 7);
    assert.equal(
      (
        await save(member, {
          ...input,
          weekStart: prior.toISOString().slice(0, 10),
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await member(path, {
          method: "PUT",
          headers: { ...headers, Origin: "https://unrelated.example" },
          body: JSON.stringify(input),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await member(path, {
          method: "PUT",
          headers: { ...headers, "Content-Type": "text/plain" },
          body: "{}",
        })
      ).status,
      415,
    );
    assert.equal(
      (
        await member(path, {
          method: "PUT",
          headers,
          body: JSON.stringify({ ...input, progress: "x".repeat(17000) }),
        })
      ).status,
      413,
    );
    const saved = await save(member, input);
    assert.equal(saved.status, 200);
    const first = (await saved.json()).checkIn;
    assert.equal(first.authorId, user.id);
    assert.equal(first.version, 0);
    assert.ok(!("email" in first));
    assert.ok(!("author" in first));
    assert.equal((await save(member, input)).status, 409);
    assert.equal((await save(owner, { ...input, version: 0 })).status, 409);
    const updated = await save(member, {
      ...input,
      progress: "Reviewed the form",
      version: 0,
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).checkIn.version, 1);
    assert.equal((await save(member, { ...input, version: 0 })).status, 409);
    const all = await (await owner(path)).json();
    assert.equal(all.own, null);
    assert.equal(all.items[0].progress, "Reviewed the form");
    await save(owner, input);
    const html = await (
      await owner("/projects/" + project.id + "?checkInsPage=1")
    ).text();
    assert.ok(html.includes('id="project-check-ins"'));
    assert.ok(html.includes("Weekly check-ins"));
    assert.ok(html.includes("&lt;img"));
    assert.ok(!html.includes("<img src=x"));
    assert.equal((await member(path + "?page=0")).status, 400);
    const oldMonday = new Date(input.weekStart + "T00:00:00Z");
    oldMonday.setUTCDate(oldMonday.getUTCDate() - 7);
    await db.checkIn.createMany({
      data: Array.from({ length: 26 }, (_, i) => ({
        projectId: project.id,
        authorId: user.id,
        weekStart: new Date(oldMonday.getTime() - i * 7 * 86400000),
        progress: "Historical progress " + i,
        blockers: "",
        help: "",
      })),
    });
    const page = await (await member(path + "?page=2")).json();
    assert.equal(page.items.length, 3);
    assert.equal(page.own.version, 1);
    const olderHtml = await (
      await owner("/projects/" + project.id + "?checkInsPage=2")
    ).text();
    assert.ok(olderHtml.includes("Newer check-ins"));
    assert.equal(
      (
        await owner("/api/projects/" + project.id + "/members", {
          method: "DELETE",
          headers,
          body: JSON.stringify({ userId: user.id }),
        })
      ).status,
      200,
    );
    assert.equal((await member(path)).status, 404);
    assert.equal((await save(member, { ...input, version: 1 })).status, 404);
    assert.equal((await (await owner(path)).json()).total, 28);
    await db.user.update({
      where: { id: user.id },
      data: { isActive: false, sessionVersion: { increment: 1 } },
    });
    assert.equal((await member(path)).status, 401);
    console.log(
      "Check-in HTTP checks passed: current-week submission, stale saves, input validation, safe history, pagination, and revoked access.",
    );
  } finally {
    await db.project.deleteMany({ where: { id: { in: projectIds } } });
    await db.deletionRecord.deleteMany({
      where: { projectId: { in: projectIds } },
    });
    await db.user.deleteMany({ where: { id: user.id } });
  }
}
