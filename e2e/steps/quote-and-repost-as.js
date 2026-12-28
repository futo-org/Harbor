// Acts as the seeded user ACTOR_NAME: reposts the post reading POST_TEXT and
// quotes it with QUOTE_TEXT, through run.mjs's helper (see act-as.mjs).
// Returns once both are on the server.
const response = http.post(`${MAESTRO_ACT_AS_URL}/quote-and-repost`, {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: ACTOR_NAME,
    postText: POST_TEXT,
    quoteText: QUOTE_TEXT,
  }),
});
if (!response.ok) {
  throw new Error(`Quoting and reposting as ${ACTOR_NAME}: ${response.body}`);
}
