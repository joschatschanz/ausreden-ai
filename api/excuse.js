const https = require('https');

const LIMIT = 30;
const WINDOW_MS = 60 * 60 * 1000;
let requestCount = 0;
let windowStart = Date.now();

function checkRateLimit() {
  const now = Date.now();
  if (now - windowStart > WINDOW_MS) { requestCount = 0; windowStart = now; }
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
        'x-api-key': process.env.ANTHROPIC_API_KEY,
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

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!checkRateLimit()) {
    return res.status(429).json({ error: 'Rate limit erreicht (30/Stunde). Kurz warten!' });
  }

  const { problem } = req.body || {};
  if (!problem?.trim()) return res.status(400).json({ error: 'Kein Problem angegeben.' });

  try {
    const excuse = await claudeExcuse(problem.slice(0, 300));
    res.status(200).json({ excuse });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
