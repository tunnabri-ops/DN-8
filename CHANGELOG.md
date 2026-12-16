# Changelog

## 1.0.0 — 2026-12-16

- Itemised dealer-quote analysis: true out-the-door total, claimed-total
  mismatch detection, junk/watch/legit fee classification, and a
  transparent 0–100 quote-completeness score.
- Multi-dealer comparison with ranking, spread, median, target check and
  a next-ask figure for each dealer in the following round.
- Target-price bands (aggressive / fair / walk-away) from buyer-verified
  MSRP, invoice, incentives, fees and tax rate.
- Financing tools: loan maths, finance-offer comparison by total
  interest, and a payment-packing check that solves a quoted monthly
  payment back to the amount actually being financed.
- VIN check-digit validation and model-year decoding; aged-stock
  leverage scoring from days on lot.
- Dealer-tactic detection in pasted messages, with a counter for each.
- Quote-text parser for pasted dealer emails.
- Six email drafts (outreach, counter, round-robin, fee-removal,
  trade-separate, closing). DN-8 drafts; the buyer sends.
- Campaign file, Markdown scorecard, and a pre-signing verification
  that diffs final paperwork against the agreed quote.
- Local web studio (127.0.0.1), CLI and MCP stdio server (6 tools).
  Zero dependencies.
