---
title: CMS API
description: Reading the CMS at cms.flyindycenter.com — where its reference lives, the public lists anyone may read, the reads each app makes with its own token, and the caching, error and versioning rules.
sidebar:
  order: 8
---

The CMS (`cms.flyindycenter.com`, the `payload` repo) serves content to the other Indy Center apps. This page is for anyone building an app or service that reads it: it says where the reference is and which rules to build around.

**The reference is the [payload wiki](https://github.com/Indy-Center/payload/wiki).** Every route, its fields, its statuses and an example are there, and it changes with the code. This page doesn't repeat the fields.

| You want                                                     | Read                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The families of routes, the tokens, what they have in common | [API overview](https://github.com/Indy-Center/payload/wiki/API-overview)                                                                                                                                                                                                                                                                                                                                                               |
| The public lists, field by field                             | [Public reads](https://github.com/Indy-Center/payload/wiki/API-Public)                                                                                                                                                                                                                                                                                                                                                                 |
| What your app reads with its token                           | [Routing](https://github.com/Indy-Center/payload/wiki/API-Routing) (ICT), [Courseware](https://github.com/Indy-Center/payload/wiki/API-Courseware), [Training](https://github.com/Indy-Center/payload/wiki/API-Training), [Pilots](https://github.com/Indy-Center/payload/wiki/API-Pilots), [Library](https://github.com/Indy-Center/payload/wiki/API-Library), [Community](https://github.com/Indy-Center/payload/wiki/API-Community) |
| How the content behaves: who may edit, what publishing means | [The wiki's home page](https://github.com/Indy-Center/payload/wiki)                                                                                                                                                                                                                                                                                                                                                                    |

## Two kinds of read

- **Public reads**, under `/api/public/v1/`: anyone may `GET` them, with no sign-in and no token. The rest of this page is about them.
- **An app's own reads**: each consuming app (indy-library, training-tools, ICT, the community site) has a token of its own, which its server sends as `Authorization: Bearer <token>`. They carry things not everyone may see, such as teacher notes and unpublished pages, and holding those back from the wrong reader is the calling app's job. The wiki's [API overview](https://github.com/Indy-Center/payload/wiki/API-overview) says which token opens what and how to set one.

Considered, not chosen: opening Payload's own `/api/<collection>` routes to apps. They publish the storage fields we expect to rename, and Payload's query, depth and GraphQL with them; a typed route written for its caller can stay put while the storage changes.

## The public lists

- `GET https://cms.flyindycenter.com/api/public/v1/positions` — ZID's positions.
- `GET https://cms.flyindycenter.com/api/public/v1/credentials` — the credentials Indy issues.
- `GET https://cms.flyindycenter.com/api/public/v1/routes` — the routes.
- `GET https://cms.flyindycenter.com/api/public/v1/aircraft-classes` — the aircraft classes routes name.
- `GET https://cms.flyindycenter.com/api/public/v1/nav-criteria` — what each navigation criteria requires.
- `GET https://cms.flyindycenter.com/api/public/v1/adrs` — ERAM's adapted departure routes.
- `GET https://cms.flyindycenter.com/api/public/v1/cdrs` — the FAA's coded departure routes departing ZID.
- `GET https://cms.flyindycenter.com/api/public/v1/fixes` — fixes and navaids.
- `GET https://cms.flyindycenter.com/api/public/v1/airways` — the airways of the contiguous US.
- `GET https://cms.flyindycenter.com/api/public/v1/departure-procedures` — the departure procedures ZID controls.

Each answers JSON. Their fields, filters and examples are on the wiki's [Public reads](https://github.com/Indy-Center/payload/wiki/API-Public) page. Read them from a server, not from browser JavaScript; see [CORS](#cors) below.

## The rules

Every public route answers the same way:

- **No token.** No `Authorization` header, no cookie.
- **GET only.** Any other method gets a 404.
- **Cached five minutes.** A good answer carries `Cache-Control: public, max-age=300`.
- **A 500 is never stale.** A list the CMS can't build answers 500 with `{ "errors": [{ "message": "Could not build positions." }] }` and `Cache-Control: no-store`.
- **Order isn't part of the contract.** Sort a list yourself if you need an order.

The CMS has no ETags yet, so cache for five minutes on your side rather than polling. It never answers an error with an old copy either; keeping the last good one is your job, and the fallback below is the whole of it.

```ts
// Server-side only: the CMS sends no Access-Control-Allow-Origin.
type Position = { callsign: string; frequency: number /* … see the wiki */ };

let lastGood: Position[] | undefined;

export async function positions(): Promise<Position[]> {
  try {
    const res = await fetch(
      "https://cms.flyindycenter.com/api/public/v1/positions",
    );
    // A 500 means the CMS couldn't build the list; it won't send an old one.
    if (!res.ok) throw new Error(`CMS answered ${res.status}`);
    lastGood = await res.json();
  } catch (error) {
    // No copy yet (the app just started): fail rather than serve an empty
    // list, which would read as "ZID has no positions".
    if (!lastGood) throw error;
  }
  return lastGood!;
}
```

### CORS

Browsers on another origin can't read these routes. Responses carry the `Vary`, `Access-Control-Allow-Headers` and `Access-Control-Allow-Methods` headers that Next.js and Payload add, but no `Access-Control-Allow-Origin`, so a cross-origin `fetch` fails in the browser. That's on purpose: an app that fetches from the browser by mistake fails loudly in development instead of quietly loading the CMS from every visitor's page.

> CORS only governs browser JavaScript on another origin. It isn't access control — `curl` reads these routes either way — so turning it on would buy nothing but browser traffic. An app that needs a browser fetch should say so on the `payload` repo: every visitor's browser would then call the CMS, and that would need caching in front of it first.

## Versioning

v1 grows without breaking you, as long as you ignore fields you don't know: adding a field never needs a new version. Anything else does — removing, renaming or retyping a field, changing its units or meaning, or changing which rows are included. That comes as `/api/public/v2/…`, and v1 keeps being served until every app reading it has moved.

## Reader sign-up

The CMS only knows who reads v1 from its own README. When your app starts reading a public route, open a pull request on `payload` naming it under **Public reads** in the README's **HTTP surface** (it says "No readers yet" today). v1 isn't retired until every app listed there has moved off it.

## Not public

Who holds which credential isn't in the CMS at all. The course list, the courseware catalogue and task tree, lesson plans, scenarios, teacher resources, partners, what airports tell pilots, and books are served to one or two apps each, behind that app's own token; the [payload wiki](https://github.com/Indy-Center/payload/wiki/API-overview) documents those reads.
