// Projects page: Archive buttons, the "Show archived projects" checkbox and the add form.
// Started from a Skyramp walk recording of the archive journey.
import { test, checkRequestPayload, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { APIRequestContext, Page } from "@playwright/test";
import { adminCredentials, archiveQuietly, baseUrl, createProject, listProjects, signIn, unique } from "../support/projects-api";

test.use({ viewport: { width: 1280, height: 900 } });

class ProjectsPage {
  constructor(readonly page: Page) {}
  get list() { return this.page.locator("#list"); }
  get rows() { return this.list.getByRole("row"); }
  get me() { return this.page.locator("#me"); }
  get error() { return this.page.getByRole("alert"); }
  get showArchived() { return this.page.getByRole("checkbox", { name: "Show archived projects" }); }
  get projectName() { return this.page.getByLabel("Project name"); }
  get addProject() { return this.page.getByRole("button", { name: "Add project" }); }
  row(name: string) { return this.list.getByRole("row", { name }); }
  get archivedMarks() { return this.list.getByRole("cell", { name: "Archived", exact: true }); }
  /** The listed rows' names, in table order (the order is what the callers check). */
  async rowOrder(names: string[]) {
    const texts = await this.rows.allTextContents();
    return names.map((n) => texts.findIndex((t) => t.startsWith(n)));
  }
  archiveButton(name: string) { return this.row(name).getByRole("button", { name: "Archive" }); }

  /** Opens /projects, signs in on the /login page it redirects to, and waits for the list. */
  async signIn(entry: "/projects" | "/login" = "/projects") {
    const { username, password } = adminCredentials();
    await this.page.goto(`${baseUrl}${entry}`);
    await expect(this.page).toHaveURL(/\/login$/);
    await this.page.getByLabel("Username").fill(username);
    await this.page.getByLabel("Password").fill(password);
    await this.page.getByRole("button", { name: "Sign in" }).click();
    await expect(this.page).toHaveURL(/\/projects$/);
    await expect(this.row("Website refresh")).toBeVisible();
  }

  /** Checks a row's three cells: name, owner and either an Archive button or the word Archived. */
  async expectRow(name: string, archived: boolean) {
    const cells = this.row(name).getByRole("cell");
    await expect(cells).toHaveText([name, adminCredentials().username, archived ? "Archived" : "Archive"]);
    await expect(this.row(name).getByRole("button", { name: "Archive" })).toHaveCount(archived ? 0 : 1);
    if (archived) {
      await expect(this.row(name)).toHaveClass("archived");
      await expect(this.row(name).getByRole("cell", { name, exact: true })).toHaveCSS("text-decoration-line", "line-through");
    } else {
      await expect(this.row(name)).not.toHaveClass("archived");
    }
  }
}

let cookie: string;
const made: number[] = [];

async function seedProject(request: APIRequestContext, prefix: string, archived = false) {
  cookie ||= await signIn(request);
  const p = await createProject(request, cookie, unique(prefix));
  made.push(p.id);
  if (archived) expect((await request.post(`${baseUrl}/api/projects/${p.id}/archive`, { headers: { cookie } })).status()).toBe(200);
  return p;
}

async function openProjects(page: Page) {
  page = newSkyrampPlaywrightPage(page);
  const projects = new ProjectsPage(page);
  await projects.signIn();
  return projects;
}

test.afterEach(async ({ request }) => {
  cookie ||= await signIn(request);
  await archiveQuietly(request, cookie, made.splice(0));
});

test("archive a project, then find it again under Show archived projects", async ({ page, request }) => {
  test.setTimeout(90_000);
  page = newSkyrampPlaywrightPage(page);
  const projects = new ProjectsPage(page);
  const { username } = adminCredentials();
  const name = unique("Quarterly report");

  await test.step("1. sign in from /projects", async () => {
    await projects.signIn("/login");
    await expect.soft(projects.me).toHaveText(`Signed in as ${username} (admin)`);
    await projects.expectRow("Website refresh", false);
    await projects.expectRow("Mobile app", false);
    await expect.soft(projects.showArchived).not.toBeChecked();
    await expect.soft(projects.archivedMarks).toHaveCount(0);
  });

  await test.step("2. add a project through the form", async () => {
    await projects.projectName.fill(name);
    const added = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
    await projects.addProject.click();
    const res = await added;
    checkRequestPayload(res.request().postDataJSON(), { name });
    made.push((await res.json()).id);
    await projects.expectRow(name, false);
    await expect.soft(projects.projectName).toHaveValue("");
    await expect.soft(projects.error).toHaveText("");
  });

  await test.step("3. archive it", async () => {
    const url = page.url();
    let loads = 0;
    page.on("load", () => loads++);
    const archived = page.waitForResponse((r) => /\/api\/projects\/\d+\/archive$/.test(r.url()));
    await projects.archiveButton(name).click();
    expect.soft((await archived).status()).toBe(200);
    await expect.soft(projects.row(name)).toHaveCount(0);
    expect.soft(page.url()).toBe(url);
    expect.soft(loads).toBe(0);
    await projects.expectRow("Website refresh", false);
    await projects.expectRow("Mobile app", false);
  });

  await test.step("4. tick Show archived projects", async () => {
    await projects.showArchived.check();
    await projects.expectRow(name, true);
    await projects.expectRow("Website refresh", false);
    await projects.expectRow("Mobile app", false);
    const [website, mobile, added] = await projects.rowOrder(["Website refresh", "Mobile app", name]);
    expect.soft(website).toBeLessThan(mobile);
    expect.soft(mobile).toBeLessThan(added);
  });

  await test.step("5. untick it", async () => {
    await projects.showArchived.uncheck();
    await expect.soft(projects.row(name)).toHaveCount(0);
    await expect.soft(projects.archivedMarks).toHaveCount(0);
    await projects.expectRow("Website refresh", false);
    await projects.expectRow("Mobile app", false);
  });

  await test.step("6. reload, then tick Show archived projects", async () => {
    await page.reload();
    await expect(projects.row("Website refresh")).toBeVisible();
    await expect.soft(projects.showArchived).not.toBeChecked();
    await expect.soft(projects.row(name)).toHaveCount(0);
    await projects.showArchived.check();
    await projects.expectRow(name, true);
    await projects.expectRow("Website refresh", false);
    await projects.expectRow("Mobile app", false);
    await expect.soft(projects.me).toHaveText(`Signed in as ${username} (admin)`);
    await expect.soft(projects.error).toHaveText("");
  });
});

test("each active project row shows its name, owner and an Archive button", async ({ page, request }) => {
  const p = await seedProject(request, "Row check");
  const projects = await openProjects(page);
  await projects.expectRow(p.name, false);
});

test("clicking Archive removes the row without a page reload and archives the project", async ({ page, request }) => {
  const p = await seedProject(request, "Click archive");
  const projects = await openProjects(page);
  await projects.expectRow(p.name, false);
  const url = page.url();
  let loads = 0;
  page.on("load", () => loads++);
  await projects.archiveButton(p.name).click();
  await expect(projects.row(p.name)).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(loads).toBe(0);
  expect((await listProjects(request, cookie)).find((x) => x.id === p.id)?.archived).toBe(true);
});

test("archived projects are hidden by default", async ({ page, request }) => {
  const active = await seedProject(request, "Default active");
  const archived = await seedProject(request, "Default archived", true);
  const projects = await openProjects(page);
  await expect(projects.showArchived).not.toBeChecked();
  await projects.expectRow(active.name, false);
  await projects.expectRow("Website refresh", false);
  await projects.expectRow("Mobile app", false);
  await expect(projects.row(archived.name)).toHaveCount(0);
  await expect(projects.archivedMarks).toHaveCount(0);
});

test("ticking Show archived projects lists archived projects in id order, marked Archived", async ({ page, request }) => {
  const first = await seedProject(request, "Order first");
  const archived = await seedProject(request, "Order archived", true);
  const last = await seedProject(request, "Order last");
  const projects = await openProjects(page);
  await projects.showArchived.check();
  await projects.expectRow(archived.name, true);
  await projects.expectRow(first.name, false);
  await projects.expectRow(last.name, false);
  const [firstAt, archivedAt, lastAt] = await projects.rowOrder([first.name, archived.name, last.name]);
  expect(firstAt).toBeGreaterThanOrEqual(0);
  expect(firstAt).toBeLessThan(archivedAt);
  expect(archivedAt).toBeLessThan(lastAt);
});

test("unticking Show archived projects hides archived projects again", async ({ page, request }) => {
  const active = await seedProject(request, "Untick active");
  const archived = await seedProject(request, "Untick archived", true);
  const projects = await openProjects(page);
  await projects.showArchived.check();
  await projects.expectRow(archived.name, true);
  await projects.showArchived.uncheck();
  await expect(projects.row(archived.name)).toHaveCount(0);
  await projects.expectRow(active.name, false);
});

test("an archived project stays archived after a reload", async ({ page, request }) => {
  const p = await seedProject(request, "Reload archive");
  const projects = await openProjects(page);
  await projects.archiveButton(p.name).click();
  await expect(projects.row(p.name)).toHaveCount(0);
  await page.reload();
  await expect(projects.row("Website refresh")).toBeVisible();
  await expect(projects.showArchived).not.toBeChecked();
  await expect(projects.row(p.name)).toHaveCount(0);
  await projects.showArchived.check();
  await projects.expectRow(p.name, true);
});

test("a project added through the form appears as an active project", async ({ page, request }) => {
  cookie ||= await signIn(request);
  const projects = await openProjects(page);
  const name = unique("Form added");
  await projects.projectName.fill(name);
  const added = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
  await projects.addProject.click();
  const res = await added;
  checkRequestPayload(res.request().postDataJSON(), { name });
  made.push((await res.json()).id);
  await projects.expectRow(name, false);
  await expect(projects.projectName).toHaveValue("");
  await expect(projects.error).toHaveText("");
});

test("a refused archive is reported on the page and the row stays", async ({ page }) => {
  const projects = await openProjects(page);
  await page.route("**/api/projects/*/archive", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "no such project" }) }));
  const reloaded = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "GET");
  await projects.archiveButton("Mobile app").click();
  await reloaded;
  await projects.expectRow("Mobile app", false);
  await expect(projects.error).toHaveText(/archive/i);
});
