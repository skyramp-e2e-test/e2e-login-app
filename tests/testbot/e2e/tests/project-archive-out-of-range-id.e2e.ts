// POST /api/projects/99999999999/archive. Kept in its own file: when the route fails on this id the whole app stops,
// which would break every test run after it.
import { test, expect } from "@playwright/test";
import { baseUrl, listProjects, signIn } from "../support/projects-api";

test("archiving an id beyond the integer range is refused like a missing project and the app keeps answering", async ({ request }) => {
  test.setTimeout(40_000);
  const cookie = await signIn(request);
  const snapshot = await listProjects(request, cookie);

  const missing = await request.post(`${baseUrl}/api/projects/99999999/archive`, { headers: { cookie }, timeout: 10_000 });
  expect(missing.status()).toBe(404);
  expect(typeof (await missing.json()).error).toBe("string");

  let status: number | string;
  let body: unknown;
  try {
    const res = await request.post(`${baseUrl}/api/projects/99999999999/archive`, { headers: { cookie }, timeout: 10_000 });
    status = res.status();
    body = await res.json().catch(() => undefined);
  } catch (e) {
    status = "no answer: " + String((e as Error).message).split("\n")[0];
  }
  // Refused as an id that names no project (404) or as a bad request (400), with a JSON error.
  expect([400, 404]).toContain(status);
  expect(typeof (body as { error?: unknown })?.error).toBe("string");

  await expect.soft(async () => {
    const health = await request.get(`${baseUrl}/health`, { timeout: 5_000 });
    expect(health.status()).toBe(200);
  }, "the app keeps answering /health").toPass({ timeout: 6_000 });
  const after = await request.get(`${baseUrl}/api/projects`, { headers: { cookie }, timeout: 5_000 }).catch(() => undefined);
  expect(after?.status(), "the same session still lists projects").toBe(200);
  expect((await after!.json()).items.filter((p: { id: number }) => snapshot.some((s) => s.id === p.id))).toEqual(snapshot);
});
