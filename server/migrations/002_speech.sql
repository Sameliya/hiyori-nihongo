-- A source is a published voice key, not a learner's recording or arbitrary input.
-- Distinct roles, pronunciation corrections, engine upgrades and rates are distinct renders.
CREATE TABLE public.speech_cache (
    cache_key text PRIMARY KEY CHECK (cache_key ~ '^[0-9a-f]{64}$'),
    engine text NOT NULL,
    voice text NOT NULL CHECK (voice IN ('nise','kohaku','mao')),
    voice_version text NOT NULL,
    style_id bigint NOT NULL,
    speed_x100 smallint NOT NULL CHECK (speed_x100 IN (80,100)),
    frames integer NOT NULL CHECK (frames BETWEEN 1 AND 7938000),
    audio_sha256 text NOT NULL CHECK (audio_sha256 ~ '^[0-9a-f]{64}$'),
    wav bytea NOT NULL CHECK (
        octet_length(wav) BETWEEN 46 AND 16777216
        AND substring(wav FROM 1 FOR 4) = decode('52494646','hex')
        AND substring(wav FROM 9 FOR 4) = decode('57415645','hex')
    ),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX speech_cache_created ON public.speech_cache(created_at);
-- One entry per course sentence or passage and selected voice/rate. Reusing
-- a sentence never requires storing the entire passage a second time.
CREATE TABLE public.speech_clips (
    clip_id text NOT NULL CHECK (clip_id ~ '^[0-9a-f]{64}$'),
    voice text NOT NULL CHECK (voice IN ('nise','kohaku','mao')),
    speed_x100 smallint NOT NULL CHECK (speed_x100 IN (80,100)),
    segment integer NOT NULL CHECK (segment >= 0),
    cache_key text NOT NULL REFERENCES public.speech_cache(cache_key) ON DELETE CASCADE,
    PRIMARY KEY(clip_id, voice, speed_x100, segment)
);
CREATE INDEX speech_clips_cache_key ON public.speech_clips(cache_key);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.speech_cache, public.speech_clips TO ja_app;
