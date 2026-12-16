---
name: dn-8
description: Run a vehicle purchase as a written, multi-dealer negotiation. Use when the user is buying a car, comparing dealer quotes, questioning fees or a monthly payment, drafting dealer emails, or checking final paperwork before signing.
---

# DN-8 — negotiate by written quote

DN-8 is a local, zero-dependency toolkit. Use its CLI (`node src/cli.js`)
or MCP server (`node src/cli.js mcp`) for the arithmetic; never estimate
totals, payments or fee sums yourself when the tool can compute them.

## Rules to enforce for the user

1. Email only — no phone calls, no personal number given to dealers.
2. Out-the-door totals only — refuse to compare monthly payments.
3. Vehicle price first, then trade-in, then financing, as three separate
   negotiations in that order.
4. Nothing counts until it is in writing, itemised, with a VIN.
5. No attachment to a specific car before the price is set.

## Workflow

1. **Intake**: vehicle (make, model, trim), postcode/ZIP, budget or
   target, trade-in situation, finance pre-approval. Ask what is missing.
2. **Target**: have the user verify MSRP, invoice if available, and
   current manufacturer incentives on the manufacturer's offers page.
   Never state an incentive figure from memory — programmes change
   monthly by region. Then run `target` for aggressive/fair/walk-away.
3. **Outreach**: draft with `email outreach` for 8–15 dealers. The user
   sends; you never contact a dealer.
4. **Score every reply**: `parse` pasted text or `score`/`add` JSON
   quotes into the campaign. A quote without an itemised total, fees and
   VIN is not comparable — say what to ask for.
5. **Rounds**: `compare` for ranking and next asks, then `email counter`
   or `email round-robin`. Name junk fees explicitly (`email fee-removal`).
6. **Tactics**: run `tactics` on dealer messages and give the user the
   counter before they reply.
7. **Financing**: compare offers by total interest (`finance`), and run
   `payment-check` on any quoted payment before the user accepts it.
8. **Closing**: `email closing` to lock the total and VIN in writing,
   then `verify` the final paperwork against the agreed quote. Any
   difference means do not sign yet.

## Limits to state plainly

- Incentive, invoice and tax figures must come from the user or the
  manufacturer's own page; flag anything that may have changed.
- Fee classification is heuristic; the itemised total is ground truth.
- VIN validation catches transcription errors, not trim or history.
- This is arithmetic and drafting help, not financial or legal advice.
