--
-- PostgreSQL database dump
--

\restrict harborModerationDB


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
-- Name: moderation; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA moderation;


--
-- Name: status; Type: TYPE; Schema: moderation; Owner: -
--

CREATE TYPE moderation.status AS ENUM (
    'PENDING',
    'SUCCESS',
    'FAILED'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: created_content; Type: TABLE; Schema: moderation; Owner: -
--

CREATE TABLE moderation.created_content (
    digest_type integer NOT NULL,
    digest_bytes bytea NOT NULL,
    serialized_bytes bytea NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: created_event; Type: TABLE; Schema: moderation; Owner: -
--

CREATE TABLE moderation.created_event (
    collection integer NOT NULL,
    identity character varying NOT NULL,
    public_key_type integer NOT NULL,
    public_key bytea NOT NULL,
    sequence bigint NOT NULL,
    content_digest_type integer,
    content_digest_bytes bytea,
    signature bytea NOT NULL,
    previous_signature bytea NOT NULL,
    previous_root bytea NOT NULL,
    event_bytes bytea NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: moderator; Type: TABLE; Schema: moderation; Owner: -
--

CREATE TABLE moderation.moderator (
    identity character varying NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: ncmec_report; Type: TABLE; Schema: moderation; Owner: -
--

CREATE TABLE moderation.ncmec_report (
    digest_type integer NOT NULL,
    digest_bytes bytea NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    author_identity character varying NOT NULL,
    event_key bytea NOT NULL,
    incident_at timestamp with time zone NOT NULL,
    ncmec_report_id bigint,
    attempts integer NOT NULL,
    last_error character varying,
    claimed_until timestamp with time zone,
    finished_at timestamp with time zone
);


--
-- Name: ncmec_report_image; Type: TABLE; Schema: moderation; Owner: -
--

CREATE TABLE moderation.ncmec_report_image (
    report_digest_type integer NOT NULL,
    report_digest_bytes bytea NOT NULL,
    image_digest_type integer NOT NULL,
    image_digest_bytes bytea NOT NULL,
    mime character varying NOT NULL
);


--
-- Name: processed_content; Type: TABLE; Schema: moderation; Owner: -
--

CREATE TABLE moderation.processed_content (
    digest_type integer NOT NULL,
    digest_bytes bytea NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    status moderation.status NOT NULL,
    is_csam boolean,
    azure_response json
);


--
-- Name: seaql_migrations; Type: TABLE; Schema: moderation; Owner: -
--

CREATE TABLE moderation.seaql_migrations (
    version character varying NOT NULL,
    applied_at bigint NOT NULL
);


--
-- Name: moderator moderator_pkey; Type: CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.moderator
    ADD CONSTRAINT moderator_pkey PRIMARY KEY (identity);


--
-- Name: created_content pk-created_content; Type: CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.created_content
    ADD CONSTRAINT "pk-created_content" PRIMARY KEY (digest_type, digest_bytes);


--
-- Name: created_event pk-created_event; Type: CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.created_event
    ADD CONSTRAINT "pk-created_event" PRIMARY KEY (collection, identity, public_key_type, public_key, sequence);


--
-- Name: ncmec_report pk-ncmec_report; Type: CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.ncmec_report
    ADD CONSTRAINT "pk-ncmec_report" PRIMARY KEY (digest_type, digest_bytes);


--
-- Name: ncmec_report_image pk-ncmec_report_image; Type: CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.ncmec_report_image
    ADD CONSTRAINT "pk-ncmec_report_image" PRIMARY KEY (report_digest_type, report_digest_bytes, image_digest_type, image_digest_bytes);


--
-- Name: processed_content processed_content_pkey; Type: CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.processed_content
    ADD CONSTRAINT processed_content_pkey PRIMARY KEY (digest_type, digest_bytes);


--
-- Name: seaql_migrations seaql_migrations_pkey; Type: CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.seaql_migrations
    ADD CONSTRAINT seaql_migrations_pkey PRIMARY KEY (version);


--
-- Name: ncmec_report_image fk-ncmec_report_image-report_digest_type-report_digest_bytes; Type: FK CONSTRAINT; Schema: moderation; Owner: -
--

ALTER TABLE ONLY moderation.ncmec_report_image
    ADD CONSTRAINT "fk-ncmec_report_image-report_digest_type-report_digest_bytes" FOREIGN KEY (report_digest_type, report_digest_bytes) REFERENCES moderation.ncmec_report(digest_type, digest_bytes) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict harborModerationDB

