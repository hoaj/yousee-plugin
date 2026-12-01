// bill list: the newest bills across accounts, each once (#2). The site answers oldest first and,
// at offset 0, appends the account's newest bill a second time.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { run } from "../src/main";
import billList from "../src/commands/bill-list";
import eCareListBillingAccountsFD from "../src/operations/eCareListBillingAccountsFD";
import ListFilteredBills from "../src/operations/ListFilteredBills";
import { saveSession } from "../src/runtime/session";
import { fakeFetch, json, loginSite, makeApp, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const money = (n: number) => ({ exponent: -2, amount: String(n * 100) });
const bill = (n: number, net = 10) => ({
  invoiceNumber: `inv-${n}`,
  nominalBillTime: new Date(Date.UTC(2020, 0, 1 + n, 12)).toISOString(),
  paymentDueDate: null,
  netAmount: money(net),
  taxAmount: null,
  outstandingDebtAmount: null,
  billType: { displayName: "Periodic" },
});
const bills = (count: number, from = 0) => Array.from({ length: count }, (_, i) => bill(from + i));

async function list(accounts: Record<string, ReturnType<typeof bill>[]>, flags: string[] = [], repeats = true) {
  saveSession(home.dir, { headers: {}, ids: { customerId: "C-1" } });
  const { fetch } = fakeFetch((call) => {
    const { operationName, variables } = call.body as { operationName: string; variables: { accountId: string; offset: number; limit: number } };
    if (operationName === "eCareListBillingAccountsFD")
      return json({ data: { eCareListBillingAccountsFD: Object.keys(accounts).map((id) => ({ billingAccount: { id } })) } });
    const all = accounts[variables.accountId]!;
    const page = all.slice(variables.offset, variables.offset + variables.limit);
    const repeated = repeats && variables.offset === 0 ? all.slice(-1) : [];
    return json({ data: { listFilteredBills: [...page, ...repeated] }, extensions: { listFilteredBills: { totalCount: all.length + repeated.length } } });
  });
  const app = makeApp(loginSite(), makeDeps(fetch, home.dir).deps, { operations: [eCareListBillingAccountsFD, ListFilteredBills], commands: [billList] });
  const { output, code } = await run(["bill", "list", ...flags], app);
  expect(code).toBe(0);
  return output as { bills: { invoiceNumber: string }[]; totalCount: number };
}
const numbers = (o: { bills: { invoiceNumber: string }[] }) => o.bills.map((b) => b.invoiceNumber);

describe("bill list", () => {
  test("--limit gives the newest bills, not the oldest (#2)", async () => {
    expect(numbers(await list({ a: bills(30) }, ["--limit", "3"]))).toEqual(["inv-29", "inv-28", "inv-27"]);
  });

  test("the newest bills are picked across accounts (#2)", async () => {
    expect(numbers(await list({ a: bills(20), b: bills(20, 10) }, ["--limit", "2"]))).toEqual(["inv-29", "inv-28"]);
  });

  test("the bill the site repeats is shown and counted once (#2)", async () => {
    const out = await list({ a: bills(3) }, ["--limit", "10"]);
    expect(numbers(out)).toEqual(["inv-2", "inv-1", "inv-0"]);
    expect(out.totalCount).toBe(3);
  });

  test("two identical bills of the customer's own stay two (#2)", async () => {
    const out = await list({ a: [bill(0), bill(0), bill(1)] }, ["--limit", "10"]);
    expect(numbers(out)).toEqual(["inv-1", "inv-0", "inv-0"]);
    expect(out.totalCount).toBe(3);
  });

  test("nothing is dropped when the site does not repeat the newest bill (#2)", async () => {
    const out = await list({ a: bills(3) }, ["--limit", "10"], false);
    expect(numbers(out)).toEqual(["inv-2", "inv-1", "inv-0"]);
    expect(out.totalCount).toBe(3);
  });

  for (const count of [0, 1, 99, 100, 101, 250])
    test(`an account with ${count} bills gives each once, newest first (#2)`, async () => {
      const out = await list({ a: bills(count) }, ["--limit", "100"]);
      expect(out.totalCount).toBe(count);
      expect(numbers(out)).toEqual(bills(count).reverse().slice(0, 100).map((b) => b.invoiceNumber));
    });
});

test("billDate is the day in Denmark (#5)", async () => {
  const out = await list({ a: [{ ...bill(0), nominalBillTime: "2025-12-31T23:00:00Z" }] });
  expect(out.bills[0]).toMatchObject({ billDate: "2026-01-01" });
});
