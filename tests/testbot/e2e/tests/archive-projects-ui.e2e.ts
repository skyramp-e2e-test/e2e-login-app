// Browser tests of archiving on the Projects page. Drafted from a Skyramp walk (request-body checks kept in
// ProjectsPage.add / ProjectsPage.archive), then strengthened to each case's expected outcome.
import { expect } from "@playwright/test";
import { test } from "@skyramp/skyramp";
import { ProjectsApi, uniq } from "../support/projects-api";
import { ProjectsPage } from "../support/projects-page";

const SEEDED = ["Website refresh", "Mobile app"];

test.describe.configure({ timeout: 60_000 });

test("every project that is not archived is listed with its owner and an Archive button", async ({ page }) => {
  const projects = new ProjectsPage(page);
  await projects.signIn();
  const name = uniq("Row");
  await projects.add(name);
  for (const n of [name, ...SEEDED]) await projects.expectActiveRow(n);
});

test("clicking Archive removes that row without a reload and leaves the other rows", async ({ page }) => {
  const projects = new ProjectsPage(page);
  await projects.signIn();
  const keep = uniq("Keep");
  const gone = uniq("Archive");
  await projects.add(keep);
  const goneId = await projects.add(gone);

  // A reload would reset the page; mark the document to prove the row went without one.
  await page.evaluate(() => ((window as any).__noReload = true));
  await projects.archive(gone, goneId);
  await expect(projects.row(gone)).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__noReload)).toBe(true);
  for (const n of [keep, ...SEEDED]) await projects.expectActiveRow(n);
  await expect(projects.error).toHaveText("");
});

test("an archived project stays archived after a reload and in the API", async ({ page }) => {
  const projects = new ProjectsPage(page);
  await projects.signIn();
  const name = uniq("Saved");
  const id = await projects.add(name);
  await projects.archive(name, id);
  await expect(projects.row(name)).toHaveCount(0);

  await page.reload();
  await expect(projects.showArchived).not.toBeChecked();
  await projects.expectActiveRow("Mobile app");
  await expect(projects.row(name)).toHaveCount(0);
  await projects.showArchived.check();
  await projects.expectArchivedRow(name);

  const api = await ProjectsApi.signIn();
  const items = await api.list();
  expect(items.filter((p) => p.id === id)).toEqual([{ id, name, owner: process.env.ADMIN_USERNAME, archived: true }]);
});

test("archived projects are hidden when the page opens, shown marked Archived when ticked, hidden again when unticked", async ({ page }) => {
  const api = await ProjectsApi.signIn();
  const before = await api.create(uniq("Before"));
  const archived = await api.create(uniq("Hidden"));
  const after = await api.create(uniq("After"));
  expect((await api.archive(archived.id)).statusCode).toBe(200);

  const projects = new ProjectsPage(page);
  await projects.signIn();

  await test.step("hidden by default", async () => {
    await expect(projects.showArchived).not.toBeChecked();
    await expect(projects.row(archived.name)).toHaveCount(0);
    for (const n of [before.name, after.name, ...SEEDED]) await projects.expectActiveRow(n);
  });

  await page.evaluate(() => ((window as any).__noReload = true));

  await test.step("shown when ticked, in id order, marked Archived with no button", async () => {
    await projects.showArchived.click();
    await expect(projects.showArchived).toBeChecked();
    await projects.expectArchivedRow(archived.name);
    await projects.expectOrder([...SEEDED, before.name, archived.name, after.name]);
    for (const n of [before.name, after.name, ...SEEDED]) await projects.expectActiveRow(n);
  });

  await test.step("hidden again when unticked", async () => {
    await projects.showArchived.click();
    await expect(projects.showArchived).not.toBeChecked();
    await expect(projects.row(archived.name)).toHaveCount(0);
    for (const n of [before.name, after.name, ...SEEDED]) await projects.expectActiveRow(n);
  });

  expect(await page.evaluate(() => (window as any).__noReload)).toBe(true);
});

test("a failed archive request is reported in the error alert and the row stays", async ({ page }) => {
  const projects = new ProjectsPage(page);
  await projects.signIn();
  await projects.expectActiveRow("Mobile app");

  // The archive answer is stubbed: the real "Mobile app" project is never archived.
  await page.route("**/api/projects/*/archive", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "no such project" }) }),
  );
  const responsePromise = page.waitForResponse((r) => /\/api\/projects\/[^/]+\/archive$/.test(r.url()));
  await projects.archiveButton("Mobile app").click();
  expect((await responsePromise).status()).toBe(404);

  await expect(projects.error).not.toHaveText("");
  await projects.expectActiveRow("Mobile app");
});
