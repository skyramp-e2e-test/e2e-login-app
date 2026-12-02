// A malformed id on POST /api/projects/:id/archive. Run on its own and last: on a server that crashes on it, the
// app stops answering every other test.
import { test, expect } from "@playwright/test";
import { archiveProjects, baseUrl, createProject, listProjects, signedInApi, uniqueName } from "../support/projects_api";

test("a malformed project id is refused with a client error and the app keeps serving", async () => {
  const api = await signedInApi();
  const p = await createProject(api, uniqueName("Malformed id guard"));
  const before = await listProjects(api);
  try {
    for (const id of ["abc", "1.5", "99999999999"]) {
      await test.step(`POST /api/projects/${id}/archive`, async () => {
        const res = await api.post(`/api/projects/${id}/archive`, { timeout: 5000 });
        expect([400, 404], `status for id ${id}`).toContain(res.status());
        expect(typeof (await res.json()).error, `JSON error for id ${id}`).toBe("string");
      });
      await test.step(`GET /health after id ${id}`, async () => {
        const health = await api.get(`${baseUrl}/health`, { timeout: 5000 });
        expect(health.status()).toBe(200);
        expect(await health.json()).toEqual({ status: "ok" });
      });
    }
    const after = await listProjects(api);
    expect(after.find((i) => i.id === p.id)).toEqual(before.find((i) => i.id === p.id));
  } finally {
    await archiveProjects(api, [p.id]);
    await api.dispose();
  }
});
