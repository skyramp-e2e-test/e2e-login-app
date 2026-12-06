// Contract tests for POST /api/projects/:id/archive and the list/create routes that now return "archived".
// Started from a Skyramp integration draft (SkyrampClient requests, run-unique names).
import { expect } from "@playwright/test";
import { test } from "@skyramp/skyramp";
import { ProjectsApi, Project, adminUsername, uniq } from "../support/projects-api";

const SEEDED = ["Website refresh", "Mobile app"];

let api: ProjectsApi;

test.beforeAll(async () => {
  api = await ProjectsApi.signIn();
});

function byId(items: Project[], id: number): Project[] {
  return items.filter((p) => p.id === id);
}

test.describe("POST /api/projects/:id/archive", () => {
  test("archiving an existing project answers 200 with the project and stores archived true", async () => {
    const name = uniq("Probe A");
    const created = await api.create(name);

    // A request body asking for archived:false must not change the result.
    const res = await api.archive(created.id, { archived: false });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ id: created.id, name, owner: adminUsername(), archived: true });

    const items = await api.list();
    expect(byId(items, created.id)).toEqual([{ id: created.id, name, owner: adminUsername(), archived: true }]);
  });

  test("archiving an id with no project answers 404 and changes nothing", async () => {
    const sentinel = await api.create(uniq("Sentinel"));
    const before = await api.list();
    const watched = before.filter((p) => SEEDED.includes(p.name) || p.id === sentinel.id);
    expect(watched.map((p) => p.name)).toEqual(expect.arrayContaining([...SEEDED, sentinel.name]));
    const maxId = Math.max(...before.map((p) => p.id));

    for (const id of ["999999", "0", "-1"]) {
      const res = await api.archive(id);
      expect(res.statusCode, `id ${id}`).toBe(404);
      expect(res.body, `id ${id}`).toEqual({ error: "no such project" });
    }

    const after = await api.list();
    for (const p of watched) expect(byId(after, p.id), p.name).toEqual([p]);
    expect(after.filter((p) => p.id === 999999)).toEqual([]);
    expect(maxId).toBeLessThan(999999);
  });

  test("archiving one project leaves every other project as it was", async () => {
    const a = await api.create(uniq("A"));
    const b = await api.create(uniq("B"));
    const before = await api.list();
    const others = before.filter((p) => p.id !== a.id && (p.id === b.id || SEEDED.includes(p.name)));
    expect(byId(others, b.id)).toEqual([{ id: b.id, name: b.name, owner: adminUsername(), archived: false }]);

    const res = await api.archive(a.id);
    expect(res.statusCode).toBe(200);

    const after = await api.list();
    expect(byId(after, a.id)).toEqual([{ ...a, archived: true }]);
    for (const p of others) expect(byId(after, p.id), p.name).toEqual([p]);
  });

  test("archiving an already archived project keeps it archived with the same name and owner", async () => {
    const a = await api.create(uniq("Twice"));
    expect((await api.archive(a.id)).statusCode).toBe(200);
    const snapshot = await api.list();
    const watched = snapshot.filter((p) => p.id === a.id || SEEDED.includes(p.name));
    expect(byId(watched, a.id)).toEqual([{ id: a.id, name: a.name, owner: adminUsername(), archived: true }]);

    // The second answer's status is left open (Q1): only what it leaves behind is checked.
    await api.archive(a.id);

    const after = await api.list();
    expect(byId(after, a.id)).toEqual([{ id: a.id, name: a.name, owner: adminUsername(), archived: true }]);
    for (const p of watched) expect(byId(after, p.id), p.name).toEqual([p]);
  });
});

test.describe("POST /api/projects", () => {
  test("adding a project answers 201 with the new project, owned by the signed-in user, not archived", async () => {
    const name = uniq("Add");
    const r = await api.client.sendRequest({
      url: process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000",
      path: "/api/projects",
      method: "POST",
      body: JSON.stringify({ name }),
      headers: api.headers,
    });
    expect(r.statusCode).toBe(201);
    const body = JSON.parse(r.responseBody);
    expect(body).toEqual({ id: expect.any(Number), name, owner: adminUsername(), archived: false });

    const items = await api.list();
    expect(byId(items, body.id)).toEqual([{ id: body.id, name, owner: adminUsername(), archived: false }]);
  });
});
