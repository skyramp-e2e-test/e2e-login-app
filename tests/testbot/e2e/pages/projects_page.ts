// The sign-in page and the Projects page (/projects).
import { expect, Locator, Page } from "@playwright/test";

export class ProjectsPage {
  readonly heading: Locator;
  readonly me: Locator;
  readonly showArchived: Locator;
  readonly projectName: Locator;
  readonly addProject: Locator;
  readonly error: Locator;
  readonly rows: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("heading", { name: "Projects" });
    this.me = page.locator("#me");
    this.showArchived = page.getByLabel("Show archived projects");
    this.projectName = page.getByLabel("Project name");
    this.addProject = page.getByRole("button", { name: "Add project" });
    this.error = page.getByRole("alert");
    this.rows = page.locator("#list").getByRole("row");
  }

  /** Signs in through the /login form; the app then lands on /projects. */
  async signIn(username: string, password: string): Promise<void> {
    await this.page.getByLabel("Username").fill(username);
    await this.page.getByLabel("Password").fill(password);
    await this.page.getByRole("button", { name: "Sign in" }).click();
    await expect(this.page).toHaveURL(/\/projects$/);
  }

  row(name: string): Locator {
    return this.page.getByRole("row", { name });
  }

  archiveButton(name: string): Locator {
    return this.row(name).getByRole("button", { name: "Archive" });
  }

  /** The cells of the row, in the table's order: Name, Owner, then the Archive button or 'Archived'. */
  cells(name: string): Locator {
    return this.row(name).getByRole("cell");
  }

  async add(name: string): Promise<void> {
    await this.projectName.fill(name);
    await this.addProject.click();
  }
}
