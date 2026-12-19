# Changelog

All notable changes to `@remindlo/mcp-server`.

This project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.5.0]

### Added

- **`remove_campaign_ids` on `upsert_contact`.** Takes a contact out of
  campaigns: deletes the enrolment and that campaign's reminders not yet sent.
  The result lists each campaign as `removed`, `not_enrolled` or `failed`.
  Calendar sync can enrol the contact again while the campaign has auto-enrol
  on.

### Changed

- **`upsert_contact` now sets `destructiveHint: true`**, because a removal
  cannot be undone. Clients may ask for confirmation before any
  `upsert_contact` call. It is still idempotent.

The remote server at `mcp.remindlo.co.uk` has the same changes.

## [1.4.0]

### Added

- **`preview_message`.** Shows what a template says to one contact, with its
  variables filled in, and what it costs in SMS credits. Flags characters that
  force Unicode, variables with no data for that contact, and placeholders that
  are not variables. Takes a saved template (`template_id`) or draft text
  (`template_text`). Read-only, sends nothing, available on every plan.
- **`idempotency_key` on `send_message`.** Optional. Retrying with the same key,
  contact and text returns the first result instead of sending and billing
  again, and the reply says that no new SMS was sent.
- **`list_campaigns` shows each campaign's template ID**, for use with
  `preview_message`.

The remote server at `mcp.remindlo.co.uk` has the same changes.

## [1.3.0]

### Added

- **`list_messages`.** Reads sent and received messages with their delivery
  status, whether each was billed, and where it came from (campaign, reply or
  one-off). Filter by `message_id`, `contact_id` or `status`. Read-only, and
  available on every plan. The remote server at `mcp.remindlo.co.uk` has the
  same tool.

### Changed

- **`send_message` no longer says "SMS sent successfully".** The API has only
  accepted the message at that point, so the result now says so and points to
  `list_messages` for delivery. Its description also says to check the
  contact's recent messages before sending again after an unclear result.

## [1.2.3]

### Changed

- **README says when you do not need this package.** Claude, Claude Code and
  ChatGPT connect to the hosted server at `mcp.remindlo.co.uk` by signing in,
  and hosted platforms can connect to it with `Authorization: Bearer <API key>`.
  The package is for clients that run MCP servers locally. No code changes.

## [1.2.2]

### Changed

- **`next_due_at` description says how dates are read.** A date, or a time
  without an offset, is read in the business's own time zone. The API has
  done this since 26 Oct 2026; before, offset-less values were read as UTC.
  Tool behaviour is unchanged.

## [1.2.1]

### Changed

- **Read-only tools set `destructiveHint: false` explicitly.** The MCP spec
  calls `destructiveHint` meaningful only when `readOnlyHint` is false, so
  `list_campaigns`, `get_contact` and `list_contacts` used to omit it. OpenAI's
  plugin scanner does not apply that rule: it fills in the default (`true`)
  and labels the tool both read-only and destructive. Tool behaviour is
  unchanged. The remote server at `mcp.remindlo.co.uk` made the same change.

## [1.2.0]

### Added

- **Recurring services.** `upsert_contact` takes `is_recurrent`,
  `recurrent_interval_value` and `recurrent_interval_unit`, and `list_contacts`
  can filter by `is_recurrent`. The REST API and the remote server at
  `mcp.remindlo.co.uk` have supported these since February 2026; this package
  was the only client that could not set them. A recurring contact's next due
  date moves forward by the interval once it passes, so "every 6 months" is set
  once rather than after every visit.

- **Server identity.** The server now reports `title`, `websiteUrl` and an
  icon, the same values as the remote server, for clients that show them.

### Changed

- **Tool descriptions state facts instead of giving the model orders**, to
  match the Claude connector directory's rule against instructions about model
  behaviour or other tools in descriptions. The remote server was changed the
  same way.

  The consent safeguard is kept, and moved to where it is read at the right
  moment: the `marketing_consent` field itself now says it is required for
  campaign messages and must never be assumed. The old tool-level wording
  ("you MUST set marketing_consent to true, otherwise SMS messages will not be
  sent") pushed a model towards setting it to make an enrolment work.

- `send_message` says outright that it is not idempotent and that each call
  bills a separate SMS, and links to the documentation.

### Fixed

- `list_contacts` now shows each contact's ID. It printed names, phones and
  emails only, so a contact picked from the list could not be passed to
  `send_message` or `get_contact` without a second lookup. A contact with no
  name was also meant to show as "Unknown" and never did.

## [1.1.0]

### Added

- **MCP safety annotations on every tool.** Clients previously had to fall back
  to the SDK defaults — `readOnlyHint: false`, `destructiveHint: true`,
  `openWorldHint: true` — which made a contact lookup look exactly as risky as
  sending an SMS. Each tool now declares what it actually does, including a
  human-readable `title`.

  The consequential one is `idempotentHint`: `upsert_contact` converges on the
  same contact however many times it runs, so a retry is safe, while
  `send_message` sends another SMS and bills another segment every call, so a
  retry is not. A client can now tell those apart.

- A test suite (29 tests). The package previously shipped with none. Covers
  tool schemas, the annotations above, argument validation, and the HTTP
  wrapper's handling of transport failures, non-JSON responses and API errors.
  It stubs `fetch`, so it needs no API key and makes no network calls.

- The `LICENSE` file that `package.json` had declared since 1.0.0.

### Fixed

- The version reported to MCP clients was hardcoded as `1.0.8` and had drifted
  from `package.json`. It is now read from `package.json` at startup.

### Changed

- Moved to the [remindlo-open-source](https://github.com/piotrekbednus/remindlo-open-source)
  monorepo, which fixes the dead Repository link on npm and gives the package
  CI for the first time — build, typecheck and tests on Node 22 and 24.

## [1.0.9] and earlier

Released before this changelog was kept. See the
[commit history](https://github.com/piotrekbednus/remindlo-open-source/commits/main/mcp-server).
