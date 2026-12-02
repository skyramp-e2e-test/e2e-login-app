// Shared by the projects app tests: the app's address, the admin sign-in, an API session and the projects page.
import { APIRequestContext, Locator, Page, expect, request } from "@playwright/test";
import { newSkyrampPlaywrightPage } from "@skyramp/skyramp";

export const baseUrl = process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000";

export type Project = { id: number; name: string; owner: string; archived: boolean };

/** The admin the app's seed creates, from ADMIN_USERNAME / ADMIN_PASSWORD (never written in a test). */
export function admin(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) throw new Error("ADMIN_USERNAME and ADMIN_PASSWORD must be set");
  return { username, password };
}

/** A unique project name for this run, so reruns and parallel tests do not meet each other's projects. */
export function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** An API client signed in as the admin: POST /login with the form, keeping the sid cookie it sets. */
export async function apiSession(): Promise<APIRequestContext> {
  const api = await request.newContext({ baseURL: baseUrl });
  const { username, password } = admin();
  const res = await api.post("/login", { form: { username, password }, maxRedirects: 0 });
  expect(res.status(), "sign-in redirects").toBe(302);
  expect(res.headers()["set-cookie"] || "", "sign-in sets the session cookie").toMatch(/sid=[a-f0-9]{64}/);
  return api;
}

export async function listProjects(api: APIRequestContext): Promise<Project[]> {
  const res = await api.get("/api/projects");
  expect(res.status()).toBe(200);
  return (await res.json()).items;
}

export async function createProject(api: APIRequestContext, name: string): Promise<Project> {
  const res = await api.post("/api/projects", { data: { name } });
  expect(res.status()).toBe(201);
  return res.json();
}

/** Hides what a test made: the app has no delete route, so archiving is as far as a test can take it away. */
export async function archiveAll(api: APIRequestContext, ids: number[]): Promise<void> {
  for (const id of ids) await api.post(`/api/projects/${id}/archive`).catch(() => undefined);
}

export class LoginPage {
  constructor(readonly page: Page) {}
  readonly username = () => this.page.getByLabel("Username");
  readonly password = () => this.page.getByLabel("Password");
  readonly signIn = () => this.page.getByRole("button", { name: "Sign in" });

  async signInAsAdmin(): Promise<void> {
    const { username, password } = admin();
    await this.username().fill(username);
    await this.password().fill(password);
    await this.signIn().click();
  }
}

export class ProjectsPage {
  constructor(readonly page: Page) {}
  readonly heading = () => this.page.getByRole("heading", { name: "Projects" });
  readonly showArchived = () => this.page.getByRole("checkbox", { name: "Show archived projects" });
  readonly projectName = () => this.page.getByLabel("Project name");
  readonly addProject = () => this.page.getByRole("button", { name: "Add project" });
  readonly alert = () => this.page.getByRole("alert");
  /** The given project names in the order the table lists them (rows found by role; the order is what is checked). */
  async orderOf(names: string[]): Promise<string[]> {
    const texts = await this.page.getByRole("table").getByRole("row").allInnerTexts();
    return texts.map((t) => names.find((n) => t.trim().startsWith(n + "\t"))).filter((n): n is string => n !== undefined);
  }
  row(name: string): Locator {
    return this.page.getByRole("row", { name });
  }
  archiveButton(name: string): Locator {
    return this.row(name).getByRole("button", { name: "Archive" });
  }

  async open(): Promise<void> {
    await this.page.goto(`${baseUrl}/projects`);
    await expect(this.heading()).toBeVisible();
    await expect(this.row("Website refresh")).toBeVisible();
  }

  async add(name: string): Promise<Project> {
    await this.projectName().fill(name);
    const created = this.page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
    await this.addProject().click();
    const res = await created;
    expect(res.request().postDataJSON()).toEqual({ name });
    await expect(this.row(name)).toBeVisible();
    return res.json();
  }
}

/** Signs in through /login and lands on /projects, the page wrapped as Skyramp's tests wrap it. */
export async function openProjectsSignedIn(rawPage: Page): Promise<{ page: Page; projects: ProjectsPage }> {
  const page: Page = newSkyrampPlaywrightPage(rawPage);
  await page.goto(`${baseUrl}/login`);
  await new LoginPage(page).signInAsAdmin();
  await page.waitForURL(`${baseUrl}/projects`);
  const projects = new ProjectsPage(page);
  await expect(projects.heading()).toBeVisible();
  await expect(projects.row("Website refresh")).toBeVisible();
  return { page, projects };
}
