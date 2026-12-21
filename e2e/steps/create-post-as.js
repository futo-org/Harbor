// Acts as the seeded user ACTOR_NAME: publishes a post reading POST_TEXT
// through run.mjs's helper (see act-as.mjs), and stores its app path,
// `<identity>/post/<keyFingerprint>/<sequence>`, in output.postPath.
const response = http.post(`${MAESTRO_ACT_AS_URL}/create-post`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: ACTOR_NAME, text: POST_TEXT }),
});
if (!response.ok) {
  throw new Error(`Posting as ${ACTOR_NAME}: ${response.body}`);
}
output.postPath = response.body;
