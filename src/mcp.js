'use strict';
/**
 * DN-8 MCP stdio server (JSON-RPC 2.0, newline-delimited).
 * Tools only analyse numbers and draft text the caller supplies;
 * nothing contacts a dealer or sends email.
 */
const dn8 = require('./dn8');

const TOOLS = [
  {
    name: 'analyse_quote',
    description: 'Analyse one itemised dealer quote: true out-the-door total, junk-fee audit, completeness score 0-100 and findings.',
    inputSchema: { type: 'object', properties: { quote: { type: 'object' } }, required: ['quote'] },
    run: (args) => dn8.analyseQuote(args.quote || {}),
  },
  {
    name: 'compare_quotes',
    description: 'Rank several dealer quotes by out-the-door total with spread, median, target check and the next ask for each dealer.',
    inputSchema: {
      type: 'object',
      properties: { quotes: { type: 'array', items: { type: 'object' } }, target: { type: 'number' } },
      required: ['quotes'],
    },
    run: (args) => {
      const r = dn8.compareQuotes(args.quotes || [], { target: args.target });
      return { ranked: r.ranked, unpriced: r.unpriced, best: r.best, spread: r.spread, median: r.median, targetMet: r.targetMet };
    },
  },
  {
    name: 'target_price',
    description: 'Aggressive / fair / walk-away out-the-door targets from buyer-verified MSRP, invoice, incentives, fees and tax rate. Never invents incentive figures.',
    inputSchema: {
      type: 'object',
      properties: {
        msrp: { type: 'number' }, invoice: { type: 'number' }, incentives: { type: 'number' },
        feesEstimate: { type: 'number' }, taxRate: { type: 'number' },
      },
    },
    run: (args) => dn8.targetPrice(args),
  },
  {
    name: 'check_payment',
    description: 'Payment-packing check: solve a quoted monthly payment back to the amount financed and compare with the agreed out-the-door price.',
    inputSchema: {
      type: 'object',
      properties: {
        monthlyPayment: { type: 'number' }, apr: { type: 'number' }, termMonths: { type: 'number' },
        outTheDoor: { type: 'number' }, downPayment: { type: 'number' }, tradeEquity: { type: 'number' },
      },
      required: ['monthlyPayment', 'termMonths'],
    },
    run: (args) => dn8.checkPayment(args),
  },
  {
    name: 'draft_email',
    description: 'Draft a negotiation email (outreach, counter, round-robin, fee-removal, trade-separate, closing). Returns text only; the user sends it.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string' }, vehicle: { type: 'string' }, dealer: { type: 'string' },
        bestTotal: { type: 'number' }, askTotal: { type: 'number' }, vin: { type: 'string' },
      },
      required: ['kind'],
    },
    run: (args) => dn8.emailDraft(args.kind, args),
  },
  {
    name: 'detect_tactics',
    description: 'Scan a dealer message for known pressure tactics and return a counter for each one found.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    run: (args) => ({ tactics: dn8.detectTactics(args.text) }),
  },
];

function handle(message) {
  const { id, method, params } = message;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, text) => ({ jsonrpc: '2.0', id, error: { code, message: text } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params && params.protocolVersion ? params.protocolVersion : '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'dn-8', version: '1.0.0' },
      });
    case 'notifications/initialized':
      return null;
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === (params && params.name));
      if (!tool) return fail(-32602, `Unknown tool: ${params && params.name}`);
      try {
        const result = tool.run((params && params.arguments) || {});
        return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] });
      } catch (error) {
        return reply({ content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true });
      }
    }
    default:
      return id === undefined ? null : fail(-32601, `Method not found: ${method}`);
  }
}

function run() {
  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      const response = handle(message);
      if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });
}

module.exports = { run, handle, TOOLS };
