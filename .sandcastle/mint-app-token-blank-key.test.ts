import { afterEach, describe, expect, it, vi } from "vitest";
import { mintAppToken } from "./mint-app-token.ts";

const ENV_KEYS = ["APP_ID", "APP_PRIVATE_KEY", "GH_TOKEN"] as const;
const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> =
  {};

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  vi.unstubAllEnvs();
});

describe("mintAppToken — blank APP_PRIVATE_KEY", () => {
  it("falls back to the ambient GH_TOKEN when APP_PRIVATE_KEY is whitespace-only", async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    vi.stubEnv("APP_ID", "12345");
    vi.stubEnv("APP_PRIVATE_KEY", "   \n");
    vi.stubEnv("GH_TOKEN", "ghs_ambient");

    await expect(mintAppToken()).resolves.toEqual({
      token: "ghs_ambient",
      source: "ambient",
    });
  });
});
