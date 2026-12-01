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

// The site sends no "Total RC" for this root, so its price is the sum of the items' own charges.
const own = (p: ReturnType<typeof product>, amount: string | null) => ({
  ...p,
  productPrice: amount === null ? [] : [{ priceType: "RC", price: { valueIncludingTaxRounded: amount } }],
});

async function show(flags: string[] = [], listed: unknown[] = products) {
  saveSession(home.dir, { headers: {}, ids: { customerId: "C-1" } });
  const { fetch } = fakeFetch(() => json({ data: { listFtpdProducts: listed } }));
  const app = makeApp(loginSite(), makeDeps(fetch, home.dir).deps, { operations: [listFtpdProducts], commands: [subscriptionShow] });
  const { output, code } = await run(["subscription", "show", ...flags], app);
  expect(code).toBe(0);
  return output as { subscriptions: { name: string; monthlyDKK: number | null; addons: { name: string }[] }[]; monthlyTotalDKK: number };
}

describe("subscription show", () => {
  test("without --all leaves out cancelled, completed and disconnected; an unknown status stays (#3)", async () => {
    const { subscriptions, monthlyTotalDKK } = await show();
    expect(subscriptions.map((s) => s.name)).toEqual(["active", "suspended"]);
    expect(subscriptions[0]!.addons.map((a) => a.name)).toEqual(["addon-active"]);
    expect(monthlyTotalDKK).toBe(200);
  });

  test("--all shows every status, but the total still leaves out inactive subscriptions (#3)", async () => {
    const { subscriptions, monthlyTotalDKK } = await show(["--all"]);
    expect(subscriptions.map((s) => s.name)).toEqual(["active", "suspended", "cancelled", "disconnected"]);
    expect(subscriptions[0]!.addons).toHaveLength(4);
    expect(monthlyTotalDKK).toBe(200);
  });

  for (const flags of [[], ["--all"]]) {
    test(`a price summed from the items leaves out the inactive ones (${flags[0] ?? "no flag"}) (#3)`, async () => {
      for (const status of ["CANCELLED", "COMPLETED", "DISCONNECTED"]) {
        const addon = own(product("addon", status, "root"), "50.00");
        const priced = await show(flags, [own(product("root", "ACTIVE"), "100.00"), addon]);
        expect(priced.subscriptions[0]!.monthlyDKK).toBe(100);
        expect(priced.monthlyTotalDKK).toBe(100);
        const unpriced = await show(flags, [own(product("root", "ACTIVE"), null), addon]);
        expect(unpriced.subscriptions[0]!.monthlyDKK).toBeNull();
      }
    });
  }

  test("an inactive subscription keeps its own price under --all, and is left out of the total (#3)", async () => {
    for (const status of ["CANCELLED", "COMPLETED", "DISCONNECTED"]) {
      const { subscriptions, monthlyTotalDKK } = await show(["--all"], [own(product("root", status), "100.00"), own(product("addon", status, "root"), "50.00")]);
      expect(subscriptions[0]!.monthlyDKK).toBe(150);
      expect(monthlyTotalDKK).toBe(0);
    }
  });
});
