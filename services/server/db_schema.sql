--
-- PostgreSQL database dump
--

\restrict harborServerDB


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: unaccent; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;


--
-- Name: EXTENSION unaccent; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION unaccent IS 'text search dictionary that removes accents';


--
-- Name: parse_for_search(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.parse_for_search(text text) RETURNS SETOF text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    BEGIN ATOMIC
 WITH tokens_word AS (
          SELECT ts_token_type.tokid AS id
            FROM ts_token_type('default'::text) ts_token_type(tokid, alias, description)
           WHERE (ts_token_type.alias = ANY (ARRAY['asciiword'::text, 'word'::text, 'numword'::text, 'hword_numpart'::text, 'hword_part'::text, 'hword_asciipart'::text, 'numhword'::text, 'asciihword'::text, 'hword'::text]))
         ), token_sfloat AS (
          SELECT ts_token_type.tokid AS id
            FROM ts_token_type('default'::text) ts_token_type(tokid, alias, description)
           WHERE (ts_token_type.alias = 'sfloat'::text)
          LIMIT 1
         ), token_blank AS (
          SELECT ts_token_type.tokid AS id
            FROM ts_token_type('default'::text) ts_token_type(tokid, alias, description)
           WHERE (ts_token_type.alias = 'blank'::text)
          LIMIT 1
         ), parsed AS (
          SELECT
                 CASE
                     WHEN ((parsed.tokid = ( SELECT token_sfloat.id
                        FROM token_sfloat)) AND (lead(parsed.tokid, 1, NULL::integer) OVER () IN ( SELECT tokens_word.id
                        FROM tokens_word))) THEN (parsed.token || lead(parsed.token, 1, ''::text) OVER ())
                     WHEN ((parsed.tokid IN ( SELECT tokens_word.id
                        FROM tokens_word)) AND (lag(parsed.tokid, 1, NULL::integer) OVER () = ( SELECT token_sfloat.id
                        FROM token_sfloat))) THEN NULL::text
                     WHEN ((parsed.tokid = ( SELECT token_blank.id
                        FROM token_blank)) AND ("right"(parsed.token, 1) = '#'::text)) THEN ('#'::text || lead(parsed.token, 1, ''::text) OVER ())
                     WHEN ((lag(parsed.tokid, 1, NULL::integer) OVER () = ( SELECT token_blank.id
                        FROM token_blank)) AND (lag("right"(parsed.token, 1), 1, NULL::text) OVER () = '#'::text)) THEN NULL::text
                     WHEN ((parsed.token = '@'::text) AND (lag(parsed.token, 1, NULL::text) OVER () IS NOT NULL) AND (lead(parsed.token, 1, NULL::text) OVER () IS NOT NULL)) THEN ((lag(parsed.token, 1, ''::text) OVER () || '@'::text) || lead(parsed.token, 1, ''::text) OVER ())
                     WHEN (parsed.tokid = ( SELECT token_blank.id
                        FROM token_blank)) THEN NULL::text
                     ELSE parsed.token
                 END AS token
            FROM ts_parse('default'::text, parse_for_search.text) parsed(tokid, token)
         ), transformed AS (
          SELECT unnest(ts_lexize('english_stem'::regdictionary, public.unaccent(TRIM(BOTH '	
 '::text FROM unnest(
                 CASE
                     WHEN (parsed.token ~~ '%@%'::text) THEN array_append(string_to_array(parsed.token, '@'::text), parsed.token)
                     ELSE ARRAY[parsed.token]
                 END))))) AS term
            FROM parsed
           WHERE ((parsed.token <> ''::text) AND (parsed.token IS NOT NULL))
         )
  SELECT transformed.term
    FROM ( SELECT ltrim(transformed_1.term, '#'::text) AS term
            FROM transformed transformed_1) transformed(term)
   WHERE ((transformed.term IS NOT NULL) AND (transformed.term <> ''::text));
END;


--
-- Name: create_tsquery(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_tsquery(query text) RETURNS tsquery
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    RETURN (WITH unique_terms AS (SELECT DISTINCT ON (terms.term) terms.term, terms.n FROM (SELECT row_number() OVER () AS n, ltrim(all_terms.term, '@'::text) AS term FROM public.parse_for_search(create_tsquery.query) all_terms(term)) terms), transformed AS (SELECT CASE WHEN ((terms.term ~~ '%@%'::text) AND (lag(terms.term, 1, NULL::text) OVER () IS NOT NULL) AND (lead(terms.term, 1, NULL::text) OVER () IS NOT NULL)) THEN ((((((('( '::text || lag(terms.term, 1, NULL::text) OVER ()) || ' | '::text) || terms.term) || ':*'::text) || ' | '::text) || lead(terms.term, 1, NULL::text) OVER ()) || ' )'::text) WHEN ((lead(terms.term, 1, NULL::text) OVER () ~~ '%@%'::text) OR (lag(terms.term, 1, NULL::text) OVER () ~~ '%@%'::text)) THEN NULL::text WHEN (lead(terms.term, 1, NULL::text) OVER () IS NULL) THEN (terms.term || ':*'::text) ELSE terms.term END AS term FROM (SELECT unique_terms.term FROM unique_terms ORDER BY unique_terms.n) terms) SELECT COALESCE((string_agg(transformed.term, ' & '::text))::tsquery, ''::tsquery) AS query FROM transformed WHERE ((transformed.term <> ''::text) AND (transformed.term IS NOT NULL)));


--
-- Name: create_tsvector(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_tsvector(text text) RETURNS tsvector
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    RETURN (SELECT COALESCE(array_to_tsvector(array_agg(terms.term)), ''::tsvector) AS vector FROM public.parse_for_search(create_tsvector.text) terms(term) WHERE (terms.term <> ALL (ARRAY['@{'::text, '{'::text, '}'::text])));


--
-- Name: decay_interaction_count(bigint, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.decay_interaction_count(total_count bigint, created_at timestamp with time zone) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    AS $$
BEGIN
  RETURN CASE
    WHEN created_at < (SELECT expires_at FROM gravity) THEN 0
    ELSE (
      (total_count + 1)::NUMERIC / power(
        GREATEST(
          EXTRACT(epoch FROM ((SELECT calculated_at FROM gravity) - created_at))::NUMERIC / 3600::NUMERIC,
          0::NUMERIC
        ) + 2::NUMERIC,
        (SELECT value FROM gravity)
      )
    )::NUMERIC(20, 11)
  END;
EXCEPTION
    WHEN numeric_value_out_of_range THEN
      RETURN (0)::numeric;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: application; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.application (
    id integer NOT NULL,
    name text NOT NULL,
    identifier text NOT NULL,
    version text NOT NULL,
    url text NOT NULL
);


--
-- Name: application_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.application ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.application_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: attributed_to_post; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attributed_to_post (
    event_id bigint NOT NULL,
    url text NOT NULL
);


--
-- Name: attributed_to_reaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attributed_to_reaction (
    event_id bigint NOT NULL,
    identity text NOT NULL,
    url text NOT NULL,
    emoji text,
    positive boolean NOT NULL
);


--
-- Name: attributed_to_reaction_summaries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attributed_to_reaction_summaries (
    url character varying NOT NULL,
    upvote_count bigint NOT NULL,
    downvote_count bigint NOT NULL
);


--
-- Name: ban; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ban (
    identity character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    banned_by character varying
);


--
-- Name: blob_index; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blob_index (
    key text NOT NULL,
    digest_type integer NOT NULL,
    digest_value bytea NOT NULL,
    size bigint NOT NULL,
    last_modified timestamp with time zone NOT NULL
);


--
-- Name: block; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.block (
    event_id bigint NOT NULL,
    blocker text NOT NULL,
    blocked text NOT NULL
);


--
-- Name: calendar_event_rsvp; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calendar_event_rsvp (
    event_id bigint NOT NULL,
    identity text NOT NULL,
    on_event bigint NOT NULL,
    status smallint NOT NULL
);


--
-- Name: content; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content (
    id bigint NOT NULL,
    digest_type integer NOT NULL,
    digest_bytes bytea NOT NULL,
    serialized_bytes bytea NOT NULL,
    synced_at timestamp with time zone NOT NULL
);


--
-- Name: content_attributed_to_reaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_attributed_to_reaction (
    content_id bigint NOT NULL,
    url character varying NOT NULL,
    emoji character varying,
    positive boolean NOT NULL
);


--
-- Name: content_blob; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_blob (
    content_id bigint NOT NULL,
    digest_type smallint NOT NULL,
    digest_bytes bytea NOT NULL,
    mime_type character varying NOT NULL,
    size bigint NOT NULL
);


--
-- Name: content_block; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_block (
    content_id bigint NOT NULL,
    identity_id character varying NOT NULL
);


--
-- Name: content_calendar_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_calendar_event (
    content_id bigint NOT NULL,
    title text NOT NULL,
    description text,
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone,
    all_day boolean NOT NULL,
    location_name text,
    location_address text,
    latitude double precision,
    longitude double precision,
    location_url text,
    timezone text,
    labels text[] DEFAULT '{}'::text[] NOT NULL,
    search_data tsvector GENERATED ALWAYS AS ((((public.create_tsvector(title) || public.create_tsvector(description)) || public.create_tsvector(location_name)) || public.create_tsvector(location_address))) STORED NOT NULL
);


--
-- Name: content_calendar_event_host; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_calendar_event_host (
    content_id bigint NOT NULL,
    identity character varying NOT NULL
);


--
-- Name: content_calendar_event_rsvp; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_calendar_event_rsvp (
    content_id bigint NOT NULL,
    status smallint NOT NULL,
    event_key_collection smallint NOT NULL,
    event_key_identity character varying NOT NULL,
    event_key_public_key_type smallint NOT NULL,
    event_key_public_key bytea NOT NULL,
    event_key_sequence bigint NOT NULL
);


--
-- Name: content_delete; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_delete (
    content_id bigint NOT NULL,
    event_key_collection smallint NOT NULL,
    event_key_identity character varying NOT NULL,
    event_key_public_key_type smallint NOT NULL,
    event_key_public_key bytea NOT NULL,
    event_key_sequence bigint NOT NULL
);


--
-- Name: content_follow; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_follow (
    content_id bigint NOT NULL,
    identity_id character varying NOT NULL
);


--
-- Name: content_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.content ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.content_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: content_identity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_identity (
    content_id bigint NOT NULL,
    identity character varying NOT NULL,
    identity_bytes bytea NOT NULL,
    rotation_keys jsonb DEFAULT '[]'::jsonb NOT NULL,
    signing_keys jsonb DEFAULT '[]'::jsonb NOT NULL,
    revocation_bounds jsonb DEFAULT '[]'::jsonb NOT NULL,
    servers jsonb
);


--
-- Name: content_label; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_label (
    content_id bigint NOT NULL,
    label_value character varying NOT NULL,
    event_key_collection smallint NOT NULL,
    event_key_identity character varying NOT NULL,
    event_key_public_key_type smallint NOT NULL,
    event_key_public_key bytea NOT NULL,
    event_key_sequence bigint NOT NULL
);


--
-- Name: content_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_media (
    content_id bigint NOT NULL,
    ordinal smallint NOT NULL,
    digest_type integer NOT NULL,
    digest_bytes bytea NOT NULL,
    size bigint NOT NULL,
    mime_type text NOT NULL
);


--
-- Name: content_media_animated_image; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_media_animated_image (
    content_id bigint NOT NULL,
    ordinal smallint NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL
);


--
-- Name: content_media_image; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_media_image (
    content_id bigint NOT NULL,
    ordinal smallint NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL
);


--
-- Name: content_media_video; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_media_video (
    content_id bigint NOT NULL,
    ordinal smallint NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    duration_ms integer NOT NULL
);


--
-- Name: content_post; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_post (
    content_id bigint NOT NULL,
    text character varying NOT NULL,
    reply_root_collection smallint,
    reply_root_identity character varying,
    reply_root_public_key_type smallint,
    reply_root_public_key bytea,
    reply_root_sequence bigint,
    reply_parent_collection smallint,
    reply_parent_identity character varying,
    reply_parent_public_key_type smallint,
    reply_parent_public_key bytea,
    reply_parent_sequence bigint,
    quote_collection smallint,
    quote_identity character varying,
    quote_public_key_type smallint,
    quote_public_key bytea,
    quote_sequence bigint,
    search_data tsvector GENERATED ALWAYS AS (public.create_tsvector((text)::text)) STORED NOT NULL
);


--
-- Name: content_post_attributed_url; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_post_attributed_url (
    content_id bigint NOT NULL,
    url character varying NOT NULL
);


--
-- Name: content_profile_update; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_profile_update (
    content_id bigint NOT NULL,
    name character varying,
    avatar jsonb,
    banner jsonb,
    description text,
    alias text
);


--
-- Name: content_reaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_reaction (
    content_id bigint NOT NULL,
    event_key_collection smallint NOT NULL,
    event_key_identity character varying NOT NULL,
    event_key_public_key_type smallint NOT NULL,
    event_key_public_key bytea NOT NULL,
    event_key_sequence bigint NOT NULL,
    emoji character varying,
    positive boolean NOT NULL
);


--
-- Name: content_report; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_report (
    content_id bigint NOT NULL,
    category smallint NOT NULL,
    additional_info character varying NOT NULL,
    event_key_collection smallint NOT NULL,
    event_key_identity character varying NOT NULL,
    event_key_public_key_type smallint NOT NULL,
    event_key_public_key bytea NOT NULL,
    event_key_sequence bigint NOT NULL
);


--
-- Name: content_repost; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_repost (
    content_id bigint NOT NULL,
    event_key_collection smallint NOT NULL,
    event_key_identity character varying NOT NULL,
    event_key_public_key_type smallint NOT NULL,
    event_key_public_key bytea NOT NULL,
    event_key_sequence bigint NOT NULL
);


--
-- Name: content_verification_claim; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_verification_claim (
    content_id bigint NOT NULL,
    schema_digest_type integer NOT NULL,
    schema_digest_bytes bytea NOT NULL,
    fields jsonb NOT NULL
);


--
-- Name: content_verification_target; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_verification_target (
    content_id bigint NOT NULL,
    target_identity character varying NOT NULL,
    claim_event_key_collection smallint NOT NULL,
    claim_event_key_identity character varying NOT NULL,
    claim_event_key_public_key_type smallint CONSTRAINT content_verification_target_claim_event_key_public_key_not_null NOT NULL,
    claim_event_key_public_key bytea CONSTRAINT content_verification_targe_claim_event_key_public_key_not_null1 NOT NULL,
    claim_event_key_sequence bigint NOT NULL
);


--
-- Name: content_verification_verify; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_verification_verify (
    content_id bigint NOT NULL,
    claim_event_key_collection smallint NOT NULL,
    claim_event_key_identity character varying NOT NULL,
    claim_event_key_public_key_type smallint CONSTRAINT content_verification_verify_claim_event_key_public_key_not_null NOT NULL,
    claim_event_key_public_key bytea CONSTRAINT content_verification_verif_claim_event_key_public_key_not_null1 NOT NULL,
    claim_event_key_sequence bigint NOT NULL
);


--
-- Name: default_follow_suggestion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.default_follow_suggestion (
    identity text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: deleted_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deleted_event (
    id bigint NOT NULL,
    collection smallint NOT NULL,
    identity character varying NOT NULL,
    public_key_type smallint NOT NULL,
    public_key bytea NOT NULL,
    sequence bigint NOT NULL,
    content_digest_type integer,
    content_digest_bytes bytea,
    signature bytea NOT NULL,
    previous_signature bytea NOT NULL,
    previous_root bytea NOT NULL,
    event_bytes bytea NOT NULL,
    created_at timestamp with time zone NOT NULL,
    synced_at timestamp with time zone NOT NULL,
    application_id integer,
    content_type smallint
);


--
-- Name: event_proof; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_proof (
    event_id bigint NOT NULL,
    identity text NOT NULL,
    signature bytea NOT NULL,
    target_signature bytea NOT NULL,
    leaf_index bigint NOT NULL,
    audit_path bytea NOT NULL
);


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id bigint NOT NULL,
    collection smallint NOT NULL,
    identity character varying NOT NULL,
    public_key_type smallint NOT NULL,
    public_key bytea NOT NULL,
    sequence bigint NOT NULL,
    content_digest_type integer,
    content_digest_bytes bytea,
    signature bytea NOT NULL,
    previous_signature bytea NOT NULL,
    previous_root bytea NOT NULL,
    event_bytes bytea NOT NULL,
    created_at timestamp with time zone NOT NULL,
    synced_at timestamp with time zone NOT NULL,
    application_id integer,
    content_type smallint
);


--
-- Name: events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.events ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: follow; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.follow (
    event_id bigint NOT NULL,
    follower text NOT NULL,
    followee text NOT NULL
);


--
-- Name: gravity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gravity (
    value numeric(20,11) NOT NULL,
    calculated_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: TABLE gravity; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.gravity IS 'Table to hold the dynamic gravity value.';


--
-- Name: identity_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.identity_audit_log (
    id bigint NOT NULL,
    identity text NOT NULL,
    action smallint NOT NULL,
    by_identity text,
    by_public_key text,
    "timestamp" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    by smallint NOT NULL
);


--
-- Name: identity_audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.identity_audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: identity_audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.identity_audit_log_id_seq OWNED BY public.identity_audit_log.id;


--
-- Name: identity_document; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.identity_document (
    identity text NOT NULL,
    event_id bigint NOT NULL
);


--
-- Name: interaction_tally; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.interaction_tally (
    event_id bigint NOT NULL,
    reaction_positive_count bigint NOT NULL,
    reaction_negative_count bigint NOT NULL,
    decayed_count numeric(20,11) NOT NULL,
    reply_count bigint NOT NULL,
    repost_count bigint NOT NULL,
    quote_count bigint NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: moderator; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.moderator (
    identity character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification (
    id bigint NOT NULL,
    kind integer NOT NULL,
    from_identity character varying NOT NULL,
    to_identity character varying NOT NULL,
    trigger_event_key_collection smallint NOT NULL,
    trigger_event_key_identity character varying NOT NULL,
    trigger_event_key_public_key_type smallint NOT NULL,
    trigger_event_key_public_key bytea NOT NULL,
    trigger_event_key_sequence bigint NOT NULL,
    target_event_key_collection smallint NOT NULL,
    target_event_key_identity character varying NOT NULL,
    target_event_key_public_key_type smallint NOT NULL,
    target_event_key_public_key bytea NOT NULL,
    target_event_key_sequence bigint NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: notification_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.notification ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.notification_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: notification_read_marker; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_read_marker (
    identity character varying NOT NULL,
    last_read_id bigint NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: pairing_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pairing_session (
    issuer_identity character varying NOT NULL,
    digest_sha256 bytea NOT NULL,
    issuer_state_bytes bytea NOT NULL,
    issuer_state_signature bytea NOT NULL,
    initial_timestamp timestamp with time zone NOT NULL,
    sequence bigint NOT NULL
);


--
-- Name: pairing_session_claimer; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pairing_session_claimer (
    digest_sha256 bytea NOT NULL,
    claimer_key_type integer NOT NULL,
    claimer_key bytea NOT NULL,
    issuer_identity character varying NOT NULL
);


--
-- Name: post; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.post (
    event_id bigint NOT NULL,
    search_data tsvector NOT NULL
);


--
-- Name: profile; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profile (
    event_id bigint NOT NULL,
    identity text NOT NULL,
    name text,
    search_data tsvector NOT NULL
);


--
-- Name: quote; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quote (
    event_id bigint NOT NULL,
    identity text NOT NULL,
    post bigint NOT NULL
);


--
-- Name: reaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reaction (
    event_id bigint NOT NULL,
    on_post bigint NOT NULL,
    emoji text,
    positive boolean NOT NULL,
    identity text NOT NULL
);


--
-- Name: reply; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reply (
    event_id bigint NOT NULL,
    identity text NOT NULL,
    post bigint NOT NULL
);


--
-- Name: report_resolution; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_resolution (
    content_id bigint NOT NULL,
    status smallint NOT NULL,
    resolved_by character varying NOT NULL,
    resolved_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: repost; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.repost (
    event_id bigint NOT NULL,
    identity text NOT NULL,
    post bigint NOT NULL
);


--
-- Name: seaql_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seaql_migrations (
    version character varying NOT NULL,
    applied_at bigint NOT NULL
);


--
-- Name: url_info_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.url_info_cache (
    url character varying NOT NULL,
    title text,
    description text,
    image text,
    raw_response character varying,
    error_code integer,
    error_message character varying,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: verification_schema; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verification_schema (
    digest_type integer NOT NULL,
    digest_bytes bytea NOT NULL,
    schema_bytes bytea NOT NULL,
    schema jsonb NOT NULL
);


--
-- Name: identity_audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.identity_audit_log ALTER COLUMN id SET DEFAULT nextval('public.identity_audit_log_id_seq'::regclass);


--
-- Name: application application_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application
    ADD CONSTRAINT application_pkey PRIMARY KEY (id);


--
-- Name: attributed_to_post attributed_to_post_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attributed_to_post
    ADD CONSTRAINT attributed_to_post_pkey PRIMARY KEY (event_id, url);


--
-- Name: attributed_to_reaction attributed_to_reaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attributed_to_reaction
    ADD CONSTRAINT attributed_to_reaction_pkey PRIMARY KEY (event_id);


--
-- Name: attributed_to_reaction_summaries attributed_to_reaction_summaries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attributed_to_reaction_summaries
    ADD CONSTRAINT attributed_to_reaction_summaries_pkey PRIMARY KEY (url);


--
-- Name: ban ban_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ban
    ADD CONSTRAINT ban_pkey PRIMARY KEY (identity);


--
-- Name: blob_index blob_index_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blob_index
    ADD CONSTRAINT blob_index_pkey PRIMARY KEY (key);


--
-- Name: block block_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.block
    ADD CONSTRAINT block_pkey PRIMARY KEY (event_id);


--
-- Name: calendar_event_rsvp calendar_event_rsvp_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_event_rsvp
    ADD CONSTRAINT calendar_event_rsvp_pkey PRIMARY KEY (event_id);


--
-- Name: content_attributed_to_reaction content_attributed_to_reaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_attributed_to_reaction
    ADD CONSTRAINT content_attributed_to_reaction_pkey PRIMARY KEY (content_id);


--
-- Name: content_blob content_blob_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_blob
    ADD CONSTRAINT content_blob_pkey PRIMARY KEY (content_id);


--
-- Name: content_block content_block_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_block
    ADD CONSTRAINT content_block_pkey PRIMARY KEY (content_id);


--
-- Name: content_calendar_event_host content_calendar_event_host_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_calendar_event_host
    ADD CONSTRAINT content_calendar_event_host_pkey PRIMARY KEY (content_id, identity);


--
-- Name: content_calendar_event content_calendar_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_calendar_event
    ADD CONSTRAINT content_calendar_event_pkey PRIMARY KEY (content_id);


--
-- Name: content_calendar_event_rsvp content_calendar_event_rsvp_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_calendar_event_rsvp
    ADD CONSTRAINT content_calendar_event_rsvp_pkey PRIMARY KEY (content_id);


--
-- Name: content_delete content_delete_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_delete
    ADD CONSTRAINT content_delete_pkey PRIMARY KEY (content_id);


--
-- Name: content_follow content_follow_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_follow
    ADD CONSTRAINT content_follow_pkey PRIMARY KEY (content_id);


--
-- Name: content_identity content_identity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_identity
    ADD CONSTRAINT content_identity_pkey PRIMARY KEY (content_id);


--
-- Name: content_media_animated_image content_media_animated_image_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_media_animated_image
    ADD CONSTRAINT content_media_animated_image_pkey PRIMARY KEY (content_id, ordinal);


--
-- Name: content_media_image content_media_image_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_media_image
    ADD CONSTRAINT content_media_image_pkey PRIMARY KEY (content_id, ordinal);


--
-- Name: content_media content_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_media
    ADD CONSTRAINT content_media_pkey PRIMARY KEY (content_id, ordinal);


--
-- Name: content_media_video content_media_video_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_media_video
    ADD CONSTRAINT content_media_video_pkey PRIMARY KEY (content_id, ordinal);


--
-- Name: content content_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content
    ADD CONSTRAINT content_pkey PRIMARY KEY (id);


--
-- Name: content_post content_post_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_post
    ADD CONSTRAINT content_post_pkey PRIMARY KEY (content_id);


--
-- Name: content_profile_update content_profile_update_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_profile_update
    ADD CONSTRAINT content_profile_update_pkey PRIMARY KEY (content_id);


--
-- Name: content_reaction content_reaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_reaction
    ADD CONSTRAINT content_reaction_pkey PRIMARY KEY (content_id);


--
-- Name: content_report content_report_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_report
    ADD CONSTRAINT content_report_pkey PRIMARY KEY (content_id);


--
-- Name: content_repost content_repost_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_repost
    ADD CONSTRAINT content_repost_pkey PRIMARY KEY (content_id);


--
-- Name: content_verification_claim content_verification_claim_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_verification_claim
    ADD CONSTRAINT content_verification_claim_pkey PRIMARY KEY (content_id);


--
-- Name: content_verification_target content_verification_target_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_verification_target
    ADD CONSTRAINT content_verification_target_pkey PRIMARY KEY (content_id, target_identity);


--
-- Name: content_verification_verify content_verification_verify_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_verification_verify
    ADD CONSTRAINT content_verification_verify_pkey PRIMARY KEY (content_id);


--
-- Name: default_follow_suggestion default_follow_suggestion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.default_follow_suggestion
    ADD CONSTRAINT default_follow_suggestion_pkey PRIMARY KEY (identity);


--
-- Name: deleted_event deleted_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deleted_event
    ADD CONSTRAINT deleted_event_pkey PRIMARY KEY (id);


--
-- Name: event_proof event_proof_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_proof
    ADD CONSTRAINT event_proof_pkey PRIMARY KEY (event_id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: follow follow_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.follow
    ADD CONSTRAINT follow_pkey PRIMARY KEY (event_id);


--
-- Name: identity_audit_log identity_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.identity_audit_log
    ADD CONSTRAINT identity_audit_log_pkey PRIMARY KEY (id);


--
-- Name: identity_document identity_document_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.identity_document
    ADD CONSTRAINT identity_document_pkey PRIMARY KEY (identity);


--
-- Name: interaction_tally interaction_tally_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.interaction_tally
    ADD CONSTRAINT interaction_tally_pkey PRIMARY KEY (event_id);


--
-- Name: moderator moderator_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.moderator
    ADD CONSTRAINT moderator_pkey PRIMARY KEY (identity);


--
-- Name: notification notification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT notification_pkey PRIMARY KEY (id);


--
-- Name: notification_read_marker notification_read_marker_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_read_marker
    ADD CONSTRAINT notification_read_marker_pkey PRIMARY KEY (identity);


--
-- Name: pairing_session_claimer pairing_session_claimer_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pairing_session_claimer
    ADD CONSTRAINT pairing_session_claimer_pkey PRIMARY KEY (digest_sha256, claimer_key_type, claimer_key);


--
-- Name: pairing_session pairing_session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pairing_session
    ADD CONSTRAINT pairing_session_pkey PRIMARY KEY (issuer_identity);


--
-- Name: content_label pk-content_label; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_label
    ADD CONSTRAINT "pk-content_label" PRIMARY KEY (content_id, label_value);


--
-- Name: content_post_attributed_url pk-content_post_attributed_url; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_post_attributed_url
    ADD CONSTRAINT "pk-content_post_attributed_url" PRIMARY KEY (content_id, url);


--
-- Name: post post_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.post
    ADD CONSTRAINT post_pkey PRIMARY KEY (event_id);


--
-- Name: profile profile_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profile
    ADD CONSTRAINT profile_pkey PRIMARY KEY (event_id);


--
-- Name: quote quote_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote
    ADD CONSTRAINT quote_pkey PRIMARY KEY (event_id);


--
-- Name: reaction reaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reaction
    ADD CONSTRAINT reaction_pkey PRIMARY KEY (event_id);


--
-- Name: reply reply_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reply
    ADD CONSTRAINT reply_pkey PRIMARY KEY (event_id);


--
-- Name: report_resolution report_resolution_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_resolution
    ADD CONSTRAINT report_resolution_pkey PRIMARY KEY (content_id);


--
-- Name: repost repost_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.repost
    ADD CONSTRAINT repost_pkey PRIMARY KEY (event_id);


--
-- Name: seaql_migrations seaql_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seaql_migrations
    ADD CONSTRAINT seaql_migrations_pkey PRIMARY KEY (version);


--
-- Name: url_info_cache url_info_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.url_info_cache
    ADD CONSTRAINT url_info_cache_pkey PRIMARY KEY (url);


--
-- Name: verification_schema verification_schema_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_schema
    ADD CONSTRAINT verification_schema_pkey PRIMARY KEY (digest_type, digest_bytes);


--
-- Name: application_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX application_unique ON public.application USING btree (name, identifier, version, url);


--
-- Name: attributed_to_post_url; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attributed_to_post_url ON public.attributed_to_post USING btree (url);


--
-- Name: attributed_to_reaction_url; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attributed_to_reaction_url ON public.attributed_to_reaction USING btree (url);


--
-- Name: attributed_to_reaction_url_identity_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX attributed_to_reaction_url_identity_unique ON public.attributed_to_reaction USING btree (url, identity);


--
-- Name: ban_created_at_identity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ban_created_at_identity_idx ON public.ban USING btree (created_at, identity);


--
-- Name: block_blocker_blocked_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX block_blocker_blocked_unique ON public.block USING btree (blocker, blocked);


--
-- Name: calendar_event_rsvp_event_identity_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX calendar_event_rsvp_event_identity_unique ON public.calendar_event_rsvp USING btree (on_event, identity);


--
-- Name: content_calendar_event_host_identity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_calendar_event_host_identity ON public.content_calendar_event_host USING btree (identity);


--
-- Name: content_calendar_event_rsvp_event_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_calendar_event_rsvp_event_key_idx ON public.content_calendar_event_rsvp USING btree (event_key_collection, event_key_identity, event_key_public_key_type, event_key_public_key, event_key_sequence);


--
-- Name: content_calendar_event_search_data; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_calendar_event_search_data ON public.content_calendar_event USING gin (search_data);


--
-- Name: content_calendar_event_start_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_calendar_event_start_at ON public.content_calendar_event USING btree (start_at);


--
-- Name: content_delete_event_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_delete_event_key_idx ON public.content_delete USING btree (event_key_collection, event_key_identity, event_key_public_key_type, event_key_public_key, event_key_sequence);


--
-- Name: content_follow_identity_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_follow_identity_id_idx ON public.content_follow USING btree (identity_id);


--
-- Name: content_label_event_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_label_event_key_idx ON public.content_label USING btree (event_key_collection, event_key_identity, event_key_public_key_type, event_key_public_key, event_key_sequence);


--
-- Name: content_post_reply_parent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_post_reply_parent ON public.content_post USING btree (reply_parent_collection, reply_parent_identity, reply_parent_public_key_type, reply_parent_public_key, reply_parent_sequence);


--
-- Name: content_post_search_data; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_post_search_data ON public.content_post USING gin (search_data);


--
-- Name: content_reaction_event_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_reaction_event_key_idx ON public.content_reaction USING btree (event_key_collection, event_key_identity, event_key_public_key_type, event_key_public_key, event_key_sequence);


--
-- Name: content_verification_claim_fields_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_verification_claim_fields_gin ON public.content_verification_claim USING gin (fields jsonb_path_ops);


--
-- Name: content_verification_target_claim_event_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_verification_target_claim_event_key_idx ON public.content_verification_target USING btree (claim_event_key_collection, claim_event_key_identity, claim_event_key_public_key_type, claim_event_key_public_key, claim_event_key_sequence);


--
-- Name: content_verification_verify_claim_event_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX content_verification_verify_claim_event_key_idx ON public.content_verification_verify USING btree (claim_event_key_collection, claim_event_key_identity, claim_event_key_public_key_type, claim_event_key_public_key, claim_event_key_sequence);


--
-- Name: event_identity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_identity ON public.events USING btree (identity);


--
-- Name: event_proof_identity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_proof_identity_idx ON public.event_proof USING btree (identity);


--
-- Name: event_proof_signature_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_proof_signature_idx ON public.event_proof USING btree (signature);


--
-- Name: events_content_digest_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_content_digest_idx ON public.events USING btree (content_digest_type, content_digest_bytes);


--
-- Name: events_feed_posts_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_feed_posts_idx ON public.events USING btree (created_at DESC, id DESC) WHERE ((collection = 2) AND (content_type = 2));


--
-- Name: events_identity_collection_sequence_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_identity_collection_sequence_idx ON public.events USING btree (identity, collection, sequence DESC);


--
-- Name: follow_follower_followee_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX follow_follower_followee_unique ON public.follow USING btree (follower, followee);


--
-- Name: follow_identity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX follow_identity ON public.follow USING btree (follower) INCLUDE (followee);


--
-- Name: idx-content-digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "idx-content-digest" ON public.content USING btree (digest_type, digest_bytes);


--
-- Name: idx-content_attributed_to_reaction-url; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx-content_attributed_to_reaction-url" ON public.content_attributed_to_reaction USING btree (url);


--
-- Name: idx-content_blob-digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "idx-content_blob-digest" ON public.content_blob USING btree (digest_type, digest_bytes);


--
-- Name: idx-content_post_attributed_url-url; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx-content_post_attributed_url-url" ON public.content_post_attributed_url USING btree (url);


--
-- Name: idx-events-event_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "idx-events-event_key" ON public.events USING btree (collection, identity, public_key_type, public_key, sequence);


--
-- Name: idx_url_info_cache_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_url_info_cache_updated_at ON public.url_info_cache USING btree (updated_at);


--
-- Name: interaction_tally_decayed_count; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX interaction_tally_decayed_count ON public.interaction_tally USING btree (decayed_count DESC, event_id DESC) WHERE (decayed_count > (0)::numeric);


--
-- Name: interaction_tally_decayed_count_update; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX interaction_tally_decayed_count_update ON public.interaction_tally USING btree (event_id DESC) WHERE (decayed_count > (0)::numeric);


--
-- Name: notification_to_identity_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_to_identity_id_idx ON public.notification USING btree (to_identity, id);


--
-- Name: notification_to_identity_trigger_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX notification_to_identity_trigger_unique ON public.notification USING btree (to_identity, trigger_event_key_identity, trigger_event_key_collection, trigger_event_key_sequence, trigger_event_key_public_key_type, trigger_event_key_public_key);


--
-- Name: one_gravity_value; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX one_gravity_value ON public.gravity USING btree ((true));


--
-- Name: pairing_session_claimer_issuer_identity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pairing_session_claimer_issuer_identity_idx ON public.pairing_session_claimer USING btree (issuer_identity);


--
-- Name: pairing_session_digest_sha256_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pairing_session_digest_sha256_idx ON public.pairing_session USING btree (digest_sha256);


--
-- Name: post_search_data; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX post_search_data ON public.post USING gin (search_data);


--
-- Name: profile_identity_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX profile_identity_unique ON public.profile USING btree (identity);


--
-- Name: profile_search_data; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX profile_search_data ON public.profile USING gin (search_data);


--
-- Name: quote_identity_post; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quote_identity_post ON public.quote USING btree (identity, post);


--
-- Name: quote_post_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quote_post_idx ON public.quote USING btree (post);


--
-- Name: reaction_identity_on_post; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reaction_identity_on_post ON public.reaction USING btree (identity, on_post);


--
-- Name: reaction_on_post_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reaction_on_post_idx ON public.reaction USING btree (on_post);


--
-- Name: reaction_post_identity_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX reaction_post_identity_unique ON public.reaction USING btree (on_post, identity);


--
-- Name: reply_identity_post; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reply_identity_post ON public.reply USING btree (identity, post);


--
-- Name: reply_post_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reply_post_idx ON public.reply USING btree (post);


--
-- Name: repost_identity_post_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX repost_identity_post_unique ON public.repost USING btree (identity, post);


--
-- Name: repost_post_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX repost_post_idx ON public.repost USING btree (post);


--
-- Name: content_attributed_to_reaction fk-content_attributed_to_reaction-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_attributed_to_reaction
    ADD CONSTRAINT "fk-content_attributed_to_reaction-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_blob fk-content_blob-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_blob
    ADD CONSTRAINT "fk-content_blob-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_block fk-content_block-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_block
    ADD CONSTRAINT "fk-content_block-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_delete fk-content_delete-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_delete
    ADD CONSTRAINT "fk-content_delete-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_follow fk-content_follow-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_follow
    ADD CONSTRAINT "fk-content_follow-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_label fk-content_label-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_label
    ADD CONSTRAINT "fk-content_label-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_media_animated_image fk-content_media_animated_image-content_media; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_media_animated_image
    ADD CONSTRAINT "fk-content_media_animated_image-content_media" FOREIGN KEY (content_id, ordinal) REFERENCES public.content_media(content_id, ordinal) ON DELETE CASCADE;


--
-- Name: content_media_image fk-content_media_image-content_media; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_media_image
    ADD CONSTRAINT "fk-content_media_image-content_media" FOREIGN KEY (content_id, ordinal) REFERENCES public.content_media(content_id, ordinal) ON DELETE CASCADE;


--
-- Name: content_media_video fk-content_media_video-content_media; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_media_video
    ADD CONSTRAINT "fk-content_media_video-content_media" FOREIGN KEY (content_id, ordinal) REFERENCES public.content_media(content_id, ordinal) ON DELETE CASCADE;


--
-- Name: content_post fk-content_post-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_post
    ADD CONSTRAINT "fk-content_post-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_post_attributed_url fk-content_post_attributed_url-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_post_attributed_url
    ADD CONSTRAINT "fk-content_post_attributed_url-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_profile_update fk-content_profile_update-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_profile_update
    ADD CONSTRAINT "fk-content_profile_update-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_reaction fk-content_reaction-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_reaction
    ADD CONSTRAINT "fk-content_reaction-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_report fk-content_report-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_report
    ADD CONSTRAINT "fk-content_report-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: content_repost fk-content_repost-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_repost
    ADD CONSTRAINT "fk-content_repost-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id);


--
-- Name: report_resolution fk-report_resolution-content_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_resolution
    ADD CONSTRAINT "fk-report_resolution-content_id" FOREIGN KEY (content_id) REFERENCES public.content(id) ON DELETE CASCADE;


--
-- Name: events fk_events_application; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT fk_events_application FOREIGN KEY (application_id) REFERENCES public.application(id);


--
-- PostgreSQL database dump complete
--

\unrestrict harborServerDB

