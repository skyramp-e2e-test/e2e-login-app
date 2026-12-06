// Projects API: archiving with a malformed id (not an integer, or past Postgres' integer range).
// Started from a Skyramp contract draft. Each id gets its own test: on a build where one kills the app, the next
// still reports its own result once the app is back.
import { test, SkyrampClient, checkSchema, getResponseValue } from "@skyramp/skyramp";
import assert from "assert";
import { baseUrl, signIn } from "../support/session";

const URL = baseUrl;
const ANSWER_WITHIN_MS = 10_000;

type Project = { id: number; name: string; owner: string; archived: boolean };
// Projects the other test files add and archive while these run are left out of the "nothing changed" comparison.
const settled = (items: Project[]) => items.filter((p) => !/^(Archive me |ui-archive-|Arch-|New-)/.test(p.name));

function within<T>(promise: Promise<T>, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} got no answer within ${ANSWER_WITHIN_MS} ms`)), ANSWER_WITHIN_MS)),
  ]);
}

async function archiveMalformed(id: string): Promise<void> {
  const client = new SkyrampClient();
  const cookie = await signIn();
  const headers = { Cookie: cookie };
  const before = settled((await (await fetch(`${URL}/api/projects`, { headers })).json()).items);

  // Expected Response Body
  const expectedArchivePostResponseBody = `{
      "error": "no such project"
  }`;

  let archivePostResponse: any;
  let archiveError: unknown;
  try {
    archivePostResponse = await within(
      client.sendRequest({ url: URL, path: `/api/projects/${id}/archive`, method: "POST", headers }),
      `POST /api/projects/${id}/archive`,
    );
  } catch (e) {
    archiveError = e;
  }

  // Whatever the archive request did, the app must still answer, and the same session must still work.
  const health = await within(fetch(`${URL}/health`), "GET /health").catch((e) => e as Error);
  const list = await within(fetch(`${URL}/api/projects`, { headers }), "GET /api/projects").catch((e) => e as Error);

  assert.ifError(archiveError);
  assert.ok([400, 404].includes(archivePostResponse.statusCode), `status code 400 or 404, got ${archivePostResponse.statusCode}`);
  assert.ok(checkSchema(archivePostResponse, expectedArchivePostResponseBody), "schema should match");
  assert.strictEqual(typeof getResponseValue(archivePostResponse, "error"), "string", "error message");
  assert.ok(!(health instanceof Error), `GET /health after the archive: ${health instanceof Error ? health.message : ""}`);
  assert.strictEqual((health as Response).status, 200, "GET /health status");
  assert.ok(!(list instanceof Error), `GET /api/projects after the archive: ${list instanceof Error ? list.message : ""}`);
  assert.strictEqual((list as Response).status, 200, "GET /api/projects status with the same session");
  assert.deepStrictEqual(settled((await (list as Response).json()).items), before, "projects unchanged");
}

test("archiving malformed id 1.5 answers a 4xx JSON error and the app keeps answering", async () => {
  test.setTimeout(45_000);
  await archiveMalformed("1.5");
});

test("archiving malformed id abc answers a 4xx JSON error and the app keeps answering", async () => {
  test.setTimeout(45_000);
  await archiveMalformed("abc");
});

test("archiving malformed id 99999999999 answers a 4xx JSON error and the app keeps answering", async () => {
  test.setTimeout(45_000);
  await archiveMalformed("99999999999");
});
