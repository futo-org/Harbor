# Changelog

What changed, for the people working on Harbor: the pull requests of each
release, newest first. What changed for the people using it is in
[RELEASE_NOTES.md](RELEASE_NOTES.md). A release pull request adds its section
(`.forgejo/scripts/prepare-release.mjs`).

## 2.29.0 (2026-12-18)

### Features

- Profile banners [#277] (#2731)

### Improvements

- Implement GetPostReposts (#2832)
- Enable spell checking on text inputs (#2746)
- Improve performance of GetAttributedToFeed & GetAttributedToStats (#2739)
- Catch errors when running verifier-bot (#2726)
- Cap browser extension's content width [#2592] (#2713)

### Fixes

- Fix the follower count in drawer (#2839)
- Ensure buffers are copied correctly (#2818)
- Fix notification counter referencing the replica database after acknowledging (#2830)
- Better E2E text matching (#2821)
- Make refresh spinner behave as expect on claim screen (#1504) (#2756)
- Fix notification wrapping issues (#2753)
- Exclude posts from the future in latest feed (#2752)
- Fix deploying of scraper and verifier-bot (some more) (#2733)
- Fix building of & CI for verifier-bot and scraper (#2728)
- Fix building of common log package (#2727)
- Mobile signup bar: show private browsing notice [#2552] (#2710)

### Other

- Cleanup Built in the open section
- Minor homepage fixes
- Update the join site
- Use podman with mise/k3s (#2820)
- Fix jobs never completing (#2841)
- Use the highest resolution avatar for push notifications (#2838)
- Update sccache to 0.21.0 in CI (#2834)
- Fix code in services (#2835)
- Fix register-helpers.mjs failing
- Update roadmap to complete identity switcher
- Fix missed registry.futo.org changes
- Improvements to server's Makefile (#2826)
- Switch registry to oci.futo.org (#2831)
- Enable identity pruning cron job (#2735)
- Some small code cleanups (#2824)
- Add db schema for moderation and push-notification services (#2743)
- Fix failing migration
- Delete unused signup code [#2725] (#2737)
- Update various Rust dependencies (#2744)
- Expand docs for big tech
- Expand docs for other protocols
- Use Expr::Constant more (#2740)
- Fix android app store submission bug (#2738)
- Add data migration to backfill attribute_to_reaction table (#2736)
- Log the application version too (#2730)
- URGENT: If a profile is labelled for moderation, do not show the alias either (#2732)
- Firefox web worker fix to ensure same origin
- Fix worker url origin

<details>
<summary>Dependencies (18)</summary>

- Update dependency opentype.js to v2.0.2 (#2770)
- Update dependency playwright to ~1.66.0 (#2793)
- Update dependency puppeteer to v26.1.0 (#2794)
- Update node (#2778)
- Update Rust crate redis to v1.8.5 (#2781)
- Update valkey/valkey:9 Docker digest to 1789cb9 (#2761)
- Update dependency kubectl to v1.37.4 (#2767)
- Update dependency browserless to v14.9.1 (#2785)
- Update dependency @noble/curves to v2.5.0 (#2782)
- Update dependency androidx.test.ext:junit to v1.3.0 (#2784)
- Update dependency lint-staged to v17.7.0 (#2787)
- Update dependency androidx.test:runner to v1.7.0 (#2783)
- Update Node.js to v26.15.0 (#2795)
- Update pnpm to v12.29.0 (#2796)
- Update dependency protoc to v37 (#2806)
- Update dependency org.jlleitschuh.gradle.ktlint to v15 (#2805)
- Update dependency com.android.library to v9.5.3 (#2566)
- Update Gradle to v9.9.3 (#2576)

</details>

## 2.27.0 (2026-12-10)

### Features

- Add identities to servers #1970 (#2724)
- Identity Switcher [#248] (#2307)
- App side GIF support (#2708)
- Browser extension: privacy consent [#2377] (#2619)
- Image viewer: saving and sharing images [#2538] (#2637)

### Improvements

- Add reaction tally to GetAttributedToReactionCounts (#2722)
- Improve logging of verifier bot service (#2689)
- Server side logic for storing new media types (#2706)
- Bottom sheet-based action menu for native apps #2280 (#2703)
- Adjust pairing approval UI (#2693)
- Make AnywhereRow behave more list posts with links (#2686)
- Implement GetPostQuotes (#2687)

### Fixes

- Prevent referencing cycles in get_post_thread (#2709)
- Open alias guide in new tab (#2707)
- Fix handling of labels with duplicate values (#2702)
- Use fixed height for pairing link manual input (#2685)
- Don't use session lock in identity erasing (#2622)

### Other

- Update identity tool to support multiple identities and export a chain (#2719)
- Add NCMEC CyberTipline reporting infrastructure and tests (#2643)
- Log application info and ip for reverse proxies (#2714)
- Re-enable kotlin CI as blocking for PRs (#2718)
- Minimal fix to kotlin-sdk to compile against rs-core (#2712)
- Switch integration tests to use media field (#2711)
- iOS, Android & Web transcoding engines (#2697)
- Fix logging warning (#2694)
- Remove some unused code (#2696)
- Fix error message (#2691)
- Proto changes that enable various media (for transcoded GIFs or short videos) (#2644)
- Merge reports from multiple servers and allow labelling (#2695)
- Bump storybook v10>v11, remove mounting workaround (#2683)
- Add PQE to the Faq
- Split out identity-local actions from the polycentric client [#2450] (#2612)
- Add repository to Cargo.toml
- Browser extension: add messaging types and helpers [#2377] (#2620)
- Remove barrel files, re-exports and unused imports [#2618] (#2628)
- Add gRPC prototype for get post quotes and reposts (#2634)

<details>
<summary>Dependencies (32)</summary>

- Update babel monorepo to v7.29.17 (#2647)
- Update Rust crate aws-sdk-s3 to v1.163.0 (#2673)
- Update dependency storybook to v10.6.10 (#2660)
- Update dependency metascraper-description to v5.58.11 (#2653)
- Update dependency node-html-parser to v9.0.12 (#2657)
- Update dependency @testing-library/react-native to v14.1.1 (#2650)
- Update Rust crate http to v1.6.0 (#2674)
- Update opentelemetry-js monorepo to v3.1.2 (#2662)
- Update dependency globals to v17.15.0 (#2670)
- Update dependency vite to v8.4.1 (#2661)
- Update Rust crate sha2 to v0.11.3 (#2664)
- Update radix-ui-primitives monorepo (#2663)
- Update dependency @opentelemetry/exporter-trace-otlp-http to v0.302.0 (#2667)
- Update dependency metascraper-url to v5.58.11 (#2656)
- Update dependency metascraper-title to v5.58.11 (#2655)
- Update dependency metascraper-image to v5.58.11 (#2654)
- Update dependency metascraper to v5.58.11 (#2652)
- Update dependency @biomejs/biome to v2.6.10 (#2648)
- Update dependency @tanstack/react-virtual to v3.14.32 (#2649)
- Update dependency axios to v1.22.0 (#2668)
- Update dependency html-get to v2.28.1 (#2651)
- Update dependency sharp to v0.35.6 (#2659)
- Update valkey/valkey:9 Docker digest to 1b0f8bd (#2679)
- Update dependency playwright to v1.65.2 (#2658)
- Update actions/setup-node action to v7.2.0 (#2665)
- Update dependency browserless to v14.7.3 (#2669)
- Update dependency @bufbuild/buf to v1.76.0 (#2666)
- Update Node.js to v26.14.0 (#2671)
- Update pnpm to v12.26.0 (#2672)
- Update dependency puppeteer to v26 (#2676)
- Update dependency tilt to v0.38.0 (#2681)
- Update docker:29-cli Docker digest to f65e9c5 (#2680)

</details>

## 2.26.2 (2026-12-04)

### Improvements

- Improve listing of profile events query performance (#2633)
- Add unique index to profile.identity (#2614)

### Other

- Fix Kotlin SDK not getting published with the correct version (#2629)
- Untrack protobuf generated code in js-sdk (#2627)

<details>
<summary>Dependencies (1)</summary>

- Update Rust crate redis to v1.8.3 (#2578)

</details>

## 2.26.1 (2026-12-03)

### Features

- GIF/videos in protobuf and server validation (#2555)
- Publishing packages via Github CI (#2409)
- Improve SEO by setting up SSR for expo (#2539)

### Improvements

- Increase maximum post text length to 8000 bytes (#2604)
- Sort GetAttributedTo by votes if requested (#2621)
- Build proofs on put_events instead of per process #2417 (#2505)
- Don't use --release for building rust binaries in pr CI runs (#2541)
- Enable faster for docusaurus (#2547)
- Add cron job to prune identities (#2511)

### Fixes

- Make match_profile_name test less flaky (#2626)
- Fix type error for PostMenu (#2624)
- Auth gate the verification claim so it prompts signup if logged out (#2602)

### Other

- Revert "GIF/videos in protobuf and server validation (#2555)"
- Pin app url in tests that read it (#2623)
- Add conformance test that will check all GIF transcoders (#2601)
- Fix for xcode 27 (#2625)
- App Store compliance changes (#2613)
- Storybook PART 2 - Text [#1963] (#2545)
- Make deleting and banning tests more robust (#2608)
- Fix Youtube scraper integration test in CI (#2609)
- Remove depdency scanning from required CI (#2610)
- Give all containers a name (#2596)
- Stub storybook in the web server bundle to stop the metro memory leak (#2593)
- Stop using nexttest in CI (#2549)
- Override cross-spawn to 7.1.0 to fix CVE-2026-137199 (#2591)
- Fix iOS build CI by installing the correct pnpm version (#2556)
- Harbor is in Alpha
- Use less db connections in CI (#2551)
- Use interval helper in gravity cron job (#2548)
- Bump biome schema and let renovate keep it in sync (#2550)
- Lint against reanimated hook dependency arrays (#2546)
- Avoid require cycles (#2543)
- Storybook [#1963] (#2529)
- Generate verifier bot avatar from icons manifest (#2544)
- Move sheets from the list item components (post feed, claim list) outside [#2504] (#2507)
- Enable banning tests (#2500)
- Improve the verifier profile to be more Harbor themed (#2540)

<details>
<summary>Dependencies (29)</summary>

- Update victoriametrics/victoria-logs Docker tag to v1.55.0 (#2586)
- Update dependency @tanstack/react-virtual to v3.14.28 (#2564)
- Update dependency vite to v8.4.0 (#2583)
- Update rust:1.100-slim-trixie Docker digest to 391b75c (#2559)
- Update docker:29-cli Docker digest to 4e60c31 (#2557)
- Update dependency @types/react to v19.3.3 (#2565)
- Update postgres:18 Docker digest to 64c8b0d (#2558)
- Update rustfs/rustfs:latest Docker digest to 69bd3c4 (#2560)
- Update valkey/valkey:9 Docker digest to 169567d (#2561)
- Update github-actions to v26 (#2588)
- Update dependency rust to v1.100.1 (#2574)
- Update dependency kubectl to v1.37.3 (#2567)
- Update babel monorepo to v7.29.16 (#2562)
- Update dependency browserless to v14.5.0 (#2580)
- Update dependency lint-staged to v17.6.3 (#2568)
- Update node (#2577)
- Update dependency @biomejs/biome to v2.6.9 (#2563)
- Update dependency metascraper to v5.58.10 (#2569)
- Update dependency metascraper-description to v5.58.10 (#2570)
- Update dependency metascraper-image to v5.58.10 (#2571)
- Update dependency metascraper-title to v5.58.10 (#2572)
- Update dependency metascraper-url to v5.58.10 (#2573)
- Update dependency storybook to v10.6.9 (#2575)
- Update pnpm to v12.24.0 (#2584)
- Update dependency @types/body-parser to v2 (#2587)
- Update dependency js-base64 to v3.9.8 (#2589)
- Update vitest monorepo to v5.1.2 (#2579)
- Update dependency html-get to v2.28.0 (#2581)
- Update dependency puppeteer to v25.19.0 (#2582)

</details>

## 2.25.0 (2026-11-27)

### Features

- Verify attendance claims for events #2508 (#2524)
- UI for Events #2508 (#2519)
- Backend work for Events #2508 (#2515)
- Verification claim moderation [#2299] (#2439)
- Protobuf messages and models for Events #2508 (#2510)
- Delete identity #2411 (#2415)
- Attach images to posts and verification claims via drag-and-drop or pasting from clipboard [#2008] (#2396)
- Summary of post reactions [#1761] (#2390)

### Improvements

- Claims can be cloned and/or made from a qr code with prefilled data #2508 (#2537)
- Enable blob pruning cron job (#2527)
- Speed up server CI (#2501)
- Add a side drawer to native (#2498)
- Better linking/navigation behavior on web [#2370] (#2449)
- Switch to Docker hub for Kafka ui image & update it (#2491)
- Post thread scroll hint [#1879] (#2446)
- Batch put_events (#2447)
- Use profile cache table in getting profile (#2442)
- Implement delete_identity endpoint (#2416)
- Add PublicKey to AuthenticatedIdentity (#2414)
- Better tooltips [#1694] (#2403)
- Add identity deletion endpoint (#2412)
- Store info about event's image in content_image (#2387)

### Fixes

- Cleanup ux for creating events via the sheets (#2536)
- Do not allow location to be tapable when embedded (#2532)
- Fix converted web images having black edges (#2517)
- Consider deletion events in following queries (#2514)
- Fix scroll lock not working for sheets [#1766] (#2506)
- Fix pruning of blobs (#2394)
- Fix fill content_image migration (#2499)
- Prevent dropdown from stealing quote composer autofocus [#2055] (#2497)
- Losen identity parsing workaround checks (#2496)
- Add solid backdrop for scroll hint (#2487)
- Remove insertion race in `persist()` (#2445)
- Skip segmented button layout re-calc on hidden web screens [#2075] (#2397)

### Documentation

- Document the admin CLI (#2528)
- Link to play store on the apps page (#2388)

### Other

- Make sure release notes go to harbor/releases
- Allow users to report content for being sexually suggestive (#2531)
- Store timezone, labels and location_url for events (#2525)
- Stop opening the docs when dev is run (#2520)
- Enable ccache for iOS builds (#2518)
- Upgrade the rest of ubrn to 0.31.0-8 (#2516)
- Upgrade uniffi-bindgen-react-native, drop patch (#2512)
- Rename and reorganize packages (#2448)
- Drop doubled "content" from validation errors (#2509)
- Retain each collection's Merkle tree instead of rebuilding it per event (#2492)
- Fix fill content_image migration (#2499) 2 (#2502)
- Send Auth token header with put_events (#2444)
- Add data migration to fill content_image table (#2398)
- Add more tests for identity deletion (#2420)
- Suppress expected console output in js-core tests (#2436)
- Update biome schema version (#2435)
- Suppress expected console output in delete identity tests (#2430)
- Fix a few minor issues with app tests (#2421)
- Rename profile update function (#2419)
- Update app review notes following store review (#2413)
- Validate docs site code snippets in CI (#2392)
- Add small identity code improvements (#2407)
- Add package usage examples and READMEs (#2391)
- Don't revert repost state on sync failure (#2406)
- Don't revert follow state on sync failure (#2405)
- Optimize signup code (#2404)
- Add `getProfiles()` to event store (#2401)
- REGISTRY_USER now comes from infisical (#2400)
- Move test dependencies to dev-dependencies (#2395)
- Create a video transcoding Expo module (for GIFs) (#2317)
- CI to publish browser extensions and links to them too #2376 (#2389)
- Fix prod deploy action
- Add prune-blobs admin command (#2386)
- Add Child-Safety doc

<details>
<summary>Dependencies (48)</summary>

- Update Rust crate clap to v4.6.10 (#2534)
- Update aws-sdk-rust monorepo to v1.13.4 (#2533)
- Update Rust crate sha2 to v0.11.2 (#2535)
- Update Rust crate rdkafka to 0.40 (#2494)
- Update Rust crate anyhow to v1.0.105 (#2493)
- Update dependency browserless to v14.2.0 (#2481)
- Update dependency metascraper-url to v5.58.7 (#2466)
- Update dependency lint-staged to v17.6.1 (#2461)
- Update dependency metascraper-title to v5.58.7 (#2465)
- Update dependency html-get to v2.27.21 (#2459)
- Update Rust crate clap to v4.6.9 (#2472)
- Update aws-sdk-rust monorepo to v1.13.3 (#2455)
- Update Rust crate rand to v0.10.4 (#2474)
- Update Rust crate redis to v1.8.2 (#2475)
- Update Rust crate sqlx to v0.9.1 (#2477)
- Update dependency better-sqlite3 to v13.2.0 (#2480)
- Update Node.js to 615a278 (#2490)
- Update radix-ui-primitives monorepo (#2485)
- Update dependency puppeteer to v25.18.1 (#2482)
- Update rustfs/rc:latest Docker digest to 3c080af (#2453)
- Update postgres:18 Docker digest to a476370 (#2451)
- Update rust:1.100-slim-trixie Docker digest to 86993c9 (#2452)
- Update valkey/valkey:9 Docker digest to 1c2b25b (#2454)
- Update dependency com.android.library to v9.5.2 (#2458)
- Update dependency js-base64 to v3.9.7 (#2460)
- Update dependency @babel/runtime to v7.29.15 (#2456)
- Update dependency org.robolectric:robolectric to v4.18.1 (#2467)
- Update dependency @biomejs/biome to v2.6.8 (#2457)
- Update dependency metascraper-description to v5.58.7 (#2463)
- Update dependency react-dropzone to v20.2.1 (#2468)
- Update dependency metascraper-image to v5.58.7 (#2464)
- Update dependency metascraper to v5.58.7 (#2462)
- Update dependency turbo to v2.11.13 (#2469)
- Update wire to v7.2.2 (#2479)
- Update Gradle to v9.9.2 (#2470)
- Update moby/buildkit Docker tag to v0.35.1 (#2471)
- Update Rust crate form_urlencoded to v1.2.3 (#2473)
- Update vitest monorepo to v5.1.1 (#2478)
- Update dependency webpack to v5.113.0 (#2483)
- Update pnpm to v12.22.0 (#2484)
- Update debian:trixie-slim Docker digest to 8aa5a7b (#2489)
- Update Rust crate regex to v1.13.2 (#2476)
- Update wire to v7.2.1 (#2360)
- Update pnpm to v12.21.0 (#2358)
- Update dependency org.bouncycastle:bcprov-jdk18on to v1.87 (#2353)
- Update dependency org.robolectric:robolectric to v4.18 (#2354)
- Update dependency @types/react-test-renderer to v19.3.1 (#2249)
- Update dependency browserless to v14.1.10 (#2337)

</details>

## 2.24.0 (2026-11-18)

### Features

- Images can now be attached to verification claims [#2103] (#2298)
- Prototype for Harbor Anywhere and the browser extension #2301 (#2305)
- RPC's for Anywhere extension (#2302)
- Share to Harbor [#2102] (#2232)

### Improvements

- Show server validation issues in the server settings list (#2182)
- Consider the document length in search rank (#2371)
- Introduces local feature flags that can be set by env vars, or users (#2368)
- Add cron job to prune unused blobs (#2292)
- Add timeout to ObjectStore client (#2321)
- Add 5 second timeout to url_info (#2320)
- Update to Postgres 18.7 (#2318)
- Support searching of domain only in aliases (and emails) (#2314)
- Order followees before other users when searching (#2303)

### Fixes

- Improve handling of whitespace in query parsing (#2373)
- fix parseTextLinks domain regex backtracking (#2315)
- Set X-Frame-Options (#2277)
- Fix broken scroll and remove duplicate safe insets in a few sheets, auto-size TabFilterSheet (#2281)
- Filter out empty terms from parse_for_search (#2295)
- Fix update search data migration (#2294)

### Other

- Improve push notification registration protocol (#2326)
- Fix aliasing issue on circle icons (#2382)
- Disable blob prune job (#2383)
- Border atoms and a styling README doc (#2381)
- Adds merch to docs and footer (#2380)
- Consolidation of colors (#2372)
- Cleanup old search functions (#2367)
- Use a fixed identity in match_on_identity_prefix test (#2366)
- Bump ubjs to 0.31.0-7 (#2364)
- Mise should check if docker is installed and running (#2365)
- Remove in_array function (#2322)
- Skip trace integration test (#2324)
- Deploy improvements for the browser extension (#2323)
- Moves secrets to infisical (#2313)
- Start trace receiver in tests (#2224)
- Improve CI conditions for PRs (#2311)
- CI to publish extensions (#2309)
- Store build should not have android.permission.REQUEST_INSTALL_PACKAGES permission (#2310)
- Cleanup to 'anywhere' on web and native (#2308)
- Untrack RN bindings in git (#2235)
- Rank by single commenter, dont allower single user to inflate rank #2301 (#2306)
- Update pg_dump version (#2304)
- Add more tests for searching users (#2300)
- Remove outdated comment (#2293)
- Skip e2e-staging posts and flows in cancelled runs (#2283)
- Fix typos in env docs (#2282)
- Remove waiting from sync tests (#2297)
- Update js-browser tests (#2296)

<details>
<summary>Dependencies (31)</summary>

- Update Rust image and OpenJDK to v25 (#2329)
- Update tokio-prost monorepo to v0.14.6 (#2351)
- Update dependency helm to v4.3.2 (#2339)
- Update aws-sdk-rust monorepo to v1.13.2 (#2331)
- Update docker.redpanda.com/redpandadata/console:latest Docker digest to 5deb20e (#2363)
- Update dependency vite to v8.3.8 (#2346)
- Update rustfs/rustfs:latest Docker digest to ee71707 (#2330)
- Update Rust crate uniffi-runtime-wasm to v0.31.0-7 (#2350)
- Update victoriametrics/victoria-logs Docker tag to v1.54.0 (#2359)
- Update moby/buildkit Docker tag to v0.35.0 (#2357)
- Update dependency rust (#2356)
- Update Gradle to v9.9.1 (#2347)
- Update dependency axios to v1.21.1 (#2336)
- Update docker:29-cli Docker digest to 34507eb (#2327)
- Update Node.js to e6bedef (#2328)
- Update dependency playwright to v1.65.1 (#2343)
- Update opentelemetry-js monorepo (#2349)
- Update dependency @babel/runtime to v7.29.14 (#2332)
- Update dependency @biomejs/biome to v2.6.7 (#2333)
- Update dependency maestro-runner to v1.1.31 (#2341)
- Update dependency metascraper to v5.58.6 (#2342)
- Update dependency puppeteer to v25.17.0 (#2355)
- Update dependency better-sqlite3 to v13.1.1 (#2352)
- Update dependency dotenv to v18.0.10 (#2338)
- Update dependency kubectl to v1.37.2 (#2340)
- Update dependency turbo to v2.11.11 (#2344)
- Update Node.js to v26.13.1 (#2348)
- Update dependency protoc to v36 (#2361)
- Update dependency tilt to v0.37.9 (#2362)
- Update androidx.test to v1.7.0 (#2127)
- Update dependency @mermaid-js/layout-elk to v1.0.2 (#2247)

</details>

## 2.23.0 (2026-11-11)

### Features

- Scaffolding for the browser extension (#2279)

### Improvements

- Use custom search parser (#2287)
- mh/moderation-warning-sheet (#2276)
- Use pg_search when searching posts (#2203)
- Increase maximum Kafka message size to 4MB (#2223)
- Reduce database timeouts (#2178)
- Add migration to setup pg_search extension (#2202)
- Consistent alias rendering [#1907] (#2194)
- Add moderation labels to profiles #2197 (#2206)
- Profile events should be processed and labelled #2197 (#2205)

### Fixes

- Fix scientific notation lexemes in text search index on posts (#2271)
- Free rust buffers passed to js callbacks (#2207)
- Fix web document titles getting stuck when switching between tabs [#2191] (#2274)
- Fix local head resolution in live sync (#2225)
- Never shrink post author's handle if it's an id hash [#2216] (#2220)
- Fix username flashing Anonymous on profile page [#2215] (#2218)
- Fixes missing label hints for profile moderations (#2209)
- Fix LabelPill overflow (#2210)
- Fix multi-column attachment preview rendering in Safari [#2009] (#2208)
- Fetch missing profiles so they always resolve to something or nothing [#2053] (#2200)

### Other

- Fix env var typo in CI pr workflow (#2288)
- Harbor Anywhere codename should be consistently browser-extension (#2286)
- Segment persisted blobs by identity [#2226] (#2285)
- Update biome schema to 2.6.6 (#2291)
- Reduce WASM binary size (#2234)
- Cancel superseded staging deploys (except native apps) (#2278)
- Update all Docker image to Debian Trixie (#2273)
- Remove custom Postgres image (#2233)
- Support for local kubernetes (#2229)
- Add back search posts tests (#2231)
- Fix stale db schema (#2230)
- Fixes bad prod migration
- Fix staging migration
- Revert 8653ec4114d8a847464cfb5ca01301df784d3243 (#2228)
- Drop pg_search (#2227)
- Shrink fmt::Debug output of Event (#2221)
- Fix regression with mutating the server list (#2222)
- Rework client data stores [#1899] (#2183)
- Split search tests (#2199)
- Add more timeouts to the CI (#2211)
- Moderation flags should be WARN by default
- Add custom Dockerfile for Postgres (#2201)
- Report e2e-staging recovery (#2212)
- Fix release not converging
- Fix the link we show in zulip for otlp logs (#2198)

<details>
<summary>Dependencies (29)</summary>

- Update rust-wasm-bindgen monorepo (#2125)
- Update dependency @opentelemetry/exporter-trace-otlp-http to v0.301.0 (#2259)
- Update babel monorepo to v7.29.13 (#2245)
- Update dependency com.android.library to v9.5.1 (#2251)
- Update Gradle to v9.9.0 (#2265)
- Update dependency @bufbuild/protobuf to v2.17.0 (#2258)
- Update dependency @tanstack/react-virtual to v3.14.26 (#2248)
- Update dependency js-base64 to v3.9.6 (#2253)
- Update Node.js to 5adad64 (#2241)
- Update dependency @biomejs/biome to v2.6.6 (#2246)
- Update tailwindcss monorepo to v4.3.5 (#2257)
- Update dependency playwright to v1.65.0 (#2262)
- Update dependency globals to v17.14.0 (#2261)
- Update dependency tough-cookie to v6.1.0 (#2263)
- Update dependency html-get to v2.27.19 (#2252)
- Update victoriametrics/victoria-traces Docker tag to v0.13.0 (#2268)
- Update dependency emojibase-data to v18 (#2270)
- Update dependency node-html-parser to v9.0.7 (#2254)
- Update dependency bson to v7.3.4 (#2250)
- Update dependency browserless to v14.1.5 (#2260)
- Update dependency zustand to v5.1.0 (#2264)
- Update rust:slim-bookworm Docker digest to f2c004e (#2244)
- Update opentelemetry-js monorepo (#2266)
- Update vitest monorepo to v5.1.0 (#2269)
- Update pnpm to v12.18.0 (#2267)
- Update moby/buildkit Docker tag to v0.34.2 (#2255)
- Update docker:29-cli Docker digest to 2357639 (#2240)
- Update debian:bookworm-slim Docker digest to 734a72b (#2239)
- Update Node.js to v26 (#2168)

</details>

## 2.22.0 (2026-11-04)

### Features

- Texas flag and seahorse emojis [#1639] (#2174)
- Add oltp endpoint and an error reporting/feedback screen on the app (#2062)
- Report console for server moderators (#2058)

### Improvements

- Show toasts for server validation errors/warnings (#2181)
- Timestamps now update as time passes [#2099] (#2124)
- Storing validation errors when pushing to servers on the client (#2076)
- Increase max. link title & description and profile name length (#2135)
- Use = ANY in interactions query (#2134)
- Improve reaction query performance (#2133)
- Add latency for gRPC method to access logs (#2132)
- Fix reply prompt avatar alignment [#1910] (#2129)
- Add index to improve performance of list_events (#2109)
- Speed up GetAttributedToReactionCounts a little (#2105)
- Accent-colored mentions in composer [#1908] (#2007)
- Show display name mentions in composer [#1908] (#2005)
- Don't return data when inserting a notification (#2087)
- Add test for validation of tests (#2063)
- Require waiting before creating backup (#2067)
- Various small changes for validation (#2061)
- Various improvement to the Valkey client (#2069)
- Allow 1 reaction per post per identity (#2020)
- Add more validation of Events (#2016)
- Limit reposts to be on posts (#2021)
- Add counter for reposts and quotes (#2056)
- Use constant in reaction summary insert query (#2052)
- Update Tokio and redis client dependencies (#2050)
- Consider replies, reposts and quotes in Top algorithm (#2006)
- Add reply, repost and quote counts to EventMetadata (#2002)
- Implement Validate for Identity (#1877)
- Add reply, repost and quote counts to post tallies (#1994)

### Fixes

- Do not animate skeletons on inactive pages (#2196)
- Fix variable font usage [#2193] (#2195)
- Move per-event detail off the put_events span to keep it under vtagent's field limit (#2185)
- Persistent storage request for browsers (#2186)
- Fix avatar border ring rendering on iOS. Make it less prominent [#1910] (#2131)
- Check for QR detection support on web before trying [#1659] (#2059)
- Improve optimistic counters for reposts/quotes (#2064)
- Fix deletion of reactions (#2057)

### Documentation

- Exclude porn from FUTO managed servers (#2121)
- Document the submitting of events (#2079)

### Other

- Detach OTLP logs from spans (#2192)
- Upgrade to node 26 (#2187)
- Add SQL script to vacuum the database (#2189)
- Use a mutable reference to db connections (#2180)
- Emoji infrastructure refactoring [#1639] (#2173)
- Expo 58 [#1919] (#2089)
- Move context::Auth impl to A instead of on RequestContext<A> (#2172)
- Use the same Rust 1.99 docker image everywhere (#2171)
- Update dependencies (#2170)
- Lock down the moderation for the store builds (#2123)
- Exclude Grayjay Play apps from explore too (#2120)
- Instrument list_tombstones_for_event_keys (#2117)
- Replace the key pair manager with a login manager [#246] (#2014)
- Add some more instrumentation to put_events (#2115)
- Small get_attribution_feed improvements (#2116)
- Record the authorized identity on traces (#2114)
- Add spans each step of pipelines (#2112)
- Add span to request.body to see if we are waiting on clients (#2111)
- Verify generated code is up-to-date in CI (#2108)
- Grayjay ticked off roadmap
- Add spans to the db conn (#2107)
- Update generated code (#2106)
- Set the service name on server (#2104)
- Implements basic tracing for the server (#2086)
- Small notification test improvements (#2074)
- Temp fix for CI to have git (#2098)
- Change data pipeline to use a mutable context (#2088)
- Extract syncing from profile updates (#2022)
- Makefile updates (#2082)
- Support trace_id being sent through to server via traceparent
- Post feedback to a new zulip stream with its own topic (#2085)
- Improve incremental build notes (#2084)
- Add links for OTLP zulip (#2083)
- Remove the identity toggles for submitting feedback (#2081)
- Relay OTLP feedback to zulip (#2078)
- Fix validation_invalid_event_identity test (#2077)
- Retry failed web e2e flows up to 2 times (#2073)
- Wait for the composer to close at the end of the discard-draft e2e flow (#2072)
- Bring back oltp traces (#2070)
- Map OTLP traces to logs (#2068)
- Regenerate rn bindings (#2066)
- Remove old identity switcher code (#2060)
- Cleanup OLTP code and integration tests (#2065)
- Drop dedicated alias mention handling logic [#1908] (#1995)
- Create pairing service test (#1987)
- Set TCP settings for redis client (#2051)
- Update app store listings
- Decouple image processing from blob uploading (#2019)
- Regenerate protobufs (#2017)
- Adds app store management code and assets (#2018)
- A bit gentler e2e failure reporting (#2013)
- Fix iOS podspec
- Adds the web footer to mobile settings page (#2012)
- Update roadmap

<details>
<summary>Dependencies (51)</summary>

- Update Node.js to v24.22.2 (#2149)
- Update debian:bookworm-slim Docker digest to 99c0b25 (#2138)
- Update dependency @opentelemetry/semantic-conventions to v1.44.0 (#2158)
- Update rust:1.99-slim-bookworm Docker digest to 24707e7 (#2141)
- Update valkey/valkey:9 Docker digest to 3add1a3 (#2143)
- Update postgres:18 Docker digest to 3a42645 (#2140)
- Update dependency js-base64 to v3.9.5 (#2147)
- Update Node.js to c86ecea (#2139)
- Update dependency @biomejs/biome to v2.6.4 (#2144)
- Update dependency com.android.library to v9.5.0 (#2160)
- Update Rust crate log to v0.4.35 (#2150)
- Update dependency axios to v1.21.0 (#2159)
- Update dependency webpack-cli to v7.3.1 (#2163)
- Update dependency twitter-api-v2 to v1.31.0 (#2162)
- Update dependency qs to v6.17.1 (#2161)
- Update dependency @tanstack/react-virtual to v3.14.24 (#2145)
- Update dependency browserless to v14.0.33 (#2146)
- Update dependency node-html-parser to v9.0.6 (#2148)
- Update dependency html-get to v2.27.17 (#2130)
- Update rust:slim-bookworm Docker digest to 24707e7 (#2142)
- Update wire to v7.1.2 (#2157)
- Update pnpm to v12.16.1 (#2164)
- Update rustfs/rc:latest Docker digest to 7e93fd4 (#2169)
- Update vitest monorepo to v5.0.5 (#2126)
- Update aws-sdk-rust monorepo to v1.13.0 (#2128)
- Update dependency @biomejs/biome to v2.6.3 (#2041)
- Update dependency react-native-builder-bob to ^0.44.0 (#2045)
- Update dependency body-parser to v2.4.0 (#2043)
- Update dependency @tanstack/react-virtual to v3.14.22 (#2030)
- Update rustfs/rustfs:latest Docker digest to ed9210d (#2029)
- Update dependency @bufbuild/buf to v1.75.0 (#2042)
- Update docker:29-cli Docker digest to 5e6baf6 (#2024)
- Update postgres:18 Docker digest to edb0c08 (#2026)
- Update rust:1.99-slim-bookworm Docker digest to 86234e8 (#2027)
- Update dependency node-html-parser to v9.0.5 (#2033)
- Update dependency webpack to v5.112.2 (#2035)
- Update rust:slim-bookworm Docker digest to 86234e8 (#2028)
- Update Gradle to v9.8.2 (#2037)
- Update debian:bookworm-slim Docker digest to 7ff6ba3 (#2023)
- Update moby/buildkit Docker tag to v0.34.1 (#2038)
- Update Node.js to 55fb5f5 (#2025)
- Update dependency dotenv to v18.0.9 (#2032)
- Update dependency turbo to v2.11.10 (#2034)
- Update Node.js to v24.22.1 (#2039)
- Update dependency puppeteer to v25.16.0 (#2044)
- Update dependency browserless to v14.0.31 (#2031)
- Update dependency zustand to v5.0.16 (#2036)
- Update docker.redpanda.com/redpandadata/console:latest Docker digest to d72608f (#2049)
- Update pnpm to v12.15.0 (#2046)
- Update okhttp to v5 (#1851)
- Update dependency net.java.dev.jna:jna to v5.19.1 (#1820)

</details>

## 2.21.0 (2026-10-23)

### Features

- Show verified platform handles in profile header [#1757] (#1911)
- Add event info sheets to posts, profiles and identity docs (#1955)

### Improvements

- Improve post link parsing [#1984] (#1991)
- Use a single connection in gravity cron job (#1983)
- Allow resending of messages to Kafka (#1980)
- Add validation of blob uploads (#1977)
- Use NotoSansMono for monospace text and inputs [#1957] (#1960)
- All text inputs now use the app's own font [#1867] (#1958)
- Use read-only db connection in CI (#1954)
- Add content_type to events and hide reposts from Explore (#1906)
- Update to Tokio 1.54.0 (#1946)
- Use a single database connection per request (#1905)
- Remove SeaORM's mock feature (#1918)
- Adds an initial content policy (#1913)
- Avoid semi-join planning in the follow suggestions query (#1904)
- Improve performance of for your query (#1901)

### Fixes

- Explicitly rollback and close failed transaction (#1990)
- Use read-write db connection for join pairing session method (#1978)
- Fix blob upload failures due to read only db connection (#1968)
- Use read-write db connection for put pairing session (#1953)
- Fix sync when adding a new server (#1917)
- Fix e2e tests when duplicate content found in feed (#1916)
- Keep grpc channels alive when the app is in the background, or try to reconnect on failure (#1912)

### Documentation

- Document local setup of RustFS (#1975)
- Include valkey in containers to start (#1959)
- Add command examples to perf-test binaries (#1949)

### Other

- Fix kt builder artifacts
- Update renovate rules
- Prevent typescript trying to upgrade to v7
- Bump ubjs to 0.31.0-6 (#2003)
- Fix repost/quote e2e tests failing when scrolling feeds with tall posts (#2004)
- Bump react-native-web to 0.21.4 (#2001)
- Temporarily filter out grayjay posts from Explore feeds (#1999)
- Resolve CVE in dompurify (#1997)
- Fix kt-core bug with identity chain head not resolved correctly (#1996)
- Update base64 dependency to v0.23 (#1993)
- Rework file store drivers (#1920)
- Post e2e-staging failures to #harbor-alerts (#1992)
- Run e2e tests against staging after it's deployed [#1915] (#1976)
- Add HPA autoscalling for push and moderation services (#1989)
- Add autoscaling to server (#1988)
- Trigger e2e runs on server and core changes as well; run e2e against a local server from PR's own code [#1915] (#1966)
- Upgrade to pnpm 12 (#1973)
- Auth token should log as debug not warn (#1974)
- Moderation should use moderation as kafka consumer group name (#1972)
- Add checkpoints for the migration
- Integration regression test for blob uploads (#1969)
- Increate "Build CI images" job timeout to 30 min (#1962)
- Update e2e tests to not expect own reposts in feed (#1965)
- Use valkey for notifs and make valkey a common crate (#1956)
- Set timeouts on PR CI jobs (#1951)
- Use current timestamp in integration tests (#1950)
- Icon review [combined] (#1893)
- Edit link on all docs pages
- Regenerate js protobuf bindings (#1914)
- Build the following array once in the feed query (#1902)
- Update Node.js to v24.22.0 (#1833)
- Post-ubrn build diff (#1903)
- Log valkey connection errors (#1896)
- Remove cringey thanks in the release notes

<details>
<summary>Dependencies (39)</summary>

- Update dependency browserless to v14.0.27 (#1929)
- Update dependency dotenv to v18 (#1849)
- Update dependency pg to v8.23.1 (#2000)
- Update dependency @tanstack/react-virtual to v3.14.21 (#1927)
- Update rust:slim-bookworm Docker digest to a24e292 (#1925)
- Update dependency webpack to v5.112.0 (#1941)
- Update dependency lint-staged to v17.6.0 (#1939)
- Update Rust crate serde_json to v1.0.154 (#1934)
- Update Rust crate sha2 to v0.11.1 (#1935)
- Update rust:1.99-slim-bookworm Docker digest to a24e292 (#1924)
- Update dependency metascraper to v5.58.5 (#1931)
- Update docker:29-cli Docker digest to 6fae221 (#1923)
- Update rustfs/rustfs:latest Docker digest to 9ca9559 (#1926)
- Update dependency maestro-runner to v1.1.29 (#1930)
- Update dependency playwright to v1.64.1 (#1932)
- Update dependency turbo to v2.11.9 (#1933)
- Update dependency @bufbuild/buf to v1.74.0 (#1937)
- Update dependency emojibase-data to v18 (#1943)
- Update valkey/valkey Docker tag to v9 (#1945)
- Update dependency puppeteer to v25.14.0 (#1940)
- Update dependency @types/react-test-renderer to v19.3.0 (#1807)
- Update dependency react-native-nitro-modules to ^0.37.0 (#1825)
- Update node (#1832)
- Update dependency org.bouncycastle:bcprov-jdk18on to v1.86 (#1821)
- Update dependency com.android.library to v9.4.1 (#1780)
- Update dependency js-base64 to v3.9.4 (#1782)
- Update dependency qs to v6.16.1 (#1824)
- Update dependency sharp to v0.35.5 (#1785)
- Update dependency tsx to v4.23.15 (#1786)
- Update pnpm to v10.34.7 (#1788)
- Update dependency @testing-library/react-native to v14.1.0 (#1806)
- Update dependency drizzle-orm to v0.45.4 (#1781)
- Update dependency @bufbuild/buf to v1.73.0 (#1803)
- Update dependency node-html-parser to v9.0.4 (#1784)
- Update dependency @lodev09/react-native-true-sheet to v3.11.18 (#1776)
- Update dependency turbo to v2.11.8 (#1826)
- Update dependency bson to v7.3.3 (#1779)
- Update dependency @biomejs/biome to v2.5.15 (#1775)
- Update dependency @tanstack/react-virtual to v3.14.19 (#1777)

</details>

## 2.20.0 (2026-10-16)

### Breaking changes

- Remove POLYCENTRIC env vars (#1741)

### Features

- Live sync of your own events across devices and tabs #1568 (#1892)

### Improvements

- Implement Validate for verify events (#1887)
- Make FieldDef.format optional (#1890)
- Consider expiring when calculating decayed counts (#1884)
- Bundle twemojis into a font [#1758] (#1767)
- Fix unreachable panic (#1881)
- Loosen validation of empty strings (#1880)
- Log processing of events (#1870)
- Expire posts from top feeds (#1869)
- Better SegmentedButton [#1765] (#1863)
- Vacuum table after updating decayed reaction counts (#1864)
- Move filtering of the collection (#1865)
- Prevent post composer dismissal when it contains a post draft [#1724] (#1749)
- Update Tokio (util, rustls and stream) dependencies (#1855)
- Add validation of attributed to reaction, profile update, reposts, reports and labels events (#1768)

### Fixes

- Fix gravity cron job using expire from run vs expiry time (#1897)
- Add a keyboard shortcut for submitting a post and show hints [#122, #1859] (#1885)
- Fix composer flash on auto-grow on Android [#191] (#1868)
- Fix web sheet scrolling away with page content [#1871, #1874] (#1873)
- Make sure emoji fingerprint renders correctly and consistently for both issuer and claimer [#267] (#1889)
- Improve web composer scroll handling [#190] (#1875)
- Specify a no-transform cache header for stream responses (#1891)
- Disable EmojiCompat (#1888)
- Fix operators for expiring of posts for top feed (#1876)
- Allow empty strings in posts (#1872)
- Gracefully handle processed_content_pkey errors (#1858)
- Dont send empty profile descriptions (#1772)
- Mobile web: better handling of viewport height changes; avoid having to scroll to access CTAs [#1583] (#1751)
- Fix Firefox/Linux twemoji selection style [#1714] (#1754)

### Documentation

- Open up our roadmap and key project milestones (#1770)

### Other

- Squashed commit of the following:
- JS tests are failing following the validation now allowing empty strings (#1886)
- Validation with uniffi #231 (#1878)
- Update the roadmap with media publishing and verifications in feeds
- Refactor login methods to not require any rollback on failure (#1866)
- FAQ about how we differ from nostr
- Experiment with faster rust builds, outside of Dockerfile (#1861)
- Update the roadmap
- Leftovers after env var rename (#1860)
- Fix broken lockfile (#1862)
- Fix Grayjay-migrator migration DATABASE_URL env (#1857)
- Update the roadmap
- Add all crates to the workspace (#1738)
- Set profile name from the identity tool (#1762)
- Use claude to write our release notes (#1763)
- Link the alias of the official harbor account (#1764)
- Disable NPM publishing
- Disable NPM publishing

<details>
<summary>Dependencies (39)</summary>

- Update dependency metascraper-description to v5.58.4 (#1816)
- Update dependency axios to v1.20.0 (#1808)
- Update dependency metascraper-image to v5.58.4 (#1817)
- Update dependency metascraper-url to v5.58.4 (#1819)
- Update dependency maestro-runner to v1.1.28 (#1783)
- Update dependency metascraper-title to v5.58.4 (#1818)
- Update dependency express to v5.3.0 (#1812)
- Update dependency @bufbuild/protobuf to v2.16.0 (#1804)
- Pin dependencies (#1773)
- Update dependency com.android.tools.build:gradle to v9 (#1847)
- Update dependency playwright to v1.64.0 (#1822)
- Update dependency puppeteer to v25.13.0 (#1823)
- Update dependency better-sqlite3 to v13 (#1845)
- Update dependency globals to v17.13.0 (#1813)
- Update dependency metascraper to v5.58.4 (#1815)
- Update dependency @mermaid-js/layout-elk to v1 (#1843)
- Update Gradle to v9.8.1 (#1828)
- Update kotlinx-coroutines monorepo to v1.11.0 (#1829)
- Update dependency @types/better-sqlite3 to v9 (#1844)
- Update dependency webpack to v5.111.1 (#1827)
- Update dependency del-cli to v8 (#1848)
- Update dependency browserless to v14 (#1846)
- Update Rust crate rand to v0.10.3 (#1792)
- Update Rust crate sha2 to 0.11 (#1838)
- Update vitest monorepo to v5 (#1853)
- Update Rust crate clap to v4.6.7 (#1790)
- Update actions/checkout action to v7 (#1841)
- Update Rust crate indicatif to 0.18 (#1836)
- Update Rust crate uniffi-runtime-wasm to v0.31.0-6 (#1800)
- Update opentelemetry-rust monorepo to 0.33 (#1834)
- Update sea-orm monorepo to v2.0.4 (#1801)
- Update Rust crate tower-http to v0.7.1 (#1799)
- Update Rust crate async-trait to v0.1.92 (#1789)
- Update Rust crate thiserror to v2.0.21 (#1794)
- Update Rust crate futures to v0.3.34 (#1791)
- Update moby/buildkit Docker tag to v0.34.0 (#1830)
- Update wire to v7 (#1854)
- Update rust Docker tag to v1.99 (#1840)
- Update Rust crate regex to v1.13.1 (#1837)

</details>

## 2.19.0 (2026-10-09)

### Breaking changes

- Make identity required in listing events (#1696)

### Security

- Add Validation when storing events (#1590)

### Features

- Unread notification count and subscriptions #120 (#1753)
- RPC endpoints and gRPC subscriptions for unread notifications #120 (#1752)
- Add post menu copy link item [#1726] (#1742)
- Let the users match app theme to system appearance [#1722] (#1723)
- Remove Popular search tab (#1607)
- Profile sharing [#1586] (#1622)
- Show "Following" indictor next to the users you follow [#1566, #226] (#1594)
- Add time of repost to reposts (#1599)
- Add Popular tab when searching posts (#1601)

### Improvements

- Add validation of more events (#1750)
- Avoid web startup white flash by having a static skeleton UI [#1734] (#1745)
- Move the follower badge to be on avatars instead of next to display names (#1732)
- Update the share icon (#1729)
- Remove parallel execution of queries (#1725)
- Add profile confirmation step to pairing process [#1667] (#1705)
- Turn validation errors into warnings (#1708)
- Android "Update available" sheet improvements [#224, #1520] (#1702)
- Remove "hide on user's profile" exception from FollowingBadge logic (#1699)
- Improve emoji picker performance on Android [#1628] (#1629)
- Log slow queries and acquiring of connection (#1679)
- Stop processing events when we hit an internal error (#1671)
- Add 10 second timeout to gRPC handlers (#1676)
- Use pairing links instead of pairing codes [#1640] [#1660] (#1668)
- Add cache for application id in put_events (#1664)
- Update decayed reaction counts in batches (#1654)
- Update gravity value less often (#1649)
- Improve application_id query (#1643)
- Make new device's pairing screen more intuitive [#1564] (#1653)
- Add statement timeout to all queries (#1642)
- Make mentions more distinct [#1569] (#1627)
- Additional reaction search improvements [#1609] (#1614)
- Add emoji search to reaction sheet and other improvements [#1486] (#1582)

### Fixes

- More reliable splash hiding trigger [#1733] (#1740)
- Fix native app white flash on startup [#1733] (#1735)
- Fix initial scroll to a post in a thread being wrong if parent posts are tall [#1727] (#1728)
- Match Android's 3-button navbar style to the theme [#1700] (#1721)
- Make profile banner go all the way to the top (#1712)
- Account for display scaling when selecting avatar variants [#1706] (#1709)
- Fix double-tap causing screens pushed to the stack twice [#1558] (#1697)
- Fix searching users by identity (#1674)
- Handle overflow in reaction_count_decay (#1685)
- Remove the separate iOS-only composer tab screen [#1648] (#1686)
- Fix some link buttons (#1677)
- Prevent many double login pitfalls [#278] (#1670)
- Make Link's description and image optional (#1650)
- Make emojis copyable in selected post content [#1604] (#1630)
- Run migrations before starting server in CI (#1666)
- Fix data race in creation of application (#1665)
- Disable Link verification (#1657)
- Make icon-only Button round [#1646] (#1655)
- Remove validation of delete event's collection (#1651)
- Refresh all threads that would contain a new reply when we post one [#154] (#1615)
- Fix the crash in useSearchPosts (#1610)
- Don't zoom when focussing input on iOS (#1600)

### Documentation

- Fix broken docs links in README (#1612)

### Other

- Enable universal links for android store bunldes and iOS [#1652] (#1755)
- Update kt-core identity and pairing functions (#1759)
- Update renovate.json
- Improve `listEvents()` in polycentric client (#1746)
- Improve the gRPC docs
- Analyze all tables (#1743)
- Regenerate protobufs (#1737)
- Check server's db schema is up-to-date in CI (#1620)
- Grayjay migration tool (#1731)
- Remove clippy work around from Makefile (#1719)
- Use fixed size for identicon avatars (#1713)
- Kakfa auto commit with manual storing (#1720)
- Fix moderation replication lag causing azure response duplication errors (#1715)
- Bumps 'shell-quote' version (#1716)
- Client reuses transport channels (#1710)
- Rename last env vars to use HARBOR in CI (#1624)
- Change quote/repost e2e flows to use the "Latest" feed (#1704)
- Bump proxy-addr and tinypool versions to address security vulnerabilities (#1703)
- Use application in performance test (#1681)
- Remove trusted moderator from ServiceContext (#1683)
- Add Makefile to integration tests (#1682)
- Remove redundant description in merge template (#1678)
- Port js-core tests to kt-core (#1656)
- Move docs links to Forgejo (#1669)
- chore: add a load testing tool for staging (#1645)
- Log server logs in CI output if tests fails (#1663)
- Fix cargo and npm registry publishing in release CI (#1617)
- Reduce identity erasing batch size (#1644)
- Update example .env files to use HARBOR (#1625)
- Typecheck app code in CI [#1611] (#1616)
- Use HARBOR prefixed env vars in CI (#1557)
- Update AWS SDK dependencies (#1605)

<details>
<summary>Dependencies (2)</summary>

- Update dependency @lodev09/react-native-true-sheet to v3.11.16 (#1577)
- Update dependency @biomejs/biome to v2.5.14 (#1576)

</details>

## 2.18.0 (2026-09-22)

### Features

- Support sorting by top when searching posts (#1560)
- Consider the trusted moderator as moderator (#1535)
- Mentions now generate notifications [#276] (#1498)

### Improvements

- Add help message to pairing issuer (#1578)
- Use native iOS QR code scanning capabilities + enable local iOS simulator builds on Apple silicon (#1559)
- Delete all cache and sub table rows on ban (#1534)

### Fixes

- Render text segments directly otherwise UITextView fails to render them at all [#1592] (#1593)
- Fix searching of hashtags using non-space whitespace (#1579)
- Fetch all relevant hints when displaying a post by introducing a new `get_post` query [#310] (#1548)
- Fix backwards pagination of explore feeds (#1573)
- Attaching large images no longer errors out on web or crashes native apps [#213] (#1549)
- Make post links (incl mentions, hashtags) render as anchors on the web [#299] (#1502)
- Fix anonymous users not seeing default People page results [#1479] (#1530)

### Other

- Remove more unused dependencies (#1589)
- Fix registry handling for rs-core packaging (#1588)
- Publish packages to Forgejo registry; fix npm publishing (#1553)
- Add kt-core CI jobs for Forgejo (#1512)
- Update db schema (#1580)
- Simplify creating of cursors (#1563)
- Switch containers to use HARBOR_ prefix for env vars (#1552)
- Move cursor filter default to rpc handler (#1561)
- Allow migrations to work with HARBOR_DATABASE_URL (#1554)
- Prefix telemetry env vars with HARBOR_ (#1555)
- Use HARBOR_ prefixed variables in .env examples (#1556)
- Use HARBOR_ env var prefix in moderation tests (#1551)
- Use HARBOR_ prefixed env vars in docs (#1546)
- Allow HARBOR_ and POLYCENTRIC_ env vars in verifier bot (#1539)
- Improve kt-core exception handling/throwing (#1528)
- Remove unused Arc from blocked indentities (#1531)
- Allow CONTENT_BLOB_OS env var to be prefixed with HARBOR (#1547)
- Remove a couple of unused imports (#1538)
- Allow HARBOR_ and POLYCENTRIC_ env vars in js-core example (#1545)
- Allow HARBOR_ and POLYCENTRIC_ env vars in kafka crate (#1543)
- Remove unused dependencies from push notifications service (#1542)
- Allow HARBOR_ and POLYCENTRIC_ env vars in push notifications service (#1541)
- Allow HARBOR_ and POLYCENTRIC_ env vars in moderation service (#1540)
- Allow HARBOR_ and POLYCENTRIC_ env vars in server (#1537)
- Allow HARBOR_ and POLYCENTRIC_ env vars in Harbor app (#1536)
- Add basic list verification claims test (#1532)
- Add generation of verification claim (#1533)
- Add e2e tests for removing verification requests [#265] (#1481)
- Improve performance of recommended feed (#1522)
- Add index for ListEvents (#1526)
- Add identities for all referenced events [#1492] (#1519)

## 2.17.0 (2026-09-11)

### Improvements

- Add outcome status display to pairing issuer screen (#1510)
- Improve search of users (#1501)
- Introduce consistent emojis across platforms. Make selected emoji icon change on toolbar too. [#307,1470] (#1500)

### Fixes

- Truncate post content by parsed segments to improve behavior when cap falls inside a mention or a link [#1509] (#1517)

### Other

- Add CODEOWNERS
- Fix: Do not add margin to all content of a post
- Include identity in profile search data (#1508)
- Add info to claimer screen (#1511)
- mh/web-use-png-sprites (#1516)
- Twemoji should be serverd on the static cdn (#1514)
- Fix iOS emoji bug, render as pngs vs svgs
- Revert "Try to fix buildkit on new futo runners"
- Try to fix buildkit on new futo runners
- Fix the changelog on releases
- Fix the toaster hide causing other portal re-mounting [#1480] (#1499)
- Revert to building APK with eas
- Enable all server's integration tests (#1494)
- Delete duplicate issue template directory (#1495)
- Build the APK on our own runners vs expo eas
- Users can now remove verifiers (both pendng and successful) from their claims [#265] (#1455)
- Run tests for rust server (#1493)
- Rely on buildkit caching layers and not just that our images exist
- Fix the service image for buildkit
- Modifications to buildkit
- Modifications to buildkit
- SDK builds should cache and be per workflow, no need for a develop.yml files
- Update db schema (#1490)
- Better detection of rs-sdks for deploy flows
- Add generic pipeline filter functions (#1489)
- Improve copy button in pairing screen (#1484)
- Another restructure to the CI flow (#1488)
- Fix prod builds having wrong revisions
- Remove nighly verifier bot health check as we monitor them with harbor-o11y now
- Improve caching of docker image builds
- Add db schema (#1467)
- Update CI & MR's to have a status job
- Update the charts to point to the new registry
- Upgrade to cosign v3
- Update the CI to fix cd production
- Regenerate bindings (#1483)
- Display pairing info on a card [#304] (#1482)
- Rework pairing approval sheet lifecycle (#1474)
- Staging CD should submit apps
- Restructure CI/CD deps (#1478)
- Drop _model suffix from entity modules (#1472)
- Pass through Android env vars (#1473)
- More optimisations to the CI/CD flow fo quicker deployments to environments
- More optimisations to the CI/CD flow fo quicker deployments to environments
- Fix CI
- Move all dependencies for the integration tests to dev-deps (#1466)
- Improve reaction_tally_decayed_count index (#1465)
- Fix building of tests (#1464)
- Use kebab case for binaries (#1463)
- Disable gitlab ci
- Fix the CI when merged (#1462)
- Add forgejo workers
- Add forgejo tempates
- Update Rust dependencies
- Update sea-orm monorepo to v2.0.2
- Fix CI release stage failure; reuse kt-core-build artefact in publish
- Fix App crash on web when a feed in the background is scrolled and invalidated [#301]

## 2.16.0 (2026-09-04)

### Features

- Image viewer made swipeable and other improvments. [#274, #286]
- Display the name of the application that was used to make a post if not Harbor

### Improvements

- Improve mention rendering, add mention auto-complete behavior, add hashtag support [#275]
- Display the full identity document on a profile
- Rework identity pairing protocol [#256] [#258]

### Fixes

- Fix collision resolution when a sequence number is the same for a post
- Fixes quote post flashing glitch when the post can't be found
- Moderation label warnings included in notifications and search; and the app uses labels from all connected servers [#205]
- Fixes image viewer scrolling on web [#261]

### Other

- Add release notes to mattermost
- Remove unused reaction summary, reaction tally and reply count models and tables
- Fix reply count on posts
- Add indices to support the recommended feed
- Polish identity pairing flow
- Fix reaction metadata
- Add metrics for the verifier-bot
- Use cache tables for post stats
- Fix kt-core build errors, and publish kt-core on tags
- Kotlin-core becomes kt-core, with new CI build/publish jobs [#118]
- Fix decay clamping going negative
- Update docs to describe the new pairing system
- Fix hydration error caused by button-in-button rendering on web [#293]
- Fix hydration error in web release build
- Speed up GetPostThread
- Fix the identity sheet overflowing on web
- Fix a bug where the query caches empty and cause profiles to be empty
- Deleting by private key should delete by all associated identities
- Add indexes to computed tables to support inversions
- Bring back RadioGroup disabled style [#288]
- Fix the js-sdks pipeline
- Improve deletes deadlock
- Don't error on empty reply parent in put_events
- Update dependency @noble/curves to v2.4.0
- Update dependency tsx to v4.23.13
- Improve performance of deletes
- server-workers opts for better logging and disabling durable writes
- Optimize the rust docker images to build quicker
- Fix the version on web showing incorrectly
- Admin tooling to delete events from an identity or public-key
- Split updating gravity and all decayed reaction counts [#292]
- Fix doc for adding application
- Add read-only db pool to push notifications service
- Update to Mio v1.2.3
- Add read-only db pool to moderation service
- Give db pool metrics a unique name per pool
- Use read-only database connection pool
- Add read-only connection pool
- Use ServiceContext in content and pairing service
- Add more methods to perf-test timing tool
- Sort feed posts by top in perf tests
- MAX connections of pg can be set from env variables. Add metrics
- Deduplicate a lot of Rust dependencies
- Update dependency node-html-parser to v9.0.2
- Increase the max life of a connection and improve pooling
- Add more event kinds to gen-data tool [#272]
- Update dependency webpack-cli to v7.2.3
- Make emoji optional in reaction table [#290]
- Pre-calculate the decayed reaction count for posts [#285]
- Consolidate rs-core time handling
- Consolidate signature handling
- Make panics in rs-core more recoverable [#118]
- Fail test if put_events errors
- Use make psql in explain.sql
- Update dependency @biomejs/biome to v2.5.11
- Include common words in hashtags in search data [#281]
- Update alpine/helm Docker tag to v3.21.4
- Update dependency turbo to v2.10.12
- e2e to staging, remove create posts
- Fix pipelines when using rs-core-libraries
- Revert radio group disabled style override

## 2.15.0 (2026-08-28)

### Improvements

- Show suggested people to follow in a sidebar widget on the web [#269]
- URL-based routing for Explore/People tabs (+ Explore tab choice no longer persisted on native app) [#270]
- Revamp backup checking and recovery to detect outdated backups [#243] [#263]
- Improve the windowing function of feeds
- Use a hex string for manual pairing codes [#254]

### Fixes

- Fix repost menus not working when scrolled on web
- Fix post or image taps being handled while swiping between tabs [#271]
- Disable inputs in form-like UIs while submitting [#181]
- "Set display name" screen no longer narrows when opening the keyboard on android [#236]

### Other

- Make rs-sdk builds optional, if they haven't changed
- rs-core fallback_runtime should recover from any panic
- Setup default-run for the server
- Add performance test timing tool [#272]
- Fix pagination for explore, recommended and following feeds
- Improve scraper logging
- Further fixes to the scraper to better handle rate limits
- Fixes the scraper to avoid bots and adds more tests
- Add explain.sql
- Don't duplicate identity events in suggest follow
- Add Makefile for common commands
- Fix is_tombstone_authorized tests
- Store event data in a single query [#252] [#272]
- Do not show follow suggestions widget when no suggestions exist [#284]
- Add gRPC decoding tool
- Force centered, width-capped phone-like layout for tablets [#280]
- Add push notification service to compose.yml
- Remove the gap between thread lines
- Improve e2e test reports
- Make pagination tests stricter [#283]
- Add performance tests data generator [#272]
- Check errors from put_events in integration tests
- E2E tests can now run on devices and web
- Various performance improvements for put_events [#272] [#252]
- Migrate to wasm2 player for uniffi
- Bump ubrn
- Change app environment to web
- Fix various Clippy lints
- Add utilities to rs-core for merging differing label sets [#205]
- Consolidate login paths [#244]
- Rename app to web to be more clear
- Add default follow suggestions [#260]
- Clean up server integration tests [#232]
- Update dependency @biomejs/biome to v2.5.10
- Update setting-up-an-alias guide link
- Fix packages/react-native insufficient abiFilters
- Fix the failing verifier-test
- Fix failing rumble scraper
- Fix the verifiers bot for rumble and improve tests
- Update docs to discuss backups [#247]
- Include follow events for follow suggestions [#253]
- Refactor hydration pipeline
- Switch follow suggestion pipeline to generic hydrate function
- Fixes Avatar fallbacks
- Users can now see a list of suggested people to follow [#227]
- Fix: missing ubrn generated files
- Fix potential race condition with expo-sqlite
- Fix safe area not being applied on the threadlist
- Add GraphService::suggest_follow [#227]
- Update dependency com.android.library to v8.13.2
- Single source of truth for moderation labels in rs-common
- Remove unneeded clone of auth token
- Update dependency js-base64 to v3.9.3
- Update dependency turbo to v2.10.11
- Update dependency html-get to v2.26.10
- Update dependency @tanstack/react-virtual to v3.14.10
- Update dependency @lodev09/react-native-true-sheet to v3.11.12

## 2.14.0 (2026-08-21)

### Features

- Users can block other identities/profiles [#164]
- Add backup support [#174]
- Explore feed should support Top filter ranked by votes [#184]
- Prompt for auth when trying to perform any actions logged out [#186]

### Improvements

- Improve post ui so text can be selectable etc
- Following feed should also sort by top or latest [#184]

### Fixes

- Change the scroll to top and refresh logic so content is not hidden above the feed [#142]
- Tabs should not switch when changing query #204
- Improve feed performance [#216]
- Minor fixes to display of profile info [#214,#212,#135]

### Other

- Fix overflowing verifier list
- Add better guards against signing keys doing identity rotations [#207] [#240]
- Text links can render as regular weight
- Web support thread anchoring. Native flash fixes
- Make explore the landing screen
- Fix cache headers
- Fix the @expo/ui pager viewer for iOS
- Minor fix to styling of claim list
- Simplify the verifications tabs on profiles
- Minor styling changes to verification claim item
- Add back logging colours
- Web can remember scroll positions when navigating
- Exclude own posts from recommended feed
- Don't include own interactions in recommended feed
- Clients should reorder with a decay too, not just top votes.
- Re-selecting the feed option should emit a refresh
- Compact Feed tabs into Sort Options
- Never minimize the main nav bar on ios
- Add small fixes for identity backups
- Update dependency html-get to v2.26.9
- Update dependency @biomejs/biome to v2.5.9
- Downgrade the react-native-pager-view to v8
- Fix iOS Pressables not responding
- Decay reaction count by age in following and explore feeds
- Fix feeds merging when ranking by votes
- Attempt to fix liquid glass not adopting the correct theme
- Add generic hydrate function for data pipeline
- Send profile event for reposts [#177]
- Verification request now uses the main search system
- Show more text cleanup
- Update the Harbor Docs
- Tab bars can be scrollable
- Fix plaform verifications bugs
- Fix a flash that happens on profiles with an alias configured
- Improve the UX of Verifications and make them look more like posts
- Improve the routes and loading methods used for verifications
- Various small changes to enable the use of Harbor in Grayjay [#118]
- Add PaginationParams
- Fix ios font not rendering correctly
- Fix safari not rednering NotoSans correctly
- Adjust web fonts and reduce size of left nav sidebar
- Fix: posts time should never shrink
- Web renders relevant titles to the browser
- Web should have sticky headers
- Rewrite example .env files & docs
- Update Rust crate thiserror to v2.0.20
- Improve multi tabbed pages
- Use env::home_dir
- Update Expo Packages
- Add replies by followees to recommended feed
- Add qoutes by followees to recommended feed
- Add a for you feed [#184]
- Improve logic for feed tabs
- Fix: Remembered feed sate hydrate race condition
- Add recommended feed
- Only include posts created by followees in following feed
- Simplify our README file
- Bring identity prop back to explore feed
- Fix: web following feed not loading after direct entry if identity not initiatlised
- Add reposts by followees to following feed
- Web should scroll on the window level not inner component
- Update async-trait
- Add posts followees reacted on to explore feed
- Update dependency webpack-cli to v7.2.2
- Update dependency bson to v7.3.2
- Update dependency turbo to v2.10.10
- Fix Android scroll performance post iOS fixes
- Make explore feeds always global
- Improve the scrolling state on profile pages
- Fixes scrolling issues on iOS
- fix explore tab styling
- Fix usage of log
- Add sort_by to GetExploreFeedRequest
- Drop log dependency
- Add documentation for the db tables
- Fix initial mobile screen styling
- Remove all default features from all rust dependencies
- Update dependency @biomejs/biome to v2.5.8
- Update dependency html-get to v2.26.8
- Update dependency zustand to v5.0.15
- Update docs and comments about identities to match the latest behavior
- Update dependency @lodev09/react-native-true-sheet to v3.11.11
- Revert "As a user, I can block other identities [#164]"
- As a user, I can block other identities [#164]
- Use generic SortedBy parameter in feeds pipeline
- Fix web deploy script
- Make sure the assets dir also goes through the static bucket
- Check events are authorised before updating cache tables
- Push static web assets over to our static bucket
- Fix signup bar on mobile web showing on onboarding screens
- Fix notifications refresh icon being stuck when eager loading
- Fixes a bug where avatars are lost on changing profile info
- Improve feeds loading performance
- Fixes incognito mode not rendering the app [#216,#214]
- Remove unused dependencies from server
- Backfill reaction_tally table
- Backfill follow table
- Update reaction reaction_tally tables on reaction (deletion)
- Add TestClient::react methods
- Truncate display names to 50 characters to prevent poor performance#
- Web homepage should be explore. Add in a drawer menu for smaller viewports
- Update the docs an introduce a join site

## 2.13.0 (2026-08-13)

### Features

- Android APK builds will not try to self update [#183]

### Improvements

- Feeds will now wait until all servers respond before loading (by default).

### Fixes

- Fix paging apps when servers return different page sizes / histories
- Minor spacing and visual tweaks

### Other

- Push service should use http2
- Fix production app pipeline
- Document reaction and reaction_tally tables
- Prefix versions of helm charts with a g
- Apps should have deploy environments like services do
- Create reaction_tally row on post creation
- Update dependency @lodev09/react-native-true-sheet to v3.11.10
- Update dependency twitter-api-v2 to v1.29.1
- Stop rendering the pairing screen as a sheet
- Show initial profile data after signup
- Always use rs-common for identity chain logic [#200]
- Add follow table
- Only fetch content when tab first entered
- Fix: attempt to fix ios loading icon not showing
- Attempt to improve android list performance
- Update dependency @rn-primitives/portal to v1.5.3
- Update dependency html-get to v2.26.5
- Update dependency turbo to v2.10.9
- Update dependency pg to v8.23.0
- Use common crate in integrations tests
- Add generic PageInfo and CursorFilter
- Adds maestro E2E testing
- Fix moderator service not being in sync with servers
- Display labels attached to posts, and a warning overlay if dictated by moderation preferences [#175]
- Inrease hitslop for emoji reactions
- fix: emoji styling
- Update dependency tsx to v4.23.11
- Improve fmt::Debug for SignedEvent, PublicKey and ContentDigest
- Fix require cycle warnings on react native
- Provide identity hints for signers of event hints [#175]
- Add docs about test moderator
- Improve fmt::Debug implementations
- Improve search results

## 2.12.0 (2026-08-10)

### Features

- Users can now search for users and posts [#185]

### Improvements

- Reports from moderator identities are immediately republished as content labels [#189]

### Fixes

- Fixes composer bugs with scrolling that are more prominent with sheets. [#133]

### Other

- Fixes composer bugs with scrolling that are more prominent with sheets. [#133]
- Fix various issues with searching
- Update dependency tsx to v4.23.9
- Update dependency node-html-parser to v9.0.1
- Update dependency browserless to v13.6.12
- Update Rust crate serde_json to v1.0.151
- Update dependency js-base64 to v3.9.2
- Add TestClient to server integration tests
- Update dependency @biomejs/biome to v2.5.7
- Update dependency html-get to v2.26.4
- Fix docker images copying local build artefacts
- Backfill content_profile_update table

## 2.11.0 (2026-08-07)

### Improvements

- Better logging for rust services
- Connect "hide" moderation preferences to feed request "omit_labels" [#114]
- List users who reacted to a post [#117]

### Fixes

- Allow signing keys to re-publish the current identity document [#199]
- Fixes identity pairing crash on Android [#194]
- Do not trust the pairing session identity provided by the server [#193]
- Fix display name overflowing if too long [#136]
- Fix report sheet dismissal leaving the page non-interactive [#182]

### Other

- Add metadata to event bundles in search results
- Update to Sea-ORM v2.0.1
- Kafka should support cluster id prefixes
- Add SearchService
- Don't store content rows when event is not stored
- Update dependency tsx to v4.23.5
- Allow jobs to be interupted
- Update Rust crate time to v0.3.54
- Attempt to slim the size of the rust image
- Update dependency browserless to v13.6.7
- Update dependency @biomejs/biome to v2.5.5
- Cleanup env variables declarations so they are in a central config.rs
- Use GIT_DEPTH=1
- Update telementry for moderation service on labelling
- Update sea-bae to v0.2.2
- Fill content_profile_update table on profile updates
- Add opentelemetry metrics
- Remove manifest deploy jobs
- Workers should have chart prefix
- server chart should specify grpc headers
- Servers should also support workers in the helm charts
- Change the port of the docs to 3001
- Various doc updates
- moderation and push notifications should have a staging environment too
- Add helm charts for other services
- Set runtime expo envs
- Kafka module to support mtls
- Server deploy jobs should trigger on chart changes
- Add server chart
- Handle delete confirmation without throwing an exception
- Remove manifest rolling restarts for webapp
- Add helm chart for the webapp
- Make SegmentedButtons the same size on all platforms

## 2.10.0 (2026-07-31)

### Features

- Servers can have moderators and the ability to ban identities [#168,#160]
- Users can select their moderation preferences [#114]
- Clients can authenticate against servers with a JWT `Authorization` header.
- Users can configure their servers [#163]
- Reaction counters on posts [#117]

### Improvements

- Improve scroll performance on web
- Reactions can now be chosen from a suite of emojis [#84]
- Add more (push) notifications [#166,#165]

### Fixes

- Fixes issues with visible areas when the keyboard is open
- Fixes moderation preferences on small screens and renames moderation labels [#114]
- Moving the cursor in the compose sheet no longer causes it to stop moving forward when a character is typed [#169]
- Respect deletions in post screen [#159]
- Prevent avatar from swallowing presses [#152]
- Fixes the verifications bottom sheet not closing after success

### Other

- Post header spacing tweaks and line height reduction
- Fixes regression on iOS composer [#169]
- Rename the expo app
- Reports test reports to gitlab
- Do not throw unauthenticated errors to keys not in the identity document as they may be stale
- Temp remove server staging deploy job
- fix: iOS and Android builds failing
- Update docs to follow Harbor branding
- [#149] Clean up and expand event filtering in feed pipelines
- fix: increase concurrency

## 2.0.9 (2026-07-24)

### Features

- Ability to share posts to other apps [#134]
- Users can verify their social profiles [#167]
- Verifier bot service [#167]

### Improvements

- Thread requests respect omit_labels [#149]
- Link previews can be remove [#139]
- Cache link preview data on servers [#128]
- Improve reply count handling [#116]

### Fixes

- Allow sidebars to scroll through [#172]

### Other

- Pass through correct server verifiers env to web
- Run the verifier on postgres
- Fix the oauth flow on ios
- Update dependency @lodev09/react-native-true-sheet to v3.11.9
- Deploy verifier-bot service to production
- Update sea-orm monorepo to v2.0.0
- Update dependency lint-staged to v17.1.0
- Update dependency browserless to v13.6.5
- Update Rust crate thiserror to v2.0.19
- Update Rust crate serde to v1.0.229
- Update Rust crate anyhow to v1.0.104
- fix: biome errors
- Update dependency @bufbuild/buf to v1.72.0
- Update dependency js-base64 to v3.9.1
- Update lockfile
- Remove expo-router alert launching the app
- Update dependency @lodev09/react-native-true-sheet to v3.11.9
- Update dependency @biomejs/biome to v2.5.4
- Update dependency js-base64 to v3.9.1
- Update dependency browserless to v13.6.4
- Update Expo Packages
- Remove stale claim route
- Update sea-orm monorepo to v2.0.0-rc.43
- Update Rust crate clap to v4.6.2
- Update Rust crate tokio to v1.53.0
- Remove constants from app.config
- Fix web title being blank
- Update Expo Packages
- Update Rust crate aws-sdk-s3 to v1.138.1
- Optimize zustand updates

## 2.0.8 (2026-07-17)

### Features

- [#116] Reply counts on posts

### Improvements

- Centralize settings local storage, establish a pattern [#126]
- Introduce a minified link preview variant for when shown in feeds [#140]

### Fixes

- Reduce risk of flash bang when opening the app in dark mode
- [#171] Changing tabs on android no longer crashes the app
- Profile tabs (posts & verifications) breaking
- Fixes a race condition with save profile sheet closing [#141]

### Other

- Update dependency browserless to v13.6.2
- Update dependency js-base64 to v3.9.0
- Update dependency @testing-library/react-native to v14.0.1
- Update dependency browserless to v13.6.1
- Update dependency turbo to v2.10.5
- Fix critical dependency
- Experiment rebrand to Harbor
- Set default branch in biome
- re-animated and rn worklets downgrade to fix ios crash
- (fix): iOS binding not generating correctly
- Persist kafka logs in compose.yml
- Update dependency @lodev09/react-native-true-sheet to v3.11.6
- Update React Native Ecosystem Modules
- Update dependency js-base64 to v3.8.1
- Update dependency @lodev09/react-native-true-sheet to v3.11.5
- Alter CI caches to remove rust /target
- eslint -> biome
- FIX: temp remove typecheck from CI as it requires deps
- FIX: ios app crashing
- Update pnpm to v10.34.5
- Update rust Docker tag to v1.97
- Update docusaurus monorepo to v3.10.2
- Update dependency @biomejs/biome to v2.5.3

## 2.0.7 (2026-07-13)

### Improvements

- [#95] Serve label events and allow filtering of label targets at request
- [#153] Apex domains (ie. domain.tld) can now be used as aliases

### Fixes

- [#138] Fixes accidental navigation before onboarding

### Other

- Remove Link from topbar logo
- Display a toaster when a claim is verified
- Push to servers when claims are created or requests are verified
- Remove /profile routes
- Update dependency typescript-eslint to v8.63.0
- Update dependency puppeteer to v25.3.0
- Update dependency turbo to v2.10.4
- Update dependency webpack-cli to v7.2.1
- Update aws-sdk-rust monorepo
- Update dependency @lodev09/react-native-true-sheet to v3.11.3
- Update Rust crate ed25519-dalek to v3
- Update sea-orm monorepo to v2.0.0-rc.42

## 2.0.6 (2026-07-10)

### Features

- [#158] Introduce follow and follower lists

### Improvements

- [#115] Users can verify claims, if requested by the claimer
- [#115] Lists requested users for claims and an inbox for showing requested verifications
- Support refreshing threads
- [#115] Request verification can now be targetted to users via search or their follow lists
- [#115] Add verifications to profiles and allow for requesting to users from there
- Improve verifications creation UX

### Fixes

- Avatars and names on notifications now link to profiles
- [#108] Fixes a bug where content is not removed from feed

### Other

- Fix follow pages not hydrating the profile information
- Upgrade to Expo 57
- Fix #157
- Update vitest monorepo to v4.1.10
- Patch rn-primitives to work on web
- Fix failure when stopping docs review CI pipeline
- Add indices for sorting
- Update rn-primitives to v1.5.2
- Update dependency html-get to v2.26.0
- Update dependency turbo to v2.10.3
- Change moderation CI script such that scraper is not run
- Adds download links to the docs

## 2.0.5 (2026-07-06)

### Features

- [#127] Introduce DNS based username aliases for profiles (ie. you@domain.com)

### Improvements

- Improvement to Android performance
- [#114] Images fallback to other servers if they fail to load
- [#143] Use expo-image and recyling in the lists
- Improve react app `useQuery()` progress tracking
- Users can now delete their claims
- Increase debounce timeout for loading link previews

### Other

- Update dependency webpack-cli to v7.1.0
- Update react-navigation monorepo
- Renovate: group rn-primitives to a single MR
- Update dependency typescript-eslint to v8.62.1
- Update aquasec/trivy Docker tag to v0.72.0
- Update dependency @lodev09/react-native-true-sheet to v3.11.2
- Update dependency webpack to v5.108.3
- Update dependency @biomejs/biome to v2.5.2
- Update dependency prettier to v3.9.4
- Update dependency browserless to v13.5.3
- Update dependency turbo to v2.10.2
- Update Rust crate time to v0.3.53
- Update React Native Ecosystem Modules
- (fix): failing tests for app-tests
- Update dependency puppeteer to v25.2.1
- Update Node.js to v24.18.0
- Update dependency turbo to v2.10.0
- Update dependency eslint to v10.6.0
- Adds server side models for verifications
- (fix): ios wrong generated code
- Update dependency @biomejs/biome to v2.5.1
- (fix): cross platform crypto manager
- Update dependency html-get to v2.24.7
- Update dependency playwright to v1.61.1
- Update dependency prettier to v3.8.5
- Update dependency react-native-nitro-modules to v0.35.10
- Update react-navigation monorepo
- Update dependency js-base64 to v3.8.0
- Update dependency metascraper-url to v5.51.1
- [#115] RPC endpoints for Claims
- (chore): Invalidate cache when adding a new claim
- (fix): styling of verifications screen
- Update dependency browserless to v13.4.1
- Update Rust crate anyhow to v1.0.103
- Update Rust crate env_logger to v0.11.11
- Update Expo Packages
- Update dependency ts-loader to v9.6.2
- Update Rust crate log to v0.4.33
- Update Rust crate time to v0.3.51
- Update aws-sdk-rust monorepo
- Update dependency globals to v17.7.0
- Update dependency metascraper to v5.51.1
- Update dependency metascraper-description to v5.51.1
- Update dependency metascraper-image to v5.51.1
- Update dependency metascraper-title to v5.51.1

## 2.0.4 (2026-06-26)

### Features

- UI for claims creation and view
- [#115] Add ui for making a claim
- Add proto changes (buf vs protoc) and introduce verifications proto types

### Improvements

- Add indices for event keys in feed queries
- [#107] Pagination for feeds
- [#97] Link previews for posts

### Fixes

- [#105] Fix ThreadList loading on web
- [#102] Use UTC explicitly in all event timestamps

### Other

- (fix): specify the correct manifest files for staging scraper
- Change deploy paths for push and moderation services
- Scraper Service Staging Deployment
- (fix): failing pipeline as latest image doesnt exist
- (fix): failing tests
- [#129]: Display toasters for copying to clipboard, posting, etc
- Add link copy component to claims form
- Cleanup the scroll logic for the claims form
- Add animations for when steps appear
- (fix): iOS fixes and rename Hacker News
- Link Previews Deployment Update
- Renovate should wait 72 hours
- Update dependency @lodev09/react-native-true-sheet to v3.11.0
- Update dependency lint-staged to v17.0.8
- Update sea-orm monorepo to v2.0.0-rc.41
- Update typescript-eslint monorepo
- Update aquasec/trivy Docker tag to v0.71.2

## 2.0.3 (2026-06-19)

### Security

- [#100] Content pulled from servers verifies its digest hash

### Features

- [#109] Introduce a notifications tab to see interactions and follows

### Improvements

- [#106] Verbose logging and updated_at column for push notifications

### Fixes

- [#123] Vector clock verifications too strict and should not reject valid events
- Notifications Error Fix

### Other

- Update Rust crate getrandom to v0.4.3
- Update pnpm to v10.34.4
- [#121] Improve CI speed
- Add turbo clean script and note to README on stale turbo caches
- Update dependency ts-loader to v9.6.1
- Update React Native Ecosystem Modules to ^0.43.0
- Update vitest monorepo to v4
- Update Node.js to v24.17.0
- (fix): Npm job in release failing
- Low-confidence build system quirk fixes
- Update playwright monorepo to v1.61.0
- Update Rust crate tower-http to 0.7
- Update docker Docker tag to v29

## 2.0.2 (2026-06-16)

### Features

- [#96] Use PhotoDNA in Moderation Service

### Improvements

- [#87] Implement better syncing for events and blobs
- [#104] Add more context to notifications
- (feat): Improve the image viewer

### Other

- (chore): Move deployments to environments structure
- [#104] Notifications Update
- Update react-navigation monorepo
- Add deps step
- Update aquasec/trivy Docker tag to v0.71.1
- Update eslint monorepo to v10.5.0
- Update Rust crate time to v0.3.49
- Update dependency better-sqlite3 to v12.10.1
- Update dependency @biomejs/biome to v2.5.0
- Use environment tag on gitlab ci for app
- wip: pagination concept
- [#101] Feed Query Bug Fix
- (fix): bad lock file / downgrade deps breaking builds
- Update react-navigation monorepo
- Update current lockfile
- (fix): changelog doesnt need manual semver
- Update turbo monorepo to v2.9.18

## 2.0.1 (2026-06-11)

### Security

- (fix): bump dependencies

### Features

- [#79] Notification Service

### Improvements

- (feat): Cleanup composer
- (chore): ScrollView to have hiding header too

### Fixes

- Fix Pending Approvals Sheet

### Other

- Update dependency react-native-vision-camera to v5
- Notifications clippy fix
- Update rust Docker tag to v1.96
- Persist Theme Preference
- Update vitest monorepo to v4
- (fix): bypass jest from renovate runs
- Update Node.js to v24
- Update pnpm to v10.34.3
- Bump @noble packages
- Bump rand and getrandom
- Update eslint monorepo to v10
- Update dependency webpack-cli to v7
- Update dependency del-cli to v7
- Update rust Docker tag to v1.96
- Update dependency @eslint/compat to v2
- Update typescript-eslint monorepo to v8.61.0
- Update Rust crate sha2 to 0.11
- Update Rust crate aws-sdk-s3 to v1.135.0
- Update dependency ts-loader to v9.6.0
- Update React Native Ecosystem Modules
- (chore): bump pnpm to 10
- Update playwright monorepo to v1.60.0
- Update dependency globals to v17.6.0
- Update dependency webpack to v5.107.2
- Update pnpm to v10.34.2
- Update Node.js to v22.22.3
- (chore): Group expo packages
- Update dependency react-native-safe-area-context to v5.8.0
- Attempt another android build
- (chore): potential fix to android build failures
- (chore): potential fix to android build failures
- Update dependency com.android.tools.build:gradle to v7.4.2
- (fix): mismtatch and add @ubjs/core
- (fix): pipleine build errors and patch for ubrn
- Update dependency @react-native/eslint-config to v0.86.0
- Update Rust crate serde_json to v1.0.150
- Update Rust crate reqwest to v0.13.4
- Update react monorepo to v19.2.7
- Update aquasec/trivy Docker tag to v0.71.0
- Update Rust crate prost-build to v0.14.4
- Update dependency uniffi-bindgen-react-native to v0.31.0-3
- Update dependency react-native-webview to v13.16.1
- Update dependency eslint-plugin-prettier to v5.5.6
- Update dependency @types/node to v22.19.20
- Update Rust crate aws-config to v1.8.18
- Update Rust crate chrono to v0.4.45
- Update Rust crate log to v0.4.32
- Remove legacy code
- Configure Renovate
- (fix): bottom sheet ios hack
- (fix): EAS build not translating through to actual builds

## 2.0.0 (2026-06-08)

### Features

- Support links in posts & React Native jest tests
- Add trust screen
- (fix): services need runtime deps for sasl
- Moderation service subscribed to kafka events from the servers #94
- Reports

### Improvements

- Scroll to top of feed on tap retap
- Release builds from their tags

### Fixes

- (fix): Pinch to close doesn't navigate back
- (fix): image viewer #89
- #80 Thread Topbar Bug and Related Improvements
- Fixes the composer on iOS showing behind the liquid glass nav
- (fix): Reduce log flooding on bad events
- Put reaction events in interactions collection
- Identity Fixes #72

### Other

- Disclose encryption to apple appstore
- Heif support
- android icon for trust should be verified
- [#83] Statically generated documentation site
- Allow for our moderation service to be run on multiple different servers at the same time
- Add dependency cooldowns to prevent supply chain attacks
- Add env POLYCENTRIC_KAFKA_BROKER_ADDRESS_FAMILY to set broker.address.family
- (fix): Use the correct manifest target
- Update the logo on README.md
- Bring back the LICENSE file
- Pre-commit formatting
- (fix): Wrong avatar shows when editing avatars
- Fixes prettier errors
- Update new deploy envs
- Store 'blobs' client side for identities
- Emoji reactions
- Local state for reposts, and remove some awaits in PolycentricProvider
- Update stale "Getting Started" sections in README
- Single icon component
- Reduce the flex width of PostActionButtons
- Add task templates
- Implement Repost feature
- Delete posts
- (fix): following feed not taking into account tombstones
- (chore): Improve the following state by immediatly updating the state before any committing
- Verify events and support recovation with merkle tree proofs to verify events
- ubrn Developer Experience
- Small UI Fixes
- (fix): Broken rn builds
- Pass caching vars to .cirrus.yml
- Change caching logic for rs-core jobs
- Add dark/light logos for web
- Cache the base Rust image
- (chore): improve the topbar logic when on a thread post
- More UI and UX tweaks
- Minor UI changes
- (chore): remove overrides for pnpm
- (fix): Bad react native build from forced package upgrades
- Simplify the onboarding steps
- Update favicon to new logo
- (fix) android splash icon
- (fix) ios build
- Styling tweaks
- Improve the feed query logic further by introducing a useQuery hook
- Improve UI of a post
- js-node SDK and sqlite storage layer
- Increase Maximum Event Sequence
- Feed view show reply to. Server to return event hint for profile
- Improve query cache and invalidation
- (fix): use polycentric as the environment name not production
- Introduce Hints
- Use 'quick' manifest deploys and tag docker images with environment labels
- Small Uniffi Followup Changes
- (fix): android builds£
- Observables
- Improve Icon Quality
- Remove Yarn
- Simplify feed logic to be their own rpc functions. Remove js side grpc calls and have everything go through wasm
- (fix): web build not having correct patches
- Improve post threading
- (chore): patch the uniffi library instead of downgrading
- (chore): bump wasm-bindgen = =0.2.113
- Change the url paths to have a key fingerprint and sequence number to avoid conflicts. Downgrade to wasm-bindgen = =0.2.108
- Pipeline fixes
- (fix): rn sdk workflow rules
- (fix): formatting of app
- (fix): Web should not use tokio
- Move to uniffi
- Refine ID Pairing
- Server wasm file with correct mime type
- (fix): app deploy prepare job
- Auto deploy pipelines
- Ps/notifications
- Identity Pairing
- Introduce post replies from the parent post view
- Improve the UX around Post replies when on a post page
- Highlight post background
- Add a topbar to mobile feeds
- Use fast runners
- Undo change to app. Trigger CI flow
- Fix rs-sdk-build-ios dep for workflow
- Mh/drop native folders
- Tidy up post fab
- (fix): status bar correct as theme
- Layout fixes on native app
- Expo CI
- rs-core FFI size
- (fix): Take initial useFollows from the local store
- (fix): Do not block app init on sync
- Set max duration for CORS on grpc server
- Bundle migration crate with docker image
- Add the seed servers on the CI
- (fix): layout bug with not taking up full width when not right sidebar
- Moves blob directory to S3 and adds RustFS to docker compose
- gRPC and HTTP to use same port with axum multiplexing
- Build server image
- Feeds take the browser scrolling rather than their own
- Fix up multi image view
- Add images to posts
- First stab at content layer with Avatar implemented
- Restore App Native Build
- Ability to process images from wasm
- Introduce follow feed
- Ability to follow and unfollow identities
- Introduce profile editing
- Ability to reply to a post, and show the parent post on the reply
- (chore): Fix up the onboarding
- Quick cleanup to post routing and the Post component
- Bring back the new post button
- Restructure the core layout
- Work in progress vector clock rework
- Dependency Scanning
- Imporve ListEvent filtering and reverse chronological order the feeds
- Updates to how the identity works on react native
- (fix): Obvious bugs with react native
- Data Model refactor
- Repurpose Sheets for Web Client
- App Using New Theme
- Clean iOS build runner
- Refresh Legacy Workflows
- App: New Theme System
- Merge rs-common and the new server proto types
- CI for the new server
- Prototype of new Polycentric server with separated events / content.
- RN Web Build
- (fix): Correct path for publishing NPM package
- Split out shared code from rs-core
- (chore): allow wasm to work with remote
- Add .nvmrc and set to node 24
- Rework the gitlab workflows to inherit workflow job
- (refactor): Try to use gitlab triggers vs local imports
- Prefix js-sdk jobs
- (fix): If there is a git tag, always fire workflow
- (fix): Bring back rs_core jobs
- Build the js sdks
- (chore): Introduce code formatter
- (chore): only publish when git tags are used
- CI for rust packages
- Misc Dev Usability
- (chore): improve the server flow
- Reduce rs-core size
- Improve structure of the indexdb storage and remove duplicated docblocks
- Update the README
- (fix): js-browser examples now work with the new monorepo
- Services & Legacy Client
- (chore): bring back apps
- Remove submodule
- Clarify the licenses
- (chore): Fix bad import
- Add in turbo
- Bring all repositories into a monorepo
- Clean project
