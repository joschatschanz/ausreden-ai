#!/usr/bin/env node
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = 3131;
const API_KEY = process.env.ANTHROPIC_API_KEY;

if (!API_KEY) {
  console.error('❌  Kein ANTHROPIC_API_KEY gefunden. Bitte setzen:');
  console.error('   export ANTHROPIC_API_KEY=sk-ant-...');
  process.exit(1);
}

// Simple rate limiter: max 30 req/hour global
const LIMIT = 30;
const WINDOW_MS = 60 * 60 * 1000;
let requestCount = 0;
let windowStart = Date.now();

function checkRateLimit() {
  const now = Date.now();
  if (now - windowStart > WINDOW_MS) {
    requestCount = 0;
    windowStart = now;
  }
  if (requestCount >= LIMIT) return false;
  requestCount++;
  return true;
}

function claudeExcuse(problem) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 150,
      messages: [{
        role: 'user',
        content: `Erfinde eine witzige, absurde Ausrede auf Deutsch für: "${problem}". Nur die Ausrede, kein Intro.`
      }]
    });

    const req = https.request({
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Length': Buffer.byteLength(body),
      }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.error) return reject(new Error(json.error.message));
          resolve(json.content?.[0]?.text?.trim() || '');
        } catch (e) { reject(e); }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  // Serve HTML
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }

  // API endpoint
  if (req.method === 'POST' && req.url === '/api/excuse') {
    if (!checkRateLimit()) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Rate limit erreicht (30/Stunde). Kurz warten!' }));
    }

    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const { problem } = JSON.parse(body);
        if (!problem?.trim()) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Kein Problem angegeben.' }));
        }
        const excuse = await claudeExcuse(problem.slice(0, 300)); // max 300 chars input
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ excuse }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`✅  Ausreden-Server läuft auf http://localhost:${PORT}`);
  console.log(`📊  Rate-Limit: ${LIMIT} Anfragen / Stunde`);
  console.log(`💰  ~$${(LIMIT * 0.0001).toFixed(4)} max. Kosten pro Stunde\n`);
});
