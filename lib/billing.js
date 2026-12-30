// Shared by the billing functions. Lives outside /api so it is not a public route.
import crypto from 'node:crypto';

const SUPABASE_URL = 'https://ebucafafwpoluocpfnze.supabase.co';
const API_VERSION = '2025-06-30.basil';
export const PLANS = {
  month: { lookupKey: 'mmc_premium_monthly', amount: 699 },
  year: { lookupKey: 'mmc_premium_yearly', amount: 4900 }
};
// past_due keeps Premium while Stripe retries the card.
export const PREMIUM_STATUSES = ['active', 'trialing', 'past_due'];

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

// The live site only runs with live keys, and previews only with test keys.
export function stripeMode() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  const live = /^(sk|rk)_live_/.test(key), test = /^(sk|rk)_test_/.test(key);
  if ((!live && !test) || !process.env.SUPABASE_SECRET_KEY) throw new HttpError(503, 'Premium is not open yet. Please check back soon.');
  if (live !== (process.env.VERCEL_ENV === 'production')) {
    console.error('Stripe key mode does not match this environment.');
    throw new HttpError(503, 'Premium is not open yet. Please check back soon.');
  }
  return { key, live };
}
export const siteUrl = () => process.env.VERCEL_ENV === 'production'
  ? 'https://meetmycruise.com'
  : `https://${process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL}`;

function encode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') encode(v, name, out); else out.append(name, String(v));
  }
  return out;
}
export async function stripe(method, path, params = {}, idempotencyKey) {
  const { key } = stripeMode();
  const body = encode(params);
  const post = method === 'POST';
  const headers = { Authorization: `Bearer ${key}`, 'Stripe-Version': API_VERSION };
  if (post) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; headers['Idempotency-Key'] = idempotencyKey || crypto.randomUUID(); }
  const url = `https://api.stripe.com/v1/${path}${!post && body.size ? `?${body}` : ''}`;
  for (let attempt = 0; ; attempt++) {
    let res;
    try { res = await fetch(url, { method, headers, body: post ? body : undefined, signal: AbortSignal.timeout(10000) }); }
    catch (e) { if (attempt < 2) { await wait(attempt); continue; } throw e; }
    if ((res.status === 429 || res.status >= 500) && attempt < 2) { await wait(attempt); continue; }
    const data = await res.json();
    if (!res.ok) throw new Error(`Stripe ${method} ${path.split('/')[0]} failed: ${res.status} ${data.error?.code || data.error?.type} ${res.headers.get('request-id') || ''}`);
    return data;
  }
}
const wait = n => new Promise(r => setTimeout(r, 300 * 2 ** n));

export async function db(path, { method = 'GET', body, prefer } = {}) {
  const key = process.env.SUPABASE_SECRET_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // older service_role keys
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Database ${method} ${path.split('?')[0]} failed: ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
// Who is asking comes from their verified sign-in, never from the request body.
export async function requireMember(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) throw new HttpError(401, 'Please sign in first.');
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
  if (res.status >= 500) throw new Error(`Sign-in check failed: ${res.status}`);
  if (!res.ok) throw new HttpError(401, 'Your sign-in has expired. Please sign in again.');
  const user = await res.json();
  if (!user.email || !user.email_confirmed_at) throw new HttpError(403, 'Please verify your email first.');
  return user;
}
export const subscriptionRow = async userId => (await db(`subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=*`))[0] || null;

export function handler(fn) {
  return async request => {
    try { return await fn(request); }
    catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e.message);
      return json({ error: 'Something went wrong. You have not been charged. Please try again.' }, 500);
    }
  };
}

export function verifySignature(payload, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  let t = ''; const signatures = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('='), k = part.slice(0, i).trim(), v = part.slice(i + 1);
    if (k === 't') t = v; else if (k === 'v1') signatures.push(v);
  }
  if (!/^\d+$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest();
  return signatures.some(s => { const b = Buffer.from(s, 'hex'); return b.length === expected.length && crypto.timingSafeEqual(b, expected); });
}

// Copies the customer's current state from Stripe, so repeated or out-of-order events are harmless.
export async function syncCustomer(customerId) {
  const { live } = stripeMode();
  const row = (await db(`subscriptions?stripe_customer_id=eq.${encodeURIComponent(customerId)}&select=user_id`))[0];
  if (!row) return false;
  const { data } = await stripe('GET', 'subscriptions', { customer: customerId, status: 'all', limit: 100 });
  const ours = data.filter(s => s.items.data.some(i => Object.values(PLANS).some(p => p.lookupKey === i.price.lookup_key) || s.metadata?.app === 'meetmycruise'));
  const sub = ours.find(s => PREMIUM_STATUSES.includes(s.status)) || ours[0];
  if (!sub) return false;
  const item = sub.items.data[0];
  const iso = s => s ? new Date(s * 1000).toISOString() : null;
  await db(`subscriptions?user_id=eq.${row.user_id}&stripe_customer_id=eq.${encodeURIComponent(customerId)}`, { method: 'PATCH', body: {
    stripe_subscription_id: sub.id, status: sub.status, plan: item.price.recurring?.interval || null,
    current_period_end: iso(item.current_period_end), cancel_at: iso(sub.cancel_at) || (sub.cancel_at_period_end ? iso(item.current_period_end) : null),
    livemode: live, updated_at: new Date().toISOString() } });
  return true;
}
