--
-- PostgreSQL database dump
--

\restrict harborNotificationsDB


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
-- Name: notifications; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA notifications;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: push_subscription; Type: TABLE; Schema: notifications; Owner: -
--

CREATE TABLE notifications.push_subscription (
    public_key_type smallint NOT NULL,
    public_key bytea NOT NULL,
    identity text NOT NULL,
    service text NOT NULL,
    token text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: push_token; Type: TABLE; Schema: notifications; Owner: -
--

CREATE TABLE notifications.push_token (
    public_key_type smallint NOT NULL,
    public_key bytea NOT NULL,
    service character varying NOT NULL,
    token character varying NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: seaql_migrations; Type: TABLE; Schema: notifications; Owner: -
--

CREATE TABLE notifications.seaql_migrations (
    version character varying NOT NULL,
    applied_at bigint NOT NULL
);


--
-- Name: push_token pk-push_token; Type: CONSTRAINT; Schema: notifications; Owner: -
--

ALTER TABLE ONLY notifications.push_token
    ADD CONSTRAINT "pk-push_token" PRIMARY KEY (public_key_type, public_key);


--
-- Name: push_subscription push_subscription_pkey; Type: CONSTRAINT; Schema: notifications; Owner: -
--

ALTER TABLE ONLY notifications.push_subscription
    ADD CONSTRAINT push_subscription_pkey PRIMARY KEY (public_key_type, public_key, identity);


--
-- Name: seaql_migrations seaql_migrations_pkey; Type: CONSTRAINT; Schema: notifications; Owner: -
--

ALTER TABLE ONLY notifications.seaql_migrations
    ADD CONSTRAINT seaql_migrations_pkey PRIMARY KEY (version);


--
-- Name: idx_push_subscription_service_token; Type: INDEX; Schema: notifications; Owner: -
--

CREATE INDEX idx_push_subscription_service_token ON notifications.push_subscription USING btree (service, token);


--
-- PostgreSQL database dump complete
--

\unrestrict harborNotificationsDB

