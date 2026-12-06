// Journey: archive a project and find it again under "Show archived projects".
// Recorded with the Skyramp walk helper, then fitted to the page objects in ../support.
import { test, checkRequestPayload, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { LoginPage, ProjectsPage } from "../support/projects-page";
import { adminCredentials, baseUrl, signIn } from "../support/session";

const pageTimeout = 15000;

test.use({ viewport: { width: 1280, height: 900 } });

test("archive a project and find it again under Show archived projects", async ({ page }) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(pageTimeout);
  // Wrap playwright page with Skyramp page
  page = newSkyrampPlaywrightPage(page);

  const admin = adminCredentials().username;
  const name = `Archive me ${Date.now()}`;
  const login = new LoginPage(page);
  const projects = new ProjectsPage(page);
  const seeded = ["Website refresh", "Mobile app"];

  await test.step("1. sign in with the admin username and password", async () => {
    await login.open();
    await login.signInAsAdmin();
    await expect(page).toHaveURL(`${baseUrl}/projects`);
    await expect(projects.me).toHaveText(`Signed in as ${admin} (admin)`);
  });

  await test.step("2. the list hides archived projects and shows each active one with an Archive button", async () => {
    await expect.soft(projects.showArchived).not.toBeChecked();
    for (const s of seeded) {
      await expect.soft(projects.row(s)).toHaveCount(1);
      await expect.soft(projects.row(s).getByRole("cell")).toHaveText([s, admin, "Archive"]);
      await expect.soft(projects.archiveButton(s)).toBeVisible();
    }
    await expect.soft(projects.archivedCells()).toHaveCount(0);
  });

  await test.step("3. add a project: it is listed as active after the seeded projects", async () => {
    await projects.projectName.fill(name);
    const responsePromise0 = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
    await projects.addProject.click();
    const response0 = await responsePromise0;
    // Validate request payload
    checkRequestPayload(response0.request().postDataJSON(), { name });
    await expect.soft(projects.row(name).getByRole("cell")).toHaveText([name, admin, "Archive"]);
    // In id order, after the seeded projects (other tests may add rows after it at the same time).
    await expect.soft(projects.rows.nth(0).getByRole("cell", { name: seeded[0], exact: true })).toHaveCount(1);
    await expect.soft(projects.rows.nth(1).getByRole("cell", { name: seeded[1], exact: true })).toHaveCount(1);
  });

  await test.step("4. click Archive on the new row: it leaves the list, the others stay", async () => {
    const responsePromise1 = page.waitForResponse("**/api/projects/**/archive**");
    await projects.archiveButton(name).click();
    const response1 = await responsePromise1;
    expect.soft(response1.request().method()).toBe("POST");
    await expect.soft(projects.row(name)).toHaveCount(0);
    for (const s of seeded) await expect.soft(projects.archiveButton(s)).toBeVisible();
  });

  await test.step("5. reload: the archived project stays hidden, the box unchecked, and the API reports it archived", async () => {
    await projects.open();
    await expect.soft(projects.rows.filter({ hasText: seeded[0] })).toHaveCount(1);
    await expect.soft(projects.row(name)).toHaveCount(0);
    await expect.soft(projects.showArchived).not.toBeChecked();
    const items = (await (await fetch(`${baseUrl}/api/projects`, { headers: { Cookie: await signIn() } })).json()).items;
    expect.soft(items.filter((p: any) => p.name === name).map((p: any) => [p.owner, p.archived])).toEqual([[admin, true]]);
  });

  await test.step("6. check Show archived projects: the project is listed after the seeded ones, marked Archived, without a button", async () => {
    await projects.showArchived.check();
    await expect.soft(projects.row(name).getByRole("cell")).toHaveText([name, admin, "Archived"]);
    await expect.soft(projects.archiveButton(name)).toHaveCount(0);
    await expect.soft(projects.row(name)).toHaveClass("archived");
    await expect.soft(projects.nameCell(name)).toHaveCSS("text-decoration-line", "line-through");
    await expect.soft(projects.nameCell(name)).toHaveCSS("color", "rgb(136, 136, 136)");
    await expect.soft(projects.rows.nth(0).getByRole("cell", { name: seeded[0], exact: true })).toHaveCount(1);
    await expect.soft(projects.rows.nth(1).getByRole("cell", { name: seeded[1], exact: true })).toHaveCount(1);
    for (const s of seeded) await expect.soft(projects.archiveButton(s)).toBeVisible();
  });

  await test.step("7. uncheck it: the project is hidden again and the active rows are unchanged", async () => {
    await projects.showArchived.uncheck();
    await expect(projects.row(name)).toHaveCount(0);
    await expect(projects.showArchived).not.toBeChecked();
    for (const s of seeded) {
      await expect(projects.row(s).getByRole("cell")).toHaveText([s, admin, "Archive"]);
    }
    // In id order: the seeded projects come first.
    await expect(projects.rows.nth(0).getByRole("cell", { name: seeded[0], exact: true })).toHaveCount(1);
    await expect(projects.rows.nth(1).getByRole("cell", { name: seeded[1], exact: true })).toHaveCount(1);
    await expect(projects.archivedCells()).toHaveCount(0);
    await expect(projects.error).toHaveText("");
  });
});
