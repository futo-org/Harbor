---

title: Harbor and Bluesky
sidebar_label: Bluesky
sidebar_position: 3
---

# Harbor and Bluesky

Two names get used as if they meant the same thing. They do not.

- **The AT Protocol** (often written atproto) is an open set of rules for
  accounts, posts and the servers that carry them. Like Harbor, it is
  designed so that your account is not tied to one company for good.
- **[Bluesky](https://bsky.social/)** is a company, plus the app and the
  services that company runs on top of the AT Protocol.

Some of the differences below come from how the protocol is designed, and
apply whoever hosts you. Others come from how much of the network the Bluesky
company runs. This page says which is which.

## What they share

Harbor and the AT Protocol both sign your posts, so a copy can be checked no
matter where it came from. Both let you keep your identity and followers if
you change who hosts you. Both let you use a domain name as a readable handle,
and both treat moderation as something you can adjust yourself using labels.

## The short version

Under the AT Protocol your account lives on one server at a time, and
that server normally holds your keys. That is the protocol's design, and
it is the same with any host. On top of that, nearly everything you see on
Bluesky is put together by services the Bluesky company runs. On Harbor your
keys stay on your devices, your posts go to several servers at once, and your
app checks everything itself.

|                                         | Bluesky, on the AT Protocol                                                                                                                               | Harbor                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| **Who holds your keys**                 | Normally the server that hosts your account                                                                                                               | You. They never leave your devices                                |
| **Where your posts live**               | On one server at a time                                                                                                                                   | On every server you choose, at the same time                      |
| **If your host shuts down or bans you** | You move to another host, if you can still prove the account is yours                                                                                     | People read your posts from your other servers. Nothing to move   |
| **How your identity is looked up**      | For most accounts, through one directory run by the Bluesky company                                                                                       | Your identity is worked out from your keys. There is no directory |
| **Who checks posts are genuine**        | The Bluesky company's service that builds your feed                                                                                                       | Your own app, for every post                                      |
| **What it takes to run the network**    | The protocol lets anyone host an account. The services that gather everyone's posts are large, and the Bluesky company runs the ones nearly everyone uses | One kind of server, which anyone can run                          |

## The differences in more detail

### Who holds your keys

Under the AT Protocol, the server that hosts your account creates your keys
and keeps them. This is true of Bluesky's own servers and of an independent
one. It signs your posts on your behalf, and you log in
with a username and password. This is convenient and familiar. It also means
the server is able to act as you, and you rely on it to let you leave.
Advanced users can add a key of their own to guard against that, but it is
not the default.

On Harbor your keys are created on your device and stay there. Servers never
see them. Each of your devices has its own key, and you can remove one if a
device is lost. See [Identity & Devices](../features/identity.md).

The trade-off is that you are responsible for your keys. There is no password
reset, so [make a backup](../features/identity.md#recovering-when-you-have-no-devices-logged-in).

### One host at a time, or several at once

An AT Protocol account lives on one server, called a PDS. You can move
to a different one and keep your followers. Moving is a step you have to take,
though, and it is much harder if your old host has already disappeared or
won't cooperate.

Harbor skips the move altogether. Every post goes to all the servers on your
list from the start. If one stops carrying you, the others already have your
posts, and your followers' apps read from those.

### Looking up an identity

The AT Protocol allows more than one kind of identity, but almost every
account uses the kind recorded in a single directory, which the whole network
consults to find out which keys and which host belong to an account.
It was set up and is run by the Bluesky company, with plans to hand it to an
independent body.

A Harbor identity has no directory. Its identifier is calculated from the
identity's first set of keys, so any app can check it without asking anyone.

### Who you have to trust

AT Protocol posts are signed, but the protocol does not expect apps to check
those signatures, and the Bluesky app does not. It asks a large service,
called an AppView, for your timeline, replies, like counts and search results,
and shows what comes back.

The name is confusing. An AppView is not the app on your phone, and it is not
something you look at. It is a backend service that collects the posts of the
entire network and answers the app's requests. What most people call
"Bluesky" is really this service, run by the Bluesky company, more than it is
the app.

The protocol lets anyone run an AppView. In practice it means storing and
indexing the whole network, and the official Bluesky app only talks to the
company's one. Running your own and using it with the Bluesky app is not a
realistic option.

A Harbor app checks the signature on every post before showing it. For feeds
and search, it asks several servers, merges the answers, and shows which
server each result came from. No single service stands between you and
everyone else.

### Running a server

The AT Protocol splits the work into several kinds of service: hosts that store
accounts, relays that gather everything, and AppViews that turn it into
timelines. Hosting your own account is easy. Running the rest is a much
bigger job, and the official app is tied to the Bluesky company's AppView, so
hosting your own account does not change who builds your timeline.

Harbor has one kind of server. It stores posts and answers feed and search
requests, and it does not need a copy of the whole network to be useful. See
[Host a Server](../guides/running-a-server.md).

### Moderation

The two are close here. Both put visible labels on posts and let you choose
what each label does.

The AT Protocol lets anyone run a labelling service, and you can subscribe to
the ones you like. The official Bluesky app always applies the Bluesky
company's own moderation as well.

Harbor moderation is per server. Each server decides what it hosts and trusts
one moderation service for labels, and you pick Hide, Warn or Show for each
label. You choose your servers, so you choose whose moderation applies.
See [Content Moderation](../features/moderation.md).

### Knowing who's real

The AT Protocol lets an account use a domain name as its handle, which proves
the account belongs to that domain. Verification badges are separate. The
Bluesky company hands those out, along with a few organisations it has
approved.

Harbor has no central badge. You can prove that you own accounts on other
platforms, and people you choose can vouch for claims about you. See
[Verifications](../features/verifications.md).

## What Bluesky does well

Bluesky is much larger and more polished than Harbor today. Signing up works
like any other app, with a password you can reset. It has custom feeds that
anyone can publish, a choice of labelling services, and direct messages.
Harbor is in alpha, and [custom feeds](../roadmap.mdx) are planned.
