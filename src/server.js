'use strict';
/** DN-8 local studio server. Binds 127.0.0.1 only; no data leaves the machine. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const dn8 = require('./dn8');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const EXAMPLES_DIR = path.join(__dirname, '..', 'examples');
const MAX_BODY = 1024 * 1024;

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(new Error('Request body too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) { resolve({}); return; }
      try { resolve(JSON.parse(text)); } catch { reject(new Error('Body must be JSON.')); }
    });
    req.on('error', reject);
  });
}

const ROUTES = {
  'POST /api/analyse': (body) => dn8.analyseQuote(body),
  'POST /api/compare': (body) => {
    const result = dn8.compareQuotes(body.quotes || [], { target: body.target, step: body.step });
    return { ranked: result.ranked, unpriced: result.unpriced, best: result.best, spread: result.spread, median: result.median, targetMet: result.targetMet };
  },
  'POST /api/target': (body) => dn8.targetPrice(body),
  'POST /api/payment-check': (body) => dn8.checkPayment(body),
  'POST /api/finance': (body) => dn8.loan(body),
  'POST /api/vin': (body) => dn8.checkVin(body.vin),
  'POST /api/tactics': (body) => ({ tactics: dn8.detectTactics(body.text) }),
  'POST /api/parse': (body) => {
    const parsed = dn8.parseQuoteText(body.text);
    if (body.dealer) parsed.dealer = body.dealer;
    return { parsed, analysis: dn8.analyseQuote(parsed) };
  },
  'POST /api/email': (body) => dn8.emailDraft(body.kind, body),
  'POST /api/verify': (body) => dn8.verifyFinal(body.agreed || {}, body.final || {}),
  'GET /api/example': () => JSON.parse(fs.readFileSync(path.join(EXAMPLES_DIR, 'campaign.json'), 'utf8')),
};

function startServer(port = 4188) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const routeKey = `${req.method} ${url.pathname}`;
    try {
      if (ROUTES[routeKey]) {
        const body = req.method === 'POST' ? await readBody(req) : {};
        sendJson(res, 200, ROUTES[routeKey](body));
        return;
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length });
        res.end(html);
        return;
      }
      sendJson(res, 404, { error: 'Not found.' });
    } catch (error) {
      sendJson(res, 400, { error: error.message });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { startServer };
