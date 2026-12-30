# MeetMyCruise

Public-facing cruise companion web app: find travel buddies, cabin-share matches, groups, and dinner companions before you sail.

Static site (HTML/CSS/JS), deployed on Vercel at meetmycruise.com. One example profile and one example sailing are clearly labeled; no real member data yet. Free vs Premium pricing and the Premium Cruise Scrapbook are presented; Premium checkout activates with member accounts (no payments taken yet). Photos from Unsplash, saved in `assets/img/`; logo in `assets/logo.svg`.

## Pages
- `index.html` — landing page, hero photo/logo, how matching works
- `browse.html` — browse/filter cruiser profiles (one example)
- `cruises.html` — sailings (one example)
- `pricing.html` — Free ($0) vs Premium ($6.99/mo or $49/yr)
- `scrapbook.html` — Premium Cruise Scrapbook preview
- `signup.html` — sign-up/profile flow UI
- `privacy.html`, `terms.html`, `guidelines.html`, `contact.html`

## Next phase
Real accounts, profiles, messaging, and scrapbook uploads need a backend (auth + database + photo storage), e.g. Supabase, plus Stripe for Premium billing.
