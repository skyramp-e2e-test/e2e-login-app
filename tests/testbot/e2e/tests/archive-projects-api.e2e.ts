// Contract tests of POST /api/projects/:id/archive and the archived field of the projects API.
// Written by hand on Skyramp's client: the Skyramp generator refused to run here (licence), see the Testbot report.
import { test, expect } from "@playwright/test";
import { ProjectsApi, signIn, adminUsername, unique } from "../support/projects";

let api: ProjectsApi;
const created: string[] = [];

test.beforeAll(async () => {
  api = new ProjectsApi(await signIn());
});

test.afterAll(async () => {
  // No delete route: leave what this file made archived, so it is out of the default list.
  if (api) await api.archiveByNames(created);
});

async function createProject(name: string) {
  const res = await api.create(name);
  expect(res.status).toBe(201);
  created.push(name);
  return res.json as { id: number; name: string; owner: string; archived: boolean };
}

test("archiving an active project marks it archived and leaves the others as they were", async () => {
  const u = unique();
  const a = await createProject(`Archive me ${u}`);
  const k = await createProject(`Keep me ${u}`);
  const before = await api.list();

  const res = await api.archive(a.id);
  expect(res.status).toBe(200);
  expect(res.json).toEqual({ id: a.id, name: `Archive me ${u}`, owner: adminUsername(), archived: true });

  const after = await api.list();
  expect(after.filter((p) => p.id === a.id)).toEqual([{ id: a.id, name: `Archive me ${u}`, owner: adminUsername(), archived: true }]);
  expect(after.find((p) => p.id === k.id)).toEqual({ id: k.id, name: `Keep me ${u}`, owner: adminUsername(), archived: false });
  for (const seeded of ["Website refresh", "Mobile app"]) {
    expect(after.find((p) => p.name === seeded)).toEqual(before.find((p) => p.name === seeded));
  }
  // Every project other than A has the archived value (and data) it had before.
  for (const p of before.filter((x) => x.id !== a.id)) {
    expect(after.find((x) => x.id === p.id)).toEqual(p);
  }
});

test("archiving a project id that does not exist answers 404 and changes nothing", async () => {
  const before = await api.list();
  for (const id of ["999999", "0", "-1"]) {
    const res = await api.archive(id);
    expect(res.status, `id ${id}`).toBe(404);
    expect(res.json, `id ${id}`).toEqual({ error: "no such project" });
  }
  const after = await api.list();
  for (const p of before) expect(after.find((x) => x.id === p.id)).toEqual(p);
});

test("archiving an already archived project keeps it archived with its data", async () => {
  const name = `Twice ${unique()}`;
  const p = await createProject(name);
  const first = await api.archive(p.id);
  expect(first.status).toBe(200);
  const second = await api.archive(p.id);
  expect(second.status).toBeLessThan(500);

  const listed = (await api.list()).filter((x) => x.id === p.id);
  expect(listed).toEqual([{ id: p.id, name, owner: adminUsername(), archived: true }]);
});

test("a new project is active and every listed project carries a boolean archived", async () => {
  const name = `New ${unique()}`;
  const res = await api.create(name);
  expect(res.status).toBe(201);
  created.push(name);
  expect(res.json).toEqual({ id: expect.any(Number), name, owner: adminUsername(), archived: false });

  const items = await api.list();
  expect(items.length).toBeGreaterThan(0);
  for (const p of items) {
    expect(Object.keys(p).sort()).toEqual(["archived", "id", "name", "owner"]);
    expect(typeof p.archived).toBe("boolean");
  }
  expect(items.filter((p) => p.id === res.json.id)).toEqual([{ id: res.json.id, name, owner: adminUsername(), archived: false }]);
  // Seeded by scripts/seed.js without an archived value: they default to active.
  expect(items.find((p) => p.name === "Website refresh")).toMatchObject({ owner: adminUsername(), archived: false });
  expect(items.find((p) => p.name === "Mobile app")).toMatchObject({ owner: adminUsername(), archived: false });
});
