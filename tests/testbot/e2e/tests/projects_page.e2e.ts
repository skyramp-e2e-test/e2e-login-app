// The Projects page: archived projects hidden unless shown, the Archive action, and adding a project.
import { test, expect, checkRequestPayload, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { APIRequestContext, Page } from "@playwright/test";
import { ProjectsPage } from "../pages/projects_page";
import { adminLogin, archiveProjects, createProject, listProjects, signedInApi, uniqueName } from "../support/projects_api";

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

async function signedInPage(page: Page): Promise<ProjectsPage> {
  const { username, password } = adminLogin();
  const projects = new ProjectsPage(page);
  await page.goto("/login");
  await projects.signIn(username, password);
  return projects;
}

test("by default archived projects are hidden and active ones have an Archive button", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const { username } = adminLogin();
  const archived = await createProject(api, uniqueName("Hidden by default"));
  made.push(archived.id);
  expect((await api.post(`/api/projects/${archived.id}/archive`)).status()).toBe(200);

  const projects = await signedInPage(page);
  await expect(projects.showArchived).not.toBeChecked();
  for (const name of SEEDED) {
    await expect(projects.cells(name)).toHaveText([name, username, "Archive"]);
    await expect(projects.archiveButton(name)).toHaveCount(1);
  }
  await expect(projects.row(archived.name)).toHaveCount(0);
});

test("archive, show, hide and reload: the archived project is hidden unless shown and marked Archived", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const { username } = adminLogin();
  const p = await createProject(api, uniqueName("Archive from page"));
  made.push(p.id);
  const projects = await signedInPage(page);
  await expect(projects.archiveButton(p.name)).toHaveCount(1);

  await test.step("Archive on its row archives it and the row goes", async () => {
    const archived = page.waitForResponse((r) => r.url().endsWith(`/api/projects/${p.id}/archive`) && r.request().method() === "POST");
    await projects.archiveButton(p.name).click();
    expect((await archived).status()).toBe(200);
    await expect(projects.row(p.name)).toHaveCount(0);
    for (const name of SEEDED) await expect(projects.archiveButton(name)).toHaveCount(1);
    await expect(projects.error).toHaveText("");
  });

  await test.step("Show archived projects lists it as Archived without an Archive button, in id order", async () => {
    await projects.showArchived.check();
    await expect(projects.cells(p.name)).toHaveText([p.name, username, "Archived"]);
    await expect(projects.archiveButton(p.name)).toHaveCount(0);
    await expect(projects.row(p.name)).toHaveClass("archived");
    for (const name of SEEDED) await expect(projects.archiveButton(name)).toHaveCount(1);
    const order = (await projects.rows.allInnerTexts()).map((t) => t.split("\t")[0].trim());
    expect(order.indexOf("Website refresh")).toBeLessThan(order.indexOf("Mobile app"));
    expect(order.indexOf("Mobile app")).toBeLessThan(order.indexOf(p.name));
  });

  await test.step("unchecking hides it again", async () => {
    await projects.showArchived.uncheck();
    await expect(projects.row(p.name)).toHaveCount(0);
    for (const name of SEEDED) await expect(projects.archiveButton(name)).toHaveCount(1);
  });

  await test.step("after a reload it is still archived", async () => {
    await page.goto("/projects");
    await expect(projects.showArchived).not.toBeChecked();
    await expect(projects.archiveButton("Mobile app")).toHaveCount(1);
    await expect(projects.row(p.name)).toHaveCount(0);
    await projects.showArchived.check();
    await expect(projects.cells(p.name)).toHaveText([p.name, username, "Archived"]);
    await expect(projects.archiveButton(p.name)).toHaveCount(0);
  });
});

test("adding a project lists it owned by the signed-in user with an Archive button", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const { username } = adminLogin();
  const name = uniqueName("Added on page");
  const projects = await signedInPage(page);
  await projects.projectName.fill(name);
  const added = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
  await projects.addProject.click();
  const response = await added;
  checkRequestPayload(response.request().postDataJSON(), { name });
  expect(response.status()).toBe(201);
  made.push((await response.json()).id);

  await expect(projects.cells(name)).toHaveText([name, username, "Archive"]);
  await expect(projects.archiveButton(name)).toHaveCount(1);
  await expect(projects.error).toHaveText("");
  await expect(projects.projectName).toHaveValue("");
  const saved = (await listProjects(api)).filter((p) => p.name === name);
  expect(saved).toEqual([{ id: saved[0]?.id, name, owner: username, archived: false }]);
});

test("a failed archive is reported on the page", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const projects = await signedInPage(page);
  await expect(projects.archiveButton("Mobile app")).toHaveCount(1);
  // End the session the way another tab signing out would: the page's own cookie is dropped.
  await page.request.post("/logout");
  const archived = page.waitForResponse((r) => /\/api\/projects\/\d+\/archive$/.test(r.url()));
  await projects.archiveButton("Mobile app").click();
  expect((await archived).status()).toBe(401);
  await expect(projects.error).toHaveText(/\S/);
});
