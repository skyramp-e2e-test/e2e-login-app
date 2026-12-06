// Page object for /login and /projects, shared by the archive-projects browser tests.
import { expect, Locator, Page } from "@playwright/test";
import { newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { BASE_URL, adminUsername } from "./projects-api";

export class ProjectsPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = newSkyrampPlaywrightPage(page);
  }

  get heading(): Locator {
    return this.page.getByRole("heading", { name: "Projects" });
  }
  get signedInAs(): Locator {
    return this.page.locator("#me");
  }
  get showArchived(): Locator {
    return this.page.getByRole("checkbox", { name: "Show archived projects" });
  }
  get projectName(): Locator {
    return this.page.getByLabel("Project name");
  }
  get addButton(): Locator {
    return this.page.getByRole("button", { name: "Add project" });
  }
  get error(): Locator {
    return this.page.getByRole("alert");
  }
  get rows(): Locator {
    return this.page.locator("#list").getByRole("row");
  }
  row(name: string): Locator {
    return this.rows.filter({ has: this.page.getByRole("cell", { name, exact: true }) });
  }
  archiveButton(name: string): Locator {
    return this.row(name).getByRole("button", { name: "Archive" });
  }

  /** Opens / (which redirects to /login), signs in as the admin and waits for the Projects page. */
  async signIn(): Promise<void> {
    const password = process.env.ADMIN_PASSWORD;
    if (!password) throw new Error("ADMIN_PASSWORD must be set");
    await this.page.goto(`${BASE_URL}/`);
    await expect(this.page).toHaveURL(/\/login/);
    await this.page.getByLabel("Username").fill(adminUsername());
    await this.page.getByLabel("Password").fill(password);
    await this.page.getByRole("button", { name: "Sign in" }).click();
    await expect(this.page).toHaveURL(/\/projects$/);
    await expect(this.heading).toBeVisible();
    await expect(this.signedInAs).toHaveText(`Signed in as ${adminUsername()} (admin)`);
  }

  async open(): Promise<void> {
    await this.page.goto(`${BASE_URL}/projects`);
    await expect(this.signedInAs).toHaveText(`Signed in as ${adminUsername()} (admin)`);
  }

  /** Adds a project through the form, checks the request body, and returns the created project's id. */
  async add(name: string): Promise<number> {
    await this.projectName.fill(name);
    const responsePromise = this.page.waitForResponse(
      (r) => r.url().endsWith("/api/projects") && r.request().method() === "POST",
    );
    await this.addButton.click();
    const response = await responsePromise;
    expect(response.request().postDataJSON()).toEqual({ name });
    expect(response.status()).toBe(201);
    await expect(this.row(name)).toHaveCount(1);
    return (await response.json()).id;
  }

  /** Clicks Archive in the row of `name` and checks the request goes to that project's archive route. */
  async archive(name: string, id: number): Promise<void> {
    const requestPromise = this.page.waitForRequest((r) => /\/api\/projects\/[^/]+\/archive$/.test(r.url()));
    await this.archiveButton(name).click();
    const request = await requestPromise;
    expect(request.method()).toBe("POST");
    expect(new URL(request.url()).pathname).toBe(`/api/projects/${id}/archive`);
    await request.response();
  }

  /** Checks a non-archived row: its name, owner and exactly one Archive button. */
  async expectActiveRow(name: string): Promise<void> {
    const row = this.row(name);
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("cell")).toHaveText([name, adminUsername(), "Archive"]);
    await expect(row.getByRole("button", { name: "Archive" })).toHaveCount(1);
    await expect(row).not.toHaveClass(/archived/);
  }

  /** Checks an archived row: name, owner, "Archived", class archived, and no button. */
  async expectArchivedRow(name: string): Promise<void> {
    await expect(this.row(name)).toHaveCount(1);
    await expect(this.row(name)).toHaveClass(/(^|\s)archived(\s|$)/);
    await expect(this.row(name).getByRole("cell")).toHaveText([name, adminUsername(), "Archived"]);
    await expect(this.row(name).getByRole("button")).toHaveCount(0);
  }

  /** Checks that `names` appear in this order in the table. */
  async expectOrder(names: string[]): Promise<void> {
    await expect
      .poll(async () => {
        const rowTexts = await this.rows.allInnerTexts();
        const listed = rowTexts.map((t) => t.split("\t")[0].trim()).filter((c) => names.includes(c));
        return listed;
      }, { message: `rows ${names.join(", ")} listed in this order` })
      .toEqual(names);
  }
}
