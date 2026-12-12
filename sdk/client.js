// Backline JS client — zero dependencies, Node >= 18 (global fetch) or browser.
// Usage:
//   const { Backline } = require('./sdk/client');
//   const bl = new Backline({ apiKey: process.env.BACKLINE_API_KEY });
//   const charge = await bl.charges.create({ amount: 4900, currency: 'usd', customer: 'cus_ada' }, { idempotencyKey: 'order-123' });

class BacklineError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

class Backline {
  constructor({ apiKey, baseUrl = 'http://localhost:4000' } = {}) {
    if (!apiKey) throw new Error('Backline: apiKey is required');
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.charges = {
      create: (body, opts = {}) => this._post('/v1/charges', body, opts.idempotencyKey),
    };
    this.jobs = {
      enqueue: (queue, type, payload) => this._post('/v1/jobs', { queue, type, payload }),
    };
    this.events = {
      publish: (type, payload) => this._post('/v1/events', { type, payload }),
    };
  }

  async _post(path, body, idempotencyKey) {
    const headers = { 'content-type': 'application/json', 'x-api-key': this.apiKey };
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
    const res = await fetch(this.baseUrl + path, {
      method: 'POST', headers, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = data.error || {};
      throw new BacklineError(res.status, err.code || 'error', err.message || res.statusText);
    }
    return data;
  }

  // Verify an incoming webhook signature header: "t=<unix>,v1=<hmac-hex>"
  static verifyWebhook(secret, rawBody, signatureHeader, toleranceSec = 300) {
    const crypto = require('crypto');
    const parts = Object.fromEntries(
      String(signatureHeader || '').split(',').map((p) => p.split('=').map((s) => s.trim())));
    if (!parts.t || !parts.v1) return false;
    if (Math.abs(Date.now() / 1000 - Number(parts.t)) > toleranceSec) return false;
    const expected = crypto.createHmac('sha256', secret)
      .update(`${parts.t}.${rawBody}`).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(parts.v1);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

module.exports = { Backline, BacklineError };
