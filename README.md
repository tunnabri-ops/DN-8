# DN-8

**Negotiate a vehicle purchase by written quote, not in the showroom.**

A dealership's advantage is information and time: it knows the incentives,
the fee margins and how long a car has sat on the lot, and it can keep you
in a chair for four hours. DN-8 moves the negotiation to email across
several dealers at once and gives you the arithmetic to run it: itemised
out-the-door comparison, a junk-fee audit, a payment-packing check, tactic
detection, and the drafts for each round.

DN-8 is local-only and zero-dependency. It **drafts** emails — you send
them. It never contacts a dealer, and it never invents incentive figures:
manufacturer programmes change monthly by region, so DN-8 works from
numbers you verified and says so.

## The rules it enforces

1. Email only. No phone calls, no personal number.
2. Out-the-door price only. Never a monthly payment.
3. Vehicle price, trade-in and financing are three separate negotiations,
   settled in that order.
4. Nothing is real until it is in writing.
5. No emotional attachment to a car before the price is set.

## Quick start

Requires Node.js 18+. No install step, no dependencies.

```bash
node src/cli.js demo                 # scorecard from the example campaign
node src/cli.js serve                # local studio at http://127.0.0.1:4188/
npm test                             # 21 tests
```

## Run a campaign

```bash
# 1. Set a target from numbers you verified (MSRP, invoice, incentives)
node src/cli.js target --msrp 36480 --invoice 33800 --incentives 750 --fees 534 --tax-rate 6.5

# 2. Start a campaign and draft the outreach email for 8-15 dealers
node src/cli.js init campaign.json --vehicle "2026 Example Hybrid XLE AWD" --target 35200
node src/cli.js email outreach --vehicle "2026 Example Hybrid XLE AWD" --dealer "Riverside Auto"

# 3. Record each written quote as it arrives (JSON, or parse pasted text)
node src/cli.js parse quote.txt --dealer "Riverside Auto"
node src/cli.js add campaign.json quote.json

# 4. Compare true totals and see the next ask for every dealer
node src/cli.js compare campaign.json
node src/cli.js report campaign.json --out scorecard.md

# 5. Run the rounds, check the payment, verify before signing
node src/cli.js email round-robin --vehicle "2026 Example Hybrid XLE AWD" --dealer "Northgate Motors" --best 36140
node src/cli.js payment-check --payment 589 --apr 7.9 --term 72 --otd 36140 --down 3000
node src/cli.js verify agreed-quote.json final-quote.json
```

A quote is a small JSON object. Only `dealer` is required; the score tells
you what is missing.

```json
{
  "dealer": "Riverside Auto",
  "vehicle": "2026 Example Hybrid XLE AWD",
  "vin": "1HGCM82633A004352",
  "msrp": 36480,
  "sellingPrice": 34150,
  "incentives": [{ "name": "Manufacturer cash", "amount": 750 }],
  "fees": [
    { "name": "Documentation fee", "amount": 249 },
    { "name": "Title and registration", "amount": 285 }
  ],
  "taxRate": 6.5,
  "daysOnLot": 41,
  "expires": "2026-12-23",
  "inWriting": true
}
```

See `examples/campaign.json` for a three-dealer campaign (invented dealers
and prices) and `examples/quote.txt` for the text format the parser reads.

## What it checks

- **True out-the-door total** from the itemised lines, and whether the
  dealer's claimed total actually matches them.
- **Fee audit** — every fee classified as junk (nitrogen fills, paint
  protection, market adjustments, prep and advertising charges), watch
  (documentation fees, destination, finance-office add-ons) or legit
  (title, registration, tax), with a plain-English note for each.
- **Quote score (0–100)** for completeness: a payment-only quote with no
  total, no fees and no VIN scores near zero, because it cannot be
  compared with anything.
- **Comparison** — ranking by total, spread, median, savings, target
  check, and the next ask to put to each dealer in the following round.
- **Target bands** — aggressive / fair / walk-away out-the-door figures
  from MSRP, invoice, holdback estimate, incentives, fees and tax.
- **Payment packing** — solves a quoted monthly payment back to the
  amount being financed and flags the difference against the agreed
  price. This is where add-ons hide.
- **Financing comparison** by total interest, not monthly payment.
- **VIN validation** — 17-character format and check digit, so a quote
  for the wrong car (or a transcription error) is caught early.
- **Aged-stock leverage** — days on lot mapped to negotiating pressure;
  floorplan interest makes old stock cheaper to move.
- **Tactic detection** in pasted dealer messages (payment focus,
  artificial deadlines, manager theatre, scarcity, fee shrugs…) with a
  counter for each.
- **Pre-signing verification** — diffs the final paperwork against the
  agreed quote and names every new fee or changed total.

## Email drafts

Six drafts cover the whole operation: `outreach`, `counter`,
`round-robin`, `fee-removal`, `trade-separate` and `closing`. They carry
your numbers and keep the negotiation on totals, in writing. DN-8 never
sends them.

## Studio, CLI and MCP

- **Studio** (`node src/cli.js serve`): paste a quote, compare the
  example campaign, run the payment check, draft emails, spot tactics
  and check a VIN. Binds `127.0.0.1` only.
- **CLI**: `init`, `add`, `score`, `parse`, `compare`, `report`,
  `target`, `aged`, `finance`, `payment-check`, `vin`, `tactics`,
  `email`, `verify`, `demo`, `serve`, `mcp`. Run `node src/cli.js help`.
- **MCP server** (`node src/cli.js mcp`): six stdio tools —
  `analyse_quote`, `compare_quotes`, `target_price`, `check_payment`,
  `draft_email`, `detect_tactics` — so an AI agent can run the arithmetic
  while you keep the decisions. `SKILL.md` describes the workflow for
  agents.

## Honest limits

- DN-8 does not know current manufacturer incentives, invoice prices or
  local tax rules, and will not guess them. Verify programmes on the
  manufacturer's offers page for your postcode/ZIP, and confirm tax and
  registration charges against your local schedule.
- The fee classification is a heuristic over fee names; an unusual but
  legitimate charge can be flagged, and a renamed add-on can slip
  through. The itemised total is the ground truth — that is why the
  rules insist on one.
- VIN check-digit validation catches transcription errors; it does not
  prove trim, options, condition or history.
- Target bands are negotiating anchors built from your inputs and a
  holdback estimate, not a promise that any dealer will accept them.
- This is arithmetic and drafting help, not financial or legal advice.
  Read every line of the final paperwork before signing.

## Inspired by

The email-first, multi-dealer approach popularised by
[IdentityCop/car-negotiation-skill](https://github.com/IdentityCop/car-negotiation-skill).
DN-8 is an original implementation: a tested local toolkit (CLI, studio,
MCP) rather than a prompt skill, with its own code and text throughout.

## License

MIT. See [LICENSE](LICENSE).
