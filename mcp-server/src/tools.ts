/**
 * MCP Tool Definitions for Remindlo
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
    RemindloClient,
    UpsertContactInput,
    GetContactParams,
    ListContactsParams,
    SendMessageInput,
    ListMessagesParams,
    PreviewMessageInput,
} from "./api-client.js";

/**
 * Tool definitions.
 *
 * Every tool carries MCP safety annotations. They are hints, not enforcement —
 * a client may ignore them — but without them a client has to assume the worst
 * of every tool: the SDK defaults are `readOnlyHint: false`,
 * `destructiveHint: true` and `openWorldHint: true`. That makes read-only
 * lookups look as risky as sending an SMS, so clients either prompt for
 * everything or, worse, for nothing.
 *
 * The distinction that matters most here is `idempotentHint`. `upsert_contact`
 * converges on the same state however many times it runs, so a retry is safe.
 * `send_message` sends and bills another SMS every time unless the call carries
 * an `idempotency_key`. The key is optional and the hint describes the tool, so
 * the hint stays false.
 *
 * `upsert_contact` says `destructiveHint: true` because of
 * `remove_campaign_ids`: removal deletes the enrolment and the reminders still
 * waiting to go, and nothing puts them back. It stays idempotent, since a
 * second removal finds nothing and reports `not_enrolled`.
 *
 * The read tools also say `destructiveHint: false`, although the spec calls it
 * meaningful only when `readOnlyHint` is false. OpenAI's plugin scanner fills
 * in the default (`true`) regardless and labels such a tool both read-only
 * and destructive. The remote server at mcp.remindlo.co.uk made the same
 * change on 30 September 2026.
 */
export const tools: Tool[] = [
    {
        name: "list_campaigns",
        description:
            "List all SMS campaigns available in your Remindlo account, with the campaign IDs used to enrol contacts.",
        annotations: {
            title: "List campaigns",
            readOnlyHint: true,
            destructiveHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: "object",
            properties: {},
            required: [],
        },
    },
    {
        name: "upsert_contact",
        description:
            "Create or update a contact in Remindlo. If a contact with the same phone or email exists, it will be updated. Optionally enrols the contact in campaigns, or removes it from campaigns: removal deletes the enrolment and any reminder from that campaign still waiting to be sent, and is the way to stop reminders for one person without deleting the contact. Calendar sync can enrol the contact again on its next appointment while the campaign has auto-enrol on. Campaign messages are only sent to contacts whose marketing_consent is true; the field records that the customer agreed to receive messages.",
        annotations: {
            title: "Create or update a contact",
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: "object",
            properties: {
                phone: {
                    type: "string",
                    description:
                        "Phone number in E.164 format (e.g., +447912345678 for UK, +48607123456 for Poland)",
                },
                email: {
                    type: "string",
                    description: "Email address",
                },
                first_name: {
                    type: "string",
                    description: "Contact's first name",
                },
                last_name: {
                    type: "string",
                    description: "Contact's last name",
                },
                marketing_consent: {
                    type: "boolean",
                    description:
                        "Whether the customer has agreed to receive SMS messages. Required for campaign messages to be sent. Set to true only when the customer's agreement has been confirmed with the user; never assume it.",
                },
                next_due_at: {
                    type: "string",
                    description:
                        "Next appointment in ISO 8601 format. Use 'YYYY-MM-DD' for an all-day entry (no specific time), or full datetime 'YYYY-MM-DDTHH:mm:ssZ' (e.g. '2026-03-15T14:30:00Z') to set a specific appointment time. A date, or a time without an offset, is read in the business's own time zone.",
                },
                last_service_at: {
                    type: "string",
                    description:
                        "Last service date. ISO 8601 — date 'YYYY-MM-DD' or datetime with time and zone, e.g. '2026-03-15T14:30:00Z'.",
                },
                campaign_ids: {
                    type: "array",
                    items: { type: "string" },
                    description:
                        "Campaign IDs to enrol the contact in, as returned when listing campaigns.",
                },
                remove_campaign_ids: {
                    type: "array",
                    items: { type: "string" },
                    description:
                        "Campaign IDs to remove the contact from. Deletes the enrolment and the reminders from that campaign not yet sent; a message already sent or being sent right now is not recalled. A campaign cannot be in both campaign_ids and remove_campaign_ids. The response lists each campaign as removed, not_enrolled or failed.",
                },
                tags: {
                    type: "array",
                    items: { type: "string" },
                    description: "Tags for categorization (e.g., ['vip', 'premium'])",
                },
                note: {
                    type: "string",
                    description: "Notes about the contact",
                },
                custom_fields: {
                    type: "object",
                    description: "Custom data as key-value pairs",
                },
                is_recurrent: {
                    type: "boolean",
                    description:
                        "Whether this contact has a recurring service (e.g. annual boiler check, 6-month dental visit). When the next due date passes, Remindlo moves it forward by the interval.",
                },
                recurrent_interval_value: {
                    type: "number",
                    description:
                        "How often the service recurs (e.g. 6 for every 6 months). Required when is_recurrent is true.",
                },
                recurrent_interval_unit: {
                    type: "string",
                    enum: ["days", "months", "years"],
                    description: "Unit for the recurrence interval. Required when is_recurrent is true.",
                },
            },
            required: [],
        },
    },
    {
        name: "get_contact",
        description:
            "Get details of a specific contact by ID, phone number, or email. Returns full contact info including enrolled campaigns.",
        annotations: {
            title: "Look up a contact",
            readOnlyHint: true,
            destructiveHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: "object",
            properties: {
                contact_id: {
                    type: "string",
                    description: "Contact UUID",
                },
                phone: {
                    type: "string",
                    description: "Phone number in E.164 format to lookup",
                },
                email: {
                    type: "string",
                    description: "Email address to lookup",
                },
            },
            required: [],
        },
    },
    {
        name: "send_message",
        description:
            "Send a one-time SMS message to a contact. The contact must have a phone number. Each call sends and bills a separate SMS unless it carries an idempotency_key: a repeat call with the same key, contact and text returns the first result instead of sending again. After a timeout or an unclear result, retry with the same key, or check the contact's recent messages before sending again. Requires a paid plan; on the free plan the call returns an error. The message body must not exceed 1600 characters. Docs: https://www.remindlo.co.uk/help/mcp-server-claude-integration",
        annotations: {
            title: "Send a one-off SMS",
            readOnlyHint: false,
            destructiveHint: false,
            // A call without an idempotency_key sends and bills another SMS,
            // so a client must never treat a retry as free.
            idempotentHint: false,
            openWorldHint: true,
        },
        inputSchema: {
            type: "object",
            properties: {
                contact_id: {
                    type: "string",
                    description:
                        "UUID of the contact to send the message to, as returned when looking up or listing contacts.",
                },
                body: {
                    type: "string",
                    description: "SMS message text (max 1600 characters)",
                },
                idempotency_key: {
                    type: "string",
                    description:
                        "Optional. A unique string for this one message, such as a UUID, at most 255 characters. Generate it once per message you intend to send and reuse it only when retrying that same message; a new message needs a new key. Reusing a key with a different contact or text is refused.",
                },
            },
            required: ["contact_id", "body"],
        },
    },
    {
        name: "list_messages",
        description:
            "List messages to and from contacts, newest first, with their delivery status and whether they were billed. Shows whether an SMS went out and was delivered (by message_id), and what a contact has received from campaigns (by contact_id). Available on every plan.",
        annotations: {
            title: "List messages and delivery status",
            readOnlyHint: true,
            destructiveHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: "object",
            properties: {
                message_id: {
                    type: "string",
                    description:
                        "One message's UUID, as returned when an SMS is sent. When given, the other filters are ignored.",
                },
                contact_id: {
                    type: "string",
                    description: "Only messages to or from this contact (UUID).",
                },
                status: {
                    type: "string",
                    enum: ["queued", "sent", "delivered", "failed", "received"],
                    description:
                        "Only messages in this status. 'sent' means accepted by the carrier with no delivery receipt yet; some carriers never send one.",
                },
                limit: {
                    type: "number",
                    description: "Maximum number of results (default 20, max 100)",
                },
                offset: {
                    type: "number",
                    description: "Number of results to skip for pagination",
                },
            },
            required: [],
        },
    },
    {
        name: "preview_message",
        description:
            "Show exactly what a message template would say to one contact, with its variables filled in, and what it would cost: SMS credits (segments), length, and whether the standard SMS alphabet or Unicode is used (and which characters force Unicode). Flags variables that are empty for this contact and placeholders that are not variables. Sends nothing, stores nothing, costs nothing. Use template_id for a campaign's template (campaigns list it) or template_text for a draft. Available on every plan.",
        annotations: {
            title: "Preview a message for a contact",
            readOnlyHint: true,
            destructiveHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: "object",
            properties: {
                contact_id: {
                    type: "string",
                    description: "The contact to preview the message for (UUID).",
                },
                template_id: {
                    type: "string",
                    description:
                        "A saved template's UUID, e.g. a campaign's template_id. Give this or template_text, not both.",
                },
                template_text: {
                    type: "string",
                    description:
                        "Draft template text with variables in double curly braces, e.g. 'Hi {{first_name}}, your MOT is due on {{next_due_at_date}}.' Rendered the way campaigns render templates; a one-off SMS body is sent as written, without filling in variables. Max 5000 characters.",
                },
                channel: {
                    type: "string",
                    enum: ["sms", "email"],
                    description:
                        "Defaults to sms. A campaign can send the same template by SMS, by email or both; email has no SMS cost, so its preview has no SMS figures.",
                },
            },
            required: ["contact_id"],
        },
    },
    {
        name: "list_contacts",
        description:
            "List and search contacts with optional filtering. Returns paginated results.",
        annotations: {
            title: "List and search contacts",
            readOnlyHint: true,
            destructiveHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: "object",
            properties: {
                search: {
                    type: "string",
                    description: "Search term to find in name, phone, or email",
                },
                limit: {
                    type: "number",
                    description: "Maximum number of results (default 50, max 100)",
                },
                offset: {
                    type: "number",
                    description: "Number of results to skip for pagination",
                },
                has_phone: {
                    type: "boolean",
                    description: "Only show contacts with phone numbers",
                },
                marketing_consent: {
                    type: "boolean",
                    description: "Filter by marketing consent status",
                },
                next_due_before: {
                    type: "string",
                    description: "Contacts due before this moment. ISO 8601 — date 'YYYY-MM-DD' or datetime with time and zone, e.g. '2026-03-15T14:30:00Z'.",
                },
                next_due_after: {
                    type: "string",
                    description: "Contacts due after this moment. ISO 8601 — date 'YYYY-MM-DD' or datetime with time and zone, e.g. '2026-03-15T14:30:00Z'.",
                },
                sort_by: {
                    type: "string",
                    enum: ["created_at", "updated_at", "next_due_at", "first_name"],
                    description: "Field to sort by",
                },
                sort_order: {
                    type: "string",
                    enum: ["asc", "desc"],
                    description: "Sort order (ascending or descending)",
                },
                is_recurrent: {
                    type: "boolean",
                    description: "Filter by recurrent service status",
                },
            },
            required: [],
        },
    },
];

export async function handleToolCall(
    name: string,
    args: Record<string, unknown>,
    apiKey: string
): Promise<{ content: Array<{ type: string; text: string }> }> {
    const client = new RemindloClient(apiKey);

    switch (name) {
        case "list_campaigns":
            return await client.listCampaigns();

        case "upsert_contact": {
            const input: UpsertContactInput = {
                phone: args.phone as string | undefined,
                email: args.email as string | undefined,
                first_name: args.first_name as string | undefined,
                last_name: args.last_name as string | undefined,
                marketing_consent: args.marketing_consent as boolean | undefined,
                next_due_at: args.next_due_at as string | undefined,
                last_service_at: args.last_service_at as string | undefined,
                note: args.note as string | undefined,
                tags: args.tags as string[] | undefined,
                custom_fields: args.custom_fields as Record<string, unknown> | undefined,
                campaign_ids: args.campaign_ids as string[] | undefined,
                remove_campaign_ids: args.remove_campaign_ids as string[] | undefined,
                is_recurrent: args.is_recurrent as boolean | undefined,
                recurrent_interval_value: args.recurrent_interval_value as number | undefined,
                recurrent_interval_unit: args.recurrent_interval_unit as
                    | "days"
                    | "months"
                    | "years"
                    | undefined,
            };

            // Remove undefined values
            Object.keys(input).forEach((key) => {
                if (input[key as keyof UpsertContactInput] === undefined) {
                    delete input[key as keyof UpsertContactInput];
                }
            });

            if (!input.phone && !input.email) {
                return {
                    content: [
                        {
                            type: "text",
                            text: "Error: At least one of phone or email is required.",
                        },
                    ],
                };
            }

            return await client.upsertContact(input);
        }

        case "get_contact": {
            const params: GetContactParams = {
                contact_id: args.contact_id as string | undefined,
                phone: args.phone as string | undefined,
                email: args.email as string | undefined,
            };

            if (!params.contact_id && !params.phone && !params.email) {
                return {
                    content: [
                        {
                            type: "text",
                            text: "Error: At least one of contact_id, phone, or email is required.",
                        },
                    ],
                };
            }

            return await client.getContact(params);
        }

        case "send_message": {
            const contact_id = args.contact_id as string | undefined;
            const body = args.body as string | undefined;

            if (!contact_id) {
                return {
                    content: [
                        {
                            type: "text",
                            text: "Error: contact_id is required.",
                        },
                    ],
                };
            }

            if (!body) {
                return {
                    content: [
                        {
                            type: "text",
                            text: "Error: body is required.",
                        },
                    ],
                };
            }

            const input: SendMessageInput = { contact_id, body };
            // Passed on as given: the API validates it. Dropping a malformed
            // key here would turn a safe retry into a second SMS.
            if (args.idempotency_key !== undefined) {
                input.idempotency_key = args.idempotency_key as string;
            }
            return await client.sendMessage(input);
        }

        case "preview_message": {
            const input: PreviewMessageInput = {
                contact_id: args.contact_id as string,
                template_id: args.template_id as string | undefined,
                template_text: args.template_text as string | undefined,
                channel: args.channel as PreviewMessageInput["channel"],
            };

            if (!input.contact_id || (!input.template_id && !input.template_text)) {
                return {
                    content: [
                        {
                            type: "text",
                            text: "Error: contact_id and one of template_id or template_text are required.",
                        },
                    ],
                };
            }

            return await client.previewMessage(input);
        }

        case "list_messages": {
            const params: ListMessagesParams = {
                message_id: args.message_id as string | undefined,
                contact_id: args.contact_id as string | undefined,
                status: args.status as ListMessagesParams["status"],
                limit: args.limit as number | undefined,
                offset: args.offset as number | undefined,
            };
            return await client.listMessages(params);
        }

        case "list_contacts": {
            const params: ListContactsParams = {
                search: args.search as string | undefined,
                limit: args.limit as number | undefined,
                offset: args.offset as number | undefined,
                has_phone: args.has_phone as boolean | undefined,
                marketing_consent: args.marketing_consent as boolean | undefined,
                is_recurrent: args.is_recurrent as boolean | undefined,
                next_due_before: args.next_due_before as string | undefined,
                next_due_after: args.next_due_after as string | undefined,
                sort_by: args.sort_by as ListContactsParams["sort_by"],
                sort_order: args.sort_order as ListContactsParams["sort_order"],
            };
            return await client.listContacts(params);
        }

        default:
            return {
                content: [
                    {
                        type: "text",
                        text: `Unknown tool: ${name}`,
                    },
                ],
            };
    }
}
