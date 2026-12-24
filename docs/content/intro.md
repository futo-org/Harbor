---

title: Introduction
sidebar_label: Introduction
slug: /
sidebar_position: 1
---

# Harbor

Harbor is a social network that no single company controls. You post, follow
people, reply and react like you would anywhere else. What is different is who
is in charge:

- **Your account is yours.** No company holds it, so no company can suspend it
  or take it away.
- **Your posts live in several places.** If one server shuts down or bans you,
  people still see your posts from the others.
- **You set the rules for your feed.** You choose what gets hidden, and nothing
  is quietly hidden for you.

Harbor is free, open source, and made by [FUTO](https://futo.org).

:::info[Alpha]
Harbor is in alpha: it is open for public testing, and still changing. Expect
rough edges, missing features and the occasional breaking change. The
[roadmap](./roadmap.mdx) shows what has shipped and what comes next.
:::

## Get Harbor

- **Web app**: [harbor.social](https://harbor.social)
- **Android**: [latest APK](https://static.harbor.social/apk/production/harbor-latest.apk)
- **iOS**: [TestFlight beta](https://testflight.apple.com/join/bZ8py7Ny)

You can browse and search without signing up. Creating an identity takes a few
seconds and doesn't need an email address or a phone number.

## Why Harbor

On most social networks you post to a platform. The platform holds your
account, your posts and your followers. That causes three problems.

| Today                                                                                                 | With Harbor                                                                                                                      |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **A platform can erase you.** One ban or shutdown, and years of posts and followers are gone.         | **There is no account to delete.** Your identity is kept on your own devices, not in a company's database.                       |
| **You can't leave.** Your followers belong to the platform. Leaving means starting from zero.         | **Your audience comes with you.** Your posts go to every server you choose, and you can change servers without losing followers. |
| **You have to trust the middleman.** The platform decides what you are shown, and you can't check it. | **Your feed, your rules.** Every post is signed by its author, and you choose how your feed is filtered.                         |

## How it works, in short

1. **You hold your identity.** When you join, the app creates a set of secret
   keys and keeps them on your device. Those keys are your account. Think of
   them as a signature only you can make.
2. **Every post is signed.** When you post, the app signs the post with your
   key. Anyone can check the signature, so nobody can fake a post from you or
   change what you said.
3. **Posts go to several servers.** Your post is sent to every server on your
   list. Your followers' apps read it from whichever server has it.
4. **Servers can't lock you in.** A server can stop carrying your posts. It
   can't delete your identity, and it can't stop the other servers from
   carrying them.

You don't need to understand any of this to use Harbor. The app does it for
you. [How Harbor works](./how-it-works.md) explains each step without the
jargon.

## How Harbor compares

It comes down to where your identity lives and who you have to trust.

|                         | Big platforms                        | Mastodon                                     | Harbor                                     |
| ----------------------- | ------------------------------------ | -------------------------------------------- | ------------------------------------------ |
| **Your identity is**    | An account in one company's database | An account on one home server                | Keys on your own devices                   |
| **If a server says no** | Your account and audience are gone   | You move, and your old address breaks        | People read your posts from another server |
| **Who you trust**       | The company, for everything          | Your home server and the servers it talks to | Signatures, which your app checks itself   |

There is a page for each of the alternatives people ask about most:

- [Harbor and Big Tech](./compare/big-tech.md)
- [Harbor and Mastodon](./compare/mastodon.md)
- [Harbor and Nostr](./compare/nostr.md)
- [Harbor and Bluesky](./compare/bluesky.md)

## For developers

Harbor is the flagship app for the
[**Polycentric Protocol**](./protocol/overview.md), which is defined in the
[`protos`](https://code.futo.org/harbor/harbor/src/branch/develop/protos)
directory of the repository. Anyone can build their own client or server
against the same protocol and work with Harbor. The
[source code](https://code.futo.org/harbor/harbor) is public.
