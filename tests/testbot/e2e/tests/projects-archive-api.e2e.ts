// POST /api/projects/:id/archive and the archived flag on GET / POST /api/projects.
import { APIRequestContext, expect, test } from "@playwright/test";
import { Project, admin, apiSession, archiveAll, createProject, listProjects, uniqueName } from "../projects-app";

let api: APIRequestContext;
const made: number[] = [];

test.beforeAll(async () => {
  api = await apiSession();
});

test.afterAll(async () => {
  await archiveAll(api, made);
  await api.dispose();
});

async function make(prefix: string): Promise<Project> {
  const p = await createProject(api, uniqueName(prefix));
  made.push(p.id);
  return p;
}

const seeded = (items: Project[]) => items.filter((p) => ["Website refresh", "Mobile app"].includes(p.name) && p.owner === admin().username);

test("creating a project answers with archived false", async () => {
  const name = uniqueName("new");
  const res = await api.post("/api/projects", { data: { name } });
  expect(res.status()).toBe(201);
  const body = await res.json();
  made.push(body.id);
  expect(body).toEqual({ id: expect.any(Number), name, owner: admin().username, archived: false });
});

test("the project list carries a boolean archived for every project, seeded ones false, in id order", async () => {
  const res = await api.get("/api/projects");
  expect(res.status()).toBe(200);
  const { items } = await res.json();
  const ids = items.map((p: Project) => p.id);
  expect(ids).toEqual([...ids].sort((a, b) => a - b));
  for (const p of items) {
    expect(Object.keys(p).sort()).toEqual(["archived", "id", "name", "owner"]);
    expect(typeof p.archived).toBe("boolean");
  }
  const seed = seeded(items);
  expect(seed.map((p) => p.name)).toEqual(["Website refresh", "Mobile app"]);
  for (const p of seed) expect(p.archived).toBe(false);
});

test("archiving an existing project answers with it archived and the list keeps it archived", async () => {
  const p = await make("arch");
  const before = (await listProjects(api)).find((i) => i.id === p.id);
  expect(before).toEqual({ id: p.id, name: p.name, owner: admin().username, archived: false });

  const res = await api.post(`/api/projects/${p.id}/archive`);
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ id: p.id, name: p.name, owner: admin().username, archived: true });

  const after = (await listProjects(api)).find((i) => i.id === p.id);
  expect(after).toEqual({ id: p.id, name: p.name, owner: admin().username, archived: true });
});

test("archiving one project leaves the other projects as they were", async () => {
  const x = await make("arch-x");
  const y = await make("keep-y");
  const snapshot = await listProjects(api);

  const res = await api.post(`/api/projects/${x.id}/archive`);
  expect(res.status()).toBe(200);

  const after = await listProjects(api);
  expect(after.find((p) => p.id === x.id)).toEqual({ ...x, archived: true });
  expect(after.find((p) => p.id === y.id)).toEqual({ id: y.id, name: y.name, owner: admin().username, archived: false });
  expect(seeded(after)).toEqual(seeded(snapshot));
  for (const p of seeded(after)) expect(p.archived).toBe(false);
  // Every other project from the snapshot is still listed with the same name and owner; none was un-archived.
  for (const old of snapshot.filter((p) => p.id !== x.id)) {
    const now = after.find((p) => p.id === old.id);
    expect(now, `project ${old.id} still listed`).toBeDefined();
    expect({ name: now!.name, owner: now!.owner }).toEqual({ name: old.name, owner: old.owner });
    if (old.archived) expect(now!.archived).toBe(true);
  }
});

test("archiving an id that names no project answers 404 and changes nothing", async () => {
  const mine = await make("untouched");
  const snapshot = await listProjects(api);
  for (const id of ["999999", "0", "-1"]) {
    const res = await api.post(`/api/projects/${id}/archive`);
    expect(res.status(), `archive ${id}`).toBe(404);
    const body = await res.json();
    expect(typeof body.error, `archive ${id} error field`).toBe("string");
    expect(body.error.length).toBeGreaterThan(0);
  }
  const after = await listProjects(api);
  expect(after.find((p) => p.id === mine.id)).toEqual({ ...mine, archived: false });
  expect(seeded(after)).toEqual(seeded(snapshot));
  expect(after.filter((p) => p.archived).length).toBeGreaterThanOrEqual(snapshot.filter((p) => p.archived).length);
});
