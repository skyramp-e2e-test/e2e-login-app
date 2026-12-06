// User journey: archive a project and find it again under "Show archived projects".
import { expect } from "@playwright/test";
import { test } from "@skyramp/skyramp";
import { uniq } from "../support/projects-api";
import { ProjectsPage } from "../support/projects-page";

const SEEDED = ["Website refresh", "Mobile app"];

test("archive a project and find it again under Show archived projects", async ({ page }) => {
  test.setTimeout(90_000);
  const projects = new ProjectsPage(page);
  const keep = uniq("Walk keep");
  const gone = uniq("Walk archive");
  let goneId = 0;

  await test.step("1. sign in and land on Projects", async () => {
    await projects.signIn();
    await expect(projects.showArchived).not.toBeChecked();
  });

  await test.step("2. add two projects", async () => {
    await projects.add(keep);
    goneId = await projects.add(gone);
    for (const n of [keep, gone, ...SEEDED]) await expect.soft(async () => projects.expectActiveRow(n)).toPass();
  });

  await test.step("3. archive one of them", async () => {
    await projects.archive(gone, goneId);
    await expect.soft(projects.row(gone)).toHaveCount(0);
    for (const n of [keep, ...SEEDED]) await expect.soft(async () => projects.expectActiveRow(n)).toPass();
  });

  await test.step("4. tick Show archived projects", async () => {
    await projects.showArchived.click();
    await expect.soft(async () => projects.expectArchivedRow(gone)).toPass();
    await expect.soft(async () => projects.expectOrder([...SEEDED, keep, gone])).toPass();
  });

  await test.step("5. untick Show archived projects", async () => {
    await projects.showArchived.click();
    await expect.soft(projects.row(gone)).toHaveCount(0);
    for (const n of [keep, ...SEEDED]) await expect.soft(async () => projects.expectActiveRow(n)).toPass();
  });

  await test.step("6. reopen Projects and tick Show archived projects", async () => {
    await projects.open();
    await expect(projects.showArchived).not.toBeChecked();
    await projects.expectActiveRow(keep);
    await expect(projects.row(gone)).toHaveCount(0);
    await projects.expectOrder([...SEEDED, keep]);

    await projects.showArchived.click();
    await projects.expectOrder([...SEEDED, keep, gone]);
    for (const n of [keep, ...SEEDED]) await projects.expectActiveRow(n);
    await projects.expectArchivedRow(gone);
    await expect(projects.error).toHaveText("");
  });
});
