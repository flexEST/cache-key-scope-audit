# Cache Key Scope Audit

Check whether a proposed first-party cache key separates the response variants in
your synthetic regression fixtures. A key can appear adequate in code review but
group two different rendered layouts under one tuple. This CLI uses only a local
fixture file. It has no dependencies, network access, or live cache integration.

## Quick start

Requires Node.js 20 or newer.

```sh
node audit.mjs examples/catalog.json
node --test
```

The demo exits **1**: the banner fixture needs a locale distinction, and the card
fixture needs a revision distinction. The report gives the smallest sufficient
addition, `["locale","revision"]`, as well as one synthetic fixture ID pair
per conflicting bucket. Add those dimensions to the example's `key` and rerun:
the demo exits **0**. Malformed input exits **2**, with an error on stderr.

## Fixture contract

- `dimensions`: the 1–12 abstract axes varied by your fixture scenarios.
- `key`: dimensions the proposed key includes, in tuple order; `[]` models constant scope.
- `fixtures`: up to 300 records, each with a unique `id`, a `shape` label for the
  expected representation, and one symbolic value for every dimension.
  Identifiers are 1–64 ASCII alphanumeric characters with optional dots,
  hyphens and underscores after the first character.

Use generated fixture IDs and abstract representation labels, not real bodies,
addresses, credentials, cookies, user identifiers or production traffic. Equal
shape labels describe variants which your fixture regards as interchangeable;
different labels describe variants which require different keys.

## Reading the report

For every pair with the same current key and different shapes, at least one
dimension on which they differ must be added. The tool finds all
minimum-cardinality additions that satisfy these constraints across the entire
fixture set. If a pair differs in shape but agrees on every declared dimension,
the tool recommends no addition: complete your fixture dimensions, correct the
fixture labels, or review whether that representation should be cached. Reports
omit dimension values and shape labels. Input row order does not affect output.

This is an exact check of the supplied sample, not proof of production safety.
It does not model URL normalization, proxy behavior, expiry or invalidation,
headers, or omitted variants. Add regression fixtures whenever the app introduces
a representation variation.

MIT licensed.
