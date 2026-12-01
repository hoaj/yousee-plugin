import { z } from "zod";
import { defineCommand } from "../runtime/command";
import eCareListBillingAccountsFD from "../operations/eCareListBillingAccountsFD";
import ListFilteredBills from "../operations/ListFilteredBills";
import { toDKK, toDanishDate, ymd } from "../lib/format";

const PAGE = 100;

export default defineCommand({
  name: "bill list",
  summary: "Your bills across all billing accounts, newest first, with amount incl. VAT and what is still outstanding",
  args: z.object({ limit: z.coerce.number().int().min(1).max(100).default(12).describe("how many bills to show (default 12)") }),
  uses: [eCareListBillingAccountsFD, ListFilteredBills],
  run: async ({ limit }, { call, session }) => {
    const accounts = (await call(eCareListBillingAccountsFD, { customerId: session.ids.customerId! })).data
      .eCareListBillingAccountsFD.map((a) => a.billingAccount.id);
    let totalCount = 0;
    const bills = [];
    for (const account of accounts) {
      // The site answers oldest first, so the newest bills are only known once every page is read.
      const page = async (offset: number) =>
        (await call(ListFilteredBills, { accountId: account, offset, limit: PAGE })).data.listFilteredBills;
      const rows = await page(0);
      const repeat = rows.length - 1;
      for (let offset = PAGE, more = rows.length >= PAGE; more; offset += PAGE) {
        const next = await page(offset);
        rows.push(...next);
        more = next.length >= PAGE;
      }
      // At offset 0 the site also appends the newest bill, which the list holds already.
      const newest = JSON.stringify(rows[repeat]);
      if (rows.some((b, i) => i !== repeat && JSON.stringify(b) === newest)) rows.splice(repeat, 1);
      totalCount += rows.length;
      for (const b of rows) {
        const net = toDKK(b.netAmount) ?? 0;
        const vat = toDKK(b.taxAmount) ?? 0;
        bills.push({
          invoiceNumber: b.invoiceNumber,
          account,
          billDate: toDanishDate(b.nominalBillTime),
          dueDate: ymd(b.paymentDueDate),
          totalDKK: Math.round((net + vat) * 100) / 100,
          vatDKK: vat,
          outstandingDKK: toDKK(b.outstandingDebtAmount) ?? 0,
          type: b.billType?.displayName ?? null,
        });
      }
    }
    bills.sort((a, b) => (b.billDate ?? "").localeCompare(a.billDate ?? ""));
    return { bills: bills.slice(0, limit), totalCount };
  },
});
