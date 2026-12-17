// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";

vi.mock("@/lib/config", () => ({ config: { ALLOWED_GH_ID: 101 } }));

vi.mock("@/lib/config.public", () => ({
  publicConfig: {
    NEXT_PUBLIC_SUPABASE_URL: "http://auth.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "key",
  },
}));

const cookies = vi.hoisted(() => ({ getAll: vi.fn(), set: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: async () => cookies }));

const base64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

function sessionCookie() {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${base64url({ alg: "ES256" })}.${base64url({ exp: expires_at })}.signature`;
  return {
    name: "sb-auth-auth-token",
    value: `base64-${base64url({ access_token, refresh_token: "refresh", expires_at, token_type: "bearer" })}`,
  };
}

function signInAs(user: object) {
  cookies.getAll.mockReturnValue([sessionCookie()]);
  vi.stubGlobal("fetch", async () =>
    Response.json({ id: "account", aud: "authenticated", ...user }),
  );
}

const github = (sub: string, user_name: string) => ({
  provider: "github",
  identity_data: { sub, user_name },
});

const email = { provider: "email", identity_data: { sub: "some-uuid" } };

const claimsToBeAdmin = { provider_id: "101", sub: "101", user_name: "admin" };

const refused = {
  digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/login;/),
};

beforeEach(() => {
  cookies.getAll.mockReturnValue([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requireAdmin", () => {
  it("lets in the allowed GitHub account", async () => {
    signInAs({ identities: [email, github("101", "admin")] });

    expect(await auth.requireAdmin()).toEqual({
      id: "account",
      githubId: 101,
      username: "admin",
    });
  });

  it.each([
    ["another GitHub account", { identities: [github("202", "someone")] }],
    [
      "another GitHub account whose profile claims the admin's id",
      {
        identities: [github("202", "someone")],
        user_metadata: claimsToBeAdmin,
      },
    ],
    [
      "an email account whose profile claims the admin's id",
      { identities: [email], user_metadata: claimsToBeAdmin },
    ],
    [
      "an account with no identity",
      { identities: [], user_metadata: claimsToBeAdmin },
    ],
    [
      "an account whose identities are missing",
      { user_metadata: claimsToBeAdmin },
    ],
  ])("refuses %s", async (_, user) => {
    signInAs(user);

    await expect(auth.requireAdmin()).rejects.toMatchObject(refused);
  });

  it("refuses a visitor with no session", async () => {
    await expect(auth.requireAdmin()).rejects.toMatchObject(refused);
  });
});
