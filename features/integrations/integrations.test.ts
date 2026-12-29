import { beforeAll, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { addressProblem, slackText } from "@/features/integrations/lib/integrations";
import { deliver, signature } from "@/features/integrations/server/deliver";
import type { SafeFetchDeps } from "@/lib/safe-fetch";
import { derivedSecret, seal, unseal } from "@/lib/secret-box";

beforeAll(() => {
  process.env.NEXTAUTH_SECRET ??= "test-secret";
});

describe("addressProblem", () => {
  test("only takes Slack's own webhook addresses for Slack", () => {
    expect(addressProblem("slack", "https://hooks.slack.com/services/T0/B0/abc")).toBeNull();
    expect(addressProblem("slack", "https://hooks.slack.com.evil.test/services/T0/B0/abc")).not.toBeNull();
    expect(addressProblem("slack", "https://example.com/services/T0/B0/abc")).not.toBeNull();
  });
  test("needs https and no password", () => {
    expect(addressProblem("webhook", "https://example.com/x?key=1")).toBeNull();
    expect(addressProblem("webhook", "http://example.com/x")).not.toBeNull();
    expect(addressProblem("webhook", "https://me:pw@example.com/x")).not.toBeNull();
    expect(addressProblem("webhook", "example.com")).not.toBeNull();
  });
});

test("names can't add mentions or links to a Slack message", () => {
  const text = slackText({
    message: "New <!channel>",
    job: { title: "R&D | Lead", url: "https://x.test/j" },
    candidate: { name: "<!here>", url: "https://x.test/c" },
  });
  expect(text).toBe(
    "New &lt;!channel&gt;\n<https://x.test/c|&lt;!here&gt;> · <https://x.test/j|R&amp;D / Lead>",
  );
});

describe("secret box", () => {
  test("only opens for the row it was made for", () => {
    const sealed = seal("https://example.com", "row-1");
    expect(sealed).not.toContain("example");
    expect(unseal(sealed, "row-1")).toBe("https://example.com");
    expect(unseal(sealed, "row-2")).toBeNull();
    expect(unseal(`${sealed.slice(0, -2)}AA`, "row-1")).toBeNull();
    expect(unseal("nonsense", "row-1")).toBeNull();
  });
  test("every row has its own signing secret", () => {
    expect(derivedSecret("row-1")).not.toBe(derivedSecret("row-2"));
  });
});

describe("deliver", () => {
  function receiver(statuses: number[], address = "93.184.216.34") {
    const calls: Array<{ method?: string; body?: string }> = [];
    const deps: SafeFetchDeps = {
      lookup: async () => [{ address, family: 4 }],
      fetch: async (_url, init) => {
        calls.push({ method: init?.method, body: init?.body });
        const status = statuses[calls.length - 1] ?? 200;
        return {
          status,
          ok: status < 300,
          headers: new Headers({ location: "https://elsewhere.test/" }),
          body: null,
        };
      },
    };
    const run = () => deliver("https://example.com/hook", { a: 1 }, { pauses: [0, 0] }, deps);
    return { calls, run };
  }

  test("posts the payload", async () => {
    const { calls, run } = receiver([200]);
    expect(await run()).toBeNull();
    expect(calls).toEqual([{ method: "POST", body: '{"a":1}' }]);
  });
  test("tries again after an outage, and gives up after three", async () => {
    const back = receiver([503, 200]);
    expect(await back.run()).toBeNull();
    expect(back.calls.length).toBe(2);
    const down = receiver([500, 500, 500, 200]);
    expect(await down.run()).toBe("answered with error 500");
    expect(down.calls.length).toBe(3);
  });
  test("doesn't repeat a refusal or follow a redirect", async () => {
    for (const status of [404, 302]) {
      const { calls, run } = receiver([status]);
      expect(await run()).not.toBeNull();
      expect(calls.length).toBe(1);
    }
  });
  test("never sends to a private address", async () => {
    const { calls, run } = receiver([200], "169.254.169.254");
    expect(await run()).toBe("has an address we can't send to");
    expect(calls.length).toBe(0);
  });
});

test("signature covers the time and the body", () => {
  const v1 = createHmac("sha256", "s").update('1700000000.{"a":1}').digest("hex");
  expect(signature("s", { a: 1 }, 1_700_000_000_000)).toBe(`t=1700000000,v1=${v1}`);
});
