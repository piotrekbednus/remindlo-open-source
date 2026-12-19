// Exercises the HTTP wrapper against a stubbed global fetch — no network.
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { RemindloClient } from '../dist/api-client.js';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** Capture the calls the client makes and reply with a canned JSON body. */
function stubFetch(body, { status = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { status, json: async () => body };
  };
  return calls;
}

const textOf = (result) => result.content.map((part) => part.text).join('\n');

describe('request plumbing', () => {
  test('authenticates with x-api-key against the public API base', async () => {
    const calls = stubFetch({ success: true, campaigns: [] });
    await new RemindloClient('sk_live_test').listCampaigns();

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/campaigns');
    assert.equal(calls[0].options.headers['x-api-key'], 'sk_live_test');
    assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
  });

  test('turns a transport failure into a NETWORK_ERROR message', async () => {
    globalThis.fetch = async () => {
      throw new Error('ECONNREFUSED');
    };
    const result = await new RemindloClient('k').listCampaigns();
    assert.match(textOf(result), /Network error: ECONNREFUSED/);
  });

  test('turns a non-JSON response into an actionable message with the status', async () => {
    globalThis.fetch = async () => ({
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    const result = await new RemindloClient('k').listCampaigns();
    assert.match(textOf(result), /non-JSON response \(HTTP 502\)/);
  });

  test('surfaces an API error message instead of a generic failure', async () => {
    stubFetch({ success: false, error: { code: 'INVALID_PHONE_FORMAT', message: 'Phone must be E.164' } });
    const result = await new RemindloClient('k').upsertContact({ phone: '07912345678' });
    assert.match(textOf(result), /Phone must be E\.164/);
  });
});

describe('listCampaigns', () => {
  test('formats campaigns with their ids so the agent can enrol contacts', async () => {
    stubFetch({
      success: true,
      campaigns: [
        { id: 'camp-1', name: 'Dental 6-month', type: 'recurring', status: 'running' },
        { id: 'camp-2', name: 'Post-visit thanks', type: 'recurring', status: 'paused' },
      ],
    });
    const text = textOf(await new RemindloClient('k').listCampaigns());

    assert.match(text, /Found 2 campaign\(s\)/);
    assert.match(text, /Dental 6-month/);
    assert.match(text, /camp-1/);
    assert.match(text, /paused/);
  });

  test('shows the template id a preview needs, when there is one', async () => {
    stubFetch({
      success: true,
      campaigns: [
        { id: 'camp-1', name: 'A', type: 'recurring', status: 'running', template_id: 'tpl-1' },
        { id: 'camp-2', name: 'B', type: 'recurring', status: 'running', template_id: null },
      ],
    });
    const text = textOf(await new RemindloClient('k').listCampaigns());
    assert.match(text, /ID: camp-1, Status: running, Template ID: tpl-1\)/);
    assert.match(text, /ID: camp-2, Status: running\)/);
  });

  test('points the user at the dashboard when there are no campaigns', async () => {
    stubFetch({ success: true, campaigns: [] });
    assert.match(textOf(await new RemindloClient('k').listCampaigns()), /No campaigns found/);
  });
});

describe('getContact endpoint selection', () => {
  test('looks up by id on the path', async () => {
    const calls = stubFetch({ success: true, contact: { id: 'c1' } });
    await new RemindloClient('k').getContact({ contact_id: 'c1' });
    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/contacts/c1');
  });

  test('looks up by phone on the query string, URL-encoded', async () => {
    const calls = stubFetch({ success: true, contact: { id: 'c1' } });
    await new RemindloClient('k').getContact({ phone: '+447912345678' });
    // The leading + must survive as %2B or the API reads it as a space.
    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/contacts?phone=%2B447912345678');
  });

  test('looks up by email on the query string', async () => {
    const calls = stubFetch({ success: true, contact: { id: 'c1' } });
    await new RemindloClient('k').getContact({ email: 'a+b@example.com' });
    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/contacts?email=a%2Bb%40example.com');
  });
});

describe('upsertContact', () => {
  test('sends the input as a JSON body on POST', async () => {
    const calls = stubFetch({
      success: true,
      contact_id: 'c1',
      action: 'created',
      contact: { id: 'c1', first_name: 'Sarah' },
    });
    await new RemindloClient('k').upsertContact({ phone: '+447912345678', first_name: 'Sarah' });

    assert.equal(calls[0].options.method, 'POST');
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      phone: '+447912345678',
      first_name: 'Sarah',
    });
  });

  test('passes the recurring-service fields through and shows the interval', async () => {
    const calls = stubFetch({
      success: true,
      contact_id: 'c1',
      action: 'created',
      contact: {
        id: 'c1',
        is_recurrent: true,
        recurrent_interval_value: 6,
        recurrent_interval_unit: 'months',
      },
    });
    const result = await new RemindloClient('k').upsertContact({
      phone: '+447912345678',
      is_recurrent: true,
      recurrent_interval_value: 6,
      recurrent_interval_unit: 'months',
    });

    assert.deepEqual(JSON.parse(calls[0].options.body), {
      phone: '+447912345678',
      is_recurrent: true,
      recurrent_interval_value: 6,
      recurrent_interval_unit: 'months',
    });
    assert.match(textOf(result), /Recurs every 6 months/);
  });
});

describe('upsertContact campaign removal', () => {
  const saved = { success: true, contact_id: 'c1', action: 'updated', contact: { id: 'c1' } };
  const input = { email: 'a@b.test', remove_campaign_ids: ['camp-1', 'camp-2'] };

  test('reports the outcome for each campaign', async () => {
    stubFetch({
      ...saved,
      removals: [
        { campaign_id: 'camp-1', status: 'removed', queued_messages_deleted: 2 },
        { campaign_id: 'camp-2', status: 'failed', reason: 'campaign_not_found', queued_messages_deleted: 0 },
      ],
    });
    const text = textOf(await new RemindloClient('k').upsertContact(input));
    assert.match(text, /camp-1: removed, 2 waiting reminder\(s\) cancelled/);
    assert.match(text, /camp-2: failed \(campaign_not_found\)/);
    assert.match(text, /Calendar sync can enrol this contact again/);
  });

  test('a repeated removal does not claim anything was removed', async () => {
    stubFetch({ ...saved, removals: [{ campaign_id: 'camp-1', status: 'not_enrolled', queued_messages_deleted: 0 }] });
    const text = textOf(await new RemindloClient('k').upsertContact(input));
    assert.match(text, /camp-1: not_enrolled/);
    assert.doesNotMatch(text, /cancelled|Calendar sync/);
  });
});

describe('listContacts', () => {
  test('sends is_recurrent, including an explicit false', async () => {
    const calls = stubFetch({ success: true, contacts: [] });
    await new RemindloClient('k').listContacts({ is_recurrent: false });
    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/contacts?is_recurrent=false');
  });

  test('lists each contact with the ID send_message needs', async () => {
    stubFetch({
      success: true,
      contacts: [
        { id: 'c1', first_name: 'Sarah', last_name: 'Jones', phone: '+447700900123' },
        { id: 'c2' },
      ],
      pagination: { total: 2, limit: 50, offset: 0, has_more: false },
    });
    const text = textOf(await new RemindloClient('k').listContacts({}));
    assert.match(text, /- Sarah Jones \(ID: c1\) \| \+447700900123/);
    assert.match(text, /- Unknown \(ID: c2\)/);
  });
});

describe('listMessages', () => {
  const message = {
    id: 'm1',
    contact_id: 'c1',
    campaign_id: null,
    direction: 'outbound',
    channel: 'sms',
    status: 'delivered',
    address: '+447700900123',
    body: 'See you at 2pm',
    parts: 1,
    billed: true,
    error_code: null,
    created_at: '2026-12-19T00:00:05+00:00',
    sent_at: '2026-12-19T00:00:07+00:00',
    delivered_at: '2026-12-19T00:01:12+00:00',
    failed_at: null,
  };

  test('looks up one message on the path, ignoring the other filters', async () => {
    const calls = stubFetch({ success: true, message });
    const text = textOf(await new RemindloClient('k').listMessages({ message_id: 'm1', status: 'sent' }));

    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/messages/m1');
    assert.match(text, /Status: delivered/);
    assert.match(text, /To: \+447700900123 \(contact c1\)/);
    assert.match(text, /Billed: yes, 1 SMS segment/);
    assert.match(text, /Source: one-off message/);
    // A message sent at midnight is not an all-day entry: keep the time.
    assert.match(text, /Sent: 2026-12-19 00:00 UTC/);
  });

  test('sends filters on the query string, with a default limit of 20', async () => {
    const calls = stubFetch({ success: true, messages: [] });
    const client = new RemindloClient('k');
    await client.listMessages({});
    const text = textOf(await client.listMessages({ contact_id: 'c1', status: 'failed', limit: 5, offset: 10 }));

    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/messages?limit=20');
    assert.equal(
      calls[1].url,
      'https://api.remindlo.co.uk/v1/messages?contact_id=c1&status=failed&limit=5&offset=10',
    );
    assert.match(text, /No messages found/);
  });

  test('a failed message can still be billed, and paging is explained', async () => {
    stubFetch({
      success: true,
      messages: [
        { ...message, status: 'failed', error_code: '30003', campaign_id: 'camp-1' },
        { ...message, id: 'm2', direction: 'inbound', status: 'received', billed: false },
      ],
      pagination: { total: 7, limit: 2, offset: 2, has_more: true },
    });
    const text = textOf(await new RemindloClient('k').listMessages({ limit: 2, offset: 2 }));

    assert.match(text, /Found 7 message\(s\) \(showing 2\)/);
    assert.match(text, /Status: failed \(error 30003\)/);
    assert.match(text, /Billed: yes/);
    assert.match(text, /Source: campaign camp-1/);
    assert.match(text, /From: \+447700900123/);
    assert.match(text, /Source: reply/);
    assert.equal(text.match(/Billed:/g).length, 1);
    assert.match(text, /Use offset=4/);
  });

  test('surfaces an API error', async () => {
    stubFetch({ success: false, error: { code: 'MESSAGE_NOT_FOUND', message: 'Message not found' } });
    const text = textOf(await new RemindloClient('k').listMessages({ message_id: 'nope' }));
    assert.match(text, /Error: Message not found/);
  });
});

describe('sendMessage', () => {
  test('says the SMS was accepted, not delivered, and how to check', async () => {
    stubFetch({ success: true, message_id: 'm1', status: 'queued', parts: 1 });
    const text = textOf(await new RemindloClient('k').sendMessage({ contact_id: 'c1', body: 'Hi' }));
    assert.match(text, /accepted for sending/);
    assert.match(text, /Message ID: m1/);
    assert.match(text, /list_messages/);
  });

  test('a replayed key is reported as no new SMS', async () => {
    stubFetch({ success: true, message_id: 'm1', status: 'failed', parts: 1, replayed: true });
    const text = textOf(
      await new RemindloClient('k').sendMessage({ contact_id: 'c1', body: 'Hi', idempotency_key: 'key-1' }),
    );
    assert.match(text, /No new SMS was sent/);
    assert.match(text, /Status: failed/);
    assert.doesNotMatch(text, /accepted for sending/);
  });
});

describe('previewMessage', () => {
  const sms = {
    segments: 2,
    encoding: 'UCS-2',
    length: 80,
    per_segment: 67,
    non_gsm_characters: ['ł', '🙂'],
    lookalikes_replaced: false,
    too_long: false,
    max_length: 1600,
  };

  test('shows the text, the cost and everything flagged', async () => {
    const calls = stubFetch({
      success: true,
      preview: {
        channel: 'sms',
        text: 'Hi Paweł 🙂 {{nme}}',
        sms,
        missing_variables: ['next_due_at_date'],
        unknown_variables: ['nme'],
      },
      contact: { id: 'c1', name: 'Paweł Nowak', has_phone: false },
    });
    const text = textOf(await new RemindloClient('k').previewMessage({ contact_id: 'c1', template_id: 't1' }));

    assert.equal(calls[0].url, 'https://api.remindlo.co.uk/v1/messages/preview');
    assert.equal(calls[0].options.method, 'POST');
    assert.deepEqual(JSON.parse(calls[0].options.body), { contact_id: 'c1', template_id: 't1' });
    assert.match(text, /Preview for Paweł Nowak \(nothing was sent\)/);
    assert.match(text, /2 SMS credits · 80 characters · Unicode \(UCS-2\) · up to 67 per segment/);
    assert.match(text, /Unicode because of: ł 🙂/);
    assert.match(text, /Empty for this contact.*next_due_at_date/);
    assert.match(text, /Not a known variable.*\{\{nme\}\}/);
    assert.match(text, /no phone number/);
  });

  test('an email preview has no SMS figures', async () => {
    stubFetch({
      success: true,
      preview: { channel: 'email', text: 'Hi', sms: null, missing_variables: [], unknown_variables: [] },
      contact: { id: 'c1', name: null, has_phone: false },
    });
    const text = textOf(
      await new RemindloClient('k').previewMessage({ contact_id: 'c1', template_text: 'Hi', channel: 'email' }),
    );
    assert.match(text, /Preview for this contact/);
    assert.doesNotMatch(text, /credit|phone number/);
  });

  test('surfaces an API error', async () => {
    stubFetch({ success: false, error: { code: 'TEMPLATE_NOT_FOUND', message: 'Template not found' } });
    const text = textOf(await new RemindloClient('k').previewMessage({ contact_id: 'c1', template_id: 't1' }));
    assert.match(text, /Error: Template not found/);
  });
});
