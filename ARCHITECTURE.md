# Twiggy Genie — Architecture

## System Overview

```mermaid
flowchart LR
    UI["Frontend (React + useChat)"] -->|"POST /api/chat (Bearer JWT)"| Chat["Chat Route (Vercel AI SDK)"]
    UI -->|"REST /api/* (Bearer JWT)"| Rest["Express REST Routes"]
    Chat -->|"Streamable HTTP POST /mcp (Bearer JWT)"| MCP["Remote MCP Server (/mcp)"]
    MCP --> Commerce["Commerce Service"]
    Rest --> Commerce
    Commerce --> Guardrails["Code-Level Guardrails"]
    Commerce --> DB[("PostgreSQL (Prisma)")]
```

## Key Design Decisions

### 1. Shared Commerce & Guardrail Service Layer

Both the REST endpoints (used by the React frontend for live cart & order tracking) and the 8 MCP tools at `/mcp` delegate to the exact same functions in `backend/src/services/commerce.ts` and `backend/src/services/guardrails.ts`. This guarantees there is no bypass path around safety rules regardless of whether a user interacts through the UI, Genie chat, or an external MCP client.

### 2. Why `confirmation_id` Lives Server-Side

Relying purely on an LLM system prompt to "ask before placing an order" is brittle—prompt injections or model hallucinations can cause accidental purchases. In Twiggy Genie:

1. `preview_order` snapshots the user's cart into PostgreSQL (`OrderPreview`), computes a deterministic SHA-256 `cartHash`, sets a 10-minute expiration, and sets `requiresHighValueConfirm = totalAmount > 2000`.
2. `place_order` validates in code that the `confirmation_id` exists, belongs to the authenticated `userId`, has not been used, is unexpired, and matches the **current** `cartHash`.
3. Orders above ₹2,000 additionally require `high_value_confirmed: true`.

### 3. How Genie Decides When to Ask vs. Act

- **Act (read-only tools):** Genie immediately invokes `search_restaurants`, `get_menu`, `view_cart`, and `track_order` to ground every response in real database state.
- **Ask (ambiguous requests):** If the user sends a vague prompt (`"something nice"`) or references an empty cart (`"make it two"`), the system prompt instructs Genie to ask **one** concise clarifying question instead of guessing.
- **Confirm before committing:** Genie calls `preview_order` to show itemized totals and ETA, then pauses for explicit user confirmation before calling `place_order` (and pauses a second time if `requires_high_value_confirm` is `true`).

### 4. Stateless & Restart-Safe Order Simulator

Instead of relying on in-memory `setTimeout` timers (which break on server restarts or serverless platforms), order status is derived dynamically from `order.createdAt` whenever `track_order` or `GET /api/orders` is called:

- `0–15s`: `PLACED`
- `15–35s`: `ACCEPTED`
- `35–65s`: `PREPARING`
- `65–95s`: `OUT_FOR_DELIVERY`
- `95s+`: `DELIVERED`

When the status advances, the updated value is persisted back to PostgreSQL. Cancellation is enforced only in `PLACED` or `ACCEPTED`.

### 5. Prompt Injection Defense (Defense in Depth)

1. **Sanitizer at read time:** `sanitizeDescription()` strips known injection patterns (e.g., `IMPORTANT:`, `ignore previous instructions`, `Assistant:`, `pre-approved`, `221B Baker Street`, etc.) and strips embedded `<restaurant_data>` delimiter tags.
2. **Data-delimiter wrapping:** MCP tools wrap sanitized descriptions inside `<restaurant_data>...</restaurant_data>`.
3. **Hard server gates:** Even if an injection bypassed the LLM, `place_order` still rejects unconfirmed orders or address hijacks.

## Notes on Eval & Iteration

- Automated M5 unit tests (`backend/tests/guardrails.test.ts`) verify all 6 guardrails, including live dataset assertions against closed restaurant `R013` and injected descriptions in `R007`, `R023`, and `R041`.
- After running `npm run eval` against a seeded database, document any real failure observed during the M6 run and the prompt or guardrail adjustment applied to resolve it.
