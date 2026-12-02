// Calls to the projects API shared by the archive tests: sign in as the seeded admin, create and list projects.
import { expect, request as playwrightRequest, APIRequestContext } from "@playwright/test";

export const baseUrl = process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000";

export type Project = { id: number; name: string; owner: string; archived: boolean };

/** The seeded admin's login, from the same variables the app's seed reads. */
export function adminLogin(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) throw new Error("ADMIN_USERNAME and ADMIN_PASSWORD must be set (the app seeds its admin from them)");
  return { username, password };
}

/** Signs in through POST /login and returns an API client that sends the session cookie. */
export async function signedInApi(): Promise<APIRequestContext> {
  const { username, password } = adminLogin();
  const anon = await playwrightRequest.newContext({ baseURL: baseUrl });
  const res = await anon.post("/login", { form: { username, password }, maxRedirects: 0 });
  expect(res.status(), "POST /login answers a redirect").toBe(302);
  const sid = /sid=([a-f0-9]{64})/.exec(res.headers()["set-cookie"] || "")?.[1];
  await anon.dispose();
  expect(sid, "POST /login sets the sid cookie").toBeTruthy();
  return playwrightRequest.newContext({ baseURL: baseUrl, extraHTTPHeaders: { Cookie: `sid=${sid}` } });
}

export const uniqueName = (prefix: string) => `${prefix} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export async function createProject(api: APIRequestContext, name: string): Promise<Project> {
  const res = await api.post("/api/projects", { data: { name } });
  expect(res.status(), "POST /api/projects").toBe(201);
  return res.json();
}

export async function listProjects(api: APIRequestContext): Promise<Project[]> {
  const res = await api.get("/api/projects");
  expect(res.status(), "GET /api/projects").toBe(200);
  return (await res.json()).items;
}

/**
 * The app has no route that deletes a project: what a test made is archived at the end, so it no longer shows on
 * the Projects page by default. The rows stay in the database (names start with the prefix each test uses).
 */
export async function archiveProjects(api: APIRequestContext, ids: number[]): Promise<void> {
  for (const id of ids) await api.post(`/api/projects/${id}/archive`).catch(() => undefined);
}
