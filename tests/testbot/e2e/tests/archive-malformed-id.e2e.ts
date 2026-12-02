// A malformed project id on POST /api/projects/:id/archive must be refused like a missing project, and the app keeps
// answering. Kept in its own file: when the app fails this, its process exits and every test running beside it fails.
import { test, expect } from "@playwright/test";
import { BASE_URL, byId, createProject, listProjects, seeded, signIn, uniqueName } from "../support/projects-api";

test("a malformed project id is refused with a 4xx error and the app keeps answering", async ({ request }) => {
  const cookie = await signIn(request);
  const own = await createProject(request, cookie, uniqueName("Untouched"));
  const before = await listProjects(request, cookie);

  for (const id of ["abc", "1.5", "99999999999"]) {
    await test.step(`POST /api/projects/${id}/archive`, async () => {
      const res = await request.post(`${BASE_URL}/api/projects/${id}/archive`, { headers: { cookie }, timeout: 5_000 });
      expect([400, 404], `status of POST /api/projects/${id}/archive`).toContain(res.status());
      expect(typeof (await res.json()).error, "the answer is a JSON error").toBe("string");

      const health = await request.get(`${BASE_URL}/health`, { timeout: 5_000 });
      expect(health.status(), "GET /health after the malformed id").toBe(200);
      expect(await health.json()).toEqual({ status: "ok" });
    });
  }

  const after = await listProjects(request, cookie);
  expect(byId(after, own.id)).toEqual(byId(before, own.id));
  expect(seeded(after, "Website refresh")).toEqual(seeded(before, "Website refresh"));
  expect(seeded(after, "Mobile app")).toEqual(seeded(before, "Mobile app"));
});
