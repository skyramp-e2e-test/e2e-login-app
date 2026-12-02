// POST /api/projects/:id/archive with an id that is not a whole number in the integer range.
// Each id has its own test: one that stops the app must not hide what the others show.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { baseUrl, listProjects, sameProjects, signIn } from "../support/projects-api";

async function expectMalformedIdRefused(request: APIRequestContext, id: string) {
  const cookie = await signIn(request);
  const before = await listProjects(request, cookie);

  let status: number | undefined;
  let body: unknown;
  try {
    const res = await request.post(`${baseUrl}/api/projects/${id}/archive`, { headers: { cookie }, timeout: 4000 });
    status = res.status();
    body = await res.json().catch(() => undefined);
  } catch (e) {
    throw new Error(`POST /api/projects/${id}/archive got no HTTP answer: ${(e as Error).message.split("\n")[0]}`);
  }
  // Whether a malformed id is 400 (bad input) or 404 (no such project) is left to the author; either is a refusal.
  expect.soft([400, 404], `status of POST /api/projects/${id}/archive`).toContain(status);
  expect.soft(body, "a JSON error body").toEqual({ error: expect.any(String) });

  const health = await request.get(`${baseUrl}/health`, { timeout: 4000 });
  expect(health.status(), "GET /health right after").toBe(200);
  const after = await listProjects(request, cookie);
  expect(sameProjects(before, after)).toEqual(before);
}

test("archiving project id abc answers a 4xx JSON error and the app keeps answering", async ({ request }) => {
  test.setTimeout(20000);
  await expectMalformedIdRefused(request, "abc");
});

test("archiving project id 1.5 answers a 4xx JSON error and the app keeps answering", async ({ request }) => {
  test.setTimeout(20000);
  await expectMalformedIdRefused(request, "1.5");
});

test("archiving project id 7x answers a 4xx JSON error and the app keeps answering", async ({ request }) => {
  test.setTimeout(20000);
  await expectMalformedIdRefused(request, "7x");
});

test("archiving project id 99999999999 answers a 4xx JSON error and the app keeps answering", async ({ request }) => {
  test.setTimeout(20000);
  await expectMalformedIdRefused(request, "99999999999");
});
