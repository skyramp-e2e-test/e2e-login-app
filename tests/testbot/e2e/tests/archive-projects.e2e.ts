// The projects page: archive a project, hide archived ones unless 'Show archived projects' is checked.
// Recorded with the Skyramp walk helper, then strengthened. Projects it adds stay: the app cannot delete one.
import { test, checkRequestPayload, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { Page } from "@playwright/test";
import { adminLogin, baseUrl, type Project } from "../support/projects-api";

const pageTimeout = 15000;

test.use({ viewport: { width: 1280, height: 900 } });

const rowOf = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

async function signInThroughPage(page: Page, entry: string) {
  const { username, password } = adminLogin();
  await page.goto(`${baseUrl}${entry}`);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${baseUrl}/projects`);
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
}

async function addProject(page: Page, name: string) {
  await page.getByLabel("Project name").fill(name);
  const added = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Add project" }).click();
  const response = await added;
  checkRequestPayload(response.request().postDataJSON(), { name });
  expect(response.status()).toBe(201);
  return (await response.json()) as Project;
}

/** Names of the project rows in the order the table shows them. */
async function shownNames(page: Page): Promise<string[]> {
  // The order is what is checked: every row's text, its name first, the header row left out.
  const rows = await page.getByRole("row").filter({ has: page.getByRole("cell") }).allInnerTexts();
  return rows.map((t) => t.split("\t")[0].trim());
}

/**
 * Checks the table lists, in id order, every project up to `upTo` (inclusive) that `visible` keeps. Projects other
 * tests add meanwhile have higher ids and are left out of the comparison.
 */
async function expectIdOrder(page: Page, upTo: number, visible: (p: Project) => boolean) {
  const items: Project[] = (await (await page.request.get(`${baseUrl}/api/projects`)).json()).items;
  const expected = items.filter((p) => p.id <= upTo && visible(p)).map((p) => p.name);
  await expect.poll(async () => (await shownNames(page)).slice(0, expected.length)).toEqual(expected);
}

test("archive a project, then find it again under Show archived projects", async ({ page }) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(pageTimeout);
  page = newSkyrampPlaywrightPage(page);
  const { username } = adminLogin();
  const name = `Walk archive ${Date.now()}`;
  const showArchived = page.getByLabel("Show archived projects");
  let created: Project | undefined;

  await test.step("1. sign in from / and land on /projects", async () => {
    await signInThroughPage(page, "/");
    await expect.soft(showArchived).not.toBeChecked();
  });

  await test.step("2. add a project through the form", async () => {
    created = await addProject(page, name);
    expect.soft(created).toEqual({ id: expect.any(Number), name, owner: username, archived: false });
    await expect.soft(page.getByLabel("Project name")).toHaveValue("");
    await expect.soft(page.getByRole("alert")).toHaveText("");
  });

  await test.step("3. the new row and the seeded rows show their owner and an Archive button", async () => {
    for (const n of [name, "Website refresh", "Mobile app"]) {
      await expect.soft(rowOf(page, n).getByRole("cell", { name: n, exact: true }), n).toBeVisible();
      await expect.soft(rowOf(page, n).getByRole("cell", { name: username, exact: true }), n).toBeVisible();
      await expect.soft(rowOf(page, n).getByRole("button", { name: "Archive" }), n).toBeVisible();
    }
  });

  await test.step("4. Archive takes the row out of the list without a reload", async () => {
    const archived = page.waitForResponse((r) => r.url().endsWith(`/api/projects/${created?.id}/archive`));
    await rowOf(page, name).getByRole("button", { name: "Archive" }).click();
    const response = await archived;
    expect.soft(response.status()).toBe(200);
    expect.soft(await response.json()).toEqual({ id: created?.id, name, owner: username, archived: true });
    await expect.soft(rowOf(page, name)).toHaveCount(0);
    for (const n of ["Website refresh", "Mobile app"]) {
      await expect.soft(rowOf(page, n).getByRole("button", { name: "Archive" }), n).toBeVisible();
    }
    const items: Project[] = (await (await page.request.get(`${baseUrl}/api/projects`)).json()).items;
    expect.soft(items.find((p) => p.id === created?.id)).toEqual({ id: created?.id, name, owner: username, archived: true });
  });

  await test.step("5. Show archived projects brings the row back, last, marked Archived", async () => {
    await showArchived.check();
    await expectArchivedRow(page, name);
    await expect.soft(rowOf(page, "Mobile app").getByRole("button", { name: "Archive" })).toBeVisible();
    await expectIdOrder(page, created?.id ?? 0, () => true);
  });

  await test.step("6. unchecking hides the archived row again", async () => {
    await showArchived.uncheck();
    await expect.soft(rowOf(page, name)).toHaveCount(0);
    await expect.soft(rowOf(page, "Website refresh")).toHaveCount(1);
    await expect.soft(rowOf(page, "Mobile app")).toHaveCount(1);
  });

  await test.step("7. reopening /projects starts unchecked with the archived row hidden", async () => {
    await page.reload();
    await expect.soft(showArchived).not.toBeChecked();
    await expect.soft(rowOf(page, "Website refresh")).toHaveCount(1);
    await expect.soft(rowOf(page, name)).toHaveCount(0);
    await expect.soft(page.getByRole("alert")).toHaveText("");
  });

  await test.step("8. Show archived projects after reopening: the archive held, rows in id order", async () => {
    await showArchived.check();
    await expectArchivedRow(page, name);
    // Every project is shown in id order, 'Walk archive <ts>' last of those up to its id.
    await expectIdOrder(page, created?.id ?? 0, () => true);
    for (const n of ["Website refresh", "Mobile app"]) {
      await expect.soft(rowOf(page, n).getByRole("cell", { name: username, exact: true }), n).toBeVisible();
      await expect.soft(rowOf(page, n).getByRole("button", { name: "Archive" }), n).toBeVisible();
    }
    await expect.soft(page.getByRole("alert")).toHaveText("");
    await showArchived.uncheck();
    await expectIdOrder(page, created?.id ?? 0, (p) => !p.archived);
    await expect.soft(rowOf(page, name)).toHaveCount(0);
  });
});

async function expectArchivedRow(page: Page, name: string) {
  const row = rowOf(page, name);
  await expect.soft(row).toHaveCount(1);
  await expect.soft(row.getByRole("cell", { name: adminLogin().username, exact: true })).toBeVisible();
  await expect.soft(row.getByRole("cell", { name: "Archived", exact: true })).toBeVisible();
  await expect.soft(row.getByRole("button", { name: "Archive" })).toHaveCount(0);
}

test("a failed archive request tells the user and leaves the project shown as active", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(pageTimeout);
  page = newSkyrampPlaywrightPage(page);
  const name = `fail-${Date.now()}`;

  await signInThroughPage(page, "/login");
  await addProject(page, name);
  await expect(rowOf(page, name).getByRole("button", { name: "Archive" })).toBeVisible();

  await page.route("**/api/projects/*/archive", (r) =>
    r.fulfill({ status: 404, contentType: "application/json", body: '{"error":"no such project"}' }));
  const answered = page.waitForResponse((r) => r.url().endsWith("/archive"));
  await rowOf(page, name).getByRole("button", { name: "Archive" }).click();
  await answered;

  // As the add form says 'Could not add the project (<status>)', a failed archive must say it failed.
  await expect.soft(page.getByRole("alert")).toHaveText(/archive/i);
  await expect.soft(page.getByRole("alert")).not.toHaveText("");
  await expect.soft(rowOf(page, name).getByRole("cell", { name: "Archived", exact: true })).toHaveCount(0);
  await expect.soft(rowOf(page, name).getByRole("button", { name: "Archive" })).toBeVisible();
});
