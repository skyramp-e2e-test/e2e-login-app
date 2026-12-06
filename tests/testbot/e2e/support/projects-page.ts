// Page objects for the Projects app's sign-in page and Projects page.
import type { Locator, Page } from "@playwright/test";
import { adminCredentials, baseUrl } from "./session";

export class LoginPage {
  readonly username: Locator;
  readonly password: Locator;
  readonly signIn: Locator;

  constructor(readonly page: Page) {
    this.username = page.getByLabel("Username");
    this.password = page.getByLabel("Password");
    this.signIn = page.getByRole("button", { name: "Sign in" });
  }

  async open(): Promise<void> {
    await this.page.goto(`${baseUrl}/`);
  }

  async signInAsAdmin(): Promise<void> {
    const { username, password } = adminCredentials();
    await this.username.fill(username);
    await this.password.fill(password);
    await this.signIn.click();
  }
}

export class ProjectsPage {
  readonly me: Locator;
  readonly showArchived: Locator;
  readonly projectName: Locator;
  readonly addProject: Locator;
  readonly error: Locator;
  readonly rows: Locator;

  constructor(readonly page: Page) {
    this.me = page.locator("#me");
    this.showArchived = page.getByLabel("Show archived projects");
    this.projectName = page.getByLabel("Project name");
    this.addProject = page.getByRole("button", { name: "Add project" });
    this.error = page.getByRole("alert");
    this.rows = page.locator("#list").getByRole("row");
  }

  async open(): Promise<void> {
    await this.page.goto(`${baseUrl}/projects`);
  }

  row(name: string): Locator {
    return this.rows.filter({ hasText: name });
  }

  archiveButton(name: string): Locator {
    return this.row(name).getByRole("button", { name: "Archive" });
  }

  /** The name cell of a project's row. */
  nameCell(name: string): Locator {
    return this.row(name).getByRole("cell", { name, exact: true });
  }

  /** The "Archived" cells: one per archived row listed. */
  archivedCells(): Locator {
    return this.page.locator("#list").getByRole("cell", { name: "Archived", exact: true });
  }
}
