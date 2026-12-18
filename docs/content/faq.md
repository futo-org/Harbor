---

title: FAQ
sidebar_label: FAQ
sidebar_position: 3
---

# FAQ

## What is Harbor?

Harbor is a social network that no single company controls. You post, follow,
reply and react like anywhere else, but your account is yours and your posts
are kept on several servers at once. See the [Introduction](./intro.md), or
[How Harbor works](./how-it-works.md) for a plain-language walkthrough.

## Do I need to understand cryptography to use it?

No. The app creates and looks after your keys for you. The one thing to do is
[make a backup](./features/identity.md#recovering-when-you-have-no-devices-logged-in),
because there is no company that can reset your account if you lose every
device.

## Do I need an account on a server?

No. Your identity is a set of secret keys kept on your devices, not an account
on a server. Every post is signed by a key only you have, so servers can't
fake or change your posts, and your identity works with any servers you
choose.

## What happens if a server shuts down or bans me?

You post to the world, not to a server. Every post goes to all the servers you
use, and clients read from whichever server has the data. If one server
disappears or refuses to serve your content, your audience can still reach you
through the rest.

## How is Harbor different from X, Facebook or Instagram?

On those platforms one company holds your account, your posts and your
followers, and decides what you see. On Harbor your identity stays on your
devices, your posts live on several servers that different people run, and
no company can remove you. See
[Harbor and Big Tech](./compare/big-tech.md).

## How is Harbor different from Mastodon?

Both are open networks where anyone can run a server. A Mastodon account
belongs to its home server. A Harbor identity is a set of keys you hold, and
your posts live on several servers at once. See
[Harbor and Mastodon](./compare/mastodon.md).

## How is Harbor different from Nostr?

Both use keys you hold and signed posts stored on servers you choose. The main
differences are that a Harbor identity can have a key per device and be
recovered, that your posts are linked together so missing ones are noticed,
and that Harbor has one specification every app and server follows. See
[Harbor and Nostr](./compare/nostr.md).

## How is Harbor different from Bluesky?

Bluesky is a company and an app built on the AT Protocol, which is an open
set of rules. Under that protocol the server that hosts your account normally
holds your keys, and your account lives on one server at a time. On Bluesky, nearly
everything you see is also built by one service the company runs, and the app
does not check it, so the network is centralised in practice.

On Harbor your keys stay on your devices, your posts go to several servers at
once, and your app checks every post itself. See
[Harbor and Bluesky](./compare/bluesky.md).

## Is Harbor a blockchain?

No. Harbor keeps your posts available on several servers without any of them
having to agree on a single global record. There are no tokens, no mining and
no fees, and posting is as fast as on any other network.

## Are my posts private?

No. Everything you publish on Harbor is public and can be read by anyone.
There are no private accounts, and Harbor does not have private messages.

## Is Harbor post-quantum ready?

We are working towards this goal. Harbor signs events with Ed25519, which
remains safe and unbroken today. Harbor's events are designed to support
multiple [key types](./protocol/data-model.md#keytype), so a new signature
algorithm can be added alongside Ed25519 without redesigning the protocol. Many
post-quantum signatures are very large, but we are hopeful about compact
algorithms like [SQIsign](https://sqisign.org/).

## Who moderates content?

Moderation is per server. Each server decides what it hosts and what it
recommends in its feeds, and you pick the servers whose moderation you trust.
No one moderates the whole network, and because your posts are on several
servers, one server removing them does not silence you for people on the
others.

On top of that, posts can carry visible labels such as Violence or Sexually
Explicit, and you decide whether each kind is hidden, covered with a warning,
or shown. See [Content Moderation](./features/moderation.md).

## Can I get a readable username?

Yes. An alias like `you@yourdomain.com` points a domain you control at your
Harbor identity, so people can find you by a memorable handle instead of a
long key. See [Setting Up an Alias](./guides/setting-up-an-alias.md).

## Can I run my own server?

Yes. Anyone can run a server and interoperate with the rest of the network.
See [Running a Server](./guides/running-a-server.md).

## How will Harbor make money?

Making money from Harbor isn't a priority right now. [FUTO](https://futo.org),
the organization that builds it, currently regards Harbor as a loss leader.

FUTO's wider aim is for you to own and control your computer, and it sees
taking social media back from the big platforms as part of that. For now, the
main thing FUTO hopes to get from Harbor is that people who use it think well
of FUTO.

FUTO will be integrating Harbor into the products it sells. Harbor also runs
on the open [Polycentric Protocol](./protocol/overview.md), which anyone can
use to publish without going through FUTO.

## Where do I get help?

See the [Support](./support.md) page for how to reach FUTO by chat or email.
