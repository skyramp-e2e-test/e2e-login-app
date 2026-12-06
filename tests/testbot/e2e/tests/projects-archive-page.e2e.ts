// Projects page: the Archive button, the "Show archived projects" box, and what the page shows when an archive fails.
// Fitted from the Skyramp walk recording of the archive journey (archive-projects.e2e.ts).
import { test, checkRequestPayload, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { Page } from "@playwright/test";
import { LoginPage, ProjectsPage } from "../support/projects-page";
import { adminCredentials, baseUrl, signIn } from "../support/session";

test.use({ viewport: { width: 1280, height: 900 } });

const seeded = ["Website refresh", "Mobile app"];

async function openProjects(page: Page): Promise<ProjectsPage> {
  const login = new LoginPage(page);
  await login.open();
  await login.signInAsAdmin();
  const projects = new ProjectsPage(page);
  await expect(projects.me).toHaveText(`Signed in as ${adminCredentials().username} (admin)`);
  return projects;
}

/** Adds a project through the API (setup, not under test) and returns it. */
async function addProject(name: string, archived = false): Promise<{ id: number; name: string }> {
  const headers = { Cookie: await signIn(), "Content-Type": "application/json" };
  const created = await (await fetch(`${baseUrl}/api/projects`, { method: "POST", headers, body: JSON.stringify({ name }) })).json();
  if (archived) await fetch(`${baseUrl}/api/projects/${created.id}/archive`, { method: "POST", headers });
  return created;
}

/** The API has no delete route: archiving takes what a test added off the Projects page. */
async function archiveByName(name: string): Promise<void> {
  const headers = { Cookie: await signIn() };
  const { items } = await (await fetch(`${baseUrl}/api/projects`, { headers })).json();
  for (const p of items.filter((i: any) => i.name === name && !i.archived)) {
    await fetch(`${baseUrl}/api/projects/${p.id}/archive`, { method: "POST", headers });
  }
}

async function apiProject(name: string) {
  const { items } = await (await fetch(`${baseUrl}/api/projects`, { headers: { Cookie: await signIn() } })).json();
  return items.filter((p: any) => p.name === name).map((p: any) => ({ owner: p.owner, archived: p.archived }));
}

test.describe("projects page archive", () => {
  let name = "";
  test.beforeEach(async ({ page }, info) => {
    page.setDefaultTimeout(15000);
    name = `ui-archive-${info.title.slice(0, 12).replace(/\W+/g, "-")}-${Date.now()}`;
  });
  test.afterEach(async () => {
    await archiveByName(name);
  });

  test("clicking Archive removes the row and leaves the other rows as they were", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await addProject(name);
    const projects = await openProjects(page);
    const admin = adminCredentials().username;
    await expect(projects.row(name).getByRole("cell")).toHaveText([name, admin, "Archive"]);

    const archived = page.waitForResponse("**/api/projects/**/archive**");
    await projects.archiveButton(name).click();
    expect((await archived).request().method()).toBe("POST");

    await expect(projects.row(name)).toHaveCount(0);
    for (const s of seeded) await expect(projects.row(s).getByRole("cell")).toHaveText([s, admin, "Archive"]);
  });

  test("an archived project stays hidden after a reload and the API reports it archived", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await addProject(name);
    const projects = await openProjects(page);
    const archived = page.waitForResponse("**/api/projects/**/archive**");
    await projects.archiveButton(name).click();
    await archived;
    await expect(projects.row(name)).toHaveCount(0);

    await page.reload();
    await expect(projects.row(seeded[0])).toHaveCount(1);
    await expect(projects.row(name)).toHaveCount(0);
    await expect(projects.showArchived).not.toBeChecked();
    expect(await apiProject(name)).toEqual([{ owner: adminCredentials().username, archived: true }]);
  });

  test("by default the box is unchecked, archived projects are hidden and active ones have an Archive button", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await addProject(name, true);
    const projects = await openProjects(page);
    const admin = adminCredentials().username;
    await expect(projects.showArchived).toBeVisible();
    await expect(projects.showArchived).not.toBeChecked();
    for (const s of seeded) await expect(projects.row(s).getByRole("cell")).toHaveText([s, admin, "Archive"]);
    await expect(projects.row(name)).toHaveCount(0);
    await expect(projects.archivedCells()).toHaveCount(0);
  });

  test("checking Show archived projects lists the archived project marked Archived, without a button, struck through", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await addProject(name, true);
    const projects = await openProjects(page);
    const admin = adminCredentials().username;
    await projects.showArchived.check();

    await expect(projects.row(name).getByRole("cell")).toHaveText([name, admin, "Archived"]);
    await expect(projects.archiveButton(name)).toHaveCount(0);
    await expect(projects.row(name)).toHaveClass("archived");
    await expect(projects.nameCell(name)).toHaveCSS("text-decoration-line", "line-through");
    await expect(projects.nameCell(name)).toHaveCSS("color", "rgb(136, 136, 136)");
    for (const s of seeded) await expect(projects.row(s).getByRole("cell")).toHaveText([s, admin, "Archive"]);
    // In its id position: after the seeded projects.
    await expect(projects.rows.nth(0).getByRole("cell", { name: seeded[0], exact: true })).toHaveCount(1);
    await expect(projects.rows.nth(1).getByRole("cell", { name: seeded[1], exact: true })).toHaveCount(1);
  });

  test("unchecking Show archived projects hides the archived project again", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await addProject(name, true);
    const projects = await openProjects(page);
    const admin = adminCredentials().username;
    await projects.showArchived.check();
    await expect(projects.row(name)).toHaveCount(1);

    await projects.showArchived.uncheck();
    await expect(projects.row(name)).toHaveCount(0);
    await expect(projects.archivedCells()).toHaveCount(0);
    for (const s of seeded) await expect(projects.row(s).getByRole("cell")).toHaveText([s, admin, "Archive"]);
  });

  test("a newly added project is listed as active with the signed-in owner and an Archive button", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const projects = await openProjects(page);
    await projects.projectName.fill(name);
    const added = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
    await projects.addProject.click();
    // Validate request payload
    checkRequestPayload((await added).request().postDataJSON(), { name });

    const admin = adminCredentials().username;
    await expect(projects.row(name).getByRole("cell")).toHaveText([name, admin, "Archive"]);
    await expect(projects.row(name)).not.toHaveClass(/archived/);
    expect(await apiProject(name)).toEqual([{ owner: admin, archived: false }]);
  });

  test("when the archive request fails the page shows an error in the alert", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await addProject(name);
    const projects = await openProjects(page);
    await expect(projects.archiveButton(name)).toBeVisible();
    await expect(projects.error).toHaveText("");

    // End the session behind the page's back: the archive request is then refused with 401.
    await page.request.post(`${baseUrl}/logout`);
    const refused = page.waitForResponse("**/api/projects/**/archive**");
    await projects.archiveButton(name).click();
    expect((await refused).status()).toBe(401);

    await expect(projects.error).not.toHaveText("");
  });
});
