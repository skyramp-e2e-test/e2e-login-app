// Journey: sign in, add a project, archive it, and find it again under Show archived projects.
import { test, expect, checkRequestPayload, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { ProjectsPage } from "../pages/projects_page";
import { adminLogin, archiveProjects, listProjects, signedInApi, uniqueName } from "../support/projects_api";

const SEEDED = ["Website refresh", "Mobile app"];

test("sign in, add a project, archive it and find it again under Show archived projects", async ({ page }) => {
  test.setTimeout(60000);
  page = newSkyrampPlaywrightPage(page);
  const { username, password } = adminLogin();
  const name = uniqueName("Quarterly report");
  const projects = new ProjectsPage(page);

  try {
    await test.step("1. sign in from /", async () => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/login/);
      await projects.signIn(username, password);
      await expect(projects.heading).toBeVisible();
      await expect(projects.me).toHaveText(`Signed in as ${username} (admin)`);
      await expect(projects.showArchived).toBeVisible();
      await expect(projects.showArchived).not.toBeChecked();
    });

    await test.step("2. the list shows the seeded projects with Archive buttons", async () => {
      for (const seeded of SEEDED) {
        await expect.soft(projects.cells(seeded)).toHaveText([seeded, username, "Archive"]);
        await expect.soft(projects.archiveButton(seeded)).toHaveCount(1);
      }
    });

    await test.step("3. add a project", async () => {
      await projects.projectName.fill(name);
      const added = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
      await projects.addProject.click();
      const response = await added;
      checkRequestPayload(response.request().postDataJSON(), { name });
      expect(response.status()).toBe(201);
      await expect.soft(projects.cells(name)).toHaveText([name, username, "Archive"]);
      await expect.soft(projects.archiveButton(name)).toHaveCount(1);
      await expect.soft(projects.error).toHaveText("");
      await expect.soft(projects.projectName).toHaveValue("");
    });

    await test.step("4. archive it: its row leaves the list", async () => {
      const archived = page.waitForResponse((r) => /\/api\/projects\/\d+\/archive$/.test(r.url()));
      await projects.archiveButton(name).click();
      expect((await archived).status()).toBe(200);
      await expect.soft(projects.row(name)).toHaveCount(0);
      for (const seeded of SEEDED) await expect.soft(projects.archiveButton(seeded)).toHaveCount(1);
      await expect.soft(projects.error).toHaveText("");
    });

    await test.step("5. Show archived projects lists it as Archived", async () => {
      await projects.showArchived.check();
      await expect.soft(projects.cells(name)).toHaveText([name, username, "Archived"]);
      await expect.soft(projects.archiveButton(name)).toHaveCount(0);
      await expect.soft(projects.row(name)).toHaveClass("archived");
      for (const seeded of SEEDED) await expect.soft(projects.archiveButton(seeded)).toHaveCount(1);
      const order = (await projects.rows.allInnerTexts()).map((t) => t.split("\t")[0].trim());
      const at = (n: string) => order.indexOf(n);
      expect.soft(at("Website refresh")).toBeLessThan(at("Mobile app"));
      expect.soft(at("Mobile app")).toBeLessThan(at(name));
    });

    await test.step("6. unchecking hides it again", async () => {
      await projects.showArchived.uncheck();
      await expect.soft(projects.row(name)).toHaveCount(0);
      for (const seeded of SEEDED) await expect.soft(projects.archiveButton(seeded)).toHaveCount(1);
    });

    await test.step("7. after a reload it is still hidden", async () => {
      await page.reload();
      await expect.soft(projects.showArchived).not.toBeChecked();
      for (const seeded of SEEDED) await expect.soft(projects.archiveButton(seeded)).toHaveCount(1);
      await expect.soft(projects.row(name)).toHaveCount(0);
    });

    await test.step("8. after a reload Show archived projects lists it as Archived", async () => {
      await projects.showArchived.check();
      await expect(projects.cells(name)).toHaveText([name, username, "Archived"]);
      await expect(projects.archiveButton(name)).toHaveCount(0);
      await expect(projects.row(name)).toHaveClass("archived");
      for (const seeded of SEEDED) {
        await expect(projects.cells(seeded)).toHaveText([seeded, username, "Archive"]);
      }
      const order = (await projects.rows.allInnerTexts()).map((t) => t.split("\t")[0].trim());
      expect(order.indexOf("Website refresh")).toBeLessThan(order.indexOf("Mobile app"));
      expect(order.indexOf("Mobile app")).toBeLessThan(order.indexOf(name));
      await expect(projects.error).toHaveText("");
      await expect(projects.me).toHaveText(`Signed in as ${username} (admin)`);
    });
  } finally {
    const api = await signedInApi();
    await archiveProjects(api, (await listProjects(api)).filter((p) => p.name === name).map((p) => p.id));
    await api.dispose();
  }
});
