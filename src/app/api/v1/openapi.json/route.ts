import { NextResponse, type NextRequest } from "next/server";
import { CATEGORIES, DESTINATIONS, UNITS, ALL_REASONS, WEBHOOK_EVENTS } from "@/lib/domain";

export const dynamic = "force-dynamic";

/** Machine-readable description of the integration API. Public: it contains no data. */
export function GET(req: NextRequest) {
  const range = [
    { name: "days", in: "query", schema: { type: "integer", default: 30 }, description: "Length of the period ending at `to` (or now)." },
    { name: "from", in: "query", schema: { type: "string", format: "date-time" } },
    { name: "to", in: "query", schema: { type: "string", format: "date-time" } },
    { name: "vesselId", in: "query", schema: { type: "string" } }
  ];
  const ok = (description: string) => ({ "200": { description }, "401": { description: "Missing or invalid API key" } });
  return NextResponse.json({
    openapi: "3.0.3",
    info: {
      title: "FerryWaste API", version: "1.0.0",
      description: `Food & beverage waste tracking for ferries. Authenticate with an API key from Integrations in the app, sent as X-API-Key. Errors have the shape {"error":{"code","message"}}. Webhook events: ${WEBHOOK_EVENTS.join(", ")}; each delivery is signed in X-FerryWaste-Signature as sha256=<HMAC-SHA256 of the raw body with the webhook secret>.`
    },
    servers: [{ url: `${req.nextUrl.origin}/api/v1` }],
    security: [{ apiKey: [] }],
    components: {
      securitySchemes: { apiKey: { type: "apiKey", in: "header", name: "X-API-Key" } },
      schemas: {
        WasteInput: {
          type: "object", required: ["outletId", "category", "quantity"],
          properties: {
            outletId: { type: "string", description: "From GET /vessels" },
            category: { type: "string", enum: CATEGORIES },
            quantity: { type: "number", exclusiveMinimum: 0 },
            unit: { type: "string", enum: UNITS, default: "kg" },
            tareKg: { type: "number", description: "Container weight to subtract" },
            reason: { type: "string", enum: ALL_REASONS },
            destination: { type: "string", enum: DESTINATIONS, description: "Defaults to the organisation setting" },
            productId: { type: "string" },
            notes: { type: "string", maxLength: 500 },
            occurredAt: { type: "string", format: "date-time", description: "Defaults to now" },
            clientId: { type: "string", description: "Idempotency key: resending the same clientId never creates a duplicate" }
          }
        },
        VoyageInput: {
          type: "object", required: ["vesselId", "reference", "departurePort", "arrivalPort", "departureAt"],
          properties: {
            vesselId: { type: "string" }, reference: { type: "string", description: "Unique per vessel; resending updates the voyage" },
            departurePort: { type: "string" }, arrivalPort: { type: "string" },
            departureAt: { type: "string", format: "date-time" }, arrivalAt: { type: "string", format: "date-time" },
            pax: { type: "integer", description: "Passengers on board" }, covers: { type: "integer", description: "Guests served (meals)" },
            revenue: { type: "number", description: "Food & beverage revenue" }
          }
        }
      }
    },
    paths: {
      "/vessels": { get: { summary: "Vessels with their outlets", responses: ok("Vessels") } },
      "/products": { get: { summary: "Products", responses: ok("Products") } },
      "/waste": {
        get: { summary: "List waste entries, newest first", parameters: [...range, { name: "limit", in: "query", schema: { type: "integer", default: 200, maximum: 1000 } }], responses: ok("Entries and a `next` cursor") },
        post: { summary: "Register waste", requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/WasteInput" } } } }, responses: { "201": { description: "Created" }, "200": { description: "Already registered with this clientId" }, "422": { description: "Validation failed" } } }
      },
      "/waste/{id}": { delete: { summary: "Remove an entry", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "204": { description: "Removed" }, "404": { description: "Not found" } } } },
      "/voyages": {
        get: { summary: "List voyages", parameters: range, responses: ok("Voyages") },
        post: { summary: "Create or update a voyage (matched on vesselId + reference)", requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/VoyageInput" } } } }, responses: { "200": { description: "Saved" }, "422": { description: "Validation failed" } } }
      },
      "/kpis": { get: { summary: "KPIs, daily trend and breakdowns", parameters: range, responses: ok("KPIs") } },
      "/exports/{kind}": {
        get: {
          summary: "CSV export", responses: ok("text/csv"),
          parameters: [{ name: "kind", in: "path", required: true, schema: { type: "string", enum: ["entries", "flw", "marpol", "finance"] } }, ...range, { name: "excel", in: "query", schema: { type: "string", enum: ["1"] }, description: "Semicolons and decimal commas for Swedish Excel" }]
        }
      }
    }
  });
}
