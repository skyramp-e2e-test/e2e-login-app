// POST /api/projects/:id/archive with an id that is not a valid project id. Kept in its own file: when the app
// does not catch the database's rejection of such an id, the request takes the app down, and every test running
// beside it fails with it. After a failing run, restart the app (.skyramp/cleanup/restart-app.sh).
import { test, expect } from '@skyramp/skyramp';
import { baseUrl, createProject, listProjects, signIn, uniqueName } from './projects-session';

const timeout = 5000;

test('a malformed project id is refused as a client error and the app keeps serving', async ({ request }) => {
    const cookie = await signIn(request);
    const control = await createProject(request, cookie, uniqueName('malformed-control'));
    const before = await listProjects(request, cookie);

    for (const id of ['abc', '1.5', '99999999999']) {
        const path = `/api/projects/${id}/archive`;
        const res = await request.post(`${baseUrl}${path}`, { headers: { Cookie: cookie }, timeout }).catch((e: Error) => e);
        if (res instanceof Error) {
            expect.soft(res.message, `POST ${path} got no answer`).toBe('an answer');
        } else {
            // 400 (bad id) or 404 (no such project) is left open to the author; either is a client error with a JSON body.
            expect.soft([400, 404], `POST ${path} status`).toContain(res.status());
            const body = await res.json().catch(() => undefined);
            expect.soft(typeof body?.error, `POST ${path} JSON error body`).toBe('string');
        }
        const health = await request.get(`${baseUrl}/health`, { timeout }).catch((e: Error) => e);
        expect(health instanceof Error ? health.message : health.status(), `GET /health after POST ${path}`).toBe(200);
        const list = await request.get(`${baseUrl}/api/projects`, { headers: { Cookie: cookie }, timeout }).catch((e: Error) => e);
        expect(list instanceof Error ? list.message : list.status(), `GET /api/projects with the same session after POST ${path}`).toBe(200);
    }

    const after = await listProjects(request, cookie);
    expect(after.find((p) => p.id === control.id)).toEqual(control);
    expect(after.filter((p) => !p.name.startsWith('tb-'))).toEqual(before.filter((p) => !p.name.startsWith('tb-')));
});
