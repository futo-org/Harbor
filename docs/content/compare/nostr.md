---

title: Harbor and Nostr
sidebar_label: Nostr
sidebar_position: 2
---

# Harbor and Nostr

"Isn't this just Nostr?" is the question we hear most, and it is a fair one.

## What they share

Harbor and [Nostr](https://nostr.com/) start from the same idea. Your identity
is made of keys that you hold, not an account on a server. Everything you
publish is signed. Servers, which Nostr calls relays, store what you publish
and pass it around, and you choose which ones to use.

## The short version

Nostr keeps its core as small as possible and leaves the rest to optional
extensions. Harbor decides more up front, so that every app and every server
behaves the same way.

|                  | Nostr                                                                  | Harbor                                                                               |
| ---------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Your keys**    | One key, forever. Lose it or leak it, and the account is gone          | A set of keys. Each device has its own, and keys can be added, removed and recovered |
| **Your history** | Posts stand alone, so you can't tell if a relay left some out          | Each post links to the one before, so a missing post shows                           |
| **Deleting**     | A request to drop the whole post, which relays may or may not follow   | The content is removed and the signed record stays, so your history still checks out |
| **Features**     | Many optional extensions (NIPs), and apps differ in which they support | One specification that every app and server follows                                  |
| **Who's real**   | Left to apps and extensions                                            | Verifications are built in                                                           |
| **Direction**    | No one is in charge                                                    | FUTO sets the direction                                                              |

## The differences in more detail

### One key, or a set of keys

A Nostr identity is a single secret key. You paste that key into each app and
each device you use. If it leaks, whoever has it can post as you for good. If
you lose it, the identity is gone. There is no way to swap it for a new one
and keep your followers.

A Harbor identity is a short list of keys. Every device gets its own key. If
your phone is stolen, you remove the phone's key and keep everything else. If
you lose every device, you can recover from a backup file. See
[Identity & Devices](../features/identity.md).

### Loose posts, or a linked history

On Nostr each post stands on its own. If a relay leaves out some of someone's
posts, by accident or on purpose, your app has no way to notice.

On Harbor each post is numbered and linked to the one before it. A gap is
visible, so your app can tell that a server is missing something and fetch it
from another one. The same numbering lets apps put posts from your phone and
your laptop in the right order.

### Deleting a post

On Nostr, deleting means asking relays to drop the post. Each relay decides
whether to honour that.

Harbor keeps a post's content separate from the signed record that points to
it. Deleting removes the content and leaves the record in place, so the chain
of posts stays intact and checkable.

### Optional extensions, or one specification

Nostr's core is a small message format. Almost everything else, such as
replies, reactions, deletes and direct messages, is defined in optional
documents called NIPs. Apps and relays each pick the ones they support, so
something that works in one app may not show up in another.

Harbor's protocol, [Polycentric](../protocol/overview.md), defines posts,
replies, reposts, reactions, follows, profiles, reports, labels and
verifications in one specification. Every server offers the same interface.
An app can rely on every server understanding the same things.

### Search, feeds and moderation

Every Harbor server provides search, recommended feeds and
[content labels](../features/moderation.md), and your app combines results
from several servers. On Nostr these come from whichever relays and outside
services an app chooses to support.

### Knowing who's real

Harbor has [verifications](../features/verifications.md) built in. You can
prove that you own accounts on other platforms, and people you choose can
vouch for claims about you.

### Who steers

Nostr has no owner. That is a deliberate choice, and it is also why there are
so many NIPs and no agreement on which ones matter.

Harbor is led by FUTO. We set the direction for the protocol and maintain one
shared core that apps are built on, and we want other apps built on it too.
The protocol and all the code are open, so anyone can run a server or build a
client.

## What Nostr does well

Nostr is simpler, has been around longer, and has many more apps and relays
today. It also has features Harbor does not, such as payments between users.
Harbor is in alpha.

:::info[For developers]
The protocol pages cover the details behind this comparison:
[identities and keys](../protocol/overview.md#identities-and-keys),
[hash-linking and proofs](../protocol/overview.md#hash-linking-and-proofs),
[vector clocks](../protocol/overview.md#vector-clocks) and the
[data model](../protocol/data-model.md).
:::
