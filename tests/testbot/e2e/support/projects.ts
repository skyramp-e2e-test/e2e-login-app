// Shared helpers for the projects app tests: sign-in, the projects API through Skyramp's client, and the Projects page.
import { request as pwRequest, expect, type Page, type Locator } from "@playwright/test";
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

export function adminUsername(): string {
  const v = process.env.ADMIN_USERNAME;
  if (!v) throw new Error("ADMIN_USERNAME is not set");
  return v;
}

export function adminPassword(): string {
  const v = process.env.ADMIN_PASSWORD;
  if (!v) throw new Error("ADMIN_PASSWORD is not set");
  return v;
}

export function unique(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export type Project = { id: number; name: string; owner: string; archived: boolean };

/** Signs in through POST /login (form-encoded) and returns the sid cookie value. */
export async function signIn(): Promise<string> {
  const ctx = await pwRequest.newContext({ baseURL: baseUrl });
  try {
    const res = await ctx.post("/login", {
      form: { username: adminUsername(), password: adminPassword() },
      maxRedirects: 0,
    });
    const header = res.headers()["set-cookie"] || "";
    const m = /sid=([a-f0-9]{64})/.exec(header);
    if (!m) throw new Error(`sign-in refused: ${res.status()}`);
    return m[1];
  } finally {
    await ctx.dispose();
  }
}

export class ProjectsApi {
  readonly client = new SkyrampClient();
  constructor(readonly sid: string) {}

  async send(method: string, path: string, pathParams?: Record<string, string | number>, body?: object) {
    const res = await this.client.sendRequest({
      url: baseUrl,
      path,
      method,
      pathParams,
      cookies: { sid: this.sid },
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    let json: any;
    try {
      json = res.responseBody ? JSON.parse(res.responseBody) : undefined;
    } catch {
      json = undefined;
    }
    return { status: res.statusCode as number, json, text: res.responseBody as string };
  }

  create(name: string) {
    return this.send("POST", "/api/projects", undefined, { name });
  }

  archive(id: string | number) {
    return this.send("POST", "/api/projects/{id}/archive", { id });
  }

  async list(): Promise<Project[]> {
    const res = await this.send("GET", "/api/projects");
    expect(res.status).toBe(200);
    return res.json.items as Project[];
  }

  /** Archives the active projects this test created, by name: the API offers no delete. */
  async archiveByNames(names: string[]) {
    for (const p of await this.list()) {
      if (names.includes(p.name) && !p.archived) await this.archive(p.id);
    }
  }
}

/** The Projects page (/projects) and the login form that leads to it. */
export class ProjectsPage {
  readonly heading: Locator;
  readonly signedInAs: Locator;
  readonly showArchived: Locator;
  readonly projectName: Locator;
  readonly addProject: Locator;
  readonly alert: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("heading", { name: "Projects" });
    this.signedInAs = page.locator("#me");
    this.showArchived = page.getByLabel("Show archived projects");
    this.projectName = page.getByLabel("Project name");
    this.addProject = page.getByRole("button", { name: "Add project" });
    this.alert = page.getByRole("alert");
  }

  async signIn() {
    await this.page.goto(`${baseUrl}/`);
    await this.page.getByLabel("Username").fill(adminUsername());
    await this.page.getByLabel("Password").fill(adminPassword());
    await this.page.getByRole("button", { name: "Sign in" }).click();
    await expect(this.page).toHaveURL(/\/projects$/);
  }

  row(name: string): Locator {
    return this.page.getByRole("row").filter({ has: this.page.getByRole("cell", { name, exact: true }) });
  }

  archiveButton(name: string): Locator {
    return this.row(name).getByRole("button", { name: "Archive" });
  }

  /** An active row: name, owner, and an Archive button. */
  async expectActiveRow(name: string, owner: string) {
    const row = this.row(name);
    await expect.soft(row).toHaveCount(1);
    await expect.soft(row.getByRole("cell", { name: owner, exact: true })).toHaveCount(1);
    await expect.soft(this.archiveButton(name)).toBeVisible();
  }

  /** An archived row: name, owner, "Archived" in place of a button, class archived. */
  async expectArchivedRow(name: string, owner: string) {
    const row = this.row(name);
    await expect.soft(row).toHaveCount(1);
    await expect.soft(row.getByRole("cell", { name: owner, exact: true })).toHaveCount(1);
    await expect.soft(row.getByRole("cell", { name: "Archived", exact: true })).toHaveCount(1);
    await expect.soft(row.getByRole("button", { name: "Archive" })).toHaveCount(0);
    await expect.soft(row).toHaveClass("archived");
  }
}
