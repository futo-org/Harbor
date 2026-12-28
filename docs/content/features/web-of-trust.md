---

title: Web of Trust
sidebar_label: Web of Trust
sidebar_position: 9
---

# Web of Trust

:::info[In active development]
The web of trust is being built now and is on the [roadmap](../roadmap.mdx).
This page describes where it is heading. The parts that work today are
marked below.
:::

On most networks a company decides who is real, usually with a badge it hands
out. Harbor has no company in the middle, so trust has to come from
somewhere else. It comes from people.

A web of trust is your own picture of who to believe, built from your
network. The people you trust, and the people they trust, help you tell real
accounts from fakes without relying on a central authority.

## How it differs from a badge

- **It is yours.** There is no single list of trusted accounts. Two people
  can look at the same profile and reach different conclusions, because they
  trust different people.
- **It is built from signed statements.** Nobody can fake someone's trust in
  another person, because every statement is signed by the person making it.
- **Nobody can revoke it for you.** No company can remove someone from your
  web of trust.

## What works today

The building blocks are in the app now:

- **Verifications.** People publish claims about themselves, and a verifier
  or a person they choose signs to confirm them. See
  [Verifications](./verifications.md).
- **Vouching.** When you confirm someone's claim, your verification appears
  with it, and on your own profile under Verifications Vouched.
- **Following it by hand.** On any profile you can see what they have
  claimed, who confirmed it, and who they have vouched for.

## What is being built

The app does not yet work this out for you. The plan is for Harbor to use
the people you trust, and the people they trust, to help you judge accounts
you have never met. The details are still being designed, so this page will
change as the work lands.
