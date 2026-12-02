// Journey: sign in, add two projects, archive one, reload, show archived projects and hide them again.
import { expect, test } from "@playwright/test";
import { LoginPage, Project, ProjectsPage, admin, apiSession, archiveAll, baseUrl } from "../projects-app";
import { newSkyrampPlaywrightPage } from "@skyramp/skyramp";

const stamp = `${Date.now()}`;
const A = `Walk archive A ${stamp}`;
const B = `Walk keep B ${stamp}`;
const made: number[] = [];

test.afterAll(async () => {
  const api = await apiSession();
  await archiveAll(api, made);
  await api.dispose();
});

test("archive a project, then show and hide archived projects", async ({ page: raw }) => {
  const page = newSkyrampPlaywrightPage(raw);
  const projects = new ProjectsPage(page);
  const { username } = admin();
  let a: Project | undefined;
  let b: Project | undefined;

  await test.step("1. sign in from / and land on /projects", async () => {
    await page.goto(`${baseUrl}/`);
    await expect(page).toHaveURL(`${baseUrl}/login`);
    await new LoginPage(page).signInAsAdmin();
    await expect(page).toHaveURL(`${baseUrl}/projects`);
    await expect(projects.heading()).toBeVisible();
    await expect(page.getByText(`Signed in as ${username} (admin)`)).toBeVisible();
    await expect.soft(projects.showArchived()).not.toBeChecked();
    await expect.soft(projects.row("Website refresh")).toBeVisible();
    await expect.soft(projects.row("Mobile app")).toBeVisible();
  });

  await test.step("2. add projects A and B", async () => {
    a = await projects.add(A);
    made.push(a.id);
    b = await projects.add(B);
    made.push(b.id);
    for (const name of [A, B]) {
      await expect.soft(projects.row(name).getByRole("cell")).toHaveText([name, username, "Archive"]);
    }
    await expect.soft(projects.alert()).toHaveText("");
  });

  await test.step("3. archive A from its row", async () => {
    const archived = page.waitForResponse((r: any) => r.url().endsWith(`/api/projects/${a!.id}/archive`) && r.request().method() === "POST");
    await projects.archiveButton(A).click();
    expect.soft((await archived).status()).toBe(200);
    await expect.soft(projects.row(A)).toHaveCount(0);
    await expect.soft(projects.archiveButton(B)).toBeVisible();
    await expect.soft(projects.row("Website refresh")).toBeVisible();
    await expect.soft(projects.row("Mobile app")).toBeVisible();
  });

  await test.step("4. reload /projects", async () => {
    await page.reload();
    await expect(projects.row(B)).toBeVisible();
    await expect.soft(projects.row(A)).toHaveCount(0);
    await expect.soft(projects.showArchived()).not.toBeChecked();
  });

  await test.step("5. show archived projects", async () => {
    await projects.showArchived().click();
    const rowA = projects.row(A);
    await expect.soft(rowA.getByRole("cell")).toHaveText([A, username, "Archived"]);
    await expect.soft(rowA.getByRole("button", { name: "Archive" })).toHaveCount(0);
    await expect.soft(rowA).toHaveClass("archived");
    await expect.soft(rowA.getByRole("cell", { name: A })).toHaveCSS("text-decoration-line", "line-through");
    await expect.soft(projects.archiveButton(B)).toBeVisible();
    expect.soft(await projects.orderOf(["Website refresh", "Mobile app", A, B])).toEqual(["Website refresh", "Mobile app", A, B]);
  });

  await test.step("6. hide archived projects again", async () => {
    await projects.showArchived().click();
    await expect(projects.showArchived()).not.toBeChecked();
    await expect(projects.row(A)).toHaveCount(0);
    for (const name of ["Website refresh", "Mobile app", B]) {
      await expect(projects.row(name).getByRole("cell")).toHaveText([name, username, "Archive"]);
    }
    // The outcome holds after a reload.
    await page.reload();
    await expect(projects.row(B)).toBeVisible();
    await expect(projects.showArchived()).not.toBeChecked();
    for (const name of ["Website refresh", "Mobile app", B]) {
      await expect(projects.row(name).getByRole("cell")).toHaveText([name, username, "Archive"]);
    }
    expect(await projects.orderOf(["Website refresh", "Mobile app", A, B])).toEqual(["Website refresh", "Mobile app", B]);
    await expect(projects.alert()).toHaveText("");
    await expect(projects.row(A)).toHaveCount(0);
  });
});
