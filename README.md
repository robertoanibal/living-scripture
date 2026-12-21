# Living Scripture

**Uncover rare ancient scrolls as you explore and dig, build your own personal Bible chapter by chapter, meet weekly Wandering Historians, and unlock two hidden grand sanctuaries — the Sanctuary of the Lost Ark and the Garden & Empty Tomb.**

Designed for **Minecraft Bedrock Edition** (Windows, Nintendo Switch / Switch 2, iOS, Android, Xbox, PlayStation) with **zero experimental toggles**, zero vanilla file overrides, and full multiplayer support.

## Features

- **Personal Locked Holy Bible (`scripture:bible`)**: Every player receives their own leather-and-gold Holy Bible locked to their inventory (`keepOnDeath` + `lock_in_inventory`) — it can never be dropped or lost, and every player builds their own Bible independently.
- **Rare Ancient Scrolls (No Inventory Clutter)**: Sporadically uncovered while digging natural terrain (`1 in 1,200` blocks; higher on suspicious sand/gravel). Scrolls merge straight into your Bible as full paginated chapters — no scroll items cluttering your inventory and no raw counters.
- **Organic Discovery**: Unfound books, chapters, and verses stay completely hidden so your Bible grows naturally over months of survival play.
- **Full Word-for-Word Scripture & Open Bible Stories**:
  - **166 Old Testament** & **173 New Testament** full word-for-word chapters from the public-domain *World English Bible* (adapted with `"the LORD"`).
  - **49 Illuminated Key Stories** powered word-for-word by *unfoldingWord Open Bible Stories* (with custom golden scroll icons, illuminated manuscript formatting, and a toggle to read the full Scripture chapter). Roughly half are Historian-exclusive and half can be found either by digging or from Historians.
- **Psalms & Proverbs Wisdom Collection**: **1,642 verse blocks** covering **all 150 Psalms** and **all 31 chapters of Proverbs** — discovered more frequently (`1–2` per play session, completely separate from Sanctuary progress) and stitched together until you assemble both complete books.
- **Persistent Psalms & Proverbs Action Bar Verse**: Displays a random verse from your collected Psalms and Proverbs gently above your action bar on every login (toggleable ON/OFF or manually cycled in **Bible → Settings**).
- **Share Verse in Chat**: Share any discovered chapter's key verse with everyone on the server with one tap.
- **Two Per-Player Grand Sanctuaries**: Uncovering ~82% of the Old Testament reveals the **Sanctuary of the Lost Ark** on your Bible's **Sacred Map**; uncovering ~82% of the New Testament reveals the **Garden & Empty Tomb**. Both are teleport-only, grief-protected, peaceful, and award commemorative keepsakes.
- **Weekly Wandering Historians (Outdoors Only)**: Robed scholars in 4 randomized styles occasionally wander in under open sky (at most once per 7 real-world days per player — cooldown starts only when you interact!) offering thematic vanilla-item tasks to transcribe Key Stories into your Bible.

## Build `.mcaddon`

```bash
node tools/build.js
```

Outputs `dist/Living-Scripture-v1.0.0.mcaddon`.

## Licenses & Credits

- **Code & Pixel Art**: MIT License (`robertoanibal`).
- **Bible Text**: *World English Bible (WEB)* — Public Domain (adapted with `"the LORD"`).
- **Key Stories**: *Open Bible Stories* by unfoldingWord — [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
