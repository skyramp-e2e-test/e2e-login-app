// POST /api/projects/:id/archive with an id that is not a whole number in range. Kept in its own file: when the app
// does not refuse these ids cleanly, the request can stop the server, and every test after it would fail with it.
import { expect, test } from "@playwright/test";
import { admin, apiSession, archiveAll, baseUrl, createProject, listProjects, uniqueName } from "../projects-app";

async function badIdIsRefused(id: string): Promise<void> {
  const api = await apiSession();
  const mine = await createProject(api, uniqueName("bad-id"));
  try {
    const res = await api.post(`/api/projects/${id}/archive`, { timeout: 5000 });
    // 400 (bad id) or 404 (no such project): which one is left to the change's author.
    expect([400, 404]).toContain(res.status());
    const body = await res.json();
    expect(typeof body.error).toBe("string");

    const health = await api.get(`${baseUrl}/health`, { timeout: 5000 });
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    // The same session still works, and nothing was archived.
    const items = await listProjects(api);
    expect(items.find((p) => p.id === mine.id)).toEqual({ id: mine.id, name: mine.name, owner: admin().username, archived: false });
  } finally {
    await archiveAll(api, [mine.id]);
    await api.dispose();
  }
}

test("archiving with id abc is refused with a client error and the app keeps serving", async () => {
  await badIdIsRefused("abc");
});

test("archiving with id 1.5 is refused with a client error and the app keeps serving", async () => {
  await badIdIsRefused("1.5");
});

test("archiving with id 99999999999 is refused with a client error and the app keeps serving", async () => {
  await badIdIsRefused("99999999999");
});
