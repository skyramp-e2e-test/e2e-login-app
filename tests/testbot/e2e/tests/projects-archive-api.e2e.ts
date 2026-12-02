// Projects API: archiving a project (POST /api/projects/:id/archive) and the list and add calls the change altered.
// The app has no delete route, so projects these tests make stay; their names start with "tb-"
// (.skyramp/cleanup/remove-test-projects.sh removes them).
import { test, expect } from '@skyramp/skyramp';
import { adminCredentials, baseUrl, createProject, listProjects, signIn, uniqueName, Project } from './projects-session';

/** Projects other tests do not change: those not made by a test run (the seeded ones among them). */
const untouchedBy = (items: Project[]) => items.filter((p) => !p.name.startsWith('tb-'));

test.describe('archive a project through the API', () => {
    test('archiving an active project answers it archived, stores it, and changes nothing else', async ({ request }) => {
        const cookie = await signIn(request);
        const name = uniqueName('arch');
        const created = await createProject(request, cookie, name);
        const control = await createProject(request, cookie, uniqueName('arch-control'));
        const before = await listProjects(request, cookie);

        const res = await request.post(`${baseUrl}/api/projects/${created.id}/archive`, { headers: { Cookie: cookie } });
        expect(res.status()).toBe(200);
        expect(await res.json()).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: true });

        const after = await listProjects(request, cookie);
        expect(after.find((p) => p.id === created.id)).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: true });
        expect(after.find((p) => p.id === control.id)).toEqual(control);
        expect(untouchedBy(after)).toEqual(untouchedBy(before));
    });

    test('archiving a project id that does not exist answers 404 and changes nothing', async ({ request }) => {
        const cookie = await signIn(request);
        const control = await createProject(request, cookie, uniqueName('missing-control'));
        const before = await listProjects(request, cookie);
        for (const id of ['999999', '0', '-1']) {
            const res = await request.post(`${baseUrl}/api/projects/${id}/archive`, { headers: { Cookie: cookie } });
            expect.soft(res.status(), `POST /api/projects/${id}/archive`).toBe(404);
            expect.soft(await res.json(), `POST /api/projects/${id}/archive`).toEqual({ error: 'no such project' });
        }
        const after = await listProjects(request, cookie);
        expect(after.find((p) => p.id === control.id)).toEqual(control);
        expect(untouchedBy(after)).toEqual(untouchedBy(before));
    });

    test('archiving without a login answers 401 and the project stays active', async ({ request, playwright }) => {
        const cookie = await signIn(request);
        const created = await createProject(request, cookie, uniqueName('nologin'));

        // A client of its own: the fixture's keeps the cookie signIn got.
        const anonymous = await playwright.request.newContext();
        const res = await anonymous.post(`${baseUrl}/api/projects/${created.id}/archive`);
        expect(res.status()).toBe(401);
        expect(await res.json()).toEqual({ error: 'sign in first' });
        await anonymous.dispose();

        const after = await listProjects(request, cookie);
        expect(after.find((p) => p.id === created.id)).toEqual({ ...created, archived: false });
    });

    test('archiving an already archived project keeps it archived and changes nothing else', async ({ request }) => {
        const cookie = await signIn(request);
        const name = uniqueName('twice');
        const created = await createProject(request, cookie, name);
        const first = await request.post(`${baseUrl}/api/projects/${created.id}/archive`, { headers: { Cookie: cookie } });
        expect(first.status()).toBe(200);
        const before = await listProjects(request, cookie);

        const second = await request.post(`${baseUrl}/api/projects/${created.id}/archive`, { headers: { Cookie: cookie } });
        // Whether a repeat answers 200 or a conflict is left open; it must not be a server error.
        expect(second.status()).toBeLessThan(500);

        const after = await listProjects(request, cookie);
        expect(after.find((p) => p.id === created.id)).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: true });
        expect(untouchedBy(after)).toEqual(untouchedBy(before));
    });
});

test.describe('list and add projects', () => {
    test('the list gives every project a boolean archived flag and still returns archived ones', async ({ request }) => {
        const cookie = await signIn(request);
        const archived = await createProject(request, cookie, uniqueName('flag-archived'));
        const active = await createProject(request, cookie, uniqueName('flag-active'));
        const res = await request.post(`${baseUrl}/api/projects/${archived.id}/archive`, { headers: { Cookie: cookie } });
        expect(res.status()).toBe(200);

        const list = await request.get(`${baseUrl}/api/projects`, { headers: { Cookie: cookie } });
        expect(list.status()).toBe(200);
        const body = await list.json();
        expect(Object.keys(body)).toEqual(['items']);
        for (const p of body.items as Project[]) {
            expect(Object.keys(p).sort()).toEqual(['archived', 'id', 'name', 'owner']);
            expect(typeof p.archived).toBe('boolean');
        }
        expect(body.items.find((p: Project) => p.id === archived.id)).toEqual({ ...archived, archived: true });
        expect(body.items.find((p: Project) => p.id === active.id)).toEqual({ ...active, archived: false });
    });

    test('a new project is stored with the signed-in user as owner and starts active', async ({ request }) => {
        const cookie = await signIn(request);
        const name = uniqueName('keep');
        const res = await request.post(`${baseUrl}/api/projects`, { headers: { Cookie: cookie }, data: { name } });
        expect(res.status()).toBe(201);
        const created = await res.json();
        expect(typeof created.id).toBe('number');
        expect(created).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: false });

        const list = await listProjects(request, cookie);
        expect(list.find((p) => p.id === created.id)).toEqual({ id: created.id, name, owner: adminCredentials().username, archived: false });
    });
});
