/**
 * Ordered, append-only migrations. They run automatically on first request
 * (see ./index.ts) so a deploy needs nothing more than DATABASE_URL.
 * Never edit an entry that has shipped: add a new one.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE orgs (
    id text PRIMARY KEY, name text NOT NULL, currency text NOT NULL DEFAULT 'SEK',
    timezone text NOT NULL DEFAULT 'Europe/Stockholm',
    emission_factor double precision NOT NULL DEFAULT 2.5,
    cost_per_kg double precision NOT NULL DEFAULT 60,
    baseline_g double precision NOT NULL DEFAULT 115,
    target_g double precision NOT NULL DEFAULT 60,
    default_destination text NOT NULL DEFAULT 'port_reception',
    is_demo boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE vessels (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    name text NOT NULL, imo text, route_from text, route_to text, pax_capacity integer,
    active boolean NOT NULL DEFAULT true
  );
  CREATE TABLE outlets (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    vessel_id text NOT NULL REFERENCES vessels(id) ON DELETE CASCADE,
    name text NOT NULL, type text NOT NULL, sort integer NOT NULL DEFAULT 0,
    active boolean NOT NULL DEFAULT true
  );
  CREATE TABLE users (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    name text NOT NULL, email text UNIQUE, role text NOT NULL,
    vessel_id text REFERENCES vessels(id) ON DELETE SET NULL,
    password_hash text, pin_hash text, locale text NOT NULL DEFAULT 'sv',
    active boolean NOT NULL DEFAULT true, failed_attempts integer NOT NULL DEFAULT 0,
    locked_until timestamptz, created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE sessions (
    id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    via text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE devices (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    vessel_id text NOT NULL REFERENCES vessels(id) ON DELETE CASCADE,
    label text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE voyages (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    vessel_id text NOT NULL REFERENCES vessels(id) ON DELETE CASCADE,
    reference text NOT NULL, departure_port text NOT NULL, arrival_port text NOT NULL,
    departure_at timestamptz NOT NULL, arrival_at timestamptz,
    pax integer, covers integer, revenue double precision
  );
  CREATE UNIQUE INDEX voyages_vessel_ref ON voyages (vessel_id, reference);
  CREATE INDEX voyages_org_dep ON voyages (org_id, departure_at);
  CREATE TABLE products (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    name text NOT NULL, cost_per_kg double precision, active boolean NOT NULL DEFAULT true
  );
  CREATE TABLE containers (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    name text NOT NULL, tare_kg double precision NOT NULL
  );
  CREATE TABLE waste_entries (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    vessel_id text NOT NULL REFERENCES vessels(id) ON DELETE CASCADE,
    outlet_id text NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
    voyage_id text REFERENCES voyages(id) ON DELETE SET NULL,
    product_id text REFERENCES products(id) ON DELETE SET NULL,
    category text NOT NULL, reason text, destination text NOT NULL,
    quantity double precision NOT NULL, unit text NOT NULL,
    tare_kg double precision NOT NULL DEFAULT 0, weight_kg double precision NOT NULL,
    cost double precision NOT NULL DEFAULT 0, co2e_kg double precision NOT NULL DEFAULT 0,
    notes text, has_photo boolean NOT NULL DEFAULT false,
    occurred_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
    created_by text REFERENCES users(id) ON DELETE SET NULL, created_by_name text,
    source text NOT NULL DEFAULT 'web', client_id text
  );
  CREATE INDEX waste_org_time ON waste_entries (org_id, occurred_at);
  CREATE INDEX waste_vessel_time ON waste_entries (vessel_id, occurred_at);
  CREATE UNIQUE INDEX waste_client_id ON waste_entries (org_id, client_id);
  CREATE TABLE entry_photos (
    entry_id text PRIMARY KEY REFERENCES waste_entries(id) ON DELETE CASCADE,
    org_id text NOT NULL, mime text NOT NULL, data text NOT NULL
  );
  CREATE TABLE api_keys (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    label text NOT NULL, key_hash text NOT NULL UNIQUE, prefix text NOT NULL,
    can_write boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz, revoked_at timestamptz
  );
  CREATE TABLE webhooks (
    id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    url text NOT NULL, events text NOT NULL, secret text NOT NULL,
    active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
    last_status integer, last_delivery_at timestamptz
  );
  `
];
