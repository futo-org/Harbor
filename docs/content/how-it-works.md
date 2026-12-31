---

title: How Harbor Works
sidebar_label: How Harbor Works
sidebar_position: 2
---

# How Harbor works

This page explains Harbor in plain language. If you want the technical
version, read the [protocol overview](./protocol/overview.md).

## Your identity is a set of keys

On most networks your account is a row in a company's database. The company
can change it, lock it or delete it.

On Harbor your identity is a set of **keys**. A key is a long secret number
that your app creates and stores on your device. It works like a signature
that only you can make. There is no username and password held by a server,
because there is no server account at all.

A few things follow from that:

- **Nobody can post as you.** Only your devices have your keys.
- **Nobody can take your identity away.** No company holds it.
- **You are responsible for it.** If you lose every device that has your keys
  and you have no backup, nobody can reset it for you. Make a backup in
  Settings, Back Up Identity, and keep the file somewhere safe.

### More than one device

Each device gets its own key. Your phone has one and your laptop has another,
and both belong to the same identity. If you lose your phone, you remove that
one key and carry on with the rest. Your identity, posts and followers stay
the same.

See [Identity & Devices](./features/identity.md) for how to add a device, back
up, and recover.

## Every post is signed

When you post, your app signs the post with your device's key. Everyone else's
app checks that signature before showing the post.

This means a server can't invent a post from you and can't change your words.
The worst a server can do is refuse to pass your posts on. That is why Harbor
uses more than one server.

## Your posts go to several servers

A **server** is a computer that stores posts and hands them out to apps.
Harbor comes with a few [suggested servers](./servers.md), and you can add or
remove servers at any time. Anyone can run one.

When you post, the app sends the same signed post to every server on your
list. When someone opens your profile, their app asks the servers for your
posts and shows whatever it finds.

```mermaid
flowchart LR
  You([You]) -->|same signed post| A[Server A]
  You -->|same signed post| B[Server B]
  You -->|same signed post| C[Server C]
  A --> F([A follower])
  B -.->|offline or banned you| F
  C --> F
```

If Server B shuts down, or decides to ban you, your followers still get your
posts from A and C. It doesn't matter which server hands a post over, because
the follower's app checks your signature either way.

A server can drop you. It can't delete you.

## Missing posts are noticeable

Your posts are numbered, and each one is linked to the one before it, like
pages in a bound notebook. If a server leaves a post out, the gap shows. An
app can tell it is missing something and ask another server for it.

## Feeds and search come from several servers

Recommended feeds and search need a server to do the work, because no phone
can hold the whole network. To stop one server from shaping what you see,
your app asks several servers, merges the answers, and shows which server each
result came from.

See [Feeds](./features/feeds.md) and [Search](./features/search.md).

## Moderation is in the open

On big platforms, posts can be quietly hidden or pushed down. You are not told
and you can't opt out.

On Harbor, moderation shows up as **labels** that you can see: Hate,
Self-Harm, Sexually Suggestive, Sexually Explicit and Violence. For each label
you choose what happens in your feed:

- **Hide**: don't show these posts.
- **Warn**: cover the post until you tap it.
- **Show**: show it as normal.

Labels are applied by a moderation service, which checks new posts
automatically and reviews posts that people report.

Moderation is also per server. Each server decides what it is willing to host
and what it recommends, and no one moderates the whole network. You pick the
servers whose moderation you trust, and a post removed by one server can
still be read from the others it was sent to.

See [Content Moderation](./features/moderation.md).

## Readable names

An identity is a long string of letters and numbers. That is fine for
computers and useless for telling a friend.

So you can give yourself an **alias** such as `you@yourdomain.com`. It works
through a small file on a website you control, which says "this name belongs
to this identity". No Harbor server is involved, so no Harbor server can take
the name away.

See [Set Up an Alias](./guides/setting-up-an-alias.md).

## Knowing who is real

A signature proves that the same person wrote all of an identity's posts. It
doesn't prove who that person is. Anyone can create an identity and call
themselves a famous name.

Platforms solve this with a badge that the company hands out. Harbor has no
company in the middle, so it uses **verifications** instead:

- **Checked by a bot.** Prove that you own an account somewhere else, such as
  X, YouTube, GitHub or your own website.
- **Vouched for by people.** Ask someone to confirm a claim about you, such as
  where you work or that you attended an event.

Verified claims appear on your profile, and anyone can check them. You can
also share a claim to the feed in a post.

See [Verifications](./features/verifications.md).

## What Harbor doesn't do

- **Posts are public.** Everything you publish can be read by anyone. There
  are no private accounts, and Harbor does not have private messages.
- **Deleting has limits.** When you delete a post, apps stop showing it. As on
  any public network, someone who already saved a copy still has it.
- **It is still in alpha.** See the [roadmap](./roadmap.mdx) for what is
  planned.

## Words you will see

| Word             | Meaning                                                                          |
| ---------------- | -------------------------------------------------------------------------------- |
| **Identity**     | Your account. A set of keys kept on your devices.                                |
| **Key**          | A secret your app uses to sign what you publish.                                 |
| **Server**       | A computer that stores posts and hands them out. You use several.                |
| **Alias**        | A readable name, like `you@yourdomain.com`, that points at your identity.        |
| **Label**        | A visible tag on a post, such as Violence, that your moderation settings act on. |
| **Verification** | A signed confirmation of a claim you made about yourself.                        |
| **Polycentric**  | The open protocol Harbor is built on. Other apps can use it too.                 |
