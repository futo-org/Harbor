# Location of the .env file containing various required variables.
ENV_FILE=$(dir $(firstword $(MAKEFILE_LIST))).env


# Write the database schema to `db_schema.sql`.
db_schema.sql: db_schema
db_schema:
	. $(ENV_FILE) && \
	PGPASSWORD="$$DB_PASSWORD" pg_dump \
		--dbname "$$DB_NAME" --host "$$DB_HOST" --port "$$DB_PORT" --username "$$DB_USER" \
		--schema="$${HARBOR_NOTIFICATIONS_DATABASE_SCHEMA:-notifications}" --schema-only --no-owner --restrict-key=harborNotificationsDB \
		| sed -e '/^-- Dumped.*/d' -e '/ALTER TABLE ONLY .* SET (pg_attver.*/d' \
		> db_schema.sql

.PHONY: db_schema
