---

title: Content Moderation
sidebar_label: Content Moderation
sidebar_position: 9
---

# Content Moderation

Moderation on Harbor is something you configure, not something configured
for you. No single company decides what you see.

## Content labels

Posts can carry labels applied by a moderation service: Hate, Self-Harm,
Sexually Suggestive, Sexually Explicit, and Violence. In Settings, Content
Moderation, you choose per label whether to **Hide** matching posts, **Warn**
(which covers the post until you reveal it), or **Show** them, the default.
The warning names the labels and who applied them. Installs from Google Play
or the App Store start with Hate, Self-Harm, Sexually Explicit, and Violence
hidden and Sexually Suggestive warned, see the
[App Store Content Policy](../content-policy-app-stores.md).

## Reporting

Report any post from its "…" menu, with a category such as spam, hate,
violence, child safety, or copyright. Reports go to the moderation service
trusted by your servers.

## Moderators

Moderators of a server get a Moderation section in Settings:

- **Reports** lists the reported posts on every server they moderate,
  oldest first, under Open, Resolved, Dismissed and All tabs. Each post
  appears once, with every category and comment reported against it and
  the servers it was reported on. Actions apply to all of those servers.
  An open entry is handled by **Delete post**, which removes that post
  from those servers, **Ban user**, which removes everything the author
  published there, or **Label**, which applies one of the content labels
  above. Each resolves the reports on the post. **Dismiss** records that
  no action was needed and **Mark as resolved** covers action taken
  elsewhere. Resolved and dismissed entries can be reopened, and a new
  report on a handled post reopens it.

  **Label** files a report from the moderator in the matching category.
  The moderation service republishes reports from the moderators it
  lists as labels, so it has no effect for a moderator it doesn't list.
- **Ban list** per server.

## Your servers, your rules

Each server sets its own policy for what it hosts and recommends, and you
pick the servers whose moderation you trust. Because content is published
to several servers, one server's removal decision doesn't silence a user
for people on other servers. See
[Content moderation & removal](../guides/running-a-server.md#content-moderation--removal)
for how this works on the server side.
