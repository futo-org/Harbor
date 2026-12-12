---

title: Harbor and Big Tech
sidebar_label: Big Tech
sidebar_position: 0
---

# Harbor and Big Tech

Most people's social media runs on a handful of platforms, such as X,
Facebook, Instagram, TikTok, YouTube and Threads. Each one is owned and run
by a single company.

## What they share

Using Harbor feels familiar. You post, follow people, reply, react, search
and scroll a feed, the same as anywhere else.

## The short version

On a big platform, one company holds your account, your posts and your
followers, and decides what you see. On Harbor your identity stays on your
devices, your posts live on several servers that different people run, and
your app checks everything itself.

|                                          | Big Tech platforms                                        | Harbor                                                              |
| ---------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| **Your identity**                        | An account in the company's database                      | Keys on your own devices                                            |
| **Who can remove you**                   | The company, at any time, for any reason                  | Nobody. A server can stop carrying you, and the others carry on     |
| **If the company shuts down or changes** | Your posts and followers go with it                       | No one company runs Harbor. Anyone can run a server                 |
| **Leaving**                              | You start again from zero                                 | Nothing to leave. Add or remove servers and keep your followers     |
| **Who decides what you see**             | The company, and you can't check how                      | Several servers, and your app shows which one each result came from |
| **Moderation**                           | One set of rules for everyone, often applied out of sight | Per server, with visible labels you set to Hide, Warn or Show       |
| **Who can alter your posts**             | The company controls what is shown under your name        | Nobody. Each post is signed, and apps check the signature           |
| **Signing up**                           | Usually an email address or phone number                  | Neither. The app creates your keys in a few seconds                 |
| **The code**                             | Closed                                                    | Open source, with a public protocol anyone can build on             |

## The differences in more detail

### Who owns your account

On a big platform your account is an entry in the company's database. The
company can lock it, suspend it or delete it, and its decision is final. Your
posts and your followers go with it.

A Harbor identity is a set of keys kept on your devices. No company holds it,
so no company can take it away. See
[How Harbor works](../how-it-works.md#your-identity-is-a-set-of-keys).

### One company, or many servers

A big platform is one service. If it bans you, changes its rules, gets sold
or shuts down, there is nowhere else to go on that network.

Harbor is made of servers that different people run. You publish to several
at once, and anyone can [run one](../guides/running-a-server.md). If a server
drops you or disappears, people read your posts from the others.

### Leaving

Your followers on a big platform belong to the platform. You can't take them
with you, which is why leaving is so hard even when you want to.

On Harbor your followers follow your identity, not an account on a
particular server. You can change which servers you use whenever you like,
and they keep following you.

### Who decides what you see

A big platform builds your feed and your search results on its own, by rules
it does not have to explain. It can push a post up, push it down or leave it
out, and you have no way to tell.

A Harbor app asks several servers for feeds and search, merges the answers,
and shows which server each result came from. No single server decides what
you see. See [Feeds](../features/feeds.md) and
[Search](../features/search.md).

### Moderation

A big platform has one set of rules for the whole network, set by the
company. Posts can be removed or quietly hidden, and you are often not told.

Harbor moderation is per server. Each server decides what it hosts and
recommends, and you pick the servers whose moderation you trust. Nobody
moderates the whole network, so one server's decision does not silence
someone everywhere.

On top of that, posts carry visible [labels](../features/moderation.md), and
you decide whether each kind is hidden, covered with a warning, or shown.

### Who you have to trust

On a big platform you trust the company for everything: that a post really
came from the person it names, that it has not been changed, and that you
are being shown what was posted.

On Harbor every post is signed by its author, and your app checks the
signature before showing it. A server can refuse to pass a post on. It can't
forge one or change one.

### Knowing who's real

A big platform decides who gets a verification badge, and on some of them
you can simply pay for one.

Harbor has no central badge. You can prove that you own accounts on other
platforms, and people you choose can vouch for claims about you. Anyone can
check those claims. See [Verifications](../features/verifications.md).

### Open or closed

A big platform's code is private, and the company decides which other apps
may connect to it and on what terms.

Harbor is open source, and the [protocol](../protocol/overview.md) it runs on
is public. Anyone can read the code, run a server or build another app.
