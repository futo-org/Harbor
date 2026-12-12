---

title: Harbor and Mastodon
sidebar_label: Mastodon
sidebar_position: 1
---

# Harbor and Mastodon

[Mastodon](https://joinmastodon.org/) is the best-known _federated_ network.
It is built on a standard called ActivityPub, and what is said here applies to
other ActivityPub networks too.

## What they share

Harbor and Mastodon want the same things. No single company owns the network,
anyone can run a server, and you can follow people on other servers.

## The short version

On Mastodon you pick a home server and your account belongs to it. On Harbor
your identity belongs to you and your posts live on several servers at once.

|                               | Mastodon                                                             | Harbor                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Your identity**             | An account on a home server, written `@you@server`                   | Keys on your own devices                                                                                     |
| **If your server shuts down** | Your account goes with it unless you moved in time                   | People read your posts from your other servers                                                               |
| **If your server bans you**   | You start again somewhere else                                       | Your identity and your other servers are unaffected                                                          |
| **Moving**                    | You can move followers, but not your posts, and your address changes | Nothing to move. Add or remove servers whenever you like                                                     |
| **Who can alter your posts**  | Your home server stores and sends them, so you trust it              | Nobody. Each post is signed, and apps check the signature                                                    |
| **Moderation**                | Set by your server's admins, who can also block whole servers        | Also per server, but you use several servers and choose which. You also choose what labelled content you see |

## The differences in more detail

### Where your account lives

A Mastodon address has two parts, like an email address: your name and your
server. The server holds your account. If the admins close the server or
suspend you, the account is gone.

A Harbor identity is a set of keys kept on your devices. Servers store copies
of your posts, but none of them holds your account. See
[How Harbor works](../how-it-works.md#your-identity-is-a-set-of-keys).

### Where your posts live

Mastodon servers each keep their own copy of what they have seen, and pass
updates to each other. Your home server is the original.

On Harbor you publish to several servers at once and there is no original.
People's apps read from whichever server has your posts, so one server going
down, or refusing to carry you, does not take you offline.

### Who you have to trust

On Mastodon you trust your home server to store your posts and send them out
unchanged, and other servers trust it too.

On Harbor every post is signed by its author, and each app checks the
signature itself. A server can refuse to pass a post on. It can't forge one or
change one.

### Moderation

Mastodon moderation is done per server. Admins set the rules, remove posts and
accounts, and can cut off other servers entirely, which affects everyone on
both sides.

Harbor moderation is per server too. Each server chooses what it hosts and
recommends. The difference is that you are on several servers at once and
choose which ones, so one server's decision does not silence someone for
people using other servers.

On top of that, posts carry visible [labels](../features/moderation.md), and
you decide whether each kind is hidden, covered with a warning, or shown.

## What Mastodon does well

Mastodon is mature, has a large community, and supports things Harbor does
not, such as followers-only posts and direct messages. Harbor is in alpha.
