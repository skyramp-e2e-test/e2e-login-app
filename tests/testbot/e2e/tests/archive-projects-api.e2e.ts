// POST /api/projects/:id/archive and the archived flag on GET / POST /api/projects.
// The app has no route that deletes a project, so the projects these tests add stay (named *-<timestamp>).
import { test, expect } from "@playwright/test";
import { adminLogin, baseUrl, createProject, listProjects, sameProjects, signIn, type Project } from "../support/projects-api";

const stamp = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

test.describe("archive projects API", () => {
  let cookie: string;
  test.beforeEach(async ({ request }) => {
    cookie = await signIn(request);
  });

  test("archiving an active project answers it archived and leaves every other project as it was", async ({ request }) => {
    const ts = stamp();
    const { username } = adminLogin();
    const a = await createProject(request, cookie, `arch-${ts}`);
    const k = await createProject(request, cookie, `keep-${ts}`);
    const before = await listProjects(request, cookie);

    const res = await request.post(`${baseUrl}/api/projects/${a.id}/archive`, { headers: { cookie } });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ id: a.id, name: `arch-${ts}`, owner: username, archived: true });

    const after = await listProjects(request, cookie);
    expect(after.find((p) => p.id === a.id)).toEqual({ id: a.id, name: `arch-${ts}`, owner: username, archived: true });
    expect(after.find((p) => p.id === k.id)).toEqual({ id: k.id, name: `keep-${ts}`, owner: username, archived: false });
    const others = before.filter((p) => p.id !== a.id);
    expect(sameProjects(others, after)).toEqual(others);
  });

  test("archiving an id that names no project answers 404 and changes nothing", async ({ request }) => {
    const before = await listProjects(request, cookie);
    const missing = Math.max(0, ...before.map((p) => p.id)) + 100000;
    for (const id of [missing, 0, -1]) {
      const res = await request.post(`${baseUrl}/api/projects/${id}/archive`, { headers: { cookie } });
      expect.soft(res.status(), `id ${id}`).toBe(404);
      expect.soft(await res.json(), `id ${id}`).toEqual({ error: "no such project" });
    }
    const after = await listProjects(request, cookie);
    expect(sameProjects(before, after)).toEqual(before);
  });

  test("archiving without signing in answers 401 and leaves the project active", async ({ request }) => {
    const p = await createProject(request, cookie, `anon-${stamp()}`);
    const anon = await request.post(`${baseUrl}/api/projects/${p.id}/archive`, { headers: { cookie: "" } });
    expect.soft(anon.status(), "no cookie").toBe(401);
    expect.soft(await anon.json(), "no cookie").toEqual({ error: "sign in first" });
    const unknown = await request.post(`${baseUrl}/api/projects/${p.id}/archive`, { headers: { cookie: `sid=${"a".repeat(64)}` } });
    expect.soft(unknown.status(), "unknown sid").toBe(401);
    expect.soft(await unknown.json(), "unknown sid").toEqual({ error: "sign in first" });
    const after = await listProjects(request, cookie);
    expect(after.find((q) => q.id === p.id)).toEqual({ ...p, archived: false });
  });

  test("archiving an already archived project changes no data and is not a server error", async ({ request }) => {
    const p = await createProject(request, cookie, `twice-${stamp()}`);
    const first = await request.post(`${baseUrl}/api/projects/${p.id}/archive`, { headers: { cookie } });
    expect(first.status()).toBe(200);
    const l1 = await listProjects(request, cookie);
    const second = await request.post(`${baseUrl}/api/projects/${p.id}/archive`, { headers: { cookie } });
    expect(second.status()).toBeLessThan(500);
    const l2 = await listProjects(request, cookie);
    expect(l2.find((q) => q.id === p.id)).toEqual({ ...p, archived: true });
    expect(sameProjects(l1, l2)).toEqual(l1);
  });

  test("the project list carries every project with a boolean archived flag, archived ones included, in id order", async ({ request }) => {
    const p = await createProject(request, cookie, `listed-${stamp()}`);
    const arch = await request.post(`${baseUrl}/api/projects/${p.id}/archive`, { headers: { cookie } });
    expect(arch.status()).toBe(200);
    const res = await request.get(`${baseUrl}/api/projects`, { headers: { cookie } });
    expect(res.status()).toBe(200);
    const items: Project[] = (await res.json()).items;
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(["archived", "id", "name", "owner"]);
      expect(typeof item.id).toBe("number");
      expect(typeof item.name).toBe("string");
      expect(typeof item.owner).toBe("string");
      expect(typeof item.archived).toBe("boolean");
    }
    expect(items.find((q) => q.id === p.id)).toEqual({ ...p, archived: true });
    const ids = items.map((q) => q.id);
    expect(ids).toEqual([...ids].sort((x, y) => x - y));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a newly added project is not archived", async ({ request }) => {
    const name = `new-${stamp()}`;
    const res = await request.post(`${baseUrl}/api/projects`, { headers: { cookie }, data: { name } });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ id: expect.any(Number), name, owner: adminLogin().username, archived: false });
    const after = await listProjects(request, cookie);
    expect(after.find((q) => q.id === body.id)).toEqual({ id: body.id, name, owner: adminLogin().username, archived: false });
  });

  test("the seeded projects read as not archived", async ({ request }) => {
    const items = await listProjects(request, cookie);
    const { username } = adminLogin();
    for (const name of ["Website refresh", "Mobile app"]) {
      const seeded = items.filter((q) => q.name === name && q.owner === username);
      expect.soft(seeded.length, name).toBe(1);
      expect.soft(seeded[0], name).toEqual({ id: expect.any(Number), name, owner: username, archived: false });
    }
  });
});
