// Signs in as the seeded admin and calls the projects API with that session, for the archive tests.
import { expect, type APIRequestContext } from "@playwright/test";

export const baseUrl = process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000";

export type Project = { id: number; name: string; owner: string; archived: boolean };

export function adminCredentials(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) throw new Error("ADMIN_USERNAME and ADMIN_PASSWORD must be set (the seed creates the admin from them)");
  return { username, password };
}

/** Signs in through POST /login and returns the session cookie header ("sid=..."). */
export async function signIn(request: APIRequestContext): Promise<string> {
  const { username, password } = adminCredentials();
  const res = await request.post(`${baseUrl}/login`, { form: { username, password }, maxRedirects: 0 });
  expect(res.status(), "POST /login redirects to /projects").toBe(302);
  const sid = /sid=[a-f0-9]{64}/.exec(res.headers()["set-cookie"] || "");
  if (!sid) throw new Error("POST /login set no sid cookie");
  return sid[0];
}

export async function listProjects(request: APIRequestContext, cookie: string): Promise<Project[]> {
  const res = await request.get(`${baseUrl}/api/projects`, { headers: { cookie } });
  expect(res.status(), "GET /api/projects").toBe(200);
  return (await res.json()).items;
}

export async function createProject(request: APIRequestContext, cookie: string, name: string): Promise<Project> {
  const res = await request.post(`${baseUrl}/api/projects`, { headers: { cookie }, data: { name } });
  expect(res.status(), "POST /api/projects").toBe(201);
  return res.json();
}

/**
 * Cleanup: the API has no delete route, so a project a test made is archived, which takes it out of the page's
 * default list. Errors are swallowed so a cleanup never hides the test's own failure.
 */
export async function archiveQuietly(request: APIRequestContext, cookie: string, ids: number[]): Promise<void> {
  for (const id of ids) {
    await request.post(`${baseUrl}/api/projects/${id}/archive`, { headers: { cookie }, timeout: 5000 }).catch(() => undefined);
  }
}

export const unique = (prefix: string) => `${prefix} ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
