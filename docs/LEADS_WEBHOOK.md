# Sending enquiries to the LBE CRM (lead webhook)

For the team that runs the Linga Bhairavi Enterprise website. When someone submits the enquiry form, send it to the CRM. It appears in **Leads** as a new lead, and the sales team follows it up from there.

## Endpoint

```
POST https://<crm-domain>/api/leads/webhook
Authorization: Bearer <secret>
Content-Type: application/json
```

- `<crm-domain>` is the address the CRM is hosted at.
- `<secret>` is the value of `LEADS_WEBHOOK_SECRET` on the CRM host. LBE gives it to you privately. Keep it on your server: never put it in the web page's JavaScript.
- Form-encoded bodies (`application/x-www-form-urlencoded`) are accepted too, with the same field names.

## Fields

| Field | Required | Notes |
|---|---|---|
| `name` | Yes | Person or company that enquired, up to 200 characters |
| `phone` | One of phone / email | Up to 30 characters, any format |
| `email` | One of phone / email | Must be a valid email |
| `company` | No | Up to 200 characters |
| `city` | No | Up to 80 characters |
| `requirement` | No | The message typed in the form, up to 4000 characters |
| `interest` | No | `product`, `service` or `project`. Default `product` |
| `source` | No | Default `website`. Also allowed: `walk_in`, `phone`, `google`, `referral`, `existing_client`, `branch`, `cold_call`, `other` |
| `branch` | No | Branch name, only kept when `source` is `branch` |
| `estValue` | No | Estimated value in rupees, a number |

Any other field is ignored. The sales owner and follow-up date are set by LBE's team, not by the website.

## Example

```bash
curl -X POST https://<crm-domain>/api/leads/webhook \
  -H "Authorization: Bearer <secret>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Kavya Textiles","phone":"98400 12345","city":"Hosur","interest":"project","requirement":"Hydrant system for a new shed"}'
```

## Responses

| Status | Body | Meaning |
|---|---|---|
| `201` | `{"ok":true,"id":42,"number":"LBE/LD/2026-27/0042"}` | Saved |
| `400` | `{"error":"..."}` | The enquiry was not saved. The message says what to fix, e.g. a missing phone and email |
| `401` | `{"error":"Unauthorized"}` | Missing or wrong secret, or the secret is not set on the CRM host |
| `500` | `{"error":"Could not save the enquiry"}` | Problem on the CRM side. Retry later |

Send each enquiry once. A repeated request creates a second lead; the sales team sees a duplicate warning when two open leads share a phone number.
