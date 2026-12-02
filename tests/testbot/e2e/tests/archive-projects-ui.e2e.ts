// Archiving projects from the Projects page. Started from a Skyramp walk recording.
import { test, expect, newSkyrampPlaywrightPage, checkRequestPayload } from "@skyramp/skyramp";
import { ProjectsApi, ProjectsPage, signIn, adminUsername, unique, baseUrl } from "../support/projects";

let api: ProjectsApi;
const created: string[] = [];

test.beforeAll(async () => {
  api = new ProjectsApi(await signIn());
});

test.afterAll(async () => {
  if (api) await api.archiveByNames(created);
});

test("archive a project and find it again under Show archived projects", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const projects = new ProjectsPage(page);
  const owner = adminUsername();
  const name = `Quarterly report ${unique()}`;
  created.push(name);

  await test.step("1. sign in and land on the Projects page", async () => {
    await projects.signIn();
    await expect.soft(projects.heading).toBeVisible();
    await expect.soft(projects.signedInAs).toHaveText(`Signed in as ${owner} (admin)`);
    await expect.soft(projects.showArchived).not.toBeChecked();
    await projects.expectActiveRow("Website refresh", owner);
    await projects.expectActiveRow("Mobile app", owner);
  });

  await test.step("2. add a project", async () => {
    await projects.projectName.fill(name);
    const added = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
    await projects.addProject.click();
    const res = await added;
    checkRequestPayload(res.request().postDataJSON(), { name });
    expect.soft(res.status()).toBe(201);
    await projects.expectActiveRow(name, owner);
    await expect.soft(projects.projectName).toHaveValue("");
    await expect.soft(projects.alert).toHaveText("");
    await expect.soft(projects.row("Website refresh")).toHaveCount(1);
    await expect.soft(projects.row("Mobile app")).toHaveCount(1);
  });

  await test.step("3. archive it: the row leaves the list", async () => {
    const archived = page.waitForResponse((r) => /\/api\/projects\/\d+\/archive$/.test(r.url()));
    await projects.archiveButton(name).click();
    expect.soft((await archived).status()).toBe(200);
    await expect.soft(projects.row(name)).toHaveCount(0);
    await projects.expectActiveRow("Website refresh", owner);
    await projects.expectActiveRow("Mobile app", owner);
  });

  await test.step("4. show archived projects: it is listed as Archived", async () => {
    await projects.showArchived.check();
    await projects.expectArchivedRow(name, owner);
    await projects.expectActiveRow("Website refresh", owner);
    await projects.expectActiveRow("Mobile app", owner);
  });

  await test.step("5. reload: archived projects hidden again", async () => {
    await page.goto(`${baseUrl}/`);
    await expect(page).toHaveURL(/\/projects$/);
    await expect.soft(projects.showArchived).not.toBeChecked();
    await projects.expectActiveRow("Website refresh", owner);
    await expect.soft(projects.row(name)).toHaveCount(0);
  });

  await test.step("6. show archived after the reload: still Archived", async () => {
    await projects.showArchived.check();
    await projects.expectArchivedRow(name, owner);
    // The archived row comes after the two seeded active rows (id order).
    const rows = await page.getByRole("row").allTextContents();
    const at = (n: string) => rows.findIndex((t) => t.startsWith(n));
    expect.soft(at(name)).toBeGreaterThan(at("Mobile app"));
    expect.soft(at("Mobile app")).toBeGreaterThan(at("Website refresh"));
  });

  await test.step("7. hide archived projects again", async () => {
    await projects.showArchived.uncheck();
    await expect.soft(projects.row(name)).toHaveCount(0);
    await projects.expectActiveRow("Website refresh", owner);
    await projects.expectActiveRow("Mobile app", owner);
    await expect.soft(projects.alert).toHaveText("");
    const items = await api.list();
    expect(items.filter((p) => p.name === name)).toEqual([expect.objectContaining({ name, owner, archived: true })]);
    expect(items.find((p) => p.name === "Website refresh")).toMatchObject({ archived: false });
    expect(items.find((p) => p.name === "Mobile app")).toMatchObject({ archived: false });
  });
});

test("archived projects are not listed when the page opens", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const projects = new ProjectsPage(page);
  const owner = adminUsername();
  const name = `Hidden ${unique()}`;
  const res = await api.create(name);
  expect(res.status).toBe(201);
  created.push(name);
  expect((await api.archive(res.json.id)).status).toBe(200);

  await projects.signIn();
  await projects.expectActiveRow("Website refresh", owner);
  await projects.expectActiveRow("Mobile app", owner);
  await expect(projects.showArchived).not.toBeChecked();
  await expect(projects.row(name)).toHaveCount(0);

  await projects.showArchived.check();
  await projects.expectArchivedRow(name, owner);
});

test("a failed archive request is reported to the user", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const projects = new ProjectsPage(page);
  const owner = adminUsername();

  await projects.signIn();
  await projects.expectActiveRow("Website refresh", owner);
  await page.route("**/api/projects/*/archive", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "no such project" }) }),
  );
  const listed = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "GET");
  await projects.archiveButton("Website refresh").click();
  await listed;

  await expect(projects.alert).toHaveText(/archiv/i);
  await projects.expectActiveRow("Website refresh", owner);
});
