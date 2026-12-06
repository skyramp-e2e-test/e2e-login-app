// Signs in to the Projects app as the admin the seed creates from ADMIN_USERNAME / ADMIN_PASSWORD.
export const baseUrl = process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000";

export function adminCredentials(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) throw new Error("ADMIN_USERNAME and ADMIN_PASSWORD must both be set");
  return { username, password };
}

/** POST /login with the admin form fields; returns the Cookie header value ("sid=<64 hex>"). */
export async function signIn(): Promise<string> {
  const { username, password } = adminCredentials();
  const res = await fetch(`${baseUrl}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username, password }).toString(),
    redirect: "manual",
  });
  const sid = /sid=([a-f0-9]{64})/.exec(res.headers.get("set-cookie") || "");
  if (!sid) throw new Error(`sign-in at ${baseUrl}/login was refused (status ${res.status})`);
  return `sid=${sid[1]}`;
}
