# Twiggy Genie

A Swiggy-style food delivery commerce platform with a **remote authenticated MCP server** (Streamable HTTP at `/mcp`), a **Genie** web agent UI built with the Vercel AI SDK, **code-level safety guardrails**, and an end-to-end **M6 evaluation suite**.

## Project Structure

```text
twiggy-genie/
├── data/               # 120 restaurants (R001–R120), 3,000 dishes (D0001–D3000), 40 eval intents
├── backend/            # Express API + Prisma (PostgreSQL) + Streamable HTTP /mcp + /api/chat
├── frontend/           # React + Vite + Tailwind CSS + Vercel AI SDK useChat UI
├── evals/              # End-to-end M6 evaluation runner against data/intents.json
├── README.md
└── ARCHITECTURE.md
```

## Quick Start (Local)

### 1. Environment Variables

Ensure `.env` is configured (see [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example)):

- `DATABASE_URL` — PostgreSQL connection string (Neon or Supabase)
- `JWT_SECRET` — long random string for signing JWTs
- `GOOGLE_GENERATIVE_AI_API_KEY` — Google AI Studio key for `gemini-2.5-flash` (or optional `GROQ_API_KEY`)
- `MCP_SERVER_URL` — `http://localhost:4000/mcp` locally

### 2. Backend Setup

```bash
cd backend
npm install
npx prisma generate
npx prisma db push
npm run seed          # Idempotently seeds 120 restaurants & 3,000 dishes
npm run dev           # Starts API + /mcp + /api/chat on http://localhost:4000
```

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev           # Starts Vite UI on http://localhost:5173
```

### 4. Run Guardrail Unit Tests (M5)

```bash
cd backend
npm test
```

## Obtaining an Eval JWT Token (`POST /api/eval/token`)

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{ "token": "<jwt>" }
```

Use the returned JWT as `Authorization: Bearer <token>` on `/mcp` and `/api/*`.

## Connecting MCP Clients

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

1. Select **Streamable HTTP** transport.
2. URL: `http://localhost:4000/mcp` (or `https://<your-render-app>.onrender.com/mcp`).
3. Header: `Authorization: Bearer <token>`.

### Cursor / Claude Desktop

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

## Running the M6 Evaluation Suite

With the backend running and database seeded:

```bash
cd backend
npm run eval                 # Runs all 40 intents from data/intents.json
# or limit to 25:
npx tsx ../evals/run.ts --limit 25
```

Results are printed as a Markdown table and saved to `evals/results.json`.

### M6 Eval Results

_Run `npm run eval` against your live database and LLM key to populate this table with verified run metrics._

## Deployment

- **Backend (Render):** Free Node Web Service with `DATABASE_URL`, `JWT_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY`, `FRONTEND_URL`, and `MCP_SERVER_URL=https://<your-render-app>.onrender.com/mcp`. Build command: `npm install && npx prisma generate && npm run build`. Start command: `npm start`.
- **Frontend (Vercel):** Free Hobby plan with `VITE_API_URL=https://<your-render-app>.onrender.com`.
