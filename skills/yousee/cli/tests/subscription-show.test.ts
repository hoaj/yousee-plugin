// subscription show: which statuses count as active, and what the monthly total sums (#3).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { run } from "../src/main";
import subscriptionShow from "../src/commands/subscription-show";
import listFtpdProducts from "../src/operations/listFtpdProducts";
import { saveSession } from "../src/runtime/session";
import { fakeFetch, json, loginSite, makeApp, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const product = (id: string, status: string, root = id) => ({
  id,
  status,
  name: id,
  parentProductId: root === id ? null : root,
  rootProductId: root,
  startDate: null,
  terminationDate: null,
  productOffering: null,
  productPrice: [{ priceType: root === id ? "Total RC" : "RC", price: { valueIncludingTaxRounded: "100.00" } }],
});

const products = [
  product("active", "ACTIVE"),
  product("addon-active", "ACTIVE", "active"),
  product("addon-cancelled", "CANCELLED", "active"),
  product("addon-completed", "COMPLETED", "active"),
  product("addon-disconnected", "DISCONNECTED", "active"),
  product("suspended", "SUSPENDED"),
  product("cancelled", "CANCELLED"),
  product("disconnected", "DISCONNECTED"),
];

async function show(...flags: string[]) {
  saveSession(home.dir, { headers: {}, ids: { customerId: "C-1" } });
  const { fetch } = fakeFetch(() => json({ data: { listFtpdProducts: products } }));
  const app = makeApp(loginSite(), makeDeps(fetch, home.dir).deps, { operations: [listFtpdProducts], commands: [subscriptionShow] });
  const { output, code } = await run(["subscription", "show", ...flags], app);
  expect(code).toBe(0);
  return output as { subscriptions: { name: string; addons: { name: string }[] }[]; monthlyTotalDKK: number };
}

describe("subscription show", () => {
  test("without --all leaves out cancelled, completed and disconnected; an unknown status stays (#3)", async () => {
    const { subscriptions, monthlyTotalDKK } = await show();
    expect(subscriptions.map((s) => s.name)).toEqual(["active", "suspended"]);
    expect(subscriptions[0]!.addons.map((a) => a.name)).toEqual(["addon-active"]);
    expect(monthlyTotalDKK).toBe(200);
  });

  test("--all shows every status, but the total still leaves out inactive subscriptions (#3)", async () => {
    const { subscriptions, monthlyTotalDKK } = await show("--all");
    expect(subscriptions.map((s) => s.name)).toEqual(["active", "suspended", "cancelled", "disconnected"]);
    expect(subscriptions[0]!.addons).toHaveLength(4);
    expect(monthlyTotalDKK).toBe(200);
  });
});
