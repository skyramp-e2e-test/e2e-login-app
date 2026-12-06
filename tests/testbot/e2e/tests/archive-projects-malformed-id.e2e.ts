// POST /api/projects/:id/archive with an id Postgres cannot read as an integer.
// Kept in its own file: on a build where this takes the app down, every other test against the app fails with it.
import { expect } from "@playwright/test";
import { SkyrampClient, test } from "@skyramp/skyramp";
import { BASE_URL, ProjectsApi, uniq } from "../support/projects-api";

test("a malformed or out-of-range archive id is refused as a client error and the app keeps serving", async () => {
  const api = await ProjectsApi.signIn();
  const sentinel = await api.create(uniq("Malformed sentinel"));
  const before = await api.list();
  const watched = before.filter((p) => p.id === sentinel.id || ["Website refresh", "Mobile app"].includes(p.name));
  const client = new SkyrampClient();

  for (const id of ["abc", "2147483648"]) {
    await test.step(`POST /api/projects/${id}/archive`, async () => {
      const res = await api.archive(id);
      // 400 (malformed id) or 404 (no such project): the PR leaves which one open.
      expect([400, 404], `status for id ${id}`).toContain(res.statusCode);
      expect(typeof res.body?.error, `error field for id ${id}`).toBe("string");

      const health = await client.sendRequest({ url: BASE_URL, path: "/health", method: "GET" });
      expect(health.statusCode, `GET /health after id ${id}`).toBe(200);

      const after = await api.list();
      for (const p of watched) expect(after.filter((x) => x.id === p.id), p.name).toEqual([p]);
    });
  }
});
