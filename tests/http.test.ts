import { describe, expect, it } from "vitest";
import { handle, readJson, tokenFrom } from "../src/server/http";
import { ApiError } from "../src/server/service";

const req = (body: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", body, headers: { "content-type": "application/json", ...headers } });

describe("readJson", () => {
  it("parses a JSON object body", async () => {
    expect(await readJson(req('{"name":"Riya"}'))).toEqual({ name: "Riya" });
  });
  it("treats malformed or non-object bodies as empty, so validation gives a clear 400", async () => {
    expect(await readJson(req("{not json"))).toEqual({});
    expect(await readJson(req("null"))).toEqual({});
  });
  it("rejects oversized bodies with 413", async () => {
    await expect(readJson(req("{}", { "content-length": String(1024 * 1024) }))).rejects.toMatchObject({ status: 413 });
  });
});

describe("handle", () => {
  it("returns data as no-store JSON", async () => {
    const res = await handle(async () => ({ ok: 1 }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: 1 });
  });
  it("maps ApiError to its status and message", async () => {
    const res = await handle(async () => {
      throw new ApiError(403, "Only the trip admin can do that.");
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Only the trip admin can do that.");
  });
  it("hides internal error details behind a generic 500", async () => {
    const orig = console.error;
    console.error = () => {};
    const res = await handle(async () => {
      throw new Error("relation secret_table does not exist");
    });
    console.error = orig;
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret_table");
  });
});

describe("tokenFrom", () => {
  it("reads the member token header and ignores a missing one", () => {
    expect(tokenFrom(req("{}", { "x-member-token": "abc" }))).toBe("abc");
    expect(tokenFrom(req("{}"))).toBeNull();
  });
});
