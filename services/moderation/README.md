# FUTO Moderation Service

This servers listens for content pushed to FUTO managed polycentric servers and labels 'content'. Other Polycentric servers can subscribe to our labelling feed by polling for new events. We may introduce a streaming option in the future.

Likewise, you can also run this service yourself if you wish.

## Environment Variables

All service variables are read and validated once at startup by
`src/config.rs`. A `.env` file in the working directory is loaded first.

| Variable | Default | Description |
|---|---|---|
| `HARBOR_DATABASE_URL` | `postgres://postgres:testing@localhost:5432` | Postgres connection URL. |
| `HARBOR_DATABASE_MAX_CONNECTIONS` | `20` | Maximum size of the Postgres connection pool. |
| `HARBOR_MODERATION_DATABASE_SCHEMA` | `moderation` | Postgres schema owning this service's tables. |
| `HARBOR_MODERATION_SIGNING_KEY` | _(required)_ | Hex-encoded 32-byte ed25519 seed labels events are signed with. |
| `HARBOR_MODERATION_IDENTITY` | _(required)_ | Hex identity string this service publishes under. |
| `HARBOR_MODERATION_SERVERS` | _(required)_ | Comma-separated gRPC server URLs to bootstrap from and publish to. |
| `HARBOR_AZURE_CONTENT_SAFETY_KEY` | _(unset)_ | Azure AI Content Safety API key. Unset disables content scoring; must be set together with the previous variable. |
| `HARBOR_AZURE_CONTENT_SAFETY_ENDPOINT` | _(unset)_ | Azure AI Content Safety resource endpoint. Unset disables content scoring; must be set together with the following variable. |
| `HARBOR_AZURE_CONTENT_SAFETY_API_VERSION` | `2024-09-01` | api-version for the text/image endpoints. |
| `HARBOR_AZURE_CONTENT_SAFETY_MULTIMODAL_API_VERSION` | `2024-09-15-preview` | api-version for the multimodal (`imageWithText`) endpoint. |
| `HARBOR_PHOTODNA_KEY` | _(unset)_ | PhotoDNA subscription key. Unset disables CSAM scanning and the service moderates with Azure alone. |
| `HARBOR_PHOTODNA_ENDPOINT` | `https://api.microsoftmoderator.com/photodna/v1.0` | PhotoDNA endpoint. |
| `HARBOR_NCMEC_USERNAME` | _(unset)_ | NCMEC CyberTipline username. Must be set together with the password; unset disables NCMEC reporting (see [CSAM reporting](#csam-reporting)). |
| `HARBOR_NCMEC_PASSWORD` | _(unset)_ | NCMEC CyberTipline password. |
| `HARBOR_NCMEC_ENDPOINT` | _(unset)_ | Required when NCMEC reporting is enabled. CyberTipline web service root: `https://report.cybertip.org/ispws` (production) or `https://exttest.cybertip.org/ispws` (test). |
| `HARBOR_NCMEC_REPORTER_EMAIL` | _(unset)_ | Required when NCMEC reporting is enabled. Email of the reporting person on each report. |
| `HARBOR_NCMEC_REPORTER_FIRST_NAME` / `HARBOR_NCMEC_REPORTER_LAST_NAME` | _(unset)_ | Name of the reporting person. |
| `HARBOR_CSAM_QUARANTINE_OS_BUCKET` | _(unset)_ | Required when NCMEC reporting is enabled. Bucket CSAM matches are preserved in. May be the content blob bucket if `HARBOR_CSAM_QUARANTINE_OS_KEY_PREFIX` is set. |
| `HARBOR_CSAM_QUARANTINE_OS_KEY_PREFIX` | _(empty)_ | Key prefix for quarantined images, ending in `/` (e.g. `csam-quarantine/`). Required when the quarantine bucket is the content blob bucket. |
| `HARBOR_CSAM_QUARANTINE_OS_{REGION,ENDPOINT,FORCE_PATH_STYLE,ACCESS_KEY,SECRET_KEY}` | `HARBOR_CONTENT_BLOB_OS_*` | Quarantine store settings, which fall back to the content blob settings. |
| `HARBOR_MODERATION_APP_URL` | _(unset)_ | Harbor web app base URL used to link the reported post in NCMEC reports. |

Additionally various shared variables are read, see the table in
[`services/server/README.md`](../server/README.md#common-environment-variables).

## Scored content

The service scores the user-supplied text and images of these events; every
other event carries nothing to score:

- Posts: the text, link previews (title, description, URL) and images.
- Profile updates: the name, description, alias, avatar and banner.
- Verification claims: the inline schema's name, description and field
  descriptions, the values of string fields, and the images.

## Moderator reports

Besides scoring content, the service publishes labels corresponding to moderator
reports, where moderators are a set of identities in the `moderator` table. There
is no admin UI, so moderators must be inserted with SQL as follows:

```sql
INSERT INTO moderation.moderator (identity, created_at, updated_at)
VALUES ('<hex identity>', now(), now())
ON CONFLICT (identity) DO NOTHING;
```

The list is independent of any server's `moderator` table. When the two share a
database, you may seed it with:

```sql
INSERT INTO moderation.moderator (identity, created_at, updated_at)
SELECT identity, now(), now() FROM public.moderator
ON CONFLICT (identity) DO NOTHING;
```

A report on an identity's first event (collection 1) labels the identity's
latest profile update, as scoring a profile update does. The next profile
update is a new event, so a corrected profile sheds the label.

Report categories map to labels as follows; every other category is ignored.

| Report category | Label |
|---|---|
| `REPORT_CATEGORY_HATE` | `hate` |
| `REPORT_CATEGORY_SELF_HARM` | `self-harm` |
| `REPORT_CATEGORY_SEXUALLY_SUGGESTIVE` | `sexually-suggestive` |
| `REPORT_CATEGORY_SEXUALLY_EXPLICIT` | `sexually-explicit` |
| `REPORT_CATEGORY_VIOLENCE` | `violence` |

See the "Our Labels and Azure AI Content Safety Ratings" section below for more
details on labels.

## Local development

The service needs an identity, and the server must already have that identity's event
chain. To ensure this is configured correctly, use the script in this directory as
follows:

```sh
docker compose up -d --build server
./services/moderation/create-local-identity.sh
docker compose up -d --build server   # picks up HARBOR_MODERATION_IDENTITY
docker compose --profile moderation up -d --build moderation
```

The script writes `HARBOR_MODERATION_IDENTITY` and
`HARBOR_MODERATION_SIGNING_KEY` into the repository-root `.env`, which
`compose.yml` reads. The server restart is required to read the newly created
identity.

## CSAM reporting

US providers must report apparent CSAM to the NCMEC CyberTipline. When
PhotoDNA matches an image, we copy the matched images into the quarantine
bucket, purge the image from the public bucket, post a `CHILD_SAFETY`
report event, and then send a NCMEC report.

NCMEC reports are visible in the `ncmec_report` table:

```sql
SELECT digest_bytes, created_at, attempts, last_error
FROM moderation.ncmec_report WHERE finished_at IS NULL;
```

### Quarantine bucket

US Federal law mandates that providers must preserve an NCMEC report's
contents for one year. The service copies the images that PhotoDNA matched
into the quarantine bucket.

## Tests

Tests below are `#[ignore]`d by `cargo test` because they require Docker
infrastructure or secrets. They can be run as follows:

```sh
.gitlab/ci/scripts/integration-moderation.sh
```

### Moderator report pipeline, end-to-end

`tests/report_label_pipeline.rs` publishes a report from an identity in the
`moderator` table and asserts the service publishes the matching label. It
also tests that a report from an identity absent from that table publishes
nothing.

### CSAM pipeline, end-to-end

`tests/csam_pipeline.rs` runs a CSAM detection test using mock PhotoDNA
and NCMEC endpoints at `HARBOR_PHOTODNA_ENDPOINT` and
`HARBOR_NCMEC_ENDPOINT` respectively. It also needs the `csam-quarantine`
bucket, which `rustfs-init` in `compose.yml` creates.

### CyberTipline test
Run the test against NCMEC's CyberTipline API using the following:
```sh
HARBOR_NCMEC_ENDPOINT=https://exttest.cybertip.org/ispws \
HARBOR_NCMEC_USERNAME=<username> HARBOR_NCMEC_PASSWORD=<password> \
  cargo test -p moderation-service ncmec_test_environment_report -- --ignored --nocapture
```

### PhotoDNA real-API match

`photodna_real_api_reports_match` (in `src/providers/photodna.rs`) sends a
PhotoDNA-provided test image to the real `Match` endpoint and asserts a match.
Supply the key and image via the environment.

```sh
HARBOR_PHOTODNA_KEY=<subscription key> \
HARBOR_PHOTODNA_TEST_IMAGES=/absolute/path/to/image/directory \
  cargo test -p moderation-service photodna_real_api_reports_match -- --ignored --nocapture
```

## Our Labels and Azure AI Content Safety Ratings

The service delegates content analysis to
[Azure AI Content Safety](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/).
Azure scores content across four categories: Hate, Sexual, Violence, and SelfHarm. Each category
score may range from 0-6 in severity. The moderation service maps those ratings to the labels below.

| Polycentric label | Azure category | Azure severity range |
|---|---|---|
| `hate` | Hate | 4–6 |
| `self-harm` | SelfHarm | 4–6 |
| `sexually-suggestive` | Sexual | 2–4 |
| `sexually-explicit` | Sexual | 5–6 |
| `violence` | Violence | 4–6 |

### Azure categories
Azure defines each category as follows:

**Hate**: Content that attacks or uses discriminatory language with reference to a
person or identity group based on race, ethnicity, nationality, gender identity and
expression, sexual orientation, religion, personal appearance, disability status, or
similar attributes. Includes harassment and bullying.

**Sexual**: Language related to anatomical organs and genitals, romantic relationships
and sexual acts, erotic or affectionate portrayals, nudity and pornography, prostitution,
abuse, and child exploitation or grooming.

**Violence**: Language related to physical actions intended to hurt, injure, damage, or
kill someone or something; weapons, guns, and related entities; bullying, intimidation,
terrorist and violent extremism, and stalking.

**SelfHarm**: Language related to physical actions intended to purposely hurt, injure,
damage one's body, or kill oneself; includes eating disorders and bullying.

See [Harm categories in Azure AI Content Safety](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/concepts/harm-categories)
for more details.
