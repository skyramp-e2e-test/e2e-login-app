// Contract tests of archiving projects: POST /api/projects/:id/archive and the archived flag on /api/projects.
// Projects these tests create cannot be deleted (the app has no delete route); they are named "tb <label> <unique>".
import { test, expect } from "@playwright/test";
import { BASE_URL, adminCredentials, byId, createProject, listProjects, seeded, signIn, uniqueName } from "../support/projects-api";

test.describe("archive projects API", () => {
  let cookie: string;
  test.beforeEach(async ({ request }) => {
    cookie = await signIn(request);
  });

  test("archiving an existing active project answers 200 with the record marked archived", async ({ request }) => {
    const { username } = adminCredentials();
    const name = uniqueName("Archive me");
    const created = await createProject(request, cookie, name);
    expect(created.archived).toBe(false);

    const res = await request.post(`${BASE_URL}/api/projects/${created.id}/archive`, { headers: { cookie } });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ id: created.id, name, owner: username, archived: true });
  });

  test("an archived project is listed as archived, with its name and owner unchanged", async ({ request }) => {
    const { username } = adminCredentials();
    const name = uniqueName("Archive me");
    const created = await createProject(request, cookie, name);
    const res = await request.post(`${BASE_URL}/api/projects/${created.id}/archive`, { headers: { cookie } });
    expect(res.status()).toBe(200);

    const items = await listProjects(request, cookie);
    expect(byId(items, created.id)).toEqual({ id: created.id, name, owner: username, archived: true });
  });

  test("archiving one project leaves every other project as it was", async ({ request }) => {
    const { username } = adminCredentials();
    const a = await createProject(request, cookie, uniqueName("A"));
    const b = await createProject(request, cookie, uniqueName("B"));
    const before = await listProjects(request, cookie);
    expect(byId(before, b.id)).toEqual({ ...b, archived: false });

    const res = await request.post(`${BASE_URL}/api/projects/${a.id}/archive`, { headers: { cookie } });
    expect(res.status()).toBe(200);

    const after = await listProjects(request, cookie);
    expect(byId(after, a.id)).toEqual({ ...a, archived: true });
    expect(byId(after, b.id)).toEqual({ id: b.id, name: b.name, owner: username, archived: false });
    expect(seeded(after, "Website refresh")).toEqual({ ...seeded(before, "Website refresh"), archived: false });
    expect(seeded(after, "Mobile app")).toEqual({ ...seeded(before, "Mobile app"), archived: false });
  });

  test("archiving a project id that does not exist answers 404 and changes nothing", async ({ request }) => {
    const own = await createProject(request, cookie, uniqueName("Untouched"));
    const before = await listProjects(request, cookie);
    for (const id of ["999999", "0", "-1"]) {
      const res = await request.post(`${BASE_URL}/api/projects/${id}/archive`, { headers: { cookie } });
      expect.soft(res.status(), `POST /api/projects/${id}/archive`).toBe(404);
      expect.soft(await res.json(), `POST /api/projects/${id}/archive body`).toEqual({ error: "no such project" });
    }
    const after = await listProjects(request, cookie);
    expect(byId(after, own.id)).toEqual(byId(before, own.id));
    expect(byId(after, own.id)?.archived).toBe(false);
    expect(seeded(after, "Website refresh")).toEqual(seeded(before, "Website refresh"));
    expect(seeded(after, "Mobile app")).toEqual(seeded(before, "Mobile app"));
  });

  test("archiving without signing in is refused with 401", async ({ playwright, request }) => {
    const anonymous = await playwright.request.newContext();
    try {
      const res = await anonymous.post(`${BASE_URL}/api/projects/1/archive`, { maxRedirects: 0 });
      expect(res.status()).toBe(401);
      expect(await res.json()).toEqual({ error: "sign in first" });
    } finally {
      await anonymous.dispose();
    }
    const items = await listProjects(request, cookie);
    expect(byId(items, 1)?.archived).toBe(false);
  });

  test("a GET of the archive route answers 404 and archives nothing", async ({ request }) => {
    const res = await request.get(`${BASE_URL}/api/projects/1/archive`, { headers: { cookie } });
    expect(res.status()).toBe(404);
    const items = await listProjects(request, cookie);
    expect(byId(items, 1)?.archived).toBe(false);
  });

  test("a newly created project is active, even when the body asks for archived", async ({ request }) => {
    const { username } = adminCredentials();
    const plainName = uniqueName("New one");
    const sneakyName = uniqueName("Sneaky");

    const plain = await request.post(`${BASE_URL}/api/projects`, { headers: { cookie }, data: { name: plainName } });
    expect(plain.status()).toBe(201);
    const plainBody = await plain.json();
    expect(plainBody).toEqual({ id: expect.any(Number), name: plainName, owner: username, archived: false });

    const sneaky = await request.post(`${BASE_URL}/api/projects`, { headers: { cookie }, data: { name: sneakyName, archived: true } });
    expect(sneaky.status()).toBe(201);
    const sneakyBody = await sneaky.json();
    expect(sneakyBody).toEqual({ id: expect.any(Number), name: sneakyName, owner: username, archived: false });

    const items = await listProjects(request, cookie);
    expect(byId(items, plainBody.id)).toEqual({ id: plainBody.id, name: plainName, owner: username, archived: false });
    expect(byId(items, sneakyBody.id)).toEqual({ id: sneakyBody.id, name: sneakyName, owner: username, archived: false });
  });

  test("every listed project carries a boolean archived flag, and the seeded projects are active", async ({ request }) => {
    const { username } = adminCredentials();
    const res = await request.get(`${BASE_URL}/api/projects`, { headers: { cookie } });
    expect(res.status()).toBe(200);
    const { items } = await res.json();
    expect(items.length).toBeGreaterThanOrEqual(2);
    for (const p of items) {
      expect(Object.keys(p).sort(), `keys of project ${p.id}`).toEqual(["archived", "id", "name", "owner"]);
      expect(typeof p.archived, `archived of project ${p.id}`).toBe("boolean");
    }
    const ids = items.map((p: { id: number }) => p.id);
    expect(ids).toEqual([...ids].sort((x: number, y: number) => x - y));
    expect(seeded(items, "Website refresh")).toEqual({ id: 1, name: "Website refresh", owner: username, archived: false });
    expect(seeded(items, "Mobile app")).toEqual({ id: 2, name: "Mobile app", owner: username, archived: false });
  });

  test("creating a project without a name is still refused", async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/projects`, { headers: { cookie }, data: {} });
    expect(res.status()).toBe(400);
    expect(await res.json()).toEqual({ error: "name is required" });
  });
});
