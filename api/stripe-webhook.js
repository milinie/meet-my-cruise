import { json, stripeMode, verifySignature, syncCustomer } from '../lib/billing.js';

const EVENTS = new Set(['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed', 'invoice.paid', 'invoice.payment_failed']);

export async function POST(request) {
  const payload = await request.text();
  if (!verifySignature(payload, request.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)) return json({ error: 'Invalid signature' }, 400);
  try {
    const event = JSON.parse(payload);
    if (event.livemode !== stripeMode().live) return json({ received: true, ignored: 'mode' });
    const customer = event.data?.object?.customer;
    if (EVENTS.has(event.type) && typeof customer === 'string') await syncCustomer(customer);
    return json({ received: true });
  } catch (e) {
    console.error('Webhook failed:', e.message);
    return json({ error: 'Temporary problem' }, 500); // Stripe will retry
  }
}
