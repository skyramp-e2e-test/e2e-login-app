// Projects API: archiving a project (POST /api/projects/:id/archive) and the archived flag on list and create.
// Started from a Skyramp integration draft; signs in with the admin login (sid cookie) the way the app's users do.
import { test, SkyrampClient, getResponseValue, uniqueSuffix } from "@skyramp/skyramp";
import assert from "assert";
import { adminCredentials, baseUrl, signIn } from "../support/session";

type Project = { id: number; name: string; owner: string; archived: boolean };

const URL_localhost = baseUrl;
const client = new SkyrampClient();
let headers: Record<string, string> = {};
// The API has no delete route: what these tests add is archived when they end, so it leaves the Projects page.
const made: number[] = [];

// Projects other test files create in parallel (the browser tests) may change while these run: leave them out of
// the "nothing else changed" comparisons.
const othersInFlight = (p: Project) => p.name.startsWith("Archive me ") || p.name.startsWith("ui-archive-");

function body(response: any): any {
  return JSON.parse(response.responseBody);
}

async function listProjects(): Promise<Project[]> {
  const response = await client.sendRequest({ url: URL_localhost, path: "/api/projects", method: "GET", headers });
  assert.strictEqual(response.statusCode, 200, "GET /api/projects status code");
  return body(response).items;
}

async function createProject(prefix: string): Promise<Project> {
  const response = await client.sendRequest({
    url: URL_localhost,
    path: "/api/projects",
    method: "POST",
    body: JSON.stringify({ name: prefix }),
    headers,
    dataOverride: { name: uniqueSuffix(prefix) },
  });
  assert.strictEqual(response.statusCode, 201, "POST /api/projects status code");
  made.push(body(response).id);
  return body(response);
}

async function archive(id: number | string) {
  return client.sendRequest({
    url: URL_localhost,
    path: "/api/projects/{projects}/archive",
    method: "POST",
    body: "{}",
    headers,
    pathParams: { projects: String(id) },
  });
}

function stable(items: Project[], except: number[] = []): Project[] {
  return items.filter((p) => !except.includes(p.id) && !othersInFlight(p));
}

test.describe("projects archive API", () => {
  test.beforeAll(async () => {
    headers = { Cookie: await signIn(), "Content-Type": "application/json" };
  });

  test.afterAll(async () => {
    for (const id of made) await archive(id);
  });

  test("archiving an active project answers it archived and the list reports it", async () => {
    const created = await createProject("Arch-");
    const before = await listProjects();

    const archivePostResponse = await archive(created.id);
    assert.strictEqual(archivePostResponse.statusCode, 200, "status code");
    assert.deepStrictEqual(body(archivePostResponse), {
      id: created.id,
      name: created.name,
      owner: adminCredentials().username,
      archived: true,
    });
    assert.notStrictEqual(getResponseValue(archivePostResponse, "id"), null, "value should not be null");

    const after = await listProjects();
    const mine = after.filter((p) => p.id === created.id);
    assert.deepStrictEqual(mine, [{ id: created.id, name: created.name, owner: adminCredentials().username, archived: true }]);
    assert.deepStrictEqual(stable(after, [created.id]), stable(before, [created.id]), "every other project unchanged");
  });

  async function archiveMissing(id: string) {
    const before = await listProjects();
    const response = await archive(id);
    assert.strictEqual(response.statusCode, 404, "status code");
    assert.deepStrictEqual(body(response), { error: "no such project" });
    assert.deepStrictEqual(stable(await listProjects()), stable(before), "projects unchanged");
  }

  test("archiving id 999999, which names no project, answers 404 and changes nothing", async () => {
    await archiveMissing("999999");
  });

  test("archiving id 0, which names no project, answers 404 and changes nothing", async () => {
    await archiveMissing("0");
  });

  test("archiving id -1, which names no project, answers 404 and changes nothing", async () => {
    await archiveMissing("-1");
  });

  test("archiving an already archived project keeps it archived once with the same name and owner", async () => {
    const created = await createProject("Arch-twice-");
    const first = await archive(created.id);
    assert.strictEqual(first.statusCode, 200, "first archive status code");
    const before = await listProjects();

    const second = await archive(created.id);
    assert.ok(second.statusCode < 500, `second archive must not be a server error, got ${second.statusCode}`);

    const after = await listProjects();
    assert.deepStrictEqual(after.filter((p) => p.id === created.id), [
      { id: created.id, name: created.name, owner: adminCredentials().username, archived: true },
    ]);
    assert.deepStrictEqual(stable(after, [created.id]), stable(before, [created.id]), "no other project changed");
  });

  test("listing projects reports a boolean archived flag on each item, in id order", async () => {
    const created = await createProject("New-list-");
    const items = await listProjects();
    for (const p of items) {
      assert.deepStrictEqual(Object.keys(p).sort(), ["archived", "id", "name", "owner"], `fields of project ${p.id}`);
      assert.strictEqual(typeof p.archived, "boolean", `archived of project ${p.id}`);
    }
    const ids = items.map((p) => p.id);
    assert.deepStrictEqual(ids, [...ids].sort((a, b) => a - b), "items in id order");
    const seeded = items.filter((p) => p.name === "Website refresh" || p.name === "Mobile app");
    assert.deepStrictEqual(seeded.map((p) => [p.name, p.archived]), [["Website refresh", false], ["Mobile app", false]]);
    assert.deepStrictEqual(items.filter((p) => p.id === created.id), [
      { id: created.id, name: created.name, owner: adminCredentials().username, archived: false },
    ]);
  });

  test("adding a project answers 201 with archived false and the signed-in owner", async () => {
    const name = uniqueSuffix("New-");
    const response = await client.sendRequest({
      url: URL_localhost,
      path: "/api/projects",
      method: "POST",
      body: JSON.stringify({ name }),
      headers,
    });
    assert.strictEqual(response.statusCode, 201, "status code");
    const created = body(response);
    made.push(created.id);
    assert.strictEqual(typeof created.id, "number");
    assert.deepStrictEqual(created, { id: created.id, name, owner: adminCredentials().username, archived: false });
  });

  async function addRefused(payload: string) {
    const before = await listProjects();
    const response = await client.sendRequest({ url: URL_localhost, path: "/api/projects", method: "POST", body: payload, headers });
    assert.strictEqual(response.statusCode, 400, "status code");
    assert.deepStrictEqual(body(response), { error: "name is required" });
    assert.deepStrictEqual(stable(await listProjects()), stable(before), "projects unchanged");
  }

  test("adding a project with no name is refused with 400 and adds nothing", async () => {
    await addRefused("{}");
  });

  test("adding a project with an empty name is refused with 400 and adds nothing", async () => {
    await addRefused('{"name":""}');
  });
});
