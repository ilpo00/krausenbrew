# Supplier permission emails (drafts, not sent)

Drafted 2026-12-10 for the owner to send. Nothing here has been sent. Background: [ingredient-data-sources.md](ingredient-data-sources.md) section 6, step 3. Replace the bracketed parts, then send from your own address.

## What we are asking, and why

No supplier checked publishes its ingredient data under an open licence. Lallemand's [user terms](https://policies.lallemand.com/user-terms-and-conditions/) require written consent to copy information from its site; Viking Malt has no terms page, so default copyright applies. A written yes lets the catalogue move from "facts entered by hand, unverified" to "supplier-provided, with source". This is a risk rating, not legal advice.

Answer to settle before sending: Krausenbrew is currently a single-user, non-commercial project (owner, 2026-12-10). If that changes, say so to the supplier; the answer may change.

## Viking Malt

Subject: Permission to use Viking Malt specification data in a free homebrewing app

> Hello,
>
> I am [name], a homebrewer in [country] building Krausenbrew, a free, non-commercial homebrewing app: it calculates a recipe's gravity, bitterness and colour from the ingredients a brewer picks.
>
> I would like to list Viking Malt malts in the app's ingredient catalogue, using the figures on your specification sheets: colour (EBC), extract, moisture and malt type, entered by hand with a link back to your product page. I would not copy your documents, images or descriptive text.
>
> May I use these figures on that basis? If you prefer a different attribution, or a current data file, I would be glad to follow it.
>
> Kind regards,
> [name]

## Lallemand Brewing

Subject: Permission to use LalBrew technical data in a free homebrewing app

> Hello,
>
> I am [name], a homebrewer in [country] building Krausenbrew, a free, non-commercial homebrewing app that calculates a recipe's gravity and alcohol from the ingredients a brewer picks.
>
> I would like to list LalBrew strains in the app's ingredient catalogue, using the figures on your technical data sheets: attenuation range, fermentation temperature range, flocculation, alcohol tolerance and pitch rate, entered by hand with a link back to your product page. I would not copy your documents, images or descriptive text.
>
> Your user terms ask for written consent before information from the site is reproduced, so I am asking for it. May I use these figures on that basis?
>
> Kind regards,
> [name]

## After a reply

Record each answer (yes, no, conditions) as a decision record in `wiki/decisions/` and set the matching catalogue rows' source and `verified` fields. A no, or no reply, leaves those rows as typical values, marked unverified.

## Next in line

Weyermann, Fermentis, then the hop merchants (BarthHaas, Yakima Chief Hops). The same text works with the product names changed.
