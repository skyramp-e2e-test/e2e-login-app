// Projects page: archive a project, hide archived ones unless "Show archived projects" is checked.
// Recorded with the Skyramp walk helper, then fitted: credentials from the environment, a step per action,
// and checks of what the user sees after each one. The app has no delete route, so projects these tests make stay;
// their names start with "tb-" (.skyramp/cleanup/remove-test-projects.sh removes them).
import { test, checkRequestPayload, expect, newSkyrampPlaywrightPage } from '@skyramp/skyramp';
import type { Page } from '@playwright/test';
import { adminCredentials, baseUrl, createProject, signIn, uniqueName } from './projects-session';

const pageTimeout = 15000;

test.use({
    viewport: { width: 1280, height: 900 },
});

const rowOf = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });
const archiveButtonOf = (page: Page, name: string) => rowOf(page, name).getByRole('button', { name: 'Archive' });
const showArchived = (page: Page) => page.getByRole('checkbox', { name: 'Show archived projects' });
/** The list's rows' texts, top to bottom: positions in it are id order. */
const rowTexts = (page: Page) => page.locator('#list').getByRole('row').allTextContents();
const positionOf = (texts: string[], name: string) => texts.findIndex((t) => t.startsWith(name));

/** The row shows the project's name and owner, each in a cell of its own. */
async function expectRow(page: Page, name: string, owner: string) {
    await expect(rowOf(page, name).getByRole('cell', { name, exact: true })).toBeVisible();
    await expect(rowOf(page, name).getByRole('cell', { name: owner, exact: true })).toBeVisible();
}

/** Signs the browser in through the API (the page shares its cookies) and makes the given projects; opens /projects. */
async function openWith(page: Page, names: { active?: string[]; archived?: string[] }) {
    const cookie = await signIn(page.request);
    const made: Record<string, number> = {};
    for (const name of [...(names.active || []), ...(names.archived || [])]) made[name] = (await createProject(page.request, cookie, name)).id;
    for (const name of names.archived || []) {
        const res = await page.request.post(`${baseUrl}/api/projects/${made[name]}/archive`, { headers: { Cookie: cookie } });
        expect(res.status()).toBe(200);
    }
    await page.goto(`${baseUrl}/projects`);
    await expect(page.getByText(`Signed in as ${adminCredentials().username} (admin)`)).toBeVisible();
    return made;
}

test('archive a project and find it again under Show archived projects', async ({ page }) => {
    test.setTimeout(60000);
    page.setDefaultTimeout(pageTimeout);
    page = newSkyrampPlaywrightPage(page);
    const { username, password } = adminCredentials();
    const name = uniqueName('Journey archive');
    const expectedPayload1 = { name };

    await test.step('1. sign in from / and land on Projects', async () => {
        await page.goto(`${baseUrl}/`);
        await expect(page).toHaveURL(/\/login/);
        await page.getByLabel('Username').fill(username);
        await page.getByLabel('Password').fill(password);
        await page.getByRole('button', { name: 'Sign in' }).click();
        await expect(page).toHaveURL(/\/projects$/);
        await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
        await expect(page.getByText(`Signed in as ${username} (admin)`)).toBeVisible();
    });

    await test.step('2. the list loads with Show archived projects unchecked', async () => {
        await expect.soft(showArchived(page)).not.toBeChecked();
        for (const seeded of ['Website refresh', 'Mobile app']) {
            await expectRow(page, seeded, username);
            await expect.soft(archiveButtonOf(page, seeded)).toBeVisible();
        }
    });

    await test.step('3. add a project: its row shows with an Archive button', async () => {
        await page.getByLabel('Project name').fill(name);
        const responsePromise0 = page.waitForResponse('**/api/projects');
        await page.getByRole('button', { name: 'Add project' }).click();
        const response0 = await responsePromise0;
        checkRequestPayload(response0.request().postDataJSON(), expectedPayload1);
        await expectRow(page, name, username);
        await expect.soft(archiveButtonOf(page, name)).toBeVisible();
        await expect.soft(page.getByRole('alert')).toHaveText('');
    });

    await test.step('4. archive it: its row leaves the list without a reload', async () => {
        const responsePromise1 = page.waitForResponse('**/api/projects/*/archive');
        await archiveButtonOf(page, name).click();
        const response1 = await responsePromise1;
        expect.soft(response1.status()).toBe(200);
        await expect.soft(rowOf(page, name)).toHaveCount(0);
        await expect.soft(page).toHaveURL(/\/projects$/);
    });

    await test.step('5. the other projects are still listed with their Archive buttons', async () => {
        for (const seeded of ['Website refresh', 'Mobile app']) {
            await expectRow(page, seeded, username);
            await expect.soft(archiveButtonOf(page, seeded)).toBeVisible();
        }
    });

    await test.step('6. Show archived projects brings it back, marked Archived, after the seeded ones', async () => {
        await showArchived(page).check();
        await expectRow(page, name, username);
        await expect.soft(rowOf(page, name).getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
        await expect.soft(archiveButtonOf(page, name)).toHaveCount(0);
        const names = await rowTexts(page);
        expect.soft(positionOf(names, name)).toBeGreaterThan(positionOf(names, 'Mobile app'));
        expect.soft(positionOf(names, 'Mobile app')).toBeGreaterThan(positionOf(names, 'Website refresh'));
    });

    await test.step('7. unchecking hides it again', async () => {
        await showArchived(page).uncheck();
        await expect.soft(rowOf(page, name)).toHaveCount(0);
        await expectRow(page, 'Website refresh', username);
    });

    await test.step('8. after a reload it is still hidden', async () => {
        await page.reload();
        await expect.soft(showArchived(page)).not.toBeChecked();
        await expectRow(page, 'Website refresh', username);
        await expect.soft(rowOf(page, name)).toHaveCount(0);
    });

    await test.step('9. checked after the reload, it shows as Archived; the seeded ones keep their Archive buttons', async () => {
        await showArchived(page).check();
        await expectRow(page, name, username);
        await expect(rowOf(page, name).getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
        await expect(archiveButtonOf(page, name)).toHaveCount(0);
        for (const seeded of ['Website refresh', 'Mobile app']) {
            await expectRow(page, seeded, username);
            await expect(archiveButtonOf(page, seeded)).toBeVisible();
        }
        const names = await rowTexts(page);
        expect(positionOf(names, 'Website refresh')).toBeLessThan(positionOf(names, 'Mobile app'));
        expect(positionOf(names, 'Mobile app')).toBeLessThan(positionOf(names, name));
        await expect(page.getByRole('alert')).toHaveText('');
    });
});

test.describe('Projects page', () => {
    test.beforeEach(async ({ page }) => {
        page.setDefaultTimeout(pageTimeout);
    });

    test('by default only active projects are listed, each with name, owner and an Archive button', async ({ page }) => {
        page = newSkyrampPlaywrightPage(page);
        const active = uniqueName('default-active');
        const archived = uniqueName('default-archived');
        await openWith(page, { active: [active], archived: [archived] });
        await expect(showArchived(page)).not.toBeChecked();
        await expectRow(page, active, adminCredentials().username);
        await expect(archiveButtonOf(page, active)).toBeVisible();
        await expect(rowOf(page, archived)).toHaveCount(0);
    });

    test('checking Show archived projects lists archived ones marked Archived, unchecking hides them again', async ({ page }) => {
        page = newSkyrampPlaywrightPage(page);
        const archived = uniqueName('shown-archived');
        const active = uniqueName('shown-active');
        await openWith(page, { archived: [archived], active: [active] });
        await expect(rowOf(page, archived)).toHaveCount(0);

        await showArchived(page).check();
        await expectRow(page, archived, adminCredentials().username);
        await expect(rowOf(page, archived).getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
        await expect(archiveButtonOf(page, archived)).toHaveCount(0);
        await expectRow(page, active, adminCredentials().username);
        await expect(archiveButtonOf(page, active)).toBeVisible();
        // openWith makes the active project first, so the archived one comes after it in id order.
        const names = await rowTexts(page);
        expect(positionOf(names, active)).toBeGreaterThanOrEqual(0);
        expect(positionOf(names, archived)).toBeGreaterThan(positionOf(names, active));

        await showArchived(page).uncheck();
        await expect(rowOf(page, archived)).toHaveCount(0);
        await expectRow(page, active, adminCredentials().username);
        await expect(archiveButtonOf(page, active)).toBeVisible();
    });

    test('clicking Archive removes that row right away and leaves the other active rows', async ({ page }) => {
        page = newSkyrampPlaywrightPage(page);
        const target = uniqueName('click-archive');
        const other = uniqueName('click-other');
        await openWith(page, { active: [target, other] });
        await expect(archiveButtonOf(page, target)).toBeVisible();

        const archived = page.waitForResponse('**/api/projects/*/archive');
        await archiveButtonOf(page, target).click();
        expect((await archived).status()).toBe(200);
        await expect(rowOf(page, target)).toHaveCount(0);
        await expect(page).toHaveURL(/\/projects$/);
        await expectRow(page, other, adminCredentials().username);
        await expect(archiveButtonOf(page, other)).toBeVisible();
        await expectRow(page, 'Website refresh', adminCredentials().username);
        await expect(archiveButtonOf(page, 'Website refresh')).toBeVisible();
    });

    test('an archived project stays hidden after a reload and shows as Archived when asked', async ({ page }) => {
        page = newSkyrampPlaywrightPage(page);
        const target = uniqueName('reload-archive');
        await openWith(page, { active: [target] });
        const archived = page.waitForResponse('**/api/projects/*/archive');
        await archiveButtonOf(page, target).click();
        expect((await archived).status()).toBe(200);

        await page.goto(`${baseUrl}/projects`);
        await expect(showArchived(page)).not.toBeChecked();
        await expectRow(page, 'Website refresh', adminCredentials().username);
        await expect(rowOf(page, target)).toHaveCount(0);

        await showArchived(page).check();
        await expectRow(page, target, adminCredentials().username);
        await expect(rowOf(page, target).getByRole('cell', { name: 'Archived', exact: true })).toBeVisible();
        await expect(archiveButtonOf(page, target)).toHaveCount(0);
    });

    test('a failed archive tells the user and keeps the project listed', async ({ page }) => {
        page = newSkyrampPlaywrightPage(page);
        const target = uniqueName('fail');
        await openWith(page, { active: [target] });
        await page.route('**/api/projects/*/archive', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' }));

        const answered = page.waitForResponse('**/api/projects/*/archive');
        await archiveButtonOf(page, target).click();
        expect((await answered).status()).toBe(500);
        // The wording is not fixed; like Add project's "Could not add the project (<status>)", it must say something.
        await expect(page.getByRole('alert')).toHaveText(/\S/);
        await expectRow(page, target, adminCredentials().username);
        await expect(archiveButtonOf(page, target)).toBeVisible();
    });
});
