// Shared by the Projects app tests: the app's address, the admin sign-in (a "sid" session cookie, as
// .skyramp/sut/get-auth-token.sh gets it) and run-unique project names.
import { expect, getBaseUrl } from '@skyramp/skyramp';
import type { APIRequestContext } from '@playwright/test';

export const baseUrl = getBaseUrl('SKYRAMP_TEST_BASE_URL', 'http://localhost:3000');

/** The admin the app's seed creates from ADMIN_USERNAME / ADMIN_PASSWORD. */
export function adminCredentials(): { username: string; password: string } {
    const username = process.env.ADMIN_USERNAME;
    const password = process.env.ADMIN_PASSWORD;
    if (!username || !password) throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD must be set (the admin sign-in)');
    return { username, password };
}

/** Signs in through POST /login and returns the "sid=..." cookie to send as the Cookie header. */
export async function signIn(request: APIRequestContext): Promise<string> {
    const { username, password } = adminCredentials();
    const res = await request.post(`${baseUrl}/login`, { form: { username, password }, maxRedirects: 0 });
    expect(res.status(), 'POST /login redirects after a good sign-in').toBe(302);
    const sid = /sid=[a-f0-9]{64}/.exec(res.headers()['set-cookie'] || '');
    expect(sid, 'POST /login sets the sid cookie').not.toBeNull();
    return sid![0];
}

/** A project name no other run uses; every name starts with "tb-" so .skyramp/cleanup can find what tests leave. */
export function uniqueName(prefix: string): string {
    return `tb-${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export type Project = { id: number; name: string; owner: string; archived: boolean };

/** GET /api/projects with the given session cookie: its items. */
export async function listProjects(request: APIRequestContext, cookie: string): Promise<Project[]> {
    const res = await request.get(`${baseUrl}/api/projects`, { headers: { Cookie: cookie } });
    expect(res.status(), 'GET /api/projects').toBe(200);
    return (await res.json()).items;
}

/** POST /api/projects {name}: the created project. */
export async function createProject(request: APIRequestContext, cookie: string, name: string): Promise<Project> {
    const res = await request.post(`${baseUrl}/api/projects`, { headers: { Cookie: cookie }, data: { name } });
    expect(res.status(), 'POST /api/projects').toBe(201);
    return res.json();
}
