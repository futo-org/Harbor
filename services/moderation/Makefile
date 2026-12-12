# Location of the .env file containing various required variables.
ENV_FILE=$(dir $(firstword $(MAKEFILE_LIST))).env

# Write the database schema to `db_schema.sql`.
#
# Only the service's own Postgres schema (`HARBOR_MODERATION_DATABASE_SCHEMA`,
# default `moderation`) is dumped, as it shares the database with other services.
db_schema.sql: db_schema
db_schema:


# Write the database schema to `db_schema.sql`.
db_schema.sql: db_schema
db_schema:
	. $(ENV_FILE) && \
	PGPASSWORD="$$DB_PASSWORD" pg_dump \
		--dbname "$$DB_NAME" --host "$$DB_HOST" --port "$$DB_PORT" --username "$$DB_USER" \
		--schema="$${HARBOR_MODERATION_DATABASE_SCHEMA:-moderation}" --exclude-schema=seaql_migrations --schema-only --no-owner --restrict-key=harborModerationDB \
		| sed -e '/^-- Dumped.*/d' -e '/ALTER TABLE ONLY .* SET (pg_attver.*/d' \
		> db_schema.sql

.PHONY: db_schema
