import { expect, test } from "bun:test";
import { ApiRequestError, isFinalApiError, throwApiError } from "./api-request";

test("keeps the status and the server's message", async () => {
  const error = await throwApiError(
    Response.json({ error: "Not allowed" }, { status: 403 }),
    "Failed",
  ).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiRequestError);
  expect(error).toMatchObject({ status: 403, message: "Not allowed" });
});

test("only answers a retry can't change are final", () => {
  const final = (status: number) => isFinalApiError(new ApiRequestError("x", { status }));
  expect([400, 401, 403, 404, 409].every(final)).toBe(true);
  expect([408, 429, 500, 503].some(final)).toBe(false);
  expect(isFinalApiError(new TypeError("Failed to fetch"))).toBe(false);
});
