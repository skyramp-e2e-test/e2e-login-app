// POST /api/projects/:id/archive and the archived flag on GET / POST /api/projects.
import { test, expect, request as playwrightRequest, APIRequestContext } from "@playwright/test";
import { adminLogin, archiveProjects, baseUrl, createProject, listProjects, signedInApi, uniqueName, Project } from "../support/projects_api";

const SEEDED = ["Website refresh", "Mobile app"];

let api: APIRequestContext;
const made: number[] = [];

test.beforeAll(async () => {
  api = await signedInApi();
});

test.afterAll(async () => {
  await archiveProjects(api, made);
  await api.dispose();
});

async function make(prefix: string): Promise<Project> {
  const p = await createProject(api, uniqueName(prefix));
  made.push(p.id);
  return p;
}

const byId = (items: Project[], id: number) => items.find((p) => p.id === id);
const seeded = (items: Project[]) => items.filter((p) => SEEDED.includes(p.name));

test("archiving an active project answers it archived and the list keeps it archived", async () => {
  const { username } = adminLogin();
  const p = await make("Archive me");
  expect(p.archived).toBe(false);

  const res = await api.post(`/api/projects/${p.id}/archive`);
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ id: p.id, name: p.name, owner: username, archived: true });

  expect(byId(await listProjects(api), p.id)).toEqual({ id: p.id, name: p.name, owner: username, archived: true });
});

test("archiving an id with no project answers 404 and changes nothing", async () => {
  const mine = await make("Untouched");
  const before = await listProjects(api);
  for (const id of [999999, 0, 2147483647]) {
    const res = await api.post(`/api/projects/${id}/archive`);
    expect(res.status(), `POST /api/projects/${id}/archive`).toBe(404);
    expect(await res.json(), `POST /api/projects/${id}/archive`).toEqual({ error: "no such project" });
  }
  const after = await listProjects(api);
  expect(byId(after, mine.id)).toEqual(byId(before, mine.id));
  expect(byId(after, mine.id)?.archived).toBe(false);
  expect(seeded(after)).toEqual(seeded(before));
});

test("archiving without a session answers 401 and the project stays active", async () => {
  const p = await make("Needs login");
  const anon = await playwrightRequest.newContext({ baseURL: baseUrl });
  const res = await anon.post(`/api/projects/${p.id}/archive`);
  expect(res.status()).toBe(401);
  expect(await res.json()).toEqual({ error: "sign in first" });
  await anon.dispose();
  expect(byId(await listProjects(api), p.id)).toEqual({ ...p, archived: false });
});

test("archiving changes only the archived flag of that one project", async () => {
  const a = await make("Archive A");
  const b = await make("Keep B");
  const before = await listProjects(api);

  const res = await api.post(`/api/projects/${a.id}/archive`);
  expect(res.status()).toBe(200);

  const after = await listProjects(api);
  expect(byId(after, a.id)).toEqual({ ...byId(before, a.id), archived: true });
  expect(byId(after, a.id)).toEqual({ id: a.id, name: a.name, owner: a.owner, archived: true });
  expect(byId(after, b.id)).toEqual(byId(before, b.id));
  expect(byId(after, b.id)?.archived).toBe(false);
  expect(seeded(after)).toEqual(seeded(before));
  expect(seeded(after).map((p) => p.name).sort()).toEqual([...SEEDED].sort());
});

test("archiving an already archived project leaves it archived and changes nothing else", async () => {
  const p = await make("Twice");
  expect((await api.post(`/api/projects/${p.id}/archive`)).status()).toBe(200);
  const before = await listProjects(api);

  const again = await api.post(`/api/projects/${p.id}/archive`);
  expect(again.status(), "a second archive is not a server error").toBeLessThan(500);

  const after = await listProjects(api);
  expect(byId(after, p.id)).toEqual({ id: p.id, name: p.name, owner: p.owner, archived: true });
  expect(byId(after, p.id)).toEqual(byId(before, p.id));
  expect(seeded(after)).toEqual(seeded(before));
});

test("the project list carries a boolean archived flag on every project, archived ones included, in id order", async () => {
  const p = await make("Listed archived");
  expect((await api.post(`/api/projects/${p.id}/archive`)).status()).toBe(200);

  const res = await api.get("/api/projects");
  expect(res.status()).toBe(200);
  const { items } = (await res.json()) as { items: Project[] };
  for (const item of items) {
    expect(Object.keys(item).sort(), `fields of project ${item.id}`).toEqual(["archived", "id", "name", "owner"]);
    expect(typeof item.archived, `archived of project ${item.id}`).toBe("boolean");
  }
  expect(byId(items, p.id)?.archived).toBe(true);
  for (const name of SEEDED) expect(items.find((i) => i.name === name)?.archived, name).toBe(false);
  const ids = items.map((i) => i.id);
  expect(ids).toEqual([...ids].sort((x, y) => x - y));
});

test("a new project is created active and owned by the signed-in user", async () => {
  const { username } = adminLogin();
  const name = uniqueName("New");
  const res = await api.post("/api/projects", { data: { name } });
  expect(res.status()).toBe(201);
  const body = await res.json();
  made.push(body.id);
  expect(typeof body.id).toBe("number");
  expect(body).toEqual({ id: body.id, name, owner: username, archived: false });
});
