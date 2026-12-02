// Calls to the projects app's API that the archive tests share: sign in as the seeded admin and read or add projects.
import { expect, type APIRequestContext } from "@playwright/test";

export const baseUrl = (process.env.SKYRAMP_TEST_BASE_URL || process.env.SKYRAMP_TEST_SERVICE_URL_APP || "http://localhost:3000").replace(/\/$/, "");

/** The admin account scripts/seed.js creates, read from the same variables the seed reads. */
export function adminLogin(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) throw new Error("ADMIN_USERNAME and ADMIN_PASSWORD must be set (the account scripts/seed.js creates)");
  return { username, password };
}

export type Project = { id: number; name: string; owner: string; archived: boolean };

/** Signs in through POST /login (form-encoded, redirects off) and answers the `sid=<64 hex>` cookie header to send. */
export async function signIn(request: APIRequestContext): Promise<string> {
  const { username, password } = adminLogin();
  const res = await request.post(`${baseUrl}/login`, { form: { username, password }, maxRedirects: 0 });
  expect(res.status(), "POST /login answers a redirect").toBe(302);
  const m = /sid=([a-f0-9]{64})/.exec(res.headers()["set-cookie"] || "");
  expect(m, "POST /login sets a sid cookie").not.toBeNull();
  return `sid=${m![1]}`;
}

export async function listProjects(request: APIRequestContext, cookie: string): Promise<Project[]> {
  const res = await request.get(`${baseUrl}/api/projects`, { headers: { cookie } });
  expect(res.status(), "GET /api/projects").toBe(200);
  return (await res.json()).items;
}

export async function createProject(request: APIRequestContext, cookie: string, name: string): Promise<Project> {
  const res = await request.post(`${baseUrl}/api/projects`, { headers: { cookie }, data: { name } });
  expect(res.status(), `POST /api/projects ${name}`).toBe(201);
  return res.json();
}

/** Each project of `before` as it reads in `after` (projects other tests add meanwhile are left out). */
export function sameProjects(before: Project[], after: Project[]): Project[] {
  return before.map((p) => after.find((q) => q.id === p.id) as Project);
}
