// POST /api/projects/:id/archive and the archived flag on GET / POST /api/projects.
import { test, expect } from "@playwright/test";
import { adminCredentials, archiveQuietly, baseUrl, createProject, listProjects, signIn, unique, type Project } from "../support/projects-api";

const SEEDED = ["Website refresh", "Mobile app"];
const seededRows = (items: Project[]) => SEEDED.map((name) => items.find((p) => p.name === name && p.owner === adminCredentials().username));

let cookie: string;
const made: number[] = [];

test.beforeEach(async ({ request }) => {
  cookie = await signIn(request);
});

test.afterEach(async ({ request }) => {
  await archiveQuietly(request, cookie, made.splice(0));
});

test("archiving an active project marks it archived and answers with it", async ({ request }) => {
  const name = unique("Archive me");
  const created = await createProject(request, cookie, name);
  made.push(created.id);
  const before = (await listProjects(request, cookie)).find((p) => p.id === created.id);
  expect(before).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: false });

  const res = await request.post(`${baseUrl}/api/projects/${created.id}/archive`, { headers: { cookie } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: true });

  const after = (await listProjects(request, cookie)).find((p) => p.id === created.id);
  expect(after).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: true });
});

test("archiving one project leaves every other project as it was", async ({ request }) => {
  const a = await createProject(request, cookie, unique("Archive A"));
  const b = await createProject(request, cookie, unique("Keep B"));
  made.push(a.id, b.id);
  const snapshot = await listProjects(request, cookie);
  const watched = [...seededRows(snapshot), snapshot.find((p) => p.id === b.id)];
  for (const row of watched) expect(row, "seeded projects and B are listed before the archive").toBeDefined();

  const res = await request.post(`${baseUrl}/api/projects/${a.id}/archive`, { headers: { cookie } });
  expect(res.status()).toBe(200);

  const after = await listProjects(request, cookie);
  for (const row of watched) expect(after.find((p) => p.id === row!.id)).toEqual(row);
  expect(after.find((p) => p.id === b.id)).toEqual({ id: b.id, name: b.name, owner: adminCredentials().username, archived: false });
  expect(after.find((p) => p.id === a.id)?.archived).toBe(true);
});

test("archiving an id that names no project answers 404 and changes nothing", async ({ request }) => {
  const before = await listProjects(request, cookie);
  const res = await request.post(`${baseUrl}/api/projects/99999999/archive`, { headers: { cookie } });
  expect(res.status()).toBe(404);
  const body = await res.json();
  expect(body.error).toMatch(/no such project/i);
  const after = await listProjects(request, cookie);
  for (const row of before) expect(after.find((p) => p.id === row.id)?.archived, `project ${row.id}`).toBe(row.archived);
  expect(after.find((p) => p.id === 99999999)).toBeUndefined();
});

test("archiving an already archived project keeps it archived and changes nothing else", async ({ request }) => {
  const name = unique("Archive twice");
  const created = await createProject(request, cookie, name);
  const other = await createProject(request, cookie, unique("Stay active"));
  made.push(created.id, other.id);
  const first = await request.post(`${baseUrl}/api/projects/${created.id}/archive`, { headers: { cookie } });
  expect(first.status()).toBe(200);
  const snapshot = await listProjects(request, cookie);
  const watched = [...seededRows(snapshot), snapshot.find((p) => p.id === other.id)];

  const second = await request.post(`${baseUrl}/api/projects/${created.id}/archive`, { headers: { cookie } });
  // Whether a second archive answers 200 again or is refused is left open; it is never a server error.
  expect(second.status()).toBeLessThan(500);

  const after = await listProjects(request, cookie);
  expect(after.find((p) => p.id === created.id)).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: true });
  for (const row of watched) expect(after.find((p) => p.id === row!.id)).toEqual(row);
});

test("the project list gives every project an archived boolean, seeded ones active", async ({ request }) => {
  const res = await request.get(`${baseUrl}/api/projects`, { headers: { cookie } });
  expect(res.status()).toBe(200);
  const { items } = (await res.json()) as { items: Project[] };
  expect(items.length).toBeGreaterThanOrEqual(2);
  const ids = items.map((p) => p.id);
  expect(ids).toEqual([...ids].sort((x, y) => x - y));
  for (const p of items) {
    expect(Object.keys(p).sort(), `project ${p.id}`).toEqual(["archived", "id", "name", "owner"]);
    expect(typeof p.archived, `project ${p.id}`).toBe("boolean");
  }
  const [website, mobile] = seededRows(items);
  expect(website).toMatchObject({ name: "Website refresh", archived: false });
  expect(mobile).toMatchObject({ name: "Mobile app", archived: false });
});

test("a newly added project starts active", async ({ request }) => {
  const name = unique("New");
  const res = await request.post(`${baseUrl}/api/projects`, { headers: { cookie }, data: { name } });
  expect(res.status()).toBe(201);
  const body = await res.json();
  made.push(body.id);
  expect(body).toEqual({ id: expect.any(Number), name, owner: adminCredentials().username, archived: false });
  const listed = (await listProjects(request, cookie)).find((p) => p.id === body.id);
  expect(listed).toEqual({ id: body.id, name, owner: adminCredentials().username, archived: false });
});
