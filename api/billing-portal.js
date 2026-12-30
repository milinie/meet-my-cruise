import { HttpError, json, handler, stripeMode, siteUrl, stripe, requireMember, subscriptionRow } from '../lib/billing.js';

export const POST = handler(async request => {
  const { live } = stripeMode();
  const user = await requireMember(request);
  const row = await subscriptionRow(user.id);
  if (!row?.stripe_customer_id || row.livemode !== live) throw new HttpError(404, 'We could not find a subscription for your account.');
  const session = await stripe('POST', 'billing_portal/sessions', { customer: row.stripe_customer_id, return_url: `${siteUrl()}/pricing.html` });
  return json({ url: session.url });
});
