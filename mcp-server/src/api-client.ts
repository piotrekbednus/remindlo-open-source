/**
 * Remindlo API Client
 * HTTP wrapper for the Remindlo REST API
 */

const API_BASE = "https://api.remindlo.co.uk/v1";

export interface Campaign {
    id: string;
    name: string;
    type: string;
    status: string;
    template_id?: string | null;
}

export interface Contact {
    id: string;
    first_name?: string;
    last_name?: string;
    phone?: string;
    email?: string;
    marketing_consent?: boolean;
    next_due_at?: string;
    last_service_at?: string;
    note?: string;
    tags?: string[];
    custom_fields?: Record<string, unknown>;
    is_recurrent?: boolean;
    recurrent_interval_value?: number;
    recurrent_interval_unit?: "days" | "months" | "years";
    created_at?: string;
    updated_at?: string;
    campaigns?: Array<{
        campaign_id: string;
        campaign_name: string;
        enrolled_at: string;
        next_trigger_at?: string;
    }>;
}

export interface UpsertContactInput {
    phone?: string;
    email?: string;
    first_name?: string;
    last_name?: string;
    marketing_consent?: boolean;
    next_due_at?: string;
    last_service_at?: string;
    note?: string;
    tags?: string[];
    custom_fields?: Record<string, unknown>;
    campaign_ids?: string[];
    remove_campaign_ids?: string[];
    is_recurrent?: boolean;
    recurrent_interval_value?: number;
    recurrent_interval_unit?: "days" | "months" | "years";
}

export interface ListContactsParams {
    search?: string;
    limit?: number;
    offset?: number;
    has_phone?: boolean;
    marketing_consent?: boolean;
    is_recurrent?: boolean;
    next_due_before?: string;
    next_due_after?: string;
    sort_by?: "created_at" | "updated_at" | "next_due_at" | "first_name";
    sort_order?: "asc" | "desc";
}

export interface GetContactParams {
    contact_id?: string;
    phone?: string;
    email?: string;
}

export interface SendMessageInput {
    contact_id: string;
    body: string;
    idempotency_key?: string;
}

export interface PreviewMessageInput {
    contact_id: string;
    template_id?: string;
    template_text?: string;
    channel?: "sms" | "email";
}

export interface MessagePreview {
    channel: "sms" | "email";
    text: string;
    /** SMS only, otherwise null. */
    sms: {
        segments: number;
        encoding: "GSM-7" | "UCS-2";
        length: number;
        per_segment: number;
        /** Characters that force UCS-2. Empty for GSM-7. */
        non_gsm_characters: string[];
        lookalikes_replaced: boolean;
        too_long: boolean;
        max_length: number;
    } | null;
    /** Variables with no data for this contact: they render as nothing. */
    missing_variables: string[];
    /** Placeholders that are not variables: they go out as literal text. */
    unknown_variables: string[];
}

export type MessageStatus = "queued" | "sent" | "delivered" | "failed" | "received";

export interface Message {
    id: string;
    contact_id: string | null;
    campaign_id: string | null;
    direction: "outbound" | "inbound";
    channel: "sms" | "email";
    status: MessageStatus;
    address: string | null;
    body: string;
    parts: number;
    /** Read from sent_at by the API, so a billed message can still be `failed`. */
    billed: boolean;
    error_code: string | null;
    created_at: string;
    sent_at: string | null;
    delivered_at: string | null;
    failed_at: string | null;
}

export interface ListMessagesParams {
    message_id?: string;
    contact_id?: string;
    status?: MessageStatus;
    limit?: number;
    offset?: number;
}

const MESSAGE_STATUS_TEXT: Record<MessageStatus, string> = {
    queued: "queued, not yet with the carrier",
    sent: "sent, no delivery receipt yet",
    delivered: "delivered",
    failed: "failed",
    received: "received",
};

type ApiResponse<T> = {
    success: boolean;
    error?: {
        code: string;
        message: string;
        details?: Record<string, unknown>;
    };
} & Partial<T>;

export class RemindloClient {
    constructor(private apiKey: string) {}

    private async request<T>(
        endpoint: string,
        options: RequestInit = {}
    ): Promise<ApiResponse<T>> {
        let response: Response;

        try {
            response = await fetch(`${API_BASE}${endpoint}`, {
                ...options,
                headers: {
                    "x-api-key": this.apiKey,
                    "Content-Type": "application/json",
                    ...options.headers,
                },
            });
        } catch (error) {
            // Network error (connection refused, timeout, DNS failure)
            return {
                success: false,
                error: {
                    code: "NETWORK_ERROR",
                    message:
                        error instanceof Error
                            ? `Network error: ${error.message}`
                            : "Failed to connect to Remindlo API",
                },
            } as ApiResponse<T>;
        }

        try {
            const data = await response.json();
            return data as ApiResponse<T>;
        } catch {
            // Non-JSON response (HTML error page, etc.)
            return {
                success: false,
                error: {
                    code: "INVALID_RESPONSE",
                    message: `API returned non-JSON response (HTTP ${response.status})`,
                },
            } as ApiResponse<T>;
        }
    }

    async listCampaigns(): Promise<{ content: Array<{ type: string; text: string }> }> {
        const data = await this.request<{ campaigns: Campaign[] }>("/campaigns");

        if (!data.success) {
            return {
                content: [
                    {
                        type: "text",
                        text: `Error: ${data.error?.message || "Failed to list campaigns"}`,
                    },
                ],
            };
        }

        const campaigns = data.campaigns || [];
        if (campaigns.length === 0) {
            return {
                content: [
                    {
                        type: "text",
                        text: "No campaigns found. Create a campaign in the Remindlo dashboard first.",
                    },
                ],
            };
        }

        const formatted = campaigns
            .map(
                (c) =>
                    `- ${c.name} (ID: ${c.id}, Status: ${c.status}${
                        c.template_id ? `, Template ID: ${c.template_id}` : ""
                    })`
            )
            .join("\n");

        return {
            content: [
                {
                    type: "text",
                    text: `Found ${campaigns.length} campaign(s):\n\n${formatted}`,
                },
            ],
        };
    }

    async upsertContact(
        input: UpsertContactInput
    ): Promise<{ content: Array<{ type: string; text: string }> }> {
        const data = await this.request<{
            contact_id: string;
            action: string;
            contact: Contact;
            enrollments?: Array<{ campaign_id: string; status: string; reason?: string }>;
            removals?: Array<{
                campaign_id: string;
                status: string;
                reason?: string;
                queued_messages_deleted?: number;
            }>;
        }>("/contacts", {
            method: "POST",
            body: JSON.stringify(input),
        });

        if (!data.success) {
            return {
                content: [
                    {
                        type: "text",
                        text: `Error: ${data.error?.message || "Failed to upsert contact"}${
                            data.error?.details
                                ? `\nDetails: ${JSON.stringify(data.error.details)}`
                                : ""
                        }`,
                    },
                ],
            };
        }

        const contact = data.contact;
        if (!contact) {
            return {
                content: [{ type: "text", text: "Error: No contact data in response" }],
            };
        }

        let text = `Contact ${data.action || "saved"}: ${contact.first_name || ""} ${
            contact.last_name || ""
        }`.trim();
        text += `\nID: ${data.contact_id}`;

        if (contact.phone) {
            text += `\nPhone: ${contact.phone}`;
        }
        if (contact.email) {
            text += `\nEmail: ${contact.email}`;
        }
        if (contact.is_recurrent && contact.recurrent_interval_value && contact.recurrent_interval_unit) {
            text += `\nRecurs every ${contact.recurrent_interval_value} ${contact.recurrent_interval_unit}`;
        }

        if (data.enrollments && data.enrollments.length > 0) {
            text += "\n\nCampaign enrollments:";
            for (const e of data.enrollments) {
                text += `\n- ${e.campaign_id}: ${e.status}`;
                if (e.reason) {
                    text += ` (${e.reason})`;
                }
            }
        }

        if (data.removals && data.removals.length > 0) {
            text += "\n\nRemoved from campaigns:";
            for (const r of data.removals) {
                text += `\n- ${r.campaign_id}: ${r.status}`;
                if (r.reason) text += ` (${r.reason})`;
                if (r.queued_messages_deleted) {
                    text += `, ${r.queued_messages_deleted} waiting reminder(s) cancelled`;
                }
            }
            if (data.removals.some((r) => r.status === "removed")) {
                text +=
                    "\nCalendar sync can enrol this contact again on its next appointment while a campaign has auto-enrol on.";
            }
        }

        return {
            content: [{ type: "text", text }],
        };
    }

    async getContact(
        params: GetContactParams
    ): Promise<{ content: Array<{ type: string; text: string }> }> {
        let endpoint = "/contacts";

        if (params.contact_id) {
            endpoint = `/contacts/${params.contact_id}`;
        } else if (params.phone) {
            endpoint = `/contacts?phone=${encodeURIComponent(params.phone)}`;
        } else if (params.email) {
            endpoint = `/contacts?email=${encodeURIComponent(params.email)}`;
        } else {
            return {
                content: [
                    {
                        type: "text",
                        text: "Error: Please provide contact_id, phone, or email to lookup a contact.",
                    },
                ],
            };
        }

        const data = await this.request<{ contact: Contact }>(endpoint);

        if (!data.success) {
            return {
                content: [
                    {
                        type: "text",
                        text: `Error: ${data.error?.message || "Contact not found"}`,
                    },
                ],
            };
        }

        const contact = data.contact;
        if (!contact) {
            return {
                content: [{ type: "text", text: "Error: No contact data in response" }],
            };
        }
        return {
            content: [
                {
                    type: "text",
                    text: this.formatContact(contact),
                },
            ],
        };
    }

    async listContacts(
        params: ListContactsParams
    ): Promise<{ content: Array<{ type: string; text: string }> }> {
        const queryParams = new URLSearchParams();

        if (params.search) queryParams.set("search", params.search);
        if (params.limit) queryParams.set("limit", String(params.limit));
        if (params.offset) queryParams.set("offset", String(params.offset));
        if (params.has_phone !== undefined)
            queryParams.set("has_phone", String(params.has_phone));
        if (params.marketing_consent !== undefined)
            queryParams.set("marketing_consent", String(params.marketing_consent));
        if (params.is_recurrent !== undefined)
            queryParams.set("is_recurrent", String(params.is_recurrent));
        if (params.next_due_before)
            queryParams.set("next_due_before", params.next_due_before);
        if (params.next_due_after)
            queryParams.set("next_due_after", params.next_due_after);
        if (params.sort_by) queryParams.set("sort_by", params.sort_by);
        if (params.sort_order) queryParams.set("sort_order", params.sort_order);

        const query = queryParams.toString();
        const endpoint = query ? `/contacts?${query}` : "/contacts";

        const data = await this.request<{
            contacts: Contact[];
            pagination: { total: number; limit: number; offset: number; has_more: boolean };
        }>(endpoint);

        if (!data.success) {
            return {
                content: [
                    {
                        type: "text",
                        text: `Error: ${data.error?.message || "Failed to list contacts"}`,
                    },
                ],
            };
        }

        const contacts = data.contacts || [];
        const pagination = data.pagination || { total: contacts.length, limit: 50, offset: 0, has_more: false };

        if (contacts.length === 0) {
            return {
                content: [
                    {
                        type: "text",
                        text: "No contacts found matching your criteria.",
                    },
                ],
            };
        }

        const contactList = contacts
            .map((c) => {
                const name = `${c.first_name || ""} ${c.last_name || ""}`.trim() || "Unknown";
                // The ID is what get_contact and send_message take, so a
                // contact picked from this list must be usable as-is.
                let line = `- ${name} (ID: ${c.id})`;
                if (c.phone) line += ` | ${c.phone}`;
                if (c.email) line += ` | ${c.email}`;
                return line;
            })
            .join("\n");

        let text = `Found ${pagination.total} contact(s)`;
        if (pagination.has_more) {
            text += ` (showing ${contacts.length})`;
        }
        text += `:\n\n${contactList}`;

        if (pagination.has_more) {
            text += `\n\nUse offset=${
                pagination.offset + pagination.limit
            } to see more.`;
        }

        return {
            content: [{ type: "text", text }],
        };
    }

    async sendMessage(
        input: SendMessageInput
    ): Promise<{ content: Array<{ type: string; text: string }> }> {
        const data = await this.request<{
            message_id: string;
            status: string;
            contact_id: string;
            parts: number;
            channel: string;
            replayed?: boolean;
        }>("/messages", {
            method: "POST",
            body: JSON.stringify(input),
        });

        if (!data.success) {
            return {
                content: [
                    {
                        type: "text",
                        text: `Error: ${data.error?.message || "Failed to send message"}`,
                    },
                ],
            };
        }

        const headline = data.replayed
            ? "No new SMS was sent: this idempotency_key was already used for the same message, which is shown below."
            : "SMS accepted for sending.";

        return {
            content: [
                {
                    type: "text",
                    text: `${headline}\nMessage ID: ${data.message_id}\nStatus: ${data.status || "queued"}\nSMS parts: ${data.parts ?? "unknown"}\nTo check delivery, call list_messages with this message_id.`,
                },
            ],
        };
    }

    /** Renders a template for one contact, with its SMS cost. Sends nothing. */
    async previewMessage(
        input: PreviewMessageInput
    ): Promise<{ content: Array<{ type: string; text: string }> }> {
        const data = await this.request<{
            preview: MessagePreview;
            contact: { id: string; name: string | null; has_phone: boolean };
        }>("/messages/preview", {
            method: "POST",
            body: JSON.stringify(input),
        });

        if (!data.success) {
            return {
                content: [
                    {
                        type: "text",
                        text: `Error: ${data.error?.message || "Failed to preview message"}`,
                    },
                ],
            };
        }

        if (!data.preview) {
            return {
                content: [{ type: "text", text: "Error: No preview data in response" }],
            };
        }

        let text = this.formatPreview(data.preview, data.contact?.name || "this contact");
        if (data.contact?.has_phone === false && data.preview.channel === "sms") {
            text += "\nThis contact has no phone number, so no SMS would actually go to them.";
        }
        return { content: [{ type: "text", text }] };
    }

    private formatPreview(p: MessagePreview, contactLabel: string): string {
        const lines = [
            `Preview for ${contactLabel} (nothing was sent):`,
            "",
            p.text || "(empty message)",
            "",
        ];
        if (p.sms) {
            const s = p.sms;
            const alphabet = s.encoding === "GSM-7" ? "standard SMS alphabet" : "Unicode (UCS-2)";
            lines.push(
                `${s.segments} SMS credit${s.segments === 1 ? "" : "s"} · ${s.length} characters · ${alphabet} · up to ${s.per_segment} per segment`
            );
            if (s.non_gsm_characters.length > 0) {
                lines.push(`Unicode because of: ${s.non_gsm_characters.slice(0, 10).join(" ")}`);
            }
            if (s.lookalikes_replaced) {
                lines.push("Curly quotes or dashes were swapped for plain ones, which made it cheaper.");
            }
            if (s.too_long) {
                lines.push(`Over ${s.max_length} characters: this SMS would not be sent.`);
            }
        }
        if (p.missing_variables.length > 0) {
            lines.push(`Empty for this contact (left out of the text): ${p.missing_variables.join(", ")}`);
        }
        if (p.unknown_variables.length > 0) {
            const names = p.unknown_variables.map((v) => `{{${v}}}`).join(", ");
            lines.push(`Not a known variable (would go out as written): ${names}`);
        }
        return lines.join("\n");
    }

    /**
     * One message (message_id) or a filtered page of them, newest first.
     * The default page is smaller than the REST API's 50, as on the remote
     * server: every message is several lines in chat.
     */
    async listMessages(
        params: ListMessagesParams
    ): Promise<{ content: Array<{ type: string; text: string }> }> {
        let endpoint: string;
        if (params.message_id) {
            endpoint = `/messages/${encodeURIComponent(params.message_id)}`;
        } else {
            const queryParams = new URLSearchParams();
            if (params.contact_id) queryParams.set("contact_id", params.contact_id);
            if (params.status) queryParams.set("status", params.status);
            queryParams.set("limit", String(params.limit ?? 20));
            if (params.offset) queryParams.set("offset", String(params.offset));
            endpoint = `/messages?${queryParams.toString()}`;
        }

        const data = await this.request<{
            message: Message;
            messages: Message[];
            pagination: { total: number; limit: number; offset: number; has_more: boolean };
        }>(endpoint);

        if (!data.success) {
            return {
                content: [
                    {
                        type: "text",
                        text: `Error: ${data.error?.message || "Failed to list messages"}`,
                    },
                ],
            };
        }

        if (params.message_id) {
            return {
                content: [
                    {
                        type: "text",
                        text: data.message
                            ? this.formatMessage(data.message)
                            : "Error: No message data in response",
                    },
                ],
            };
        }

        const messages = data.messages || [];
        if (messages.length === 0) {
            return {
                content: [{ type: "text", text: "No messages found matching your criteria." }],
            };
        }

        const pagination = data.pagination;
        let text = `Found ${pagination?.total ?? messages.length} message(s)`;
        if (pagination?.has_more) text += ` (showing ${messages.length})`;
        text += `:\n\n${messages.map((m) => this.formatMessage(m)).join("\n\n")}`;
        if (pagination?.has_more) {
            text += `\n\nUse offset=${pagination.offset + pagination.limit} to see more.`;
        }

        return { content: [{ type: "text", text }] };
    }

    private formatMessage(m: Message): string {
        // Message times are exact instants, so midnight keeps its time here.
        const when = (iso: string) => this.formatTimestamp(iso, false);
        const inbound = m.direction === "inbound";

        let text = `Message ${m.id}`;
        text += `\nStatus: ${MESSAGE_STATUS_TEXT[m.status] ?? m.status}`;
        if (m.error_code) text += ` (error ${m.error_code})`;
        text += `\n${inbound ? "From" : "To"}: ${m.address ?? "unknown"}`;
        if (m.contact_id) text += ` (contact ${m.contact_id})`;
        text += `\nCreated: ${when(m.created_at)}`;
        if (m.sent_at) text += `\nSent: ${when(m.sent_at)}`;
        if (m.delivered_at) text += `\nDelivered: ${when(m.delivered_at)}`;
        if (m.failed_at) text += `\nFailed: ${when(m.failed_at)}`;
        if (m.channel === "sms" && !inbound) {
            text += `\nBilled: ${m.billed ? `yes, ${m.parts} SMS segment(s)` : "no"}`;
        }
        const source = m.campaign_id
            ? `campaign ${m.campaign_id}`
            : inbound
              ? "reply"
              : "one-off message";
        text += `\nSource: ${source}`;
        text += `\nText: ${m.body}`;
        return text;
    }

    /**
     * Reduce a raw ISO timestamp to something easier to skim in the
     * Claude Desktop chat. The npm package runs locally without DB
     * access, so unlike the cloud MCP server it can't fetch the
     * tenant's time zone / country prefix and render in their locale.
     * Best we can do is:
     *   - midnight UTC → date only ("2026-03-15") [the legacy all-day shape]
     *   - otherwise    → date + time + UTC marker ("2026-03-15 14:30 UTC")
     * Falls back to the raw string on parse failure — never blank.
     *
     * Note: post-PR-1 sync stores all-day events at midnight-tenant-TZ
     * rather than midnight-UTC, so for non-UTC tenants those will
     * render as e.g. "2026-03-14 15:00 UTC" (Tokyo) instead of date-only.
     * Mildly ugly but unambiguous; fixing properly needs the API to
     * expose tenant locale.
     */
    private formatTimestamp(iso: string, midnightIsAllDay = true): string {
        const m = iso.match(
            /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):\d{2}(?:\.\d+)?(Z|[+-]\d{2}:\d{2})?$/,
        );
        if (!m) return iso;
        const [, date, hh, mm] = m;
        if (midnightIsAllDay && hh === "00" && mm === "00") return date;
        return `${date} ${hh}:${mm} UTC`;
    }

    private formatContact(contact: Contact): string {
        let text = `Contact: ${contact.first_name || ""} ${contact.last_name || ""}`.trim();
        text += `\nID: ${contact.id}`;

        if (contact.phone) text += `\nPhone: ${contact.phone}`;
        if (contact.email) text += `\nEmail: ${contact.email}`;
        if (contact.marketing_consent !== undefined) {
            text += `\nMarketing consent: ${contact.marketing_consent ? "Yes" : "No"}`;
        }
        if (contact.next_due_at) text += `\nNext due: ${this.formatTimestamp(contact.next_due_at)}`;
        if (contact.last_service_at) text += `\nLast service: ${this.formatTimestamp(contact.last_service_at)}`;
        if (contact.is_recurrent && contact.recurrent_interval_value && contact.recurrent_interval_unit) {
            text += `\nRecurs every ${contact.recurrent_interval_value} ${contact.recurrent_interval_unit}`;
        }
        if (contact.note) text += `\nNote: ${contact.note}`;
        if (contact.tags && contact.tags.length > 0) {
            text += `\nTags: ${contact.tags.join(", ")}`;
        }

        if (contact.campaigns && contact.campaigns.length > 0) {
            text += "\n\nEnrolled campaigns:";
            for (const c of contact.campaigns) {
                text += `\n- ${c.campaign_name} (enrolled: ${this.formatTimestamp(c.enrolled_at)})`;
                if (c.next_trigger_at) {
                    text += ` | next trigger: ${this.formatTimestamp(c.next_trigger_at)}`;
                }
            }
        }

        return text;
    }
}
