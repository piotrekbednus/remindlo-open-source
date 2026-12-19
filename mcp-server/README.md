# Remindlo MCP Server

MCP (Model Context Protocol) server for [Remindlo](https://www.remindlo.co.uk) SMS Reminder API.
Enables Claude Desktop and other AI assistants to manage contacts and SMS campaigns directly.

## Do you need this package?

This package runs the server on your computer (stdio). Remindlo also hosts the
same tools at `https://mcp.remindlo.co.uk`, which needs no install:

| Where you use it | How to connect |
|---|---|
| Claude, Claude Code, ChatGPT | Add `https://mcp.remindlo.co.uk` and sign in with your Remindlo account. No API key. |
| Hosted platforms (automation tools, agent builders) that let you set a header | Add `https://mcp.remindlo.co.uk` with the header `Authorization: Bearer <API key>`. |
| Other MCP clients that run servers locally | Use this package, as below. |

Sign-in works only in Claude, Claude Code and ChatGPT. Any other client needs an
API key, either in a header or with this package. Setup guide:
https://www.remindlo.co.uk/help/mcp-server-claude-integration

## Installation

### Claude Desktop

Add to your `claude_desktop_config.json`:

**macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "remindlo": {
      "command": "npx",
      "args": ["@remindlo/mcp-server"],
      "env": {
        "REMINDLO_API_KEY": "sk_live_your_key_here"
      }
    }
  }
}
```

Get your API key from [Remindlo Dashboard → Integrations](https://remindlo.co.uk/dashboard/integrations).

### Manual Installation

```bash
npm install -g @remindlo/mcp-server
```

Then configure Claude Desktop to use the global install:

```json
{
  "mcpServers": {
    "remindlo": {
      "command": "remindlo-mcp",
      "env": {
        "REMINDLO_API_KEY": "sk_live_your_key_here"
      }
    }
  }
}
```

## Available Tools

### list_campaigns

List all SMS campaigns available in your Remindlo account, with the ID of each campaign's template.

```
Example: "What campaigns do I have in Remindlo?"
```

### upsert_contact

Create or update a contact. If a contact with the same phone or email exists, it will be updated.

**Required** (at least one):
- `phone` - Phone in E.164 format (e.g., +447912345678)
- `email` - Email address

**Optional**:
- `first_name` - First name
- `last_name` - Last name
- `marketing_consent` - Whether the customer agreed to receive SMS. Campaign messages are only sent when it is `true`; set it only when the customer's agreement has been confirmed.
- `next_due_at` - Next appointment in ISO 8601. Use `YYYY-MM-DD` for an all-day entry, or full datetime `YYYY-MM-DDTHH:mm:ssZ` (e.g. `2026-03-15T14:30:00Z`) to set a specific time. A date, or a time without an offset, is read in the business's own time zone.
- `last_service_at` - Date of the last visit, ISO 8601, read the same way
- `campaign_ids` - Array of campaign IDs to enrol the contact in
- `remove_campaign_ids` - Array of campaign IDs to take the contact out of. Deletes the enrolment and that campaign's reminders not yet sent; a message already sent, or being sent at that moment, is not recalled. The same campaign cannot be in both lists. Calendar sync can enrol the contact again on its next appointment while the campaign has auto-enrol on; to stop all campaign messages for good, set `marketing_consent` to `false`.
- `tags` - Array of tags
- `note` - Notes about the contact
- `custom_fields` - Custom data as key-value pairs
- `is_recurrent` - The contact has a recurring service; when the next due date passes, Remindlo moves it forward by the interval
- `recurrent_interval_value` / `recurrent_interval_unit` - The interval, e.g. `6` + `months`. Required when `is_recurrent` is true

```
Example: "Add John Smith, phone +447912345678, to the Birthday campaign"
Example: "Stop the MOT reminders for John Smith"
```

### get_contact

Get details of a specific contact by ID, phone, or email.

**Required** (at least one):
- `contact_id` - Contact UUID
- `phone` - Phone number in E.164 format
- `email` - Email address

```
Example: "Look up the contact with phone +447912345678"
```

### send_message

Send a one-time SMS message to a contact. Requires a paid plan.

**Required**:
- `contact_id` - Contact UUID (use get_contact or list_contacts to find IDs)
- `body` - SMS message text (max 1600 characters). Sent exactly as written; variables are not filled in.

**Optional**:
- `idempotency_key` - A unique string for this one message, such as a UUID (max 255 characters). Retrying with the same key, contact and text returns the first result instead of sending and billing again. The same key with a different contact or text is refused.

```
Example: "Send an SMS to John Smith saying his appointment is confirmed for tomorrow at 2pm"
```

> **Note:** This feature is only available on paid plans. Free plan users will receive an error.

### list_messages

List messages to and from contacts, newest first, with delivery status and whether each was billed. Works on every plan.

**All parameters are optional**:
- `message_id` - One message, by the ID `send_message` returned. The other filters are then ignored.
- `contact_id` - Only messages to or from this contact
- `status` - `queued`, `sent`, `delivered`, `failed` or `received`. `sent` means accepted by the carrier with no delivery receipt yet; some carriers never send one.
- `limit` - Max results (default 20, max 100)
- `offset` - Skip N results for pagination

```
Example: "Did the SMS I just sent to John Smith arrive?"
```

Times are shown in UTC.

### preview_message

Show what a template would say to one contact, with its variables filled in, and how many SMS credits it would take. Sends nothing, costs nothing, and works on every plan.

**Required**:
- `contact_id` - Contact UUID
- `template_id` or `template_text` - A saved template (`list_campaigns` shows each campaign's template ID), or draft text such as `Hi {{first_name}}, see you on {{next_due_at_date}}` (max 5000 characters). Give one, not both.

**Optional**:
- `channel` - `sms` (default) or `email`. An email preview has no SMS figures.

The result also lists the characters that force Unicode (70 characters per SMS instead of 160), variables with no data for this contact, and placeholders that are not variables.

```
Example: "What will the Birthday campaign say to Maria Garcia, and how many credits will it use?"
```

### list_contacts

Search and list contacts with filtering and pagination.

**All parameters are optional**:
- `search` - Search in name, phone, email
- `limit` - Max results (default 50, max 100)
- `offset` - Skip N results for pagination
- `has_phone` - Only contacts with phone numbers
- `marketing_consent` - Filter by consent status
- `is_recurrent` - Filter by recurring service
- `next_due_before` / `next_due_after` - Filter by appointment date
- `sort_by` - Field to sort by (created_at, updated_at, next_due_at, first_name)
- `sort_order` - asc or desc

```
Example: "Show me all contacts due this week"
```

## Example Conversations

### Adding a contact with campaign enrollment

**You:** Add Maria Garcia, phone +34612345678, email maria@example.com to the Appointment Reminder campaign

**Claude:**
1. Lists campaigns to find "Appointment Reminder" ID
2. Creates/updates contact with campaign enrollment
3. Confirms: "Contact created: Maria Garcia (ID: xxx) enrolled in Appointment Reminder campaign"

### Finding contacts

**You:** Find all contacts due for appointments next week

**Claude:** Uses list_contacts with next_due_after and next_due_before to show matching contacts.

### Looking up a specific contact

**You:** What info do we have for +447912345678?

**Claude:** Uses get_contact to retrieve and display full contact details including enrolled campaigns.

## Phone Number Format

Phone numbers must be in E.164 international format:
- UK: +447912345678
- Poland: +48607123456
- US: +12025551234
- Spain: +34612345678

## API Documentation

Full documentation: https://www.remindlo.co.uk/help/mcp-server-claude-integration

## Troubleshooting

### "REMINDLO_API_KEY environment variable is required"

Make sure you've added your API key to the Claude Desktop config:

```json
{
  "mcpServers": {
    "remindlo": {
      "command": "npx",
      "args": ["@remindlo/mcp-server"],
      "env": {
        "REMINDLO_API_KEY": "sk_live_your_key_here"
      }
    }
  }
}
```

### "Invalid API key"

- Check that your API key starts with `sk_live_` or `sk_test_`
- Verify the key in your Remindlo dashboard
- Make sure the key hasn't expired

### Tools not appearing in Claude

1. Restart Claude Desktop after config changes
2. Check the config file path is correct for your OS
3. Verify JSON syntax in claude_desktop_config.json

## Safety annotations

Every tool declares MCP annotations so a client can tell a lookup apart from an
action that costs money:

| Tool | Read-only | Destructive | Idempotent | Open world |
|---|---|---|---|---|
| `list_campaigns` | yes | — | — | no |
| `get_contact` | yes | — | — | no |
| `list_contacts` | yes | — | — | no |
| `list_messages` | yes | — | — | no |
| `preview_message` | yes | — | — | no |
| `upsert_contact` | no | **yes** | **yes** | no |
| `send_message` | no | no | **no** | yes |

The one worth reading twice is `send_message`: without an `idempotency_key`,
every call sends and bills another SMS. The key is optional, so the tool is
still marked as not idempotent. After a timeout, retry with the same key; if the
call had no key, check `list_messages` before sending again.

`upsert_contact` is marked destructive because of `remove_campaign_ids`: the
enrolment and the waiting reminders it deletes cannot be restored. It never
deletes the contact.

Annotations are hints. A client may ignore them, so they are not a substitute
for confirming a send with the user.

## Development

This package lives in the [remindlo-open-source](https://github.com/piotrekbednus/remindlo-open-source) monorepo.

```bash
git clone https://github.com/piotrekbednus/remindlo-open-source.git
cd remindlo-open-source/mcp-server
npm ci
npm test          # builds, then runs the suite against dist/
npm run typecheck
```

Tests run against the compiled output in `dist/` — the code npm actually ships — and stub `globalThis.fetch`, so the suite never touches the live API and needs no API key.

## Support

- Email: support@remindlo.co.uk
- Documentation: https://www.remindlo.co.uk/help/mcp-server-claude-integration

## License

MIT
