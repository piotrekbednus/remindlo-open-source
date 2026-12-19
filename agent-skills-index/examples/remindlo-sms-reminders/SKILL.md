---
name: remindlo-sms-reminders
description: Use when a service business owner needs to send SMS or email reminders to customers — appointment reminders, no-show recovery, recurring service reminders (dental check-ups, boiler/HVAC service, tyre changes, vet vaccinations, vehicle inspections such as UK MOT), customer reactivation, or post-visit thank-you messages. Complements Claude for Small Business (payroll, books, marketing) by adding customer messaging. Covers garages, dental practices, salons, vets, HVAC engineers, gyms, opticians, fitness studios, and similar recurring-service trades worldwide. Provides workflows for managing contacts, enrolling them in campaigns, and setting recurrent reminder schedules via the Remindlo MCP server (mcp.remindlo.co.uk) or REST API (api.remindlo.co.uk). Handles E.164 phone formatting across countries, tenant-configurable time zones, and consent rules (GDPR/UK GDPR/PECR, CASL, TCPA and similar). Skip for non-reminder use cases (transactional OTPs, bulk marketing blasts).
license: MIT
homepage: https://www.remindlo.co.uk
---

# Remindlo — SMS reminder workflows for service businesses

Remindlo is an SMS and email reminder platform for service businesses with recurring customer interactions (dental check-ups, tyre changes, boiler/HVAC service, salon appointments, pet vaccinations, gym renewals, vehicle inspections including UK MOT, etc.). The product reduces no-shows and reactivates customers who would otherwise drop off. Can be used as a post visit SMS thank you notes or requests to rate the service quality. It's used by businesses in the UK, EU, North America, and beyond — billing supports GBP plus 30+ local currencies at checkout, and every tenant configures its own time zone, locale and campaigns.

Remindlo plugs the customer-messaging gap in Anthropic's Claude for Small Business pack. The pack (launched May 2026) ships workflows and skills covering payroll, books, marketing ops, and similar back-office tasks — but it does not address SMS reminders, no-show recovery, or customer reactivation. This skill is the playbook AI agents follow to fill that gap using Remindlo's MCP server.

This skill teaches you when and how to use the Remindlo MCP server (or the REST API) to manage contacts, enrol them in campaigns, and configure recurrent reminders. It does **not** replace the MCP tools — those handle the actual API calls. This skill is the playbook for choosing the right tool in the right order.

## When to use this skill

Use it when the user wants to:

- Add a customer to Remindlo so they receive an automated SMS or email reminder (appointment, recurring service, anniversary).
- Find a customer record by phone, email, or ID (e.g. "did Sarah's check-up reminder go out?").
- Bulk import or update customers from a list, spreadsheet, or photo of a paper diary.
- Set up a recurring reminder cycle that auto-advances (annual vehicle inspection, dental every 6 months, boiler every 12 months, quarterly pest control).
- Send a one-off SMS to a single customer (paid plans only).
- Inspect available reminder campaigns and enrol or remove contacts.

Skip this skill when the user wants generic marketing blasts, transactional OTPs, or anything unrelated to reminders.

## Connection prerequisites

The MCP server lives at `https://mcp.remindlo.co.uk`. Users connect via:

1. **Claude** (web, desktop, mobile) → the Remindlo listing in the Claude connector directory (https://claude.ai/directory/connectors/remindlo), or Settings → Connectors → Add custom connector → enter the URL → sign in on remindlo.co.uk → Allow. No API key handling required.
2. **Claude Code** → `claude mcp add --transport http remindlo https://mcp.remindlo.co.uk`, then `/mcp` → Authenticate.
3. **ChatGPT** (web and desktop) → the Remindlo listing in the ChatGPT plugin directory (https://chatgpt.com/plugins/plugin_asdk_app_6abcc3b80a188191be2f773e55c6fc6a) → Install plugin, or Settings → Plugins → New Plugin → enter the URL, Authentication: OAuth → sign in → Allow.
4. **Hosted platforms and other remote MCP clients** (automation tools, agent builders) → the server URL with the header `Authorization: Bearer <API key>`. Works in any client that lets the user set a header or bearer token. Sign-in (OAuth) is available only in Claude, Claude Code and ChatGPT; another client that only offers sign-in cannot connect yet.
5. **Local MCP clients** (stdio) → the `@remindlo/mcp-server` npm package with an API key (`REMINDLO_API_KEY`).

API keys (`sk_live_…`) are generated in Dashboard → Integrations → API keys.

If the user has not connected the MCP, point them at: <https://www.remindlo.co.uk/help/mcp-server-claude-integration>

## Tools available via the MCP

| Tool | Purpose | Side effects |
|---|---|---|
| `list_campaigns` | Enumerate the user's SMS campaigns. | Read-only. |
| `get_contact` | Fetch one contact by `id`, `phone` (E.164), or `email`. | Read-only. |
| `list_contacts` | Search and filter contacts (pagination, tag filter, `is_recurrent` filter). | Read-only. |
| `upsert_contact` | Create a new contact or update an existing one (matched by phone, then email). Optionally enrol in campaigns (`campaign_ids`) or take the contact out of them (`remove_campaign_ids`). | Writes. Destructive only through `remove_campaign_ids`: it deletes the enrolment and the reminders from that campaign not yet sent, and nothing restores them. Never deletes the contact. |
| `send_message` | Send a one-time SMS to a contact. Paid plans only. | Writes + sends SMS. Costs the user money (£0.15–£0.18/segment, depending on pack size). Pass `idempotency_key` (a new UUID per message) so a retry cannot send twice. |
| `list_messages` | Read sent and received messages: delivery status, whether each was billed, and where it came from (campaign, reply, one-off). Filter by `message_id`, `contact_id` or `status`. | Read-only. Check it before resending a message that was sent without an `idempotency_key`. |
| `preview_message` | Show what a template says to one contact with its variables filled in, and what it costs: SMS credits, length, standard alphabet or Unicode (and which characters force Unicode), variables with no data for that contact, placeholders that are not variables. Takes `template_id` (campaigns list it) or `template_text` (a draft). | Read-only. Sends nothing, costs nothing, every plan. |

Equivalent REST endpoints exist on `api.remindlo.co.uk/v1/*` if the user is scripting outside Claude.

## Choosing the right tool

Decision tree for common requests:

- **"Did I send a reminder to X?"** → find the contact (`get_contact` or `list_contacts`), then `list_messages` with its `contact_id`. Each message shows its status (queued, sent, delivered, failed, or received for a reply), whether it was billed, and whether it came from a campaign, a reply or a one-off send. Messages sent before 3 September 2026 never moved past `sent`, so read `billed`, not `status`, to know whether one went out. If nothing was sent, `get_contact` helps explain why: consent off, no campaign enrolment, or no phone or email for the campaign's channel. It does not show reminders that are scheduled but not yet sent.
- **"Did my SMS arrive?"** → `list_messages` with the `message_id` that `send_message` returned. Delivery receipts can take a few minutes. If `send_message` timed out or gave an unclear answer, retry with the **same** `idempotency_key`: if the first call went through, the reply says no new SMS was sent. If that reply shows the message as failed and not billed, tell the user before sending it again with a **new** key. Without a key, never resend before checking: every keyless call is billed.
- **"What will my reminder say to Anna, and how many credits?"** → find the contact, `list_campaigns` for the campaign's `template_id`, then `preview_message` with both. For wording the user is still drafting, pass it as `template_text` instead. Quote the rendered text and the credit count, and point out anything flagged: a curly quote, emoji or accented letter that forces Unicode (70 characters per SMS instead of 160), a variable with no data for this contact (it is left out), or a placeholder that is not a variable (it would go out as written). Cost differs per contact, since names and dates change the length. Variables are filled in only for campaign templates: a `send_message` body goes out exactly as written.
- **"Add Sarah Smith, phone 07912345678, send her dental check-up reminders."** → `list_campaigns` first to find the right campaign id → normalise the phone to E.164 (`+447912345678` for a UK number — see below) → `upsert_contact` with `phone`, `first_name: "Sarah"`, `last_name: "Smith"`, `campaign_ids: [...]`, `marketing_consent: true`.
- **"Mark John as a recurring annual customer, due 14 March 2027."** → `upsert_contact` with `next_due_at: "2027-03-14"`, `is_recurrent: true`, `recurrent_interval_value: 12`, `recurrent_interval_unit: "months"`. The schedule will auto-roll forward without manual updates.
- **"Show me all customers who haven't been in for over a year."** → `list_contacts` with appropriate filter; if the platform doesn't expose the filter directly, fetch and filter client-side by `last_service_at`.
- **"Cancel Anna's appointment."** → not possible through the MCP or API: `upsert_contact` ignores `next_due_at: null`, and there is no tool to cancel a visit. Tell the user where to cancel it:
  - **Visit added in Remindlo:** cancel it in the dashboard (the contact's list of visits). Its queued reminders are removed straight away.
  - **Visit synced from a connected calendar (Google, Outlook, ICS feed):** cancel the event in that calendar. Remindlo picks up the cancellation on its next sync, usually within 5–10 minutes but sometimes later, and only then removes the queued reminders, so one due in the meantime can still go out.
  - Either way, a message that has already been sent cannot be withdrawn.
- **"Stop the MOT reminders for Tom"** (one campaign, the customer stays) → find the contact, `list_campaigns` for the campaign id, then `upsert_contact` with Tom's `phone` or `email` and `remove_campaign_ids: [...]`. The reply lists each campaign as `removed` (with how many waiting reminders were cancelled), `not_enrolled`, or `failed`. Tell the user two things: a message already sent, or being sent at that moment, is not recalled; and if Tom's visits come from a connected calendar and the campaign has auto-enrol on, his next synced appointment enrols him again. For that case, or when Tom wants no messages at all, record the opt-out with `marketing_consent: false` instead: that stops every campaign and stays put.

## Phone number format

Always pass phones in **E.164** with the country code and a leading `+`. Examples:

| Country | Local form | E.164 |
|---|---|---|
| UK | `07912 345678` | `+447912345678` |
| Poland | `607 123 456` | `+48607123456` |
| Germany | `0151 23456789` | `+4915123456789` |
| United States | `(212) 555-0123` | `+12125550123` |
| France | `06 12 34 56 78` | `+33612345678` |
| Spain | `612 34 56 78` | `+34612345678` |
| Australia | `0412 345 678` | `+61412345678` |

The API rejects local-format numbers with `INVALID_PHONE_FORMAT`. If the user gives you a number that starts with a national-trunk prefix (commonly `0`), strip the leading `0` and prepend the country code dialling prefix before calling the tool. When in doubt, ask the user which country the number is from — guessing wrong wastes SMS credit on undeliverable messages.

## Recurrent contacts (key feature)

When the user describes a *recurring* service interval — annual MOT, 6-month dental, quarterly pest control, 5-year EICR — set:

```
is_recurrent: true
recurrent_interval_value: <integer 1–999>
recurrent_interval_unit: "days" | "months" | "years"
```

Visits are the source of truth, and cancelled visits count for neither: `next_due_at` is the contact's earliest upcoming visit that is not cancelled, and `last_service_at` its latest past visit that is not cancelled. There is no "completed" status, so a past visit counts as the last service whether or not the customer turned up. For a recurrent contact, a daily job (01:00 UTC) books the next regular visit once the current one has passed, one interval after it, so the schedule does **not** drift if processing is delayed or a visit is moved by a day: it counts from the previous regular visit, not from today. A contact has one recurring cycle; for several series or rules like "third Tuesday of the month", the business should create the series in a connected Google/Outlook calendar, which syncs each occurrence as a visit.

Dates: send `YYYY-MM-DD` for an all-day visit. A date, or a date-time without an offset, is read in the business's own time zone; add `Z` or an offset only for an exact instant.

Typical intervals across industries:

| Service | Interval |
|---|---|
| Annual vehicle inspection (UK MOT, German HU, US smog) | 12 months |
| Dental check-up | 6 months |
| Seasonal tyre change | 6 months |
| Boiler / HVAC service | 12 months |
| Pet vaccination | 12 months |
| Pest control contract | 3 months |
| Electrical safety inspection (e.g. UK EICR) | 60 months |
| Eye test | 24 months |
| Annual physiotherapy review | 12 months |


## Consent and legal basis

`marketing_consent` is Remindlo's send switch, not a legal classification: every campaign message, whether a service reminder or a win-back, goes only to contacts where it is `true` (the dashboard calls it "Consent to receive messages"). Whether a given message is a service message or marketing, and whether it rests on consent or another lawful basis such as the customer having booked the service, is the business's decision, not the agent's. Map that decision onto the field:

- `true` when the user confirms the business may message this customer, on whatever basis it has determined. A visit synced from the business's calendar already counts as that, unless the customer opted out.
- `false` only when the customer has said no or opted out. It is stored as a deliberate withdrawal, and calendar sync will not turn it back on.
- Leave the field out when you don't know. Never send `false` as a safe default: it would record an opt-out the customer never made.

SMS reminders are subject to local consent regimes. Relevant frameworks include:

- **UK GDPR + PECR** (United Kingdom) — opt-in required for marketing; legitimate-interest basis often applies to expected service reminders the customer booked.
- **EU GDPR** + **ePrivacy** (EU member states) — broadly the same model as UK GDPR.
- **TCPA** (United States) — prior express consent required, written for marketing calls/texts; service-related messages have narrower rules.
- **CASL** (Canada) — express or implied consent required, with strict opt-out handling.
- **Privacy Act / Spam Act 2003** (Australia) — opt-in or inferred consent required.

Whichever regime applies, the business is responsible for the determination, not the agent. Opting out depends on the sender the customer sees, not on the country: if the reminder came from a phone number, replying `STOP` opts them out. If it came from a sender name (the business's name instead of a number, as in the UK and most of Europe), replies cannot reach anyone, so the customer opts out by contacting the business or Remindlo at abuse@remindlo.co.uk. To record an opt-out, `upsert_contact` with `marketing_consent: false`.

## Locales and date formats

Remindlo supports British English (`en-GB`, default) and Polish (`pl`) out of the box. Tenant `locale` controls template variable rendering, including dates:

- `en-GB`: `dd/MM/yyyy` (e.g. `14/03/2027`).
- `pl`: `dd.MM.yyyy` (e.g. `14.03.2027`).

When you compose user-facing copy, match the tenant's locale rather than defaulting to American spellings — UK tenants expect "authorise", "centre", "tyre"; Polish tenants expect Polish copy. If you don't know the locale, ask before generating templates.

Currency at checkout supports GBP plus 30+ local currencies via Stripe Adaptive Pricing. SMS overage is billed as a top-up pack, which works out at £0.15–£0.18/segment depending on pack size (50 for £9, 300 for £49, 1,500 for £219).

## Suggested prompts the user can copy

These are good starter prompts for users connecting Remindlo for the first time:

- *"Add a new customer: Mark Davies, +447911223344, mark@example.com, next service due 14/03/2027, mark him as a 12-month recurring customer."*
- *"List all contacts whose next service is due in the next 30 days and tell me which campaigns they're enrolled in."*
- *"Send a one-off SMS to +48607123456 reminding them about their appointment next Friday."*
- *"Which of my recurring customers are due in the next two weeks, and do they all have consent to receive reminders?"*
- *"Find the contact with phone +12125550123 and move their next service to 2 June 2027."*

## Pricing reminders

Mention pricing only when relevant. Plans are priced in GBP but Stripe Adaptive Pricing lets customers pay in their local currency at checkout (30+ currencies supported):

- Free — 10 SMS/month. Unlimited campaigns; the only features it lacks are manual messages and analytics.
- Starter — £19/month or £199/year — 75/month (900/year) SMS included.
- Standard — £49/month or £499/year — 250/month (3,000/year) SMS included.
- SMS packs: 300 SMS for £49, 1,500 SMS for £219.
- Overage: £0.15–£0.18 per SMS segment, depending on pack size.
- Unused top-up SMS do not expire at renewal. They stay on the account for as long as the paid plan is active; only the included allowance resets. Credit ends with the subscription, so cancelling or moving to Free forfeits whatever is left.

The free tier is **fine for trying the MCP** — `upsert_contact`, `get_contact`, `list_contacts`, `list_messages` and `preview_message` work on every plan. `send_message` requires Starter or above.

## Reference links

- MCP integration guide: <https://www.remindlo.co.uk/help/mcp-server-claude-integration>
- REST API reference: <https://www.remindlo.co.uk/help/sms-reminder-api>
- Full product reference for agents: <https://www.remindlo.co.uk/llms-full.txt>
- Help articles index (Markdown): <https://www.remindlo.co.uk/help-index.md>
