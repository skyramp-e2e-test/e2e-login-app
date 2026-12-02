// Calls to the Projects app's API that the Testbot tests share: sign-in as the admin and the projects routes.
import { expect, type APIRequestContext } from "@playwright/test";

export const BASE_URL = (process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

/** The admin the app's seed step creates (ADMIN_USERNAME / ADMIN_PASSWORD, as the repo's CI and .env.example name them). */
export function adminCredentials(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME || process.env.SKYRAMP_UI_USERNAME;
  const password = process.env.ADMIN_PASSWORD || process.env.SKYRAMP_UI_PASSWORD;
  if (!username || !password) throw new Error("ADMIN_USERNAME and ADMIN_PASSWORD must be set: the admin sign-in");
  return { username, password };
}

export type Project = { id: number; name: string; owner: string; archived: boolean };

/** A name no other run has used, so the test finds its own project by the name it sent. */
export function uniqueName(label: string): string {
  return `tb ${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Signs in through POST /login (form-encoded) and returns the Cookie header carrying the session id. */
export async function signIn(request: APIRequestContext): Promise<string> {
  const { username, password } = adminCredentials();
  const res = await request.post(`${BASE_URL}/login`, { form: { username, password }, maxRedirects: 0 });
  expect(res.status(), "POST /login redirects after a good sign-in").toBe(302);
  const sid = /sid=([a-f0-9]{64})/.exec(res.headers()["set-cookie"] || "");
  expect(sid, "POST /login sets the sid cookie").not.toBeNull();
  return `sid=${sid![1]}`;
}

export async function listProjects(request: APIRequestContext, cookie: string): Promise<Project[]> {
  const res = await request.get(`${BASE_URL}/api/projects`, { headers: { cookie } });
  expect(res.status(), "GET /api/projects").toBe(200);
  return (await res.json()).items;
}

export async function createProject(request: APIRequestContext, cookie: string, name: string): Promise<Project> {
  const res = await request.post(`${BASE_URL}/api/projects`, { headers: { cookie }, data: { name } });
  expect(res.status(), `POST /api/projects ${name}`).toBe(201);
  return res.json();
}

/** The listed project with this id, or undefined. */
export function byId(items: Project[], id: number): Project | undefined {
  return items.find((p) => p.id === id);
}

/** The seeded project with this name ('Website refresh' or 'Mobile app'). */
export function seeded(items: Project[], name: string): Project | undefined {
  return items.find((p) => p.name === name);
}
