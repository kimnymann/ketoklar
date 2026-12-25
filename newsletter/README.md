# KetoKlar Newsletter — MVP (review draft)

This directory is intentionally isolated. No production bindings, DNS, routes, cron jobs, API keys, real recipients or deployment workflow are added.

## Architecture
- Astro website: public signup and preference UI; server-side proxy or service binding to a dedicated newsletter Worker. Validate same-origin requests, rate limits and Turnstile.
- Dedicated Worker and separate D1 database for subscribers, consent and deliveries. Read published content from the existing content database via an explicitly reviewed read-only boundary (publisher API preferred, no writes to the content DB).
- One canonical subscriber per normalized email; one weekly digest of selected categories. Daily/monthly can follow if desired.
- Current site source (src/pages/index.astro) uses recipes and articles; approved content has status='godkendt' and published_at <= datetime('now'). Anekdote is articles.category='anekdote'; articles are 'videnskab' and 'livsstil'. Verify canonical URL paths and content schema before integration.
- Delivery adapter must permit marketing/newsletter mail and support domain authentication, bounce/complaint webhooks, provider suppressions, unsubscribe headers and idempotent delivery/reconciliation. Start with a mock adapter. Amazon SES is the approved design choice (see decision below). Do not activate live sending until pricing, terms, DPA and transfer safeguards have been verified and operational approval obtained.
- Cron and queue are disabled until staging tests and explicit approval. Generate immutable issue snapshots, manual approval initially, deterministic per-recipient delivery records. Recheck subscription/consent immediately before dispatch. Never blindly retry an ambiguous provider acceptance.
- No tracking pixels, individual click profiling, or third-party ad calls in MVP. Future commercial opt-in is a separate, versioned consent, not inferred from category preference. No ads or offers in MVP.

## Subscriber flows
1. Signup with email and at least one explicitly selected category; newsletter consent text is versioned and separately recorded. Respond generically regardless of existing address.
2. Confirmation link uses expiring random token stored as a hash; GET shows confirmation page; POST performs change atomically. An existing active account must not have its preferences overwritten by an unverified signup.
3. Preference management uses a short-lived scoped link sent to the mailbox; avoid tokens in analytics, referrers and logs. Apply explicit consent changes with audit events.
4. Unsubscribe: signed/scoped link, no login required; support RFC 8058 one-click POST and a human-readable page. Suppression effective immediately, even for queued deliveries. Keep minimal suppression data only for an approved retention period.
5. Handle hard bounces and complaints via authenticated, replay-safe webhook processing. Do not automatically reactivate suppressed addresses.

## Acceptance criteria
- No unconfirmed, unsubscribed, bounced or complained address receives a digest.
- No duplicate mails on queue redelivery; provider timeout reconciled before retry.
- Only matching approved published content; no duplicate issue for same recipient.
- Consent version and evidence preserved; no prechecked choices; accessible Danish mobile signup.
- Test confirmation expiry/reuse, duplicate signup, unsubscribe during dispatch, concurrent requests, bad webhook signatures and database errors.
- Test mock distribution with synthetic addresses; no production emails, migration or deployment.
- SPF/DKIM/DMARC and List-Unsubscribe headers verified on staging after provider approval.

## Review decisions
- Weekly digest as default; exact weekday/time and initial signup placement to approve.
- Data controller identity and privacy policy, final Danish consent copy and retention schedule to approve.
- Sender display name/address, reply-to mailbox, sending subdomain and budget to approve.
- Provider design choice: Amazon SES à la carte; remaining approvals include actual account terms, transfer safeguards and a variable spending ceiling.
- Confirm repository/production configuration, Cloudflare account and test environment before binding any resources.
- Proposed schema in schema.draft.sql is deliberately not a production migration. Need review, implementation, tests and a retention/deletion policy before deployment.

## Local reference prototype (18 December 2026)
The review branch now contains an isolated in-memory model, an offline design preview and a revised schema. Run `node --test newsletter/core.test.mjs`, `python newsletter/schema.test.py -v` and optionally `python newsletter/preview.test.py` from the repository root. See [REVIEW-DA.md](./REVIEW-DA.md) for verified test results, provider research and outstanding approval/production blockers. No runtime routes or deployment configuration are included. The mock is not a production-ready Worker or a D1 persistence layer.

## Approved provider design — 19 December 2026
- Amazon SES à la carte, with Frankfurt (eu-central-1) preferred if no extra cost; no fixed monthly newsletter subscription or paid add-ons. Keep the delivery adapter replaceable.
- Keep the subscriber register, consent evidence and preferences in KetoKlar D1; send SES only the recipient address and data necessary to deliver the composed message. No individual reader profiling or advertising at MVP launch.
- Verify AWS DPA, relevant transfer mechanism and actual account terms before processing subscriber data. EU hosting is preferred, not a blanket legal requirement. Update the privacy notice and finalize consent/retention policies before launch.
- Use mock delivery until staging, production access, domain authentication, bounce/complaint processing, unsubscribe, and sending limits are tested. Implement application-side send limits and budget alerts; alerts alone are not a hard spending cap.
- Approval is for the proposed design and preparation, not account creation, purchasing, billing changes, DNS, production deployment, or live mail. A concrete variable spending ceiling and remaining launch decisions are still to be approved.
