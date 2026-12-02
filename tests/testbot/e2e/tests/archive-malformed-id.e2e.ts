// POST /api/projects/:id/archive with an id that is not a whole number in range.
// On a build where this crashes the server, every signed-in session is lost and the app stays down,
// so this file runs only on its own, against an app it may take down: set TESTBOT_RUN_APP_CRASH_CASES=1.
import { test, expect } from "@playwright/test";
import { ProjectsApi, signIn } from "../support/projects";

test.skip(process.env.TESTBOT_RUN_APP_CRASH_CASES !== "1", "can take the shared app down: run this file alone with TESTBOT_RUN_APP_CRASH_CASES=1");

test("a malformed archive id is refused as a client error and the app keeps serving", async () => {
  const api = new ProjectsApi(await signIn());
  const before = await api.list();

  for (const id of ["abc", "1.5", "1abc", "99999999999"]) {
    let res: { status: number; json: any } | undefined;
    let error: unknown;
    try {
      res = await api.archive(id);
    } catch (e) {
      error = e;
    }
    expect(error, `POST /api/projects/${id}/archive dropped the connection`).toBeUndefined();
    expect([400, 404], `status for id ${id}`).toContain(res!.status);
    expect(typeof res!.json?.error, `JSON error body for id ${id}`).toBe("string");

    const health = await api.send("GET", "/health");
    expect(health.status, `GET /health after id ${id}`).toBe(200);
    expect(health.json).toEqual({ status: "ok" });

    const after = await api.list();
    for (const p of before) expect(after.find((x) => x.id === p.id), `after id ${id}`).toEqual(p);
  }
});
