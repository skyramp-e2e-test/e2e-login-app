// Shared by the archive-projects tests: signs in as the admin and calls the Projects API with the session cookie.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const BASE_URL: string = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

// Every project these tests create starts with this, so .skyramp/cleanup/ can find what a stopped run left.
export const TEST_PREFIX = "tb-archive";

export type Project = { id: number; name: string; owner: string; archived: boolean };

export function adminUsername(): string {
  const v = process.env.ADMIN_USERNAME;
  if (!v) throw new Error("ADMIN_USERNAME must be set");
  return v;
}

function adminPassword(): string {
  const v = process.env.ADMIN_PASSWORD;
  if (!v) throw new Error("ADMIN_PASSWORD must be set");
  return v;
}

export function uniq(label: string): string {
  return `${TEST_PREFIX} ${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Signs in through POST /login (form-encoded, as the login page does) and returns the "sid=<hex>" cookie. */
export async function signInCookie(): Promise<string> {
  const res = await fetch(`${BASE_URL}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: adminUsername(), password: adminPassword() }).toString(),
  });
  const m = /sid=[a-f0-9]{64}/.exec(res.headers.get("set-cookie") || "");
  if (!m) throw new Error(`sign-in as the admin was refused (status ${res.status})`);
  return m[0];
}

export class ProjectsApi {
  readonly client = new SkyrampClient();
  constructor(readonly cookie: string) {}

  static async signIn(): Promise<ProjectsApi> {
    return new ProjectsApi(await signInCookie());
  }

  get headers(): Record<string, string> {
    return { Cookie: this.cookie };
  }

  async create(name: string): Promise<Project> {
    const r = await this.client.sendRequest({
      url: BASE_URL,
      path: "/api/projects",
      method: "POST",
      body: JSON.stringify({ name }),
      headers: this.headers,
    });
    if (r.statusCode !== 201) throw new Error(`create ${name}: ${r.statusCode} ${r.responseBody}`);
    return JSON.parse(r.responseBody);
  }

  async archive(id: number | string, body?: unknown): Promise<{ statusCode: number; body: any }> {
    const r = await this.client.sendRequest({
      url: BASE_URL,
      path: `/api/projects/${id}/archive`,
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: this.headers,
    });
    let parsed: any;
    try {
      parsed = JSON.parse(r.responseBody);
    } catch {
      parsed = r.responseBody;
    }
    return { statusCode: r.statusCode, body: parsed };
  }

  async list(): Promise<Project[]> {
    const r = await this.client.sendRequest({ url: BASE_URL, path: "/api/projects", method: "GET", headers: this.headers });
    if (r.statusCode !== 200) throw new Error(`list: ${r.statusCode} ${r.responseBody}`);
    return JSON.parse(r.responseBody).items;
  }
}
