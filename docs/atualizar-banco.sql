-- Atualiza um banco da versão antiga do Power Cards pra versão com editor, moedas e bounties.
-- Pode rodar mais de uma vez: o que já existe é pulado.
-- (O jeito normal é `npm run db:push`; este SQL é pra colar no SQL Editor do Neon quando não der.)

ALTER TABLE users ADD COLUMN IF NOT EXISTS coins integer NOT NULL DEFAULT 0;

ALTER TABLE cards ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT now();

ALTER TABLE pack_opens ADD COLUMN IF NOT EXISTS paid_with text NOT NULL DEFAULT 'free';
CREATE INDEX IF NOT EXISTS pack_opens_user_date_idx ON pack_opens (user_id, opened_date);

CREATE TABLE IF NOT EXISTS card_images (
  id serial PRIMARY KEY,
  mime_type text NOT NULL,
  data_base64 text NOT NULL,
  created_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id serial PRIMARY KEY,
  user_id integer NOT NULL,
  amount integer NOT NULL,
  reason text NOT NULL,
  source text NOT NULL,
  idempotency_key text,
  created_at timestamp DEFAULT now(),
  CONSTRAINT coin_transactions_idempotency_key_unique UNIQUE (idempotency_key)
);
CREATE INDEX IF NOT EXISTS coin_tx_user_idx ON coin_transactions (user_id);

CREATE TABLE IF NOT EXISTS bounties (
  id serial PRIMARY KEY,
  creator_id integer NOT NULL,
  hunter_id integer,
  title text NOT NULL,
  description text,
  reward integer NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamp DEFAULT now(),
  accepted_at timestamp,
  closed_at timestamp,
  resolution text,
  create_key text,
  CONSTRAINT bounties_create_key_unique UNIQUE (create_key)
);
CREATE INDEX IF NOT EXISTS bounties_status_idx ON bounties (status);
CREATE INDEX IF NOT EXISTS bounties_creator_idx ON bounties (creator_id);

CREATE TABLE IF NOT EXISTS "session" (
  "sid" varchar NOT NULL COLLATE "default",
  "sess" json NOT NULL,
  "expire" timestamp(6) NOT NULL,
  CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");
