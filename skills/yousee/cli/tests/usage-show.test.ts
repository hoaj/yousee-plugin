// usage show: a period's dates are the days in Denmark (#5).
import { afterEach, beforeEach, expect, test } from "bun:test";
import { run } from "../src/main";
import usageShow from "../src/commands/usage-show";
import eCareListBillingAccountsFD from "../src/operations/eCareListBillingAccountsFD";
import listFilteredDiscountUsageConsumption from "../src/operations/listFilteredDiscountUsageConsumption";
import { saveSession } from "../src/runtime/session";
import { fakeFetch, json, loginSite, makeApp, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

test("a month is shown from its first day to its last (#5)", async () => {
  saveSession(home.dir, { headers: {}, ids: { customerId: "C-1" } });
  const row = { productInstanceName: null, displayName: "Data", startTime: "2025-12-31T23:00:00Z", endTime: "2026-01-31T22:59:59Z", remainingDiscountedUsage: "1", mainThresholdAmount: null, totalDiscountedUsage: "1" };
  const { fetch } = fakeFetch((call) =>
    json({ data: call.body.operationName === "eCareListBillingAccountsFD" ? { eCareListBillingAccountsFD: [{ billingAccount: { id: "a" } }] } : { listFilteredDiscountUsageConsumption: [row] } }),
  );
  const app = makeApp(loginSite(), makeDeps(fetch, home.dir).deps, { operations: [eCareListBillingAccountsFD, listFilteredDiscountUsageConsumption], commands: [usageShow] });
  const { output, code } = await run(["usage", "show", "--history"], app);
  expect(code).toBe(0);
  expect((output as { allowances: unknown[] }).allowances[0]).toMatchObject({ periodStart: "2026-01-01", periodEnd: "2026-01-31" });
});
