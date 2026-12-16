'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dn8 = require('../src/dn8');
const mcp = require('../src/mcp');
const { startServer } = require('../src/server');

const campaign = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'campaign.json'), 'utf8'));

test('money parses formatted strings and rejects junk', () => {
  assert.equal(dn8.money('$36,480'), 36480);
  assert.equal(dn8.money('-750'), -750);
  assert.equal(dn8.money(''), null);
  assert.equal(dn8.money('call us'), null);
});

test('fee classification separates junk, watch and legit', () => {
  assert.equal(dn8.classifyFee('Nitrogen tyre fill', 199).kind, 'junk');
  assert.equal(dn8.classifyFee('Market adjustment', 2500).kind, 'junk');
  assert.equal(dn8.classifyFee('Documentation fee', 399).kind, 'watch');
  assert.equal(dn8.classifyFee('Title and registration', 285).kind, 'legit');
  assert.equal(dn8.classifyFee('Mystery charge', 100).kind, 'unknown');
});

test('analyseQuote computes the true out-the-door total', () => {
  const q = dn8.analyseQuote(campaign.quotes[1]);
  assert.equal(q.outTheDoor, 36139.71);
  assert.equal(q.junkFees, 0);
  assert.equal(q.score, 100);
  assert.equal(q.discountFromMsrp, 3080);
});

test('junk fees are totalled and scored down', () => {
  const q = dn8.analyseQuote(campaign.quotes[0]);
  assert.equal(q.junkFees, 1098);
  assert.ok(q.score < 100);
  assert.ok(q.findings.some((f) => f.code === 'junk-fees'));
});

test('a payment-only quote is not comparable and scores near zero', () => {
  const q = dn8.analyseQuote(campaign.quotes[2]);
  assert.equal(q.outTheDoor, null);
  assert.ok(q.findings.some((f) => f.code === 'payment-only'));
  assert.ok(q.score <= 10);
});

test('a claimed total that disagrees with the lines is flagged', () => {
  const q = dn8.analyseQuote({ dealer: 'X', sellingPrice: 30000, fees: [{ name: 'Doc fee', amount: 200 }], claimedTotal: 31500, vin: '1HGCM82633A004352' });
  assert.equal(q.claimedDifference, 1300);
  assert.ok(q.findings.some((f) => f.code === 'total-mismatch'));
});

test('compareQuotes ranks by total and sets the next ask', () => {
  const r = dn8.compareQuotes(campaign.quotes, { target: 35200 });
  assert.equal(r.best.dealer, 'Riverside Auto');
  assert.equal(r.spread, 2127.87);
  assert.equal(r.ranked[1].nextAsk, 35200);
  assert.equal(r.unpriced.length, 1);
  assert.equal(r.targetMet, false);
});

test('targetPrice orders aggressive below fair below walk-away', () => {
  const t = dn8.targetPrice({ msrp: 36480, invoice: 33800, incentives: 750, feesEstimate: 534, taxRate: 6.5 });
  assert.ok(t.aggressive < t.fair && t.fair < t.walkAway);
  assert.match(t.warning, /Verify/);
  assert.throws(() => dn8.targetPrice({}), /msrp or invoice/);
});

test('aged stock leverage grows with days on lot', () => {
  assert.equal(dn8.agedStockLeverage(10).band, 'fresh');
  assert.equal(dn8.agedStockLeverage(120).band, 'aged');
  assert.ok(dn8.agedStockLeverage(200).leverageScore > dn8.agedStockLeverage(20).leverageScore);
});

test('loan maths: zero APR and a known amortisation', () => {
  assert.equal(dn8.loan({ principal: 12000, apr: 0, termMonths: 12 }).monthlyPayment, 1000);
  const loan = dn8.loan({ principal: 30000, apr: 6, termMonths: 60 });
  assert.equal(loan.monthlyPayment, 579.98);
  assert.ok(loan.totalInterest > 4700 && loan.totalInterest < 4900);
});

test('payment-packing check catches a padded payment', () => {
  const packed = dn8.checkPayment({ monthlyPayment: 589, apr: 7.9, termMonths: 72, outTheDoor: 36140, downPayment: 3000 });
  assert.ok(packed.packedAmount > 100);
  assert.match(packed.verdict, /packed/);
  const clean = dn8.checkPayment({ monthlyPayment: 579.98, apr: 6, termMonths: 60, outTheDoor: 30000 });
  assert.ok(Math.abs(clean.packedAmount) <= 100);
});

test('compareFinance ranks by total interest, not monthly payment', () => {
  const offers = dn8.compareFinance([
    { lender: 'Dealer', apr: 8.9, termMonths: 72 },
    { lender: 'Credit union', apr: 5.9, termMonths: 60 },
  ], 30000);
  assert.equal(offers[0].lender, 'Credit union');
  assert.ok(offers[1].extraInterestVsBest > 0);
});

test('VIN check digit and model year', () => {
  const ok = dn8.checkVin('1HGCM82633A004352');
  assert.equal(ok.valid, true);
  assert.equal(ok.modelYear, 2003);
  const bad = dn8.checkVin('1HGCM82633A004353');
  assert.equal(bad.valid, false);
  assert.equal(dn8.checkVin('SHORT').valid, false);
  assert.match(dn8.checkVin('1HGCM82633A00435O').problems.join(' '), /I, O or Q/);
});

test('tactics detector names pressure and gives counters', () => {
  const found = dn8.detectTactics('We can do $589 per month if you come in today — my manager approved it, but another buyer is looking at it.');
  const ids = found.map((t) => t.id);
  assert.ok(ids.includes('payment-focus'));
  assert.ok(ids.includes('manager'));
  assert.ok(ids.includes('scarcity'));
  assert.ok(found.every((t) => t.counter.length > 10));
  assert.equal(dn8.detectTactics('Here is the itemised quote you asked for.').length, 0);
});

test('quote text parsing round-trips the example', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'examples', 'quote.txt'), 'utf8');
  const parsed = dn8.parseQuoteText(text);
  assert.equal(parsed.msrp, 36480);
  assert.equal(parsed.sellingPrice, 34150);
  assert.equal(parsed.incentives, 750);
  assert.equal(parsed.vin, '1HGCM82633A004352');
  const q = dn8.analyseQuote(parsed);
  assert.equal(q.outTheDoor, 36139.71);
  assert.equal(q.claimedDifference, 0);
});

test('email drafts carry the numbers and refuse unknown kinds', () => {
  const draft = dn8.emailDraft('counter', { vehicle: 'Example Hybrid', dealer: 'Northgate', bestTotal: 36140, askTotal: 35200 });
  assert.match(draft.body, /\$36,140\.00/);
  assert.match(draft.body, /\$35,200\.00/);
  assert.match(dn8.emailDraft('outreach', {}).body, /out-the-door/);
  assert.throws(() => dn8.emailDraft('threaten', {}), /Unknown draft kind/);
});

test('campaign flow and scorecard markdown', () => {
  const c = dn8.createCampaign({ vehicle: 'Example Hybrid', target: 35200 });
  dn8.addQuote(c, campaign.quotes[1]);
  dn8.addQuote(c, campaign.quotes[0]);
  assert.deepEqual(c.dealers, ['Riverside Auto', 'Northgate Motors']);
  const md = dn8.scorecardMarkdown(c);
  assert.match(md, /Riverside Auto/);
  assert.match(md, /\$36,139\.71/);
  assert.match(md, /email only/);
});

test('verifyFinal catches new fees and a changed total', () => {
  const agreed = campaign.quotes[1];
  assert.equal(dn8.verifyFinal(agreed, agreed).match, true);
  const padded = { ...agreed, fees: [...agreed.fees, { name: 'Paint protection', amount: 899 }] };
  const result = dn8.verifyFinal(agreed, padded);
  assert.equal(result.match, false);
  assert.ok(result.differences.some((d) => d.field === 'new-fee'));
  assert.match(result.verdict, /Do not sign/);
});

test('trade equity is computed separately from the vehicle price', () => {
  const q = dn8.analyseQuote({ dealer: 'X', sellingPrice: 30000, tradeIn: { offer: 8000, payoff: 5500 }, vin: '1HGCM82633A004352', fees: [{ name: 'Doc fee', amount: 100 }] });
  assert.equal(q.tradeEquity, 2500);
  assert.equal(q.outTheDoor, 30100);
});

test('MCP tools list and call', () => {
  const list = mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(list.result.tools.length, 6);
  const call = mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'analyse_quote', arguments: { quote: campaign.quotes[1] } } });
  assert.match(call.result.content[0].text, /36139\.71/);
  const bad = mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nope', arguments: {} } });
  assert.ok(bad.error);
});

test('studio server answers its API on loopback', async () => {
  const server = await startServer(0);
  try {
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}/api/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quotes: campaign.quotes, target: 35200 }),
    });
    const data = await res.json();
    assert.equal(data.best.dealer, 'Riverside Auto');
    const home = await fetch(`http://127.0.0.1:${port}/`);
    assert.match(await home.text(), /DN-8/);
    const missing = await fetch(`http://127.0.0.1:${port}/nope`);
    assert.equal(missing.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
