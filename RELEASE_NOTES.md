# Release notes

What changed for the people using Harbor, newest first. A release's section
is written on its release branch and can be edited there. The pull requests
behind each release are in [CHANGELOG.md](CHANGELOG.md).

## 2.29.0 (2026-12-18)

### ✨ New

- You can now add a banner image to your profile.
- Text inputs now have spell checking turned on.

### ⚡ Improvements

- Profile feeds and stats load faster.
- Reposts of a post can now be viewed.
- The browser extension now limits content width so it's easier to read.

### 🐛 Fixes

- Fixed the follower count shown in the side drawer.
- Fixed an issue where the notification counter could show the wrong number after you cleared notifications.
- Fixed text wrapping problems in notifications.
- Posts dated in the future no longer appear in the latest feed.
- The refresh spinner on the claim screen now behaves as expected.
- The mobile signup bar now shows a notice when you're browsing privately.
- Profiles labelled for moderation no longer show their alias.
- Fixed an issue in Firefox that could stop some background features from loading.
- Fixed an issue where some background jobs never finished.
- Fixed an issue where some images and data could be copied incorrectly.

## 2.27.0 (2026-12-10)

### ✨ New

- You can now switch between multiple identities right from the app.
- GIFs are now supported in the app.
- You can now save and share images from the image viewer.
- The browser extension now asks for your privacy consent before it gets started.

### ⚡ Improvements

- Action menus on the mobile apps now appear as a bottom sheet that's easier to reach.
- The device pairing approval screen has been refreshed to be clearer.
- Link rows in the Anywhere section now look and behave more like posts with links.
- Quoted posts can now be viewed for a given post.

### 🐛 Fixes

- Fixed an issue where some post threads could get stuck in a loop of references.
- Fixed an issue where labels with the same value weren't handled correctly.
- Fixed an issue where the alias guide opened in the same tab instead of a new one.
- Fixed an issue where the manual input box for pairing links changed size.
- Fixed a problem that could occur when erasing an identity.

## 2.26.2 (2026-12-04)

### ⚡ Improvements

- Profiles and their activity should now load faster.

## 2.25.0 (2026-11-27)

### ✨ New

- Events are here: create events, see event details, and verify attendance with attendance claims.
- You can now create claims from a QR code with prefilled details, or clone an existing claim.
- You can delete your identity.
- You can attach images to posts and verification claims by dragging and dropping or pasting from your clipboard.
- You can now see a summary of the reactions on a post.
- You can report content for being sexually suggestive.
- Verification claims now have moderation.
- Native apps now have a side drawer.

### ⚡ Improvements

- Post threads now show a scroll hint, with a solid backdrop so it's easy to read.
- Tooltips are better.
- Links and navigation behave better on the web.
- Profiles load faster.
- Posting and syncing are faster and more reliable.
- Creating events from the sheets is cleaner and easier to use.

### 🐛 Fixes

- Fixed an issue where converted web images had black edges.
- Fixed an issue where scroll lock didn't work for sheets.
- Fixed an issue where a dropdown could steal focus from the quote composer.
- Fixed an issue where deleted content could still appear in your following feed.
- Fixed an issue where follow and repost changes were undone if syncing failed.
- Fixed an issue where locations could be tapped when an event was embedded.
- Fixed an issue where segmented buttons could lay out incorrectly on hidden web screens.
- Fixed an issue where some profile identities failed to load.

## 2.24.0 (2026-11-18)

### ✨ New

- Share content to Harbor from other apps.
- You can now attach images to your verification claims.
- Introducing a first look at Harbor Anywhere and the Harbor browser extension.

### ⚡ Improvements

- Search results now put people you follow first.
- Search ranking now takes the length of a post into account.
- You can now search for a domain on its own to find aliases and emails.
- Server issues now show up right in your server settings list.
- Link previews now stop loading after 5 seconds instead of hanging.
- Added extra protection against Harbor's web app being embedded in other websites.

### 🐛 Fixes

- Fixed search issues with extra spaces and empty search terms.
- Fixed an issue where some links in text could slow things down or freeze the app.
- Fixed scrolling and spacing problems in several bottom sheets.
- Fixed jagged edges on circular icons.

## 2.23.0 (2026-11-11)

### ✨ New

- Profiles can now show moderation labels, and a new warning sheet explains why content was flagged.

### ⚡ Improvements

- Post search is more accurate and handles things like numbers in scientific notation better.
- Aliases now appear consistently across the app.
- Moderation flags now show as warnings by default.
- Larger posts and messages are now supported.
- Profiles that were missing now load, so they always show something or nothing instead of getting stuck.
- Data is stored and loaded more reliably for each of your identities.

### 🐛 Fixes

- Fixed an issue where a username briefly flashed "Anonymous" on the profile page.
- Fixed an issue where web page titles got stuck when switching between tabs.
- Fixed an issue where multi-image attachment previews didn't display correctly in Safari.
- Fixed label pills overflowing their space.
- Fixed missing label hints on profile moderation labels.
- Fixed an issue where a post author's handle was shortened when it was an ID.
- Fixed an issue with live sync not finding your latest content.
- Fixed an issue where the server list could be changed unexpectedly.
- Fixed a memory issue that could slow the app down over time.

## 2.22.0 (2026-11-05)

### ✨ New

- You can now see verified platform handles in profile headers.
- Posts, profiles, and identities now have info sheets with extra details.
- Added a Texas flag and a seahorse emoji.
- Added an error reporting and feedback screen in the app.
- Server moderators now have a report console.

### ⚡ Improvements

- Timestamps now update as time passes.
- Mentions in the composer show display names and are accent-colored.
- Server validation errors and warnings now appear as toasts.
- Reposts and quotes now have counters, and replies, reposts, and quotes count toward the Top feed.
- Reposts are now hidden from Explore.
- Post links are now parsed more accurately.
- Link titles, link descriptions, and profile names can now be longer.
- All text inputs now use the app's own font, and monospace text uses a matching mono font.
- Reply prompt avatars are better aligned.
- Added a required wait before creating a backup.
- Feeds, reactions, and interactions now load faster.
- Each identity can now react to a post only once, and reposts are limited to posts.
- Your login and identity handling has been reworked for a smoother experience.
- Added a content policy and made moderation stricter in store builds.

### 🐛 Fixes

- Fixed the avatar border ring on iOS and made it less prominent.
- Fixed an issue where deleting reactions didn't work properly.
- Fixed repost and quote counters not updating correctly right away.
- Fixed blob upload failures.
- Fixed syncing when adding a new server.
- Fixed connections dropping when the app is in the background.
- Fixed QR code scanning on browsers that don't support it.
- Skeleton loading animations no longer run on inactive pages.
- Browsers are now asked to keep your data in persistent storage.

## 2.21.0 (2026-10-23)

### ✨ New

- Verified platform handles now appear in your profile header.
- Posts, profiles, and identities now have an info sheet where you can see more details about them.

### ⚡ Improvements

- Links in posts are now recognized more accurately.
- Text inputs now use the app's own font, and monospace text uses a new, cleaner font.
- Reposts no longer show up in Explore.
- Your "For You" feed and follow suggestions load faster.
- Blob uploads are now checked to make sure they're valid.
- Added an initial content policy.

### 🐛 Fixes

- Fixed an issue where uploads could fail.
- Fixed an issue where syncing didn't work properly when adding a new server.
- Fixed an issue where the app could lose its connection while running in the background.
- Fixed an issue where pairing devices could fail.
- Fixed an issue where some accounts' identity information wasn't loaded correctly.

## 2.20.0 (2026-10-16)

### ✨ New

- Your own activity now syncs live across your devices and browser tabs
- You can now submit a post with a keyboard shortcut, and hints show you how

### ⚡ Improvements

- Top feeds now let older posts expire, so they stay fresh and relevant
- The post composer can no longer be dismissed by accident when it contains a draft
- Emoji now look the same across devices
- Segmented buttons have been polished

### 🐛 Fixes

- Fixed the composer flashing as it grows while you type on Android, and improved composer scrolling on the web
- Fixed the web sheet scrolling away with the page content
- On mobile web, the screen now handles height changes better, so you no longer have to scroll to reach buttons
- Fixed the emoji fingerprint so it displays correctly and consistently for both people verifying
- Fixed the emoji selection highlight on Firefox for Linux
- Posts and profiles with empty text fields now work properly, and empty profile descriptions are no longer sent

## 2.18.0 (2026-09-22)

#### 🚀 Features

- Support sorting by top when searching posts (#1560) (harbor/harbor@f028e2cad1434f784c2dd5c40ccd88380505f510) by @thomas ([pull request](https://code.futo.org/harbor/harbor/pulls/1560))
- Consider the trusted moderator as moderator (#1535) (harbor/harbor@92701cdb0235fba1bc847924e756a85bcef0b730) by @thomas ([pull request](https://code.futo.org/harbor/harbor/pulls/1535))
- Mentions now generate notifications [#276] (#1498) (harbor/harbor@0d2333cedff1efcd0ef722323c8b7f34b2cdbb9e) by @denis ([pull request](https://code.futo.org/harbor/harbor/pulls/1498))

#### 🐛 Bug fixes

- Render text segments directly otherwise UITextView fails to render them at all [#1592] (#1593) (harbor/harbor@944e95d5bb04d7a46c9091397a1bd38e8008ae9d) by @denis ([pull request](https://code.futo.org/harbor/harbor/pulls/1593))
- Fix searching of hashtags using non-space whitespace (#1579) (harbor/harbor@e83a264ec7202bef7990f88ba65a011f7e51a6a4) by @thomas ([pull request](https://code.futo.org/harbor/harbor/pulls/1579))
- Fetch all relevant hints when displaying a post by introducing a new `get_post` query [#310] (#1548) (harbor/harbor@d70fa67a83637c90f4d9d97c2f7dcd524b24e371) by @brandon ([pull request](https://code.futo.org/harbor/harbor/pulls/1548))
- Fix backwards pagination of explore feeds (#1573) (harbor/harbor@c5a5b3ef4f7336be01919157530ef49bd3b6b86a) by @thomas ([pull request](https://code.futo.org/harbor/harbor/pulls/1573))
- Attaching large images no longer errors out on web or crashes native apps [#213] (#1549) (harbor/harbor@e2e419c24e863b6a84837f76b27080ed74054da1) by @denis ([pull request](https://code.futo.org/harbor/harbor/pulls/1549))
- Make post links (incl mentions, hashtags) render as anchors on the web [#299] (#1502) (harbor/harbor@9649ed0acdc46fb523d32653e05b80c4c99fe286) by @denis ([pull request](https://code.futo.org/harbor/harbor/pulls/1502))
- Fix anonymous users not seeing default People page results [#1479] (#1530) (harbor/harbor@e0d6c203890d983bef549644e9872457f3d8548c) by @denis ([pull request](https://code.futo.org/harbor/harbor/pulls/1530))

#### ⚡ Enhancements

- Add help message to pairing issuer (#1578) (harbor/harbor@a8edeac64e2daf8a063363df057b3d1d22526373) by @brandon ([pull request](https://code.futo.org/harbor/harbor/pulls/1578))
- Use native iOS QR code scanning capabilities + enable local iOS simulator builds on Apple silicon (#1559) (harbor/harbor@0305d64b80e43a5ba7cc1866e67a1e0f7ec0aad3) by @denis ([pull request](https://code.futo.org/harbor/harbor/pulls/1559))

## 2.17.0 (2026-09-11)

Changes since v2.16.0 (2026-09-04). 61 commits, 30 pull requests.

#### 🚀 Features

- Users can remove verifiers, pending or verified, from their claims. Each verifier on a claim has a menu with a remove action, backed by a new `useRemoveVerifier` hook. [#265] (harbor/harbor@0bc0e114c) ([pull request](https://code.futo.org/harbor/harbor/pulls/1455))
- Identity pairing shows its details on a card, and the issuer screen ends in an explicit success or error state (including an expired session) instead of leaving the approval sheet open. [#304] (harbor/harbor@1ebcbcf20, harbor/harbor@d077c1138) ([pull request](https://code.futo.org/harbor/harbor/pulls/1482), [pull request](https://code.futo.org/harbor/harbor/pulls/1510))
- The pairing claimer screen tells the user what to do next after joining a session: approve on the other device once the emojis match. (harbor/harbor@0ea54abd5) ([pull request](https://code.futo.org/harbor/harbor/pulls/1511))
- A Legal notices screen under Settings lists third-party licences, starting with Twemoji. (harbor/harbor@941c03a29) ([pull request](https://code.futo.org/harbor/harbor/pulls/1500))

#### ⚡ Enhancements

- Emoji render the same on every platform and browser using Twemoji. The reaction button shows the emoji you picked instead of a filled heart. [#307, #1470] (harbor/harbor@941c03a29) ([pull request](https://code.futo.org/harbor/harbor/pulls/1500))
- On web the emoji picker draws from a single sprite sheet (1.2 MB, fetched once) instead of one image per cell, so scrolling the grid no longer shows blank cells. Skin tone variants and other emoji outside the picker use individual PNGs. Twemoji assets are served from the static CDN like the rest of the bundle. (harbor/harbor@9c9e2ed75, harbor/harbor@1f0a45177) ([pull request](https://code.futo.org/harbor/harbor/pulls/1516), [pull request](https://code.futo.org/harbor/harbor/pulls/1514))
- User search only considers the latest profile update and no longer matches on the description, which produced poor results. A new `profile` cache table on the server holds the latest profile per identity. Search data now includes the identity itself. [#1496, #1497, #1503] (harbor/harbor@d859478d7, harbor/harbor@3ea0b5c58) ([pull request](https://code.futo.org/harbor/harbor/pulls/1501), [pull request](https://code.futo.org/harbor/harbor/pulls/1508))
- The copy button on the pairing screen has a working timeout and colours that match the app theme with better contrast. (harbor/harbor@0121b966e) ([pull request](https://code.futo.org/harbor/harbor/pulls/1484))
- The pairing approval sheet lifecycle was reworked, which may also resolve a freeze seen on iOS. (harbor/harbor@ebd3b14ee) ([pull request](https://code.futo.org/harbor/harbor/pulls/1474))
- The `reaction_tally_decayed_count` index now covers the event id and sorts descending, so Postgres can use it for the recommended feed. Relates to #272. (harbor/harbor@51067853d) ([pull request](https://code.futo.org/harbor/harbor/pulls/1465))
- Generic pipeline filter functions on the server. [#230] (harbor/harbor@95bbadabe) ([pull request](https://code.futo.org/harbor/harbor/pulls/1489))

#### 🐛 Bug fixes

- Fixed a crash on web when a feed in the background was scrolled and then invalidated. [#301] (harbor/harbor@a32410cd2)
- Truncated post content is cut at parsed segment boundaries, so a cut no longer lands inside a mention or a link. [#1509] (harbor/harbor@14206f4da) ([pull request](https://code.futo.org/harbor/harbor/pulls/1517))
- Hiding a toast no longer remounts other portal content such as sheets and menus. [#1480] (harbor/harbor@f7d121751) ([pull request](https://code.futo.org/harbor/harbor/pulls/1499))
- The 32px right margin meant for the "Replying to" and "Posted with" row (added in 2.16.0) was applied to the whole post body. It now applies only to that row. (harbor/harbor@8d77c8081)
- Emoji on iOS render from PNGs rather than SVGs, fixing broken emoji images. (harbor/harbor@4ffcfa29f)
- `pnpm run:android` passes the Android SDK and NDK environment variables through turbo, so local Android builds find the NDK. (harbor/harbor@4ba3f30a1) ([pull request](https://code.futo.org/harbor/harbor/pulls/1473))
- Regenerated the react-native bindings. (harbor/harbor@c185d4596) ([pull request](https://code.futo.org/harbor/harbor/pulls/1483))

## 2.16.0 (2026-09-04)

#### 🚀 Features

- Image viewer made swipeable and other improvments. [#274, #286] (harbor/harbor@849489bac9d1ce62911c6c5ac194091682b2e354)
- Display the name of the application that was used to make a post if not Harbor (harbor/harbor@8760161ed1bdb4ccd74c574a85be3b9abfc6d090)
#### 🐛 Bug fixes

- Fix collision resolution when a sequence number is the same for a post (harbor/harbor@40411990c442805a3f2f8d478a4873a72ff04300)
- Fixes quote post flashing glitch when the post can't be found (harbor/harbor@e8c37b479484b5931f99e83656a21a876cf9f77c)
- Moderation label warnings included in notifications and search; and the app... (harbor/harbor@f80584964b04f4d030902a91058ddb803185b04c)
- Fixes image viewer scrolling on web [#261] (harbor/harbor@1dd91a5c141d57fa119b622aabeeb7471162c836)
#### ⚡ Enhancements

- Improve mention rendering, add mention auto-complete behavior, add hashtag support [#275] (harbor/harbor@55e994fdaadfa3373619bc02ceb58b6045725179)
- Display the full identity document on a profile (harbor/harbor@e7672d6bf9d962ad55cc6b49cbbb9b2757184bee)
- Rework identity pairing protocol [#256] [#258] (harbor/harbor@9633193f0e7882cdf12ab18658e2efa4e5ba1632)

## 2.15.0 (2026-08-28)

#### 🐛 Bug fixes

- Fix repost menus not working when scrolled on web (harbor/harbor@ea425b9057cfcfee0edd1ccbdd50374a673af918)
- Fix post or image taps being handled while swiping between tabs [#271] (harbor/harbor@a24ceb5e94c0d19f72a05d9028847fd26f8e2f51)
- Disable inputs in form-like UIs while submitting [#181] (harbor/harbor@3c70f899bbbfa74171fbd9dc8a49558f46fa2a33)
- "Set display name" screen no longer narrows when opening the keyboard on android [#236] (harbor/harbor@199e8a62c859ba2112f12270feaa063106077a53)
#### ⚡ Enhancements

- Show suggested people to follow in a sidebar widget on the web [#269] (harbor/harbor@50220ada8d95e17eb75cf42b6c33484f4bc5215c)
- URL-based routing for Explore/People tabs (+ Explore tab choice no longer... (harbor/harbor@08eb2ea277482750d4d4a7da29538db4c6778bdb)
- Revamp backup checking and recovery to detect outdated backups [#243] [#263] (harbor/harbor@e0ad512fa77f1070caddde7407f63c9cbc33ba1d)
- Improve the windowing function of feeds (harbor/harbor@867a356d51ddc735fd3f290f7f1125e4585ccbcd)
- Use a hex string for manual pairing codes [#254] (harbor/harbor@d3931b315e9c6ef27f0c5046ba2bd31752c41679)

## 2.14.0 (2026-08-21)

#### 🚀 Features

- Users can block other identities/profiles [#164] (harbor/harbor@de8be10ec687c0fc3bf20a1caa8cb3c947aec9f5)
- Add backup support [#174] (harbor/harbor@87a50f366a921e8e89797e8ce6d1f687ca9b06aa)
- Explore feed should support Top filter ranked by votes [#184] (harbor/harbor@8f36016153d5df2426091f6400097d685bcbfef4)
- Prompt for auth when trying to perform any actions logged out [#186] (harbor/harbor@81450863da2297eed0a7f7e3ad2e65092901f62c)
#### 🐛 Bug fixes

- Change the scroll to top and refresh logic so content is not hidden above the feed [#142] (harbor/harbor@127a06a52ef5cac8c2c5553ebf206e379b745cf1)
- Tabs should not switch when changing query #204 (harbor/harbor@d6f45eb0ee2ee1f5d0a51617da70a391e97f1ea1)
- Improve feed performance [#216] (harbor/harbor@f8f726c2c340f75aa7d866b50be1fcb5d7d019d3)
- Minor fixes to display of profile info [#214,#212,#135] (harbor/harbor@fcb64fdcce13ad13345874a75a5519f18510af34)
#### ⚡ Enhancements

- Improve post ui so text can be selectable etc (harbor/harbor@b49f14bccba07615112166d6a7f119d8e7513d8d)
- Following feed should also sort by top or latest [#184] (harbor/harbor@3e7c2daecee89252e1c13e6a5b5d25a50d9a3a44)

## 2.13.0 (2026-08-13)

#### 🚀 Features

- Android APK builds will not try to self update [#183] (harbor/harbor@7c61e7e6ab1fd42d938f106c747aa86fe0c3095c)
#### 🐛 Bug fixes

- Fix paging apps when servers return different page sizes / histories (harbor/harbor@9e15a0b8c92b8ae75ec1d3054281699ec75ce600)
- Minor spacing and visual tweaks (harbor/harbor@90875ecd96ec1fb43012eb98870cd8750d7f87bc)
#### ⚡ Enhancements

- Feeds will now wait until all servers respond before loading (by default). (harbor/harbor@5309475ed60daf4ff5f13f424283803ee2bf1425)

## 2.12.0 (2026-08-10)

#### 🚀 Features

- Users can now search for users and posts [#185] (harbor/harbor@3b2b59e3abdfcf03954ac6194dc06d06b1539ba7)
#### 🐛 Bug fixes

- Fixes composer bugs with scrolling that are more prominent with sheets. [#133] (harbor/harbor@6306c206bfe6f15d3a4006fe2e4a6749f6287628)
#### ⚡ Enhancements

- Reports from moderator identities are immediately republished as content labels [#189] (harbor/harbor@8dec158341db8619d9598e7186a7f0fa4d9c4195)

## 2.11.0 (2026-08-07)

#### 🐛 Bug fixes

- Allow signing keys to re-publish the current identity document [#199] (harbor/harbor@993993201b00ffa59f7f515314224e779cb3cdc6)
- Fixes identity pairing crash on Android [#194] (harbor/harbor@e4bad850b7812ced965a30730eaa640b001d1a28)
- Do not trust the pairing session identity provided by the server [#193] (harbor/harbor@4a6b49fb37857d255bfb92d0b48769200e80ddd4)
- Fix display name overflowing if too long [#136] (harbor/harbor@44ace328ea0f5e9a536d1733f69e3c06fa67770a)
- Fix report sheet dismissal leaving the page non-interactive [#182] (harbor/harbor@b564099da6c5aed5e8cff7dae771033a2fad4bc2)
#### ⚡ Enhancements

- Better logging for rust services (harbor/harbor@d26a39dd8d920b03076a965c1684b50aefb3cf05)
- Connect "hide" moderation preferences to feed request "omit_labels" [#114] (harbor/harbor@87ceea3cec64884421fc6a73d8f061b5c551d6ca)
- List users who reacted to a post [#117] (harbor/harbor@3a00fbe1144e15b2a80f68c13cf93d02d0c2ad03)

## 2.10.0 (2026-07-31)

#### 🚀 Features

- Servers can have moderators and the ability to ban identities [#168,#160] (harbor/harbor@535e3f4e02a3b5a2466242504a716066fe9e7798)
- Users can select their moderation preferences [#114] (harbor/harbor@1ef9d7b4da0431e5dd8c19956f45effa84b0249d)
- Clients can authenticate against servers with a JWT `Authorization` header. (harbor/harbor@923712d3455ab0d19b5ba850b43c70ae583df1e7)
- Users can configure their servers [#163] (harbor/harbor@4f378f7d706f71dafe3368b08d31f25928a7c70b)
- Reaction counters on posts [#117] (harbor/harbor@97d32e1daf1928221e2fc97481abbf733a0bcc0a)
#### 🐛 Bug fixes

- Fixes issues with visible areas when the keyboard is open (harbor/harbor@335858788fd96d442b506d1cfca63394580df7a8)
- Fixes moderation preferences on small screens and renames moderation labels [#114] (harbor/harbor@df7390e401d28cae017b9fd2d7bad30065197967)
- Moving the cursor in the compose sheet no longer causes it to stop moving... (harbor/harbor@df4e802da99f0b9a15160574d6762aa0bf3f09a6)
- Respect deletions in post screen [#159] (harbor/harbor@fca4e2e9d2c042e8ffe4b61aca7b37ec3daf8ba9)
- Prevent avatar from swallowing presses [#152] (harbor/harbor@a7045e77c9361368cb731889b53d8be811a55d7e)
- Fixes the verifications bottom sheet not closing after success (harbor/harbor@10cdb3fad35a0134d902ebfa3d918bd0d909a9c7)
#### ⚡ Enhancements

- Improve scroll performance on web (harbor/harbor@8cdbf81cd881e48ca164b19e9ba39be72c4e6992)
- Reactions can now be chosen from a suite of emojis [#84] (harbor/harbor@2eba918bb8905b40a13740273639e97a731e7e1f)
- Add more (push) notifications [#166,#165] (harbor/harbor@2fab13404b513a7e773896a222fb913a1544813c)

## 2.0.9 (2026-07-24)

#### 🚀 Features

- Ability to share posts to other apps [#134] (polycentric/polycentric@b41bc6c0f9ed31d616466b3cfc44309624f3476c)
- Users can verify their social profiles [#167] (polycentric/polycentric@9b5c6ee929b32037204cd32ea831ccde52984f52)
- Verifier bot service [#167] (polycentric/polycentric@0cf4604dd62e4afd11f1ba5d3b1d18536f1f8358)
#### 🐛 Bug fixes

- Allow sidebars to scroll through [#172] (polycentric/polycentric@816be82657b7f9f11cc5c354313ff62c29236cd4)
#### ⚡ Enhancements

- Thread requests respect omit_labels [#149] (polycentric/polycentric@6dd6dfaed00f73c6498feee47eadc870307f9b44)
- Link previews can be remove [#139] (polycentric/polycentric@3dd8a88462120e6a8aab4331516e2a0d68426e8b)
- Cache link preview data on servers [#128] (polycentric/polycentric@512a5e0a549494c500fada46b677e49ca00c49ce)
- Improve reply count handling [#116] (polycentric/polycentric@d105016e0732b5904c83e0bb7f75be4986db8cb2)

## 2.0.8 (2026-07-17)

#### 🚀 Features

- [#116] Reply counts on posts (polycentric/polycentric@ab731555ca2e1f09ea69ecb21057d8502f78eca5)
#### 🐛 Bug fixes

- Reduce risk of flash bang when opening the app in dark mode (polycentric/polycentric@9574e4fe6faaea813235375f083a9952e37c8691)
- [#171] Changing tabs on android no longer crashes the app (polycentric/polycentric@f01a501bcc0e4ed785a48dff4321cbf3691edf50)
- Profile tabs (posts & verifications) breaking (polycentric/polycentric@382acb20ec0abdb0fa4193c70bc0821212415198)
- Fixes a race condition with save profile sheet closing [#141] (polycentric/polycentric@8944529dde1f7769dce342e1edef3b56df737a96)
#### ⚡ Enhancements

- Centralize settings local storage, establish a pattern [#126] (polycentric/polycentric@a2e90f5487d2af0e37084fea366bb7a8b2d4bc75)
- Introduce a minified link preview variant for when shown in feeds [#140] (polycentric/polycentric@a9cd8600d76c672987521ab05608428fd22c4e3e)

## 2.0.7 (2026-07-13)

#### :bug: Bug fixes

- [#138] Fixes accidental navigation before onboarding

#### :zap: Enhancements

- [#153] Apex domains (ie. domain.tld) can now be used as aliases
- [#95] Serve label events and allow filtering of label targets at request
- [#115] Users can verify claims, if requested by the claimer

## 2.0.6 (2026-07-10)

#### 🚀 Features

- [#158] Introduce follow and follower lists (polycentric/polycentric@ef8c105354bfd5dc218d168a6070355b664fe232)
#### 🐛 Bug fixes

- Avatars and names on notifications now link to profiles (polycentric/polycentric@fee6bbe01dbb034d27d3fbc7f552359838bad183)
- [#108] Fixes a bug where content is not removed from feed (polycentric/polycentric@bdd80f93845ace4766a587aedcf804a74d0c9967)
#### ⚡ Enhancements

- Support refreshing threads (polycentric/polycentric@566ca0211ea38f1f6cd99706d7a46fb9392ecf8c)
- [#115] Add verifications to profiles and allow for requesting to users from there (polycentric/polycentric@649ff70741ed3f9d2f18306fb4a7e8b1a61bd401)
- Improve verifications creation UX (polycentric/polycentric@4d2d864baaa863c77683b689bd490fca72108dd3)

## 2.0.5 (2026-07-06)

#### 🚀 Features

- [#127] Introduce DNS based username aliases for profiles (ie. you@domain.com) (polycentric/polycentric@c160f65159acc44453abee82a084c348e026800a)
#### ⚡ Enhancements

- Improvement to Android performance (polycentric/polycentric@65c2cdcf0fcb758a861f520fcb198111484677ce)
- Improve react app `useQuery()` progress tracking (polycentric/polycentric@291d02e6e7fd66b115d8ea870543c99fb888552a)

## 2.0.4 (2026-06-26)

#### :rocket: Features

- UI for claims creation and view (polycentric/polycentric@35edf3f688d18ed75cade9a573eab2c665ea5ab9)
- \[#115\] Add ui for making a claim (polycentric/polycentric@d38b764523f2d501131c76af8c377262947eb507)
- Add proto changes (buf vs protoc) and introduce verifications proto types (polycentric/polycentric@a67e33ef90572038d02441228c03969c85e54368)

#### :bug: Bug fixes

- \[#105\] Fix ThreadList loading on web (polycentric/polycentric@0a340a33f2778d5e292cf89c0f055102d8866a0c)
- \[#102\] Use UTC explicitly in all event timestamps (polycentric/polycentric@59f276c7d99ebadd0773543b2de82864372de819)

#### :zap: Enhancements

- \[#97\] Link previews for posts (polycentric/polycentric@fb0fbf7ddc171d07dcdb211d6f26040e4fcbcca4)
- Add indices for event keys in feed queries (polycentric/polycentric@64fe6c6e8cea044a5eacf87ccf494e84d08f2044)
- \[#107\] Pagination for feeds (polycentric/polycentric@513167e5675a0650f214d1cf0f71955911407549)

## 2.0.3 (2026-06-19)

#### 🚀 Features

- [#109] Introduce a notifications tab to see interactions and follows (polycentric/polycentric@700417ae6278672fef9ec734e85874008ca89c40)
#### 🐛 Bug fixes

- [#123] Vector clock verifications too strict and should not reject valid events (polycentric/polycentric@23b28e730a869d6d43585b92739296354d01d5ff)
- Notifications Error Fix (polycentric/polycentric@de805295b92f788b001b354c29c8fc4337608683)
#### ⚡ Enhancements

- [#106] Verbose logging and updated_at column for push notifications (polycentric/polycentric@867391e1badaeab41a5a422159faa383584f3fcc)
#### 🔒 Security

- [#100] Content pulled from servers verifies its digest hash (polycentric/polycentric@e7d84ff2dad15bfe03c0cbf064bfcb832aab1cae)

## 2.0.2 (2026-06-16)

#### 🚀 Features

- [#96] Use PhotoDNA in Moderation Service (polycentric/polycentric@eddbf0843b17fc714689a3ecb92ca2c8642f92db)
#### ⚡ Enhancements

- [#87] Implement better syncing for events and blobs (polycentric/polycentric@5f3863d808053bb2fdf90fcf467bcbf11bcf7b4c)
- [#104] Add more context to notifications (polycentric/polycentric@ec4edc385e5623256f4838e1c34c9bd0370fd3e3)
- (feat): Improve the image viewer (polycentric/polycentric@64f60c56e00f3b0ef0b95f9723c64810f1265d65)

## 2.0.1 (2026-06-12)

#### 🚀 Features

- [#79] Push notifications(polycentric/polycentric@40937b654b483b1c20fa967389dc82d971687285)
#### 🐛 Bug fixes

- Fix Pending Approvals Sheet (polycentric/polycentric@4192f5f958e9b08be51c565ff24f3b5772b43ea1)
#### ⚡ Enhancements

- (feat): Cleanup composer (polycentric/polycentric@54d805c6be722825347ebe86783bfe778361db13)
- (chore): ScrollView to have hiding header too (polycentric/polycentric@4b663d278278ed5c1704e5d99f780849a62805ac)
#### 🔒 Security

- (fix): bump dependencies (polycentric/polycentric@99b97a3593d4b09c100a944b79f908a0a38c87c4)

## 2.0.0 (2026-06-09)

#### 🚀 Features

- Support links in posts \u0026 React Native jest tests (polycentric/polycentric@ad532ab348a0452775443ad5b848a872e366dafd)
- Add trust screen (polycentric/polycentric@7030026b3ddfc980ded70a9439b8e032ed77bb2a)
- (fix): services need runtime deps for sasl (polycentric/polycentric@658f2a882efa22e8bf43f10c1c4aac59804836e4)
- Moderation service subscribed to kafka events from the servers #94 (polycentric/polycentric@d5f3626e2bdb81eab12479004f7c8124ae408831)
- Reports (polycentric/polycentric@c7682a3e30b22843327dc0585471d2695b4e4a96)

#### 🐛 Bug fixes

- (fix): Pinch to close doesn't navigate back (polycentric/polycentric@f2c335431515ece82da34915f47a78391be65416)
- (fix): image viewer #89 (polycentric/polycentric@dbef2b82c6b76d93efced7f976e868d08a874dc2)
- #80 Thread Topbar Bug and Related Improvements (polycentric/polycentric@56f15f7757650323d749de1ad426acbccb7e081d)
- Fixes the composer on iOS showing behind the liquid glass nav (polycentric/polycentric@96696b3d371b3e7ef3ff8861d89c5c67e18b75ad)
- (fix): Reduce log flooding on bad events (polycentric/polycentric@344385f1830d6fdcdd5b675af75f3015a707d05b)
- Put reaction events in interactions collection (polycentric/polycentric@ab37a86746bbb55f2226163e66c34b9ceb871d3b)
- Identity Fixes #72 (polycentric/polycentric@b2b542bc71bd970c14d55b1ae578f0abef891ef0)

#### ⚡ Enhancements

- Scroll to top of feed on tap retap (polycentric/polycentric@b6a4bcadd17aed377b2900fc49581103d5220e84)
- Release builds from their tags (polycentric/polycentric@78430e42cc63c9aad5cbc577996bab5d41ab2933)

#### 📦 Other

- Fixes prettier errors (polycentric/polycentric@f54247714b3f05709131cedcb9708093f21cec94)
