// Browser tests of archiving on the Projects page: the archive journey, and what the page shows when archiving fails.
// Recorded with the Skyramp walk helper, then fitted. A project the journey adds stays (archived): the app has no delete.
import { test, expect, checkRequestPayload, getValue, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { Locator, Page } from "@playwright/test";
import { BASE_URL, adminCredentials, uniqueName } from "../support/projects-api";

const pageTimeout = 15000;

class ProjectsPage {
  constructor(readonly page: Page) {}
  get heading(): Locator { return this.page.getByRole("heading", { name: "Projects" }); }
  get me(): Locator { return this.page.locator("#me"); }
  get alert(): Locator { return this.page.getByRole("alert"); }
  get showArchived(): Locator { return this.page.getByLabel("Show archived projects"); }
  get projectName(): Locator { return this.page.getByLabel("Project name"); }
  get addProject(): Locator { return this.page.getByRole("button", { name: "Add project" }); }
  get rows(): Locator { return this.page.locator("#list").getByRole("row"); }
  row(name: string): Locator { return this.page.getByRole("row", { name }); }
  archiveButton(name: string): Locator { return this.row(name).getByRole("button", { name: "Archive" }); }

  async signIn(): Promise<void> {
    const { username, password } = adminCredentials();
    await this.page.goto(`${BASE_URL}/`);
    await expect(this.page).toHaveURL(/\/login$/);
    await this.page.getByLabel("Username").fill(username);
    await this.page.getByLabel("Password").fill(password);
    await this.page.getByRole("button", { name: "Sign in" }).click();
    await expect(this.page).toHaveURL(/\/projects$/);
  }
}

test.use({ viewport: { width: 1280, height: 900 } });

test("archive a project, then find it again under Show archived projects", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(pageTimeout);
  page = newSkyrampPlaywrightPage(page);
  const projects = new ProjectsPage(page);
  const { username } = adminCredentials();
  const name = uniqueName("Quarterly report");

  await test.step("1. sign in from / and land on /projects", async () => {
    await projects.signIn();
    await expect.soft(projects.heading).toBeVisible();
    await expect.soft(projects.me).toHaveText(`Signed in as ${username} (admin)`);
  });

  await test.step("2. the list shows active projects with Archive buttons, Show archived unchecked", async () => {
    await expect.soft(projects.showArchived).not.toBeChecked();
    for (const seededName of ["Website refresh", "Mobile app"]) {
      await expect.soft(projects.row(seededName).getByRole("cell", { name: username, exact: true })).toBeVisible();
      await expect.soft(projects.archiveButton(seededName)).toBeVisible();
    }
  });

  await test.step("3. add a project", async () => {
    const playwrightRequest0: Record<string, any> = { name };
    await projects.projectName.fill(getValue(playwrightRequest0, "name"));
    const responsePromise0 = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
    await projects.addProject.click();
    const response0 = await responsePromise0;
    checkRequestPayload(response0.request().postDataJSON(), { name });
    expect(response0.status()).toBe(201);
    await expect(projects.row(name)).toBeVisible();
    // The order is what this checks: the project is listed last.
    await expect.soft.poll(async () => (await projects.rows.allInnerTexts()).at(-1)).toContain(name);
    await expect.soft(projects.row(name).getByRole("cell", { name: username, exact: true })).toBeVisible();
    await expect.soft(projects.archiveButton(name)).toBeVisible();
    await expect.soft(projects.projectName).toHaveValue("");
    await expect.soft(projects.alert).toHaveText("");
  });

  await test.step("4. archive it: the row goes, the others stay", async () => {
    const responsePromise1 = page.waitForResponse((r) => /\/api\/projects\/\d+\/archive$/.test(r.url()) && r.request().method() === "POST");
    await projects.archiveButton(name).click();
    const response1 = await responsePromise1;
    expect.soft(response1.status()).toBe(200);
    await expect.soft(projects.row(name)).toHaveCount(0);
    await expect.soft(projects.archiveButton("Website refresh")).toBeVisible();
    await expect.soft(projects.archiveButton("Mobile app")).toBeVisible();
  });

  await test.step("5. Show archived projects brings it back, marked Archived", async () => {
    await projects.showArchived.check();
    await expect.soft(projects.row(name).getByRole("cell", { name: username, exact: true })).toBeVisible();
    await expect.soft(projects.row(name).getByRole("cell", { name: "Archived", exact: true })).toBeVisible();
    await expect.soft(projects.archiveButton(name)).toHaveCount(0);
    await expect.soft(projects.archiveButton("Website refresh")).toBeVisible();
    await expect.soft(projects.archiveButton("Mobile app")).toBeVisible();
  });

  await test.step("6. unchecking hides it again", async () => {
    await projects.showArchived.uncheck();
    await expect.soft(projects.row(name)).toHaveCount(0);
  });

  await test.step("7. after reopening /projects it is still archived", async () => {
    await page.reload();
    await expect.soft(projects.showArchived).not.toBeChecked();
    await expect.soft(projects.archiveButton("Mobile app")).toBeVisible();
    await expect.soft(projects.row(name)).toHaveCount(0);
    await expect.soft(projects.archiveButton("Website refresh")).toBeVisible();
    await expect.soft(projects.alert).toHaveText("");
    await expect.soft(projects.me).toHaveText(`Signed in as ${username} (admin)`);

    await projects.showArchived.check();
    // The order is what this checks: the project is listed last.
    await expect.soft.poll(async () => (await projects.rows.allInnerTexts()).at(-1)).toContain(name);
    await expect.soft(projects.row(name).getByRole("cell", { name: username, exact: true })).toBeVisible();
    await expect.soft(projects.row(name).getByRole("cell", { name: "Archived", exact: true })).toBeVisible();
    await expect.soft(projects.archiveButton(name)).toHaveCount(0);
    await expect.soft(projects.row("Website refresh").getByRole("cell", { name: username, exact: true })).toBeVisible();
    await expect.soft(projects.archiveButton("Website refresh")).toBeVisible();
    await expect.soft(projects.row("Mobile app").getByRole("cell", { name: username, exact: true })).toBeVisible();
    await expect.soft(projects.archiveButton("Mobile app")).toBeVisible();
  });
});

test("a failed archive tells the user in the alert and keeps the row", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(pageTimeout);
  page = newSkyrampPlaywrightPage(page);
  const projects = new ProjectsPage(page);
  await projects.signIn();

  // The archive request fails on the server: stubbed here so the seeded project is not really archived.
  await page.route("**/api/projects/*/archive", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "boom" }) })
      : route.continue(),
  );
  await expect(projects.archiveButton("Website refresh")).toBeVisible();
  const responsePromise0 = page.waitForResponse("**/api/projects/*/archive");
  await projects.archiveButton("Website refresh").click();
  const response0 = await responsePromise0;
  expect(response0.status()).toBe(500);

  await expect(projects.alert).toHaveText(/archive/i);
  await expect(projects.archiveButton("Website refresh")).toBeVisible();
});
