// /projects: the Archive button on each row and the 'Show archived projects' checkbox.
import { APIRequestContext, Page, expect, test } from "@playwright/test";
import { Project, admin, apiSession, archiveAll, createProject, openProjectsSignedIn, uniqueName } from "../projects-app";

let api: APIRequestContext;
const made: number[] = [];

test.beforeAll(async () => {
  api = await apiSession();
});

test.afterAll(async () => {
  await archiveAll(api, made);
  await api.dispose();
});

async function make(prefix: string, archived = false): Promise<Project> {
  const p = await createProject(api, uniqueName(prefix));
  made.push(p.id);
  if (archived) expect((await api.post(`/api/projects/${p.id}/archive`)).status()).toBe(200);
  return p;
}

test("archived projects are hidden on load while every other project is listed with an Archive button", async ({ page: raw }) => {
  const gone = await make("Hidden archived");
  const kept = await make("Listed active");
  await archiveAll(api, [gone.id]);
  const { projects } = await openProjectsSignedIn(raw);
  await expect(projects.showArchived()).not.toBeChecked();
  await expect(projects.row(gone.name)).toHaveCount(0);
  for (const name of ["Website refresh", "Mobile app", kept.name]) {
    await expect(projects.row(name)).toHaveCount(1);
    await expect(projects.archiveButton(name)).toBeVisible();
  }
});

test("a project added on the page is listed straight away, not archived, with its Archive button", async ({ page: raw }) => {
  const { projects } = await openProjectsSignedIn(raw);
  const name = uniqueName("Added on page");
  const created = await projects.add(name);
  made.push(created.id);
  expect(created).toEqual({ id: expect.any(Number), name, owner: admin().username, archived: false });
  await expect(projects.row(name).getByRole("cell")).toHaveText([name, admin().username, "Archive"]);
  await expect(projects.archiveButton(name)).toBeVisible();
  await expect(projects.alert()).toHaveText("");
});

test("the Show archived projects checkbox is unchecked on load and after a reload", async ({ page: raw }) => {
  const { page, projects } = await openProjectsSignedIn(raw);
  await expect(projects.showArchived()).toBeVisible();
  await expect(projects.showArchived()).not.toBeChecked();
  await projects.showArchived().check();
  await page.reload();
  await expect(projects.row("Website refresh")).toBeVisible();
  await expect(projects.showArchived()).not.toBeChecked();
});

test("showing archived projects lists them in id order marked Archived, without an Archive button", async ({ page: raw }) => {
  const before = await make("Shown before");
  const archived = await make("Shown archived", true);
  const after = await make("Shown after");
  const { page, projects } = await openProjectsSignedIn(raw);
  await expect(projects.row(archived.name)).toHaveCount(0);

  await projects.showArchived().click();
  await expect(projects.showArchived()).toBeChecked();
  const row = projects.row(archived.name);
  await expect(row.getByRole("cell")).toHaveText([archived.name, admin().username, "Archived"]);
  await expect(row.getByRole("button", { name: "Archive" })).toHaveCount(0);
  await expect(row).toHaveClass("archived");
  await expect(row.getByRole("cell", { name: archived.name })).toHaveCSS("text-decoration-line", "line-through");
  for (const name of [before.name, after.name, "Website refresh", "Mobile app"]) await expect(projects.archiveButton(name)).toBeVisible();
  // The archived row sits in its id position, between the projects made just before and after it.
  expect(await projects.orderOf([before.name, archived.name, after.name])).toEqual([before.name, archived.name, after.name]);
});

test("unchecking Show archived projects hides archived projects again", async ({ page: raw }) => {
  const archived = await make("Rehidden archived", true);
  const kept = await make("Rehidden kept");
  const { projects } = await openProjectsSignedIn(raw);
  await projects.showArchived().click();
  await expect(projects.row(archived.name)).toHaveCount(1);

  await projects.showArchived().click();
  await expect(projects.showArchived()).not.toBeChecked();
  await expect(projects.row(archived.name)).toHaveCount(0);
  await expect(projects.archiveButton(kept.name)).toBeVisible();
  await expect(projects.archiveButton("Website refresh")).toBeVisible();
});

test("clicking Archive archives that project and removes its row without a reload", async ({ page: raw }) => {
  const { page, projects } = await openProjectsSignedIn(raw);
  const a = await projects.add(uniqueName("Archive me"));
  const b = await projects.add(uniqueName("Leave me"));
  made.push(a.id, b.id);

  const archived = page.waitForResponse((r) => r.url().endsWith(`/api/projects/${a.id}/archive`) && r.request().method() === "POST");
  await projects.archiveButton(a.name).click();
  const res = await archived;
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ...a, archived: true });
  await expect(projects.row(a.name)).toHaveCount(0);
  for (const name of [b.name, "Website refresh", "Mobile app"]) await expect(projects.archiveButton(name)).toBeVisible();
});

test("an archive done on the page holds after a reload", async ({ page: raw }) => {
  const { page, projects } = await openProjectsSignedIn(raw);
  const a = await projects.add(uniqueName("Stays archived"));
  const b = await projects.add(uniqueName("Stays listed"));
  made.push(a.id, b.id);
  await projects.archiveButton(a.name).click();
  await expect(projects.row(a.name)).toHaveCount(0);

  await page.reload();
  await expect(projects.row(b.name)).toBeVisible();
  await expect(projects.row(a.name)).toHaveCount(0);
  await projects.showArchived().click();
  await expect(projects.row(a.name).getByRole("cell")).toHaveText([a.name, admin().username, "Archived"]);
});

async function archiveFailureIsReported(raw: Page, failure: { status: number; body: { error: string } }): Promise<void> {
  const { page, projects } = await openProjectsSignedIn(raw);
  const c = await projects.add(uniqueName("Cannot archive"));
  made.push(c.id);
  await page.route(/\/api\/projects\/\d+\/archive$/, (route) => route.fulfill({ status: failure.status, contentType: "application/json", body: JSON.stringify(failure.body) }));

  const answered = page.waitForResponse((r) => r.url().endsWith(`/api/projects/${c.id}/archive`));
  await projects.archiveButton(c.name).click();
  expect((await answered).status()).toBe(failure.status);
  await expect(projects.alert()).toHaveText(/archive/i);
  await expect(projects.archiveButton(c.name)).toBeVisible();
}

test("when archiving fails with 500 the page says so and keeps the project listed", async ({ page: raw }) => {
  await archiveFailureIsReported(raw, { status: 500, body: { error: "boom" } });
});

test("when archiving fails with 404 the page says so and keeps the project listed", async ({ page: raw }) => {
  await archiveFailureIsReported(raw, { status: 404, body: { error: "no such project" } });
});
