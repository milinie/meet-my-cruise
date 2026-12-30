import crypto from 'node:crypto';
import { PLANS, PREMIUM_STATUSES, HttpError, json, handler, stripeMode, siteUrl, stripe, db, requireMember, subscriptionRow, syncCustomer } from '../lib/billing.js';

export const POST = handler(async request => {
  const { live } = stripeMode();
  const user = await requireMember(request);
  const body = await request.json().catch(() => ({}));
  const plan = Object.hasOwn(PLANS, body?.plan ?? '') ? PLANS[body.plan] : null;
  if (!plan) throw new HttpError(400, 'Please choose the monthly or yearly plan.');

  // Prices live in Stripe. Refuse to charge anything other than what the page shows.
  const price = (await stripe('GET', 'prices', { lookup_keys: [plan.lookupKey], active: true, limit: 1 })).data[0];
  if (!price || price.unit_amount !== plan.amount || price.currency !== 'usd' || price.recurring?.interval !== body.plan || price.recurring.interval_count !== 1) {
    console.error(`Price ${plan.lookupKey} is missing or does not match the site.`);
    throw new HttpError(503, 'That plan is not available right now. You have not been charged.');
  }

  let row = await subscriptionRow(user.id);
  if (row?.livemode !== live) row = null; // test customers do not exist in live mode
  let customer = row?.stripe_customer_id;
  if (customer) {
    // Ask Stripe, in case an update has not reached us yet.
    await syncCustomer(customer);
    row = await subscriptionRow(user.id);
    if (PREMIUM_STATUSES.includes(row.status)) throw new HttpError(409, 'You already have Premium. Use “Manage subscription” to make changes.');
    // Close any unfinished checkout so nobody can pay twice from two tabs.
    const open = await stripe('GET', 'checkout/sessions', { customer, status: 'open', limit: 20 });
    for (const s of open.data) await stripe('POST', `checkout/sessions/${s.id}/expire`);
  } else {
    const tag = crypto.createHash('sha256').update(user.email).digest('hex').slice(0, 16);
    customer = (await stripe('POST', 'customers', { email: user.email, metadata: { user_id: user.id, app: 'meetmycruise' } }, `mmc-customer-${user.id}-${tag}`)).id;
    await db('subscriptions?on_conflict=user_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { user_id: user.id, stripe_customer_id: customer, stripe_subscription_id: null, status: 'incomplete', plan: null, current_period_end: null, cancel_at: null, livemode: live, updated_at: new Date().toISOString() } });
  }

  const session = await stripe('POST', 'checkout/sessions', {
    mode: 'subscription', customer, client_reference_id: user.id,
    line_items: [{ price: price.id, quantity: 1 }],
    subscription_data: { metadata: { user_id: user.id, app: 'meetmycruise' } },
    success_url: `${siteUrl()}/pricing.html?checkout=success`,
    cancel_url: `${siteUrl()}/pricing.html?checkout=cancelled`
  });
  return json({ url: session.url });
});
