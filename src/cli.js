#!/usr/bin/env node
'use strict';
/** DN-8 command line interface. Run `dn8 help` for usage. */
const fs = require('node:fs');
const path = require('node:path');
const dn8 = require('./dn8');

const HELP = `DN-8 — negotiate a vehicle purchase by written quote, not showroom

Collect itemised out-the-door quotes from several dealers by email,
compare the true totals, strip junk fees, and verify the paperwork
before you sign. DN-8 drafts the emails; you send them. It never
contacts a dealer and never invents incentive figures.

Usage:
  dn8 init <campaign.json> --vehicle "2026 Example Hybrid XLE" [--target 32500]
  dn8 add <campaign.json> <quote.json>
  dn8 score <quote.json> [--json]
  dn8 parse <quote.txt> [--dealer Name] [--json]     Extract a quote from pasted text
  dn8 compare <campaign.json|quotes.json> [--target n] [--json]
  dn8 report <campaign.json> [--out scorecard.md]
  dn8 target --msrp n [--invoice n] [--incentives n] [--tax-rate 6.5] [--fees n]
  dn8 aged --days 120
  dn8 finance --principal n --apr 6.9 --term 60
  dn8 payment-check --payment n --apr 6.9 --term 72 --otd n [--down n] [--trade-equity n]
  dn8 vin <VIN>
  dn8 tactics <message.txt>
  dn8 email <outreach|counter|round-robin|fee-removal|trade-separate|closing>
            [--vehicle text] [--dealer name] [--best n] [--ask n] [--vin VIN] [--name text]
  dn8 verify <agreed-quote.json> <final-quote.json>
  dn8 demo
  dn8 serve [--port 4188]
  dn8 mcp
  dn8 help
`;

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (key === 'json') flags.json = true;
      else flags[key] = argv[++i];
    } else positional.push(arg);
  }
  return { positional, flags };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function printQuote(q) {
  console.log(`${q.dealer}${q.vehicle ? ` — ${q.vehicle}` : ''}`);
  console.log(`  Out the door: ${dn8.fmt(q.outTheDoor)}  (quote score ${q.score}/100)`);
  if (q.msrp !== null) console.log(`  MSRP ${dn8.fmt(q.msrp)} · discount incl. incentives ${dn8.fmt(q.discountFromMsrp)}${q.discountPct !== null ? ` (${q.discountPct}%)` : ''}`);
  if (q.fees.length) {
    console.log('  Fees:');
    for (const fee of q.fees) console.log(`    ${dn8.fmt(fee.amount).padStart(12)}  ${fee.name} [${fee.kind}]`);
  }
  for (const f of q.findings) console.log(`  ${f.severity.toUpperCase()}: ${f.message}`);
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { positional, flags } = parseArgs(rest);
  const out = (value) => console.log(JSON.stringify(value, null, 2));

  switch (command) {
    case undefined:
    case 'help':
    case '--help':
      console.log(HELP);
      return;
    case 'init': {
      const file = positional[0];
      if (!file) throw new Error('Pass a campaign file path, e.g. dn8 init campaign.json --vehicle "..."');
      if (fs.existsSync(file)) throw new Error(`${file} already exists; refusing to overwrite a campaign.`);
      const campaign = dn8.createCampaign({ vehicle: flags.vehicle, target: flags.target });
      fs.writeFileSync(file, JSON.stringify(campaign, null, 2) + '\n');
      console.log(`Campaign created: ${file}${campaign.vehicle ? ` (${campaign.vehicle})` : ''}${campaign.target ? `, target ${dn8.fmt(campaign.target)}` : ''}`);
      return;
    }
    case 'add': {
      const [campaignFile, quoteFile] = positional;
      const campaign = readJson(campaignFile);
      const analysed = dn8.addQuote(campaign, readJson(quoteFile));
      fs.writeFileSync(campaignFile, JSON.stringify(campaign, null, 2) + '\n');
      printQuote(analysed);
      console.log(`Added to ${campaignFile} (${campaign.quotes.length} quote(s) so far).`);
      return;
    }
    case 'score': {
      const q = dn8.analyseQuote(readJson(positional[0]));
      if (flags.json) out(q); else printQuote(q);
      return;
    }
    case 'parse': {
      const parsed = dn8.parseQuoteText(fs.readFileSync(positional[0], 'utf8'));
      if (flags.dealer) parsed.dealer = flags.dealer;
      if (flags.json) out(parsed);
      else { out(parsed); printQuote(dn8.analyseQuote(parsed)); }
      return;
    }
    case 'compare': {
      const data = readJson(positional[0]);
      const quotes = Array.isArray(data) ? data : data.quotes || [];
      const result = dn8.compareQuotes(quotes, { target: flags.target ?? data.target });
      if (flags.json) { out({ ranked: result.ranked, unpriced: result.unpriced, best: result.best, spread: result.spread, median: result.median, targetMet: result.targetMet }); return; }
      for (const r of result.ranked) {
        console.log(`${r.rank}. ${r.dealer.padEnd(24)} ${dn8.fmt(r.outTheDoor).padStart(12)}  vs best ${r.vsBest ? `+${dn8.fmt(r.vsBest)}` : '—'}  junk ${dn8.fmt(r.junkFees)}  score ${r.score}/100${r.nextAsk !== null ? `  next ask ${dn8.fmt(r.nextAsk)}` : ''}`);
      }
      for (const u of result.unpriced) console.log(`?. ${u.dealer} — not comparable yet (score ${u.score}/100)`);
      if (result.spread !== null) console.log(`Spread best-to-worst: ${dn8.fmt(result.spread)} · median ${dn8.fmt(result.median)}`);
      if (result.targetMet !== null) console.log(result.targetMet ? 'Target met by the leading quote.' : 'Target not met yet — run another round.');
      return;
    }
    case 'report': {
      const markdown = dn8.scorecardMarkdown(readJson(positional[0]));
      if (flags.out) { fs.writeFileSync(flags.out, markdown); console.log(`Scorecard written: ${flags.out}`); }
      else console.log(markdown);
      return;
    }
    case 'target': {
      const result = dn8.targetPrice({
        msrp: flags.msrp, invoice: flags.invoice, incentives: flags.incentives,
        holdbackPct: flags.holdback, feesEstimate: flags.fees, taxRate: flags['tax-rate'],
      });
      if (flags.json) { out(result); return; }
      console.log(`Estimated dealer cost: ${dn8.fmt(result.estimatedDealerCost)} (holdback ${dn8.fmt(result.holdback)})`);
      console.log(`Aggressive out-the-door: ${dn8.fmt(result.aggressive)}`);
      console.log(`Fair out-the-door:       ${dn8.fmt(result.fair)}`);
      console.log(`Walk-away above:         ${dn8.fmt(result.walkAway)}`);
      console.log(result.basis);
      console.log(result.warning);
      return;
    }
    case 'aged': {
      const result = dn8.agedStockLeverage(flags.days);
      console.log(`${result.daysOnLot} days on lot — ${result.band} (leverage ${result.leverageScore}/100). ${result.note}`);
      return;
    }
    case 'finance': {
      const result = dn8.loan({ principal: flags.principal, apr: flags.apr, termMonths: flags.term });
      console.log(`${dn8.fmt(result.monthlyPayment)}/month for ${result.termMonths} months at ${result.apr}% APR — total interest ${dn8.fmt(result.totalInterest)}, total paid ${dn8.fmt(result.totalPaid)}.`);
      return;
    }
    case 'payment-check': {
      const result = dn8.checkPayment({
        monthlyPayment: flags.payment, apr: flags.apr, termMonths: flags.term,
        outTheDoor: flags.otd, downPayment: flags.down, tradeEquity: flags['trade-equity'],
      });
      console.log(`Implied amount financed: ${dn8.fmt(result.impliedFinanced)}${result.expectedFinanced !== null ? ` · expected ${dn8.fmt(result.expectedFinanced)}` : ''}`);
      console.log(result.verdict);
      return;
    }
    case 'vin': {
      const result = dn8.checkVin(positional[0]);
      console.log(`${result.vin}: ${result.valid ? 'valid check digit' : 'PROBLEMS'}${result.modelYear ? `, model year ${result.modelYear}` : ''}`);
      for (const p of result.problems) console.log(`  - ${p}`);
      console.log(result.note);
      if (!result.valid) process.exitCode = 1;
      return;
    }
    case 'tactics': {
      const found = dn8.detectTactics(fs.readFileSync(positional[0], 'utf8'));
      if (!found.length) { console.log('No known pressure tactics detected in that text.'); return; }
      for (const t of found) console.log(`${t.name}\n  Counter: ${t.counter}`);
      return;
    }
    case 'email': {
      const draft = dn8.emailDraft(positional[0], {
        vehicle: flags.vehicle, dealer: flags.dealer, buyerName: flags.name,
        bestTotal: flags.best, askTotal: flags.ask, vin: flags.vin, holdUntil: flags['hold-until'],
      });
      console.log(`Subject: ${draft.subject}\n\n${draft.body}`);
      return;
    }
    case 'verify': {
      const result = dn8.verifyFinal(readJson(positional[0]), readJson(positional[1]));
      for (const d of result.differences) {
        console.log(`${d.label}: agreed ${typeof d.agreed === 'number' ? dn8.fmt(d.agreed) : d.agreed} → final ${typeof d.final === 'number' ? dn8.fmt(d.final) : d.final}${d.difference !== null ? ` (${d.difference > 0 ? '+' : ''}${dn8.fmt(d.difference)})` : ''}`);
      }
      console.log(result.verdict);
      if (!result.match) process.exitCode = 1;
      return;
    }
    case 'demo': {
      const campaign = readJson(path.join(__dirname, '..', 'examples', 'campaign.json'));
      console.log(dn8.scorecardMarkdown(campaign));
      console.log('Try: dn8 compare examples/campaign.json · dn8 serve');
      return;
    }
    case 'serve': {
      const { startServer } = require('./server');
      const port = Number(flags.port || 4188);
      startServer(port).then((server) => {
        console.log(`DN-8 studio: http://127.0.0.1:${server.address().port}/ (local only)`);
      });
      return;
    }
    case 'mcp': {
      require('./mcp').run();
      return;
    }
    default:
      console.error(`Unknown command "${command}".\n\n${HELP}`);
      process.exitCode = 1;
  }
}

try {
  main();
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}
