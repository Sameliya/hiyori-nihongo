-- Application IDs are opaque. Millisecond timestamps and versions round-trip as JS safe integers.
CREATE TABLE public.accounts (
    id text PRIMARY KEY CHECK (length(id) = 22),
    proof text NOT NULL UNIQUE CHECK (length(proof) = 64),
    version bigint NOT NULL DEFAULT 0 CHECK (version BETWEEN 0 AND 9007199254740991),
    changed bigint NOT NULL,
    op text,
    checksum text
);
CREATE TABLE public.sessions (
    secret text PRIMARY KEY CHECK (length(secret) = 64),
    owner text NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    expires bigint NOT NULL,
    login_order bigint GENERATED ALWAYS AS IDENTITY
);
CREATE INDEX sessions_owner ON public.sessions(owner, expires DESC, login_order DESC);
CREATE INDEX sessions_expires ON public.sessions(expires);
CREATE TABLE public.revocations (
    credential text PRIMARY KEY CHECK (length(credential) = 64),
    session text NOT NULL UNIQUE REFERENCES public.sessions(secret) ON DELETE CASCADE
);
-- At most 64 client-encrypted sections per account. No recovery keys or plaintext answers.
CREATE TABLE public.parts (
    owner text NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    slot smallint NOT NULL CHECK (slot >= 0 AND slot < 64),
    version bigint NOT NULL CHECK (version > 0),
    cipher text NOT NULL CHECK (octet_length(cipher) BETWEEN 40 AND 10485760),
    PRIMARY KEY(owner,slot)
);
CREATE TABLE public.devices (
    session text NOT NULL REFERENCES public.sessions(secret) ON DELETE CASCADE,
    platform text NOT NULL CHECK (platform IN ('ios','android')),
    installation text PRIMARY KEY,
    token text NOT NULL CHECK (octet_length(token) BETWEEN 16 AND 4096),
    updated bigint NOT NULL
);
-- Keep the index smaller than a B-tree page even for a 4096-byte provider token.
-- Token comparisons in the service still use the entire value.
CREATE UNIQUE INDEX devices_token ON public.devices (md5(token));
CREATE INDEX devices_session ON public.devices(session);
CREATE TABLE public.push_latest (
    installation text PRIMARY KEY REFERENCES public.devices(installation) ON DELETE CASCADE,
    at bigint NOT NULL
);
-- The '*' row counts requests across accounts, including deleted accounts.
CREATE TABLE public.usage (
    owner text NOT NULL,
    kind text NOT NULL,
    stamp bigint NOT NULL,
    used integer NOT NULL CHECK (used >= 0),
    PRIMARY KEY(owner,kind,stamp)
);
CREATE INDEX usage_day ON public.usage(stamp);
-- Keep anonymous pilot material separate from accounts. Payload order matters for duplicate reports.
CREATE TABLE public.pilot_records (
    id text PRIMARY KEY,
    writer text NOT NULL UNIQUE,
    registered bigint NOT NULL,
    anchor bigint NOT NULL,
    expires bigint NOT NULL,
    revision bigint NOT NULL CHECK (revision >= 0),
    payload text NOT NULL CHECK (jsonb_typeof(payload::jsonb) = 'object')
);
CREATE INDEX pilot_expires ON public.pilot_records(expires);
CREATE TABLE public.pilot_erased (
    id text PRIMARY KEY,
    expires bigint NOT NULL
);
CREATE INDEX pilot_erased_expires ON public.pilot_erased(expires);
GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.accounts, public.sessions, public.revocations, public.parts,
    public.devices, public.push_latest, public.usage, public.pilot_records, public.pilot_erased
TO ja_app;
GRANT USAGE ON SEQUENCE public.sessions_login_order_seq TO ja_app;
