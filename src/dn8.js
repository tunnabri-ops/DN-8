'use strict';
/**
 * DN-8 core: negotiate a vehicle purchase as a written, itemised,
 * multi-dealer comparison instead of a showroom conversation.
 *
 * Everything here is local arithmetic and text analysis. DN-8 never
 * contacts a dealer, never sends email, and never claims to know a
 * manufacturer's current incentives — those change monthly by region
 * and must be verified against the manufacturer's own offers page.
 */

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function money(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? round2(value) : null;
  const cleaned = String(value).replace(/[^0-9.\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? round2(n) : null;
}

function fmt(amount, currency = 'USD') {
  const n = money(amount);
  if (n === null) return '—';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

/* ------------------------------------------------------------------ */
/* Fees                                                                */
/* ------------------------------------------------------------------ */

// kind: 'junk' = negotiable add-on with little buyer value,
// 'watch' = sometimes legitimate, check the amount,
// 'legit' = government / unavoidable charge.
const FEE_RULES = [
  { match: /nitrogen|tire fill|tyre fill/i, kind: 'junk', label: 'Nitrogen tyre fill', note: 'Air is already ~78% nitrogen; this is a margin line.' },
  { match: /vin etch|etching|theft|lojack|gps track|recovery/i, kind: 'junk', label: 'VIN etching / theft add-on', note: 'High-margin add-on; decline or have it removed.' },
  { match: /paint|fabric|interior protection|appearance|sealant|ceramic/i, kind: 'junk', label: 'Paint / fabric protection', note: 'Dealer-applied protection is priced far above its cost.' },
  { match: /market adjustment|additional dealer markup|adm\b|markup/i, kind: 'junk', label: 'Market adjustment', note: 'Pure markup over MSRP; another dealer is the counter.' },
  { match: /dealer prep|preparation|pdi|recondition/i, kind: 'junk', label: 'Dealer preparation', note: 'Preparation is already paid for by the manufacturer.' },
  { match: /advertis|ad fee/i, kind: 'junk', label: 'Advertising fee', note: 'The dealer\u2019s marketing cost, not a buyer charge.' },
  { match: /doc(ument)?(ation)? fee|processing fee|admin fee|dealer fee/i, kind: 'watch', label: 'Documentation / dealer fee', note: 'Common, but the amount varies wildly; negotiate the total, not this line.' },
  { match: /destination|delivery charge|freight/i, kind: 'watch', label: 'Destination charge', note: 'Legitimate once, and already inside MSRP on the window sticker — flag it if it appears twice.' },
  { match: /extended warranty|service contract|gap insurance|tire.*wheel|maintenance plan/i, kind: 'watch', label: 'Finance-office add-on', note: 'Decide later, in writing, never under time pressure; prices are negotiable.' },
  { match: /title|registration|license|licence|plate|tag fee/i, kind: 'legit', label: 'Title / registration', note: 'Government charge; verify against your state schedule.' },
  { match: /tax|vat|gst/i, kind: 'legit', label: 'Tax', note: 'Verify the rate and what it is charged on.' },
];

function classifyFee(name, amount) {
  const text = String(name || '');
  for (const rule of FEE_RULES) {
    if (rule.match.test(text)) return { name: text, amount: money(amount) ?? 0, kind: rule.kind, label: rule.label, note: rule.note };
  }
  return { name: text, amount: money(amount) ?? 0, kind: 'unknown', label: 'Unclassified fee', note: 'Ask what this pays for, in writing, before accepting it.' };
}

/* ------------------------------------------------------------------ */
/* Quotes                                                              */
/* ------------------------------------------------------------------ */

/**
 * Normalise a dealer quote and compute its true out-the-door total.
 * Input fields (all optional except dealer):
 *   dealer, vehicle, vin, msrp, sellingPrice, dealerDiscount,
 *   incentives: [{name, amount}] or a single number,
 *   fees: [{name, amount}], taxAmount, taxRate (0-1 or percent >1),
 *   tradeIn: {offer, payoff}, claimedTotal, monthlyPayment,
 *   termMonths, apr, downPayment, daysOnLot, expires, inWriting
 */
function analyseQuote(input = {}) {
  const msrp = money(input.msrp);
  const sellingPrice = money(input.sellingPrice);
  const dealerDiscount = money(input.dealerDiscount) ?? 0;
  const incentiveList = Array.isArray(input.incentives)
    ? input.incentives.map((i) => ({ name: String(i.name || 'Incentive'), amount: money(i.amount) ?? 0 }))
    : money(input.incentives) !== null
      ? [{ name: 'Incentives', amount: money(input.incentives) }]
      : [];
  const incentivesTotal = round2(incentiveList.reduce((s, i) => s + i.amount, 0));
  const fees = (Array.isArray(input.fees) ? input.fees : []).map((f) => classifyFee(f.name, f.amount));
  const feesTotal = round2(fees.reduce((s, f) => s + f.amount, 0));
  const junkFees = round2(fees.filter((f) => f.kind === 'junk').reduce((s, f) => s + f.amount, 0));

  const base = sellingPrice !== null ? sellingPrice : msrp !== null ? round2(msrp - dealerDiscount) : null;
  const preTax = base !== null ? round2(base - incentivesTotal + feesTotal) : null;

  let taxAmount = money(input.taxAmount);
  let taxRate = input.taxRate === undefined || input.taxRate === null ? null : Number(input.taxRate);
  if (taxRate !== null && taxRate > 1) taxRate /= 100;
  if (taxAmount === null && preTax !== null && taxRate !== null && Number.isFinite(taxRate)) {
    taxAmount = round2(Math.max(0, preTax) * taxRate);
  }

  const outTheDoor = preTax !== null ? round2(preTax + (taxAmount ?? 0)) : null;
  const claimedTotal = money(input.claimedTotal);
  const claimedDifference = claimedTotal !== null && outTheDoor !== null ? round2(claimedTotal - outTheDoor) : null;

  const tradeOffer = money(input.tradeIn && input.tradeIn.offer);
  const tradePayoff = money(input.tradeIn && input.tradeIn.payoff) ?? 0;
  const tradeEquity = tradeOffer !== null ? round2(tradeOffer - tradePayoff) : null;

  const discountFromMsrp = msrp !== null && base !== null ? round2(msrp - base + incentivesTotal) : null;
  const discountPct = msrp && discountFromMsrp !== null ? round2((discountFromMsrp / msrp) * 100) : null;

  const findings = [];
  if (base === null) findings.push({ severity: 'error', code: 'no-price', message: 'No selling price or MSRP: this is not yet a quote you can compare.' });
  if (input.monthlyPayment && outTheDoor === null) findings.push({ severity: 'error', code: 'payment-only', message: 'Quoted as a monthly payment with no out-the-door total. Payment-only quotes hide price, term and add-ons.' });
  if (!fees.length) findings.push({ severity: 'warning', code: 'no-fees', message: 'No itemised fees. Ask for every fee by name before comparing totals.' });
  if (junkFees > 0) findings.push({ severity: 'warning', code: 'junk-fees', message: `${fmt(junkFees)} of add-on fees with little buyer value: ${fees.filter((f) => f.kind === 'junk').map((f) => f.name).join(', ')}.` });
  if (claimedDifference !== null && Math.abs(claimedDifference) > 1) {
    findings.push({ severity: 'error', code: 'total-mismatch', message: `Claimed total is ${fmt(Math.abs(claimedDifference))} ${claimedDifference > 0 ? 'higher' : 'lower'} than the itemised lines add up to.` });
  }
  if (!input.vin) findings.push({ severity: 'warning', code: 'no-vin', message: 'No VIN: trim and options cannot be verified against the actual car.' });
  if (input.inWriting === false) findings.push({ severity: 'warning', code: 'not-in-writing', message: 'Not in writing. A verbal number can change at the desk.' });
  if (tradeOffer !== null) findings.push({ severity: 'info', code: 'trade-mixed', message: 'Trade-in is attached to this quote. Settle vehicle price first, then negotiate the trade separately.' });

  // Transparent 0-100 score: completeness and cleanliness, not price
  // level (price is judged by comparison, in compareQuotes).
  let score = 100;
  if (base === null) score -= 45;
  if (input.monthlyPayment && outTheDoor === null) score -= 25;
  if (!fees.length) score -= 12;
  if (!input.vin) score -= 8;
  if (input.inWriting === false) score -= 10;
  if (!input.expires) score -= 4;
  score -= Math.min(20, junkFees > 0 ? 6 + Math.round(junkFees / 150) : 0);
  if (claimedDifference !== null && Math.abs(claimedDifference) > 1) score -= 15;
  score = Math.max(0, Math.min(100, score));

  return {
    dealer: String(input.dealer || 'Unknown dealer'),
    vehicle: input.vehicle ? String(input.vehicle) : null,
    vin: input.vin ? String(input.vin).toUpperCase() : null,
    msrp, sellingPrice, dealerDiscount, incentiveList, incentivesTotal,
    fees, feesTotal, junkFees, preTax, taxRate, taxAmount,
    outTheDoor, claimedTotal, claimedDifference,
    tradeEquity, discountFromMsrp, discountPct,
    daysOnLot: Number.isFinite(Number(input.daysOnLot)) && input.daysOnLot !== undefined ? Number(input.daysOnLot) : null,
    expires: input.expires || null,
    inWriting: input.inWriting !== false,
    score, findings,
  };
}

function compareQuotes(inputs = [], options = {}) {
  const quotes = inputs.map(analyseQuote);
  const priced = quotes.filter((q) => q.outTheDoor !== null).sort((a, b) => a.outTheDoor - b.outTheDoor);
  const unpriced = quotes.filter((q) => q.outTheDoor === null);
  const best = priced[0] || null;
  const worst = priced[priced.length - 1] || null;
  const totals = priced.map((q) => q.outTheDoor);
  const median = totals.length
    ? round2(totals.length % 2 ? totals[(totals.length - 1) / 2] : (totals[totals.length / 2 - 1] + totals[totals.length / 2]) / 2)
    : null;
  const target = money(options.target);
  const step = money(options.step) ?? 250;

  const ranked = priced.map((q, i) => ({
    rank: i + 1,
    dealer: q.dealer,
    vehicle: q.vehicle,
    outTheDoor: q.outTheDoor,
    vsBest: round2(q.outTheDoor - best.outTheDoor),
    vsMedian: median !== null ? round2(q.outTheDoor - median) : null,
    vsTarget: target !== null ? round2(q.outTheDoor - target) : null,
    junkFees: q.junkFees,
    score: q.score,
    // What to ask this dealer for in the next round: beat the current
    // best by one step, or meet target if that is lower still.
    nextAsk: i === 0 ? null : round2(Math.min(best.outTheDoor - step, target !== null ? target : Infinity)),
  }));

  return {
    ranked,
    unpriced: unpriced.map((q) => ({ dealer: q.dealer, score: q.score, findings: q.findings })),
    best: best ? { dealer: best.dealer, outTheDoor: best.outTheDoor } : null,
    spread: best && worst ? round2(worst.outTheDoor - best.outTheDoor) : null,
    median,
    savingsVsMedian: best && median !== null ? round2(median - best.outTheDoor) : null,
    savingsVsWorst: best && worst ? round2(worst.outTheDoor - best.outTheDoor) : null,
    target,
    targetMet: best && target !== null ? best.outTheDoor <= target : null,
    quotes,
  };
}

/* ------------------------------------------------------------------ */
/* Target price, aged stock, financing                                 */
/* ------------------------------------------------------------------ */

/**
 * A defensible target from numbers the buyer supplies. DN-8 does not
 * invent invoice prices or incentives: pass what you verified.
 *   msrp, invoice, incentives, holdbackPct (of MSRP), feesEstimate,
 *   taxRate. Returns aggressive / fair / walk-away out-the-door figures.
 */
function targetPrice(input = {}) {
  const msrp = money(input.msrp);
  const invoice = money(input.invoice);
  const incentives = money(input.incentives) ?? 0;
  const holdbackPct = Number(input.holdbackPct ?? 2) / 100;
  const feesEstimate = money(input.feesEstimate) ?? 0;
  let taxRate = Number(input.taxRate ?? 0);
  if (taxRate > 1) taxRate /= 100;
  if (msrp === null && invoice === null) throw new Error('Pass at least msrp or invoice (numbers you verified, not guesses).');

  const holdback = msrp !== null ? round2(msrp * holdbackPct) : 0;
  const dealerCost = invoice !== null ? round2(invoice - holdback) : round2(msrp * 0.93 - holdback);
  const withTaxFees = (vehiclePrice) => round2((vehiclePrice - incentives + feesEstimate) * (1 + taxRate));

  return {
    msrp, invoice, incentives, holdback, estimatedDealerCost: dealerCost,
    aggressive: withTaxFees(dealerCost),
    fair: withTaxFees(round2(dealerCost + (msrp !== null ? msrp * 0.015 : 400))),
    walkAway: withTaxFees(round2(dealerCost + (msrp !== null ? msrp * 0.035 : 900))),
    basis: invoice !== null
      ? 'Invoice minus estimated holdback; incentives and your fee/tax estimates applied on top.'
      : 'No invoice supplied: dealer cost estimated at 93% of MSRP minus holdback. Treat as a rough anchor, not fact.',
    warning: 'Incentives vary by region and month. Verify current programmes on the manufacturer\u2019s offers page for your postcode/ZIP before relying on them.',
  };
}

function agedStockLeverage(daysOnLot) {
  const days = Number(daysOnLot);
  if (!Number.isFinite(days) || days < 0) throw new Error('daysOnLot must be a non-negative number.');
  // Floorplan interest accrues monthly, so leverage grows with age.
  const score = Math.min(100, Math.round(days * 0.9));
  const band = days < 30 ? 'fresh' : days < 60 ? 'normal' : days < 90 ? 'ageing' : days < 180 ? 'aged' : 'stale';
  const note = {
    fresh: 'Fresh stock: the dealer has little pressure to discount this unit.',
    normal: 'Normal turn time: standard negotiation applies.',
    ageing: 'Ageing: floorplan interest is starting to bite; a firm written offer gets attention.',
    aged: 'Aged unit: the dealer pays to keep it. This is where the deepest discounts live.',
    stale: 'Stale stock (6+ months): expect real movement, and check why it has not sold (options, colour, damage history).',
  }[band];
  return { daysOnLot: days, band, leverageScore: score, note };
}

function loan(input = {}) {
  const principal = money(input.principal);
  const apr = Number(input.apr ?? 0);
  const termMonths = Number(input.termMonths);
  if (principal === null || principal < 0) throw new Error('principal must be a non-negative amount.');
  if (!Number.isFinite(termMonths) || termMonths <= 0) throw new Error('termMonths must be positive.');
  const monthlyRate = apr / 100 / 12;
  const payment = monthlyRate === 0
    ? principal / termMonths
    : (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -termMonths));
  const totalPaid = round2(payment * termMonths);
  return {
    principal, apr, termMonths,
    monthlyPayment: round2(payment),
    totalPaid,
    totalInterest: round2(totalPaid - principal),
  };
}

/**
 * Payment-packing check: given the payment a dealer quotes, solve for
 * the amount actually being financed and compare it with the agreed
 * out-the-door price minus down payment and trade equity.
 */
function checkPayment(input = {}) {
  const payment = money(input.monthlyPayment);
  const apr = Number(input.apr ?? 0);
  const termMonths = Number(input.termMonths);
  const outTheDoor = money(input.outTheDoor);
  const downPayment = money(input.downPayment) ?? 0;
  const tradeEquity = money(input.tradeEquity) ?? 0;
  if (payment === null || !Number.isFinite(termMonths) || termMonths <= 0) {
    throw new Error('Pass monthlyPayment and a positive termMonths.');
  }
  const r = apr / 100 / 12;
  const financed = r === 0 ? payment * termMonths : payment * ((1 - Math.pow(1 + r, -termMonths)) / r);
  const expected = outTheDoor !== null ? round2(outTheDoor - downPayment - tradeEquity) : null;
  const packed = expected !== null ? round2(financed - expected) : null;
  return {
    monthlyPayment: payment, apr, termMonths,
    impliedFinanced: round2(financed),
    expectedFinanced: expected,
    packedAmount: packed,
    verdict: packed === null
      ? 'No out-the-door price to compare against — get one in writing first.'
      : packed > 100
        ? `${fmt(packed)} more is being financed than the agreed price explains. Something was packed into the payment: add-ons, a higher price, or a longer term than agreed.`
        : packed < -100
          ? 'Less is financed than expected; check the term and down payment match what you agreed.'
          : 'The payment matches the agreed out-the-door price. Still verify every line before signing.',
  };
}

function compareFinance(offers = [], principal) {
  return offers
    .map((o) => ({ lender: String(o.lender || 'Lender'), ...loan({ principal: money(o.principal) ?? principal, apr: o.apr, termMonths: o.termMonths }) }))
    .sort((a, b) => a.totalInterest - b.totalInterest)
    .map((o, i, arr) => ({ ...o, rank: i + 1, extraInterestVsBest: round2(o.totalInterest - arr[0].totalInterest) }));
}

/* ------------------------------------------------------------------ */
/* VIN                                                                 */
/* ------------------------------------------------------------------ */

const VIN_VALUES = { A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,J:1,K:2,L:3,M:4,N:5,P:7,R:9,S:2,T:3,U:4,V:5,W:6,X:7,Y:8,Z:9 };
const VIN_WEIGHTS = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
const VIN_YEARS = { A:2010,B:2011,C:2012,D:2013,E:2014,F:2015,G:2016,H:2017,J:2018,K:2019,L:2020,M:2021,N:2022,P:2023,R:2024,S:2025,T:2026,V:2027,W:2028,X:2029,Y:2030,1:2031,2:2032,3:2033,4:2034,5:2035,6:2036,7:2037,8:2038,9:2039 };

function checkVin(vinInput) {
  const vin = String(vinInput || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const problems = [];
  if (vin.length !== 17) problems.push(`A VIN is 17 characters; this is ${vin.length}.`);
  if (/[IOQ]/.test(vin)) problems.push('VINs never contain I, O or Q (confused with 1 and 0).');
  let checkDigitOk = null;
  if (vin.length === 17) {
    let sum = 0;
    for (let i = 0; i < 17; i += 1) {
      const ch = vin[i];
      const value = /\d/.test(ch) ? Number(ch) : VIN_VALUES[ch];
      if (value === undefined) { problems.push(`Character ${ch} at position ${i + 1} is not valid in a VIN.`); break; }
      sum += value * VIN_WEIGHTS[i];
    }
    const remainder = sum % 11;
    const expected = remainder === 10 ? 'X' : String(remainder);
    checkDigitOk = vin[8] === expected;
    if (!checkDigitOk) problems.push(`Check digit mismatch: position 9 is ${vin[8]}, the rest of the VIN computes ${expected}. Possible transcription error or a mismatched listing.`);
  }
  const yearCode = vin.length === 17 ? vin[9] : null;
  // Year codes repeat every 30 years; report the most recent cycle
  // that is not in the future (next year's models appear early).
  let modelYear = yearCode ? VIN_YEARS[yearCode] ?? null : null;
  if (modelYear !== null && modelYear > new Date().getFullYear() + 1) modelYear -= 30;
  return {
    vin, valid: problems.length === 0, problems, checkDigitOk,
    modelYear,
    note: 'Check-digit validation catches transcription errors; it does not prove trim, options or history. Match the VIN on the quote to the car and the window sticker.',
  };
}

/* ------------------------------------------------------------------ */
/* Dealer tactics in text                                              */
/* ------------------------------------------------------------------ */

const TACTICS = [
  { id: 'payment-focus', match: /per month|\/mo\b|monthly payment|payment of/i, name: 'Payment focus', counter: 'Bring it back to the itemised out-the-door total; term and rate are a separate negotiation.' },
  { id: 'today-only', match: /today only|expires today|if you (buy|sign) (today|now)|this (price|deal) (is|won.t last)/i, name: 'Artificial deadline', counter: 'A real price survives until tomorrow in writing. Ask for the expiry date on the quote.' },
  { id: 'manager', match: /manager|my boss|sales director|get (it )?approved/i, name: 'Manager approval theatre', counter: 'You are negotiating with the dealership, not a person. Ask for the approved number in writing.' },
  { id: 'come-in', match: /come (in|down)|visit (us|the)|in person|test drive first/i, name: 'Pull you into the showroom', counter: 'Stay on email until the out-the-door number is agreed; visit to inspect and sign, not to negotiate.' },
  { id: 'trade-lowball', match: /trade[- ]?in.*(only|worth)|your (car|trade) is worth/i, name: 'Trade-in undervaluation', counter: 'Get two outside cash offers for your car first, then negotiate the trade separately.' },
  { id: 'four-square', match: /four[- ]?square|worksheet|let me show you the numbers/i, name: 'Four-square worksheet', counter: 'Refuse the worksheet. One number at a time: vehicle price, then trade, then financing.' },
  { id: 'addon-push', match: /protection package|already (installed|applied)|comes with|included (package|protection)/i, name: 'Pre-installed add-ons', counter: 'Pre-installed does not mean you pay for it. Ask for it at no charge or removed from the total.' },
  { id: 'rate-markup', match: /best rate|rate (we|i) (got|can do)|bank (approved|came back)/i, name: 'Marked-up finance rate', counter: 'Arrive with your own pre-approval; make the dealer beat a written rate, not invent one.' },
  { id: 'scarcity', match: /another buyer|someone else|won.t last|last one (at|in)/i, name: 'Scarcity pressure', counter: 'If it sells, another dealer has the same car. Your leverage is being willing to walk.' },
  { id: 'fee-shrug', match: /everyone pays|standard fee|non[- ]?negotiable|we can.t (remove|waive)/i, name: 'Non-negotiable fee shrug', counter: 'Maybe the line cannot move; the total can. Ask for the same amount off the selling price.' },
];

function detectTactics(text) {
  const body = String(text || '');
  return TACTICS.filter((t) => t.match.test(body)).map(({ id, name, counter }) => ({ id, name, counter }));
}

/* ------------------------------------------------------------------ */
/* Quote text parsing                                                  */
/* ------------------------------------------------------------------ */

const LABELS = [
  ['msrp', /\bmsrp\b|sticker price|list price/i],
  ['sellingPrice', /selling price|sale price|vehicle price|our price|internet price/i],
  ['dealerDiscount', /dealer discount|discount/i],
  ['incentives', /rebate|incentive|cash back|bonus cash/i],
  ['taxAmount', /\btax\b/i],
  ['claimedTotal', /out[- ]the[- ]door|total (price|due)|grand total|balance due/i],
  ['monthlyPayment', /per month|\/mo\b|monthly/i],
];

function parseQuoteText(text) {
  const quote = { fees: [] };
  const lines = String(text || '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const amounts = [...line.matchAll(/-?\$?\s?[\d,]+(?:\.\d{2})?/g)]
      .map((m) => money(m[0])).filter((n) => n !== null && Math.abs(n) >= 1);
    if (!amounts.length) {
      const vinMatch = line.match(/\b[A-HJ-NPR-Z0-9]{17}\b/i);
      if (vinMatch) quote.vin = vinMatch[0].toUpperCase();
      continue;
    }
    const amount = amounts[amounts.length - 1];
    let matched = false;
    for (const [field, pattern] of LABELS) {
      if (pattern.test(line)) {
        if (field === 'incentives') quote.incentives = (quote.incentives || 0) + Math.abs(amount);
        else if (quote[field] === undefined) quote[field] = Math.abs(amount);
        matched = true;
        break;
      }
    }
    if (!matched && /fee|charge|etch|nitrogen|protection|adjustment|prep|title|registration/i.test(line)) {
      const name = line.replace(/[-:$]?\s?\$?[\d,]+(?:\.\d{2})?\s*$/, '').replace(/[:\-–]\s*$/, '').trim();
      if (name) quote.fees.push({ name, amount: Math.abs(amount) });
    }
    const vinMatch = line.match(/\b[A-HJ-NPR-Z0-9]{17}\b/i);
    if (vinMatch) quote.vin = vinMatch[0].toUpperCase();
  }
  return quote;
}

/* ------------------------------------------------------------------ */
/* Email drafts (DN-8 drafts; you send)                                */
/* ------------------------------------------------------------------ */

function emailDraft(kind, ctx = {}) {
  const vehicle = ctx.vehicle || 'the vehicle';
  const dealer = ctx.dealer || 'there';
  const name = ctx.buyerName || '[Your name]';
  const best = ctx.bestTotal !== undefined ? fmt(ctx.bestTotal) : '[best total]';
  const ask = ctx.askTotal !== undefined ? fmt(ctx.askTotal) : '[your target total]';
  const templates = {
    outreach: {
      subject: `Out-the-door quote request: ${vehicle}`,
      body: `Hello ${dealer},\n\nI am buying a ${vehicle} this week and I am collecting written quotes from several dealers by email. Please send an itemised out-the-door quote for a specific car (with VIN): selling price, every dealer fee by name, manufacturer incentives applied, tax, and the total.\n\nI will not be negotiating by phone or in person, and I am comparing totals, not monthly payments. Trade-in and financing, if any, will be discussed separately after the vehicle price is agreed.\n\nThe best written total wins the sale. Thank you,\n${name}`,
    },
    counter: {
      subject: `Re: ${vehicle} — counter on out-the-door total`,
      body: `Hello ${dealer},\n\nThank you for the itemised quote. I have a written out-the-door total of ${best} from another dealer for the same specification.\n\nIf you can reach ${ask} out the door, itemised in writing with the VIN, I will place a deposit today. Please also confirm which add-on fees are included in your total — I am not paying for protection packages, etching or nitrogen fills.\n\n${name}`,
    },
    'round-robin': {
      subject: `Re: ${vehicle} — final round`,
      body: `Hello ${dealer},\n\nQuick update so you have a fair chance: the leading written out-the-door total is now ${best}. I am giving every dealer one final round, then I buy from the lowest total.\n\nIf you can beat it, send the full itemised breakdown with VIN and an expiry date. No phone calls needed — the number in writing is what counts.\n\n${name}`,
    },
    'fee-removal': {
      subject: `Re: ${vehicle} — fees in your quote`,
      body: `Hello ${dealer},\n\nYour quote includes add-on fees I did not ask for. Please either remove them or reduce the selling price by the same amount, and resend the itemised out-the-door total.\n\nI am comparing totals across dealers, so a cleaner quote at a lower total is what wins.\n\n${name}`,
    },
    'trade-separate': {
      subject: `Re: ${vehicle} — trade-in, separately`,
      body: `Hello ${dealer},\n\nThe vehicle price is agreed in writing, so now the trade-in, as its own negotiation. I have outside cash offers for my car; please send your best trade-in figure in writing, separate from the vehicle total, and I will compare.\n\n${name}`,
    },
    closing: {
      subject: `Re: ${vehicle} — confirming before I travel`,
      body: `Hello ${dealer},\n\nBefore I travel in, please confirm in writing that the out-the-door total is ${best} for VIN ${ctx.vin || '[VIN]'}, with no additional fees, add-ons or finance-office products added at signing, and that the car will be held until ${ctx.holdUntil || '[date/time]'}.\n\nIf anything differs when I arrive, I will not sign, so please flag any change now.\n\n${name}`,
    },
  };
  const draft = templates[kind];
  if (!draft) throw new Error(`Unknown draft kind "${kind}". Use: ${Object.keys(templates).join(', ')}`);
  return { kind, ...draft };
}

/* ------------------------------------------------------------------ */
/* Campaign + scorecard + pre-signing check                            */
/* ------------------------------------------------------------------ */

function createCampaign(input = {}) {
  return {
    version: 1,
    vehicle: input.vehicle || null,
    target: money(input.target),
    createdAt: input.createdAt || new Date().toISOString(),
    dealers: [],
    quotes: [],
    notes: [],
  };
}

function addQuote(campaign, quote) {
  if (!campaign || !Array.isArray(campaign.quotes)) throw new Error('Not a DN-8 campaign object.');
  const analysed = analyseQuote(quote);
  campaign.quotes.push({ ...quote, dealer: analysed.dealer, receivedAt: quote.receivedAt || new Date().toISOString() });
  if (!campaign.dealers.includes(analysed.dealer)) campaign.dealers.push(analysed.dealer);
  return analysed;
}

function scorecardMarkdown(campaign) {
  const comparison = compareQuotes(campaign.quotes || [], { target: campaign.target });
  const lines = [
    `# Negotiation scorecard${campaign.vehicle ? `: ${campaign.vehicle}` : ''}`,
    '',
    campaign.target ? `Target out-the-door: **${fmt(campaign.target)}**` : 'No target set.',
    comparison.best ? `Best so far: **${fmt(comparison.best.outTheDoor)}** (${comparison.best.dealer})` : 'No priced quotes yet.',
    comparison.spread !== null ? `Spread best-to-worst: ${fmt(comparison.spread)}` : '',
    '',
    '| Rank | Dealer | Out the door | vs best | Junk fees | Quote score | Next ask |',
    '|---:|---|---:|---:|---:|---:|---:|',
    ...comparison.ranked.map((r) => `| ${r.rank} | ${r.dealer} | ${fmt(r.outTheDoor)} | ${r.vsBest ? `+${fmt(r.vsBest)}` : '—'} | ${fmt(r.junkFees)} | ${r.score}/100 | ${r.nextAsk !== null ? fmt(r.nextAsk) : '—'} |`),
    '',
  ];
  if (comparison.unpriced.length) {
    lines.push('## Not yet comparable', '');
    for (const u of comparison.unpriced) lines.push(`- **${u.dealer}** (score ${u.score}/100): ${u.findings.map((f) => f.message).join(' ')}`);
    lines.push('');
  }
  lines.push('Rules that keep the leverage: email only, out-the-door totals only, vehicle price then trade then financing, nothing counts until it is in writing.');
  return lines.filter((l) => l !== '').join('\n') + '\n';
}

/** Compare the final paperwork numbers against the agreed quote. */
function verifyFinal(agreedInput, finalInput) {
  const agreed = analyseQuote(agreedInput);
  const final = analyseQuote(finalInput);
  const differences = [];
  const fields = [
    ['outTheDoor', 'Out-the-door total'],
    ['sellingPrice', 'Selling price'],
    ['incentivesTotal', 'Incentives'],
    ['feesTotal', 'Total fees'],
    ['taxAmount', 'Tax'],
  ];
  for (const [field, label] of fields) {
    const a = agreed[field]; const b = final[field];
    if (a !== null && b !== null && Math.abs(b - a) > 0.5) {
      differences.push({ field, label, agreed: a, final: b, difference: round2(b - a) });
    }
  }
  const agreedFeeNames = new Set(agreed.fees.map((f) => f.name.toLowerCase()));
  const newFees = final.fees.filter((f) => !agreedFeeNames.has(f.name.toLowerCase()));
  for (const fee of newFees) differences.push({ field: 'new-fee', label: `New fee: ${fee.name}`, agreed: 0, final: fee.amount, difference: fee.amount });
  if (agreed.vin && final.vin && agreed.vin !== final.vin) {
    differences.push({ field: 'vin', label: 'VIN', agreed: agreed.vin, final: final.vin, difference: null });
  }
  return {
    match: differences.length === 0,
    differences,
    verdict: differences.length === 0
      ? 'Paperwork matches the agreed quote. Read every line anyway before signing.'
      : 'Do not sign yet: the paperwork differs from the agreed quote (see differences). Ask for a corrected, itemised copy.',
  };
}

module.exports = {
  money, fmt, round2, classifyFee, analyseQuote, compareQuotes,
  targetPrice, agedStockLeverage, loan, checkPayment, compareFinance,
  checkVin, detectTactics, parseQuoteText, emailDraft,
  createCampaign, addQuote, scorecardMarkdown, verifyFinal,
  FEE_RULES, TACTICS,
};
