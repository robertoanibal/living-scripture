import { world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { OLD_TESTAMENT } from "./data/old_testament.js";
import { NEW_TESTAMENT } from "./data/new_testament.js";
import { WISDOM_BLOCKS } from "./data/wisdom.js";
import {
  OT_GOAL, NT_GOAL, getFoundSet, getWisdomFoundSet,
  isArkUnlocked, isTombUnlocked,
  getVerseBarEnabled, setVerseBarEnabled,
  getPinnedVerse, setPinnedVerse,
  formatWisdomActionBarVerse, wisdomPreviewText,
} from "./storage.js";
import { isInSanctuary, teleportToSanctuary, teleportHome } from "./sanctuaries.js";

/**
 * Bible UI menus — clean paginated reader for Switch 2, iPhone/iPad, and PC.
 *
 * Design rules:
 *   - Unfound books, chapters, and verse blocks are NEVER shown (zero spoilers).
 *   - No raw scroll counter anywhere.
 *   - Key Stories feature full word-for-word Open Bible Stories (CC BY-SA 4.0)
 *     plus a button to read the full World English Bible chapter.
 *   - Psalms & Proverbs live in their own Wisdom section, stitching discovered
 *     verse blocks back into complete chapters over time.
 */

const PAGE_CHAR_LIMIT = 1050;

function paginateText(text, limit = PAGE_CHAR_LIMIT) {
  const lines = String(text || "").split("\n");
  const pages = [];
  let buf = "";
  for (const line of lines) {
    if (buf.length > 0 && buf.length + line.length + 1 > limit) {
      pages.push(buf.trimEnd());
      buf = line;
    } else {
      buf = buf ? `${buf}\n${line}` : line;
    }
  }
  if (buf.trim()) pages.push(buf.trimEnd());
  return pages.length ? pages : [""];
}

function mysteryHint(foundCount, goal) {
  const ratio = foundCount / goal;
  if (foundCount === 0) return "§8✦ §7The parchment is blank for now...";
  if (ratio < 0.25) return "§7✦ §fFaint markings have begun to appear on the parchment...";
  if (ratio < 0.50) return "§e✦ §fDistant lines are slowly taking shape...";
  if (ratio < 0.75) return "§6✦ §fA hidden path grows clearer with every page...";
  return "§6✦ §eSomething extraordinary is nearly revealed...";
}

/** Atmospheric, spoiler-free prologue shown on first login (and replayable in Settings). */
export async function openPrologue(player) {
  const div = "§8§m------------------------§r";
  const form = new ActionFormData()
    .title("§6§l✦ Living Scripture ✦")
    .body(
      `§e§lThe Scattered Scrolls§r\n${div}\n\n` +
      "§6§lL§r§fong ago, the great Scriptures were scattered across the earth — buried beneath stone and sand, carried on the winds, and remembered only in fragments.\n\n" +
      "§fIn your inventory rests a leather-bound §6Holy Bible§f, bound to you forever. As you dig, mine, and explore the world, ancient scrolls and verses of wisdom will resurface and restore its pages.\n\n" +
      "§fKeep watch under the open sky for §eWandering Historians§f — rare travelers who carry stories the earth alone cannot yield. And as your Bible grows, study its §eSacred Map§f... for the restored pages point toward places long hidden from the world."
    )
    .button("§aBegin Your Journey");
  await form.show(player);
}

export async function openBibleHome(player, onCycleVerse) {
  const otSet = getFoundSet(player, "ot");
  const ntSet = getFoundSet(player, "nt");
  const wisSet = getWisdomFoundSet(player);
  const inSanct = isInSanctuary(player);

  const empty = otSet.size === 0 && ntSet.size === 0 && wisSet.size === 0;
  const form = new ActionFormData()
    .title("§6§lHoly Bible")
    .body(
      empty
        ? "§7Your Bible is bound and waiting.\n\n§fDig through the earth or meet §eWandering Historians§f outdoors to uncover ancient scrolls and wisdom fragments."
        : "§7Every scroll and wisdom fragment you uncover becomes a permanent page of your own Bible."
    )
    .button("§6Old Testament\n§8Ancient scrolls & covenants", "textures/items/scripture_scroll")
    .button("§bNew Testament\n§8The life & teachings of Jesus", "textures/items/scripture_scroll")
    .button("§aPsalms & Proverbs\n§8Collected verses of wisdom", "textures/items/scripture_wisdom")
    .button(inSanct ? "§aSacred Map §7(Return Home)" : "§eSacred Map", "textures/items/scripture_key_scroll")
    .button("§7Settings\n§8Action bar verses");

  const res = await form.show(player);
  if (res.canceled) return;
  if (res.selection === 0) return openTestamentBooks(player, "ot", onCycleVerse);
  if (res.selection === 1) return openTestamentBooks(player, "nt", onCycleVerse);
  if (res.selection === 2) return openWisdomBooks(player, onCycleVerse);
  if (res.selection === 3) return openSacredMap(player, onCycleVerse);
  if (res.selection === 4) return openSettings(player, onCycleVerse);
}

/* ------------------------------------------- Old & New Testament Reader -- */

async function openTestamentBooks(player, testament, onCycleVerse) {
  const list = testament === "ot" ? OLD_TESTAMENT : NEW_TESTAMENT;
  const found = getFoundSet(player, testament);
  const title = testament === "ot" ? "§6Old Testament" : "§bNew Testament";

  const books = [];
  const byBook = new Map();
  for (const ch of list) {
    if (!found.has(ch.i)) continue;
    if (!byBook.has(ch.b)) {
      byBook.set(ch.b, []);
      books.push(ch.b);
    }
    byBook.get(ch.b).push(ch);
  }

  const form = new ActionFormData().title(title);
  if (!books.length) {
    form
      .body("§7No scrolls from this Testament have been uncovered yet.\n\n§fKeep digging and watching for §eWandering Historians§f outdoors.")
      .button("§7← Back");
    const res = await form.show(player);
    if (!res.canceled) return openBibleHome(player, onCycleVerse);
    return;
  }

  form.body("§7Choose a book you have begun to restore:");
  for (const bookName of books) form.button(`§f${bookName}`);
  form.button("§7← Back");

  const res = await form.show(player);
  if (res.canceled) return;
  if (res.selection === books.length) return openBibleHome(player, onCycleVerse);

  const chosenBook = books[res.selection];
  return openBookChapters(player, testament, chosenBook, byBook.get(chosenBook), onCycleVerse);
}

async function openBookChapters(player, testament, bookName, chapters, onCycleVerse) {
  const form = new ActionFormData()
    .title(`§6${bookName}`)
    .body("§7Chapters gathered in your Bible:");

  for (const ch of chapters) {
    if (ch.k) {
      form.button(`§6§l✦ §e${ch.t}§r\n§7Key Story · Ch. ${ch.c}`, "textures/items/scripture_key_scroll");
    } else {
      form.button(`§fChapter ${ch.c}`, "textures/items/scripture_scroll");
    }
  }
  form.button("§7← Back to Books");

  const res = await form.show(player);
  if (res.canceled) return;
  if (res.selection === chapters.length) return openTestamentBooks(player, testament, onCycleVerse);

  const ch = chapters[res.selection];
  // Default Key Stories to their rich Open Bible Story; regular chapters to full WEB Scripture
  const startMode = ch.k?.story ? "story" : "scripture";
  return openChapterReader(player, testament, bookName, chapters, ch, startMode, 0, onCycleVerse);
}

async function openChapterReader(player, testament, bookName, chapters, ch, mode, pageIdx, onCycleVerse) {
  const hasStory = Boolean(ch.k?.story);
  const isStory = mode === "story" && hasStory;

  let pages;
  if (isStory) {
    // Illuminated manuscript styling for Open Bible Stories
    const styledParas = ch.k.story
      .split("\n\n")
      .map((p) => (p.length > 1 ? `§6§l${p[0]}§r§f${p.slice(1)}` : `§f${p}`))
      .join("\n\n");
    pages = paginateText(styledParas, 900);
  } else {
    pages = paginateText(ch.s);
  }

  const page = Math.max(0, Math.min(pageIdx, pages.length - 1));
  const divider = "§8§m------------------------§r";
  let body;
  if (isStory) {
    const header = page === 0
      ? `§6§l✦  KEY STORY  ✦§r\n§e§l${ch.t}§r\n§7§o${ch.b} · Chapter ${ch.c}§r\n${divider}\n\n`
      : `§6§l✦ §e${ch.t}§r §8(cont.)\n${divider}\n\n`;
    const verseBox = page === pages.length - 1
      ? `\n\n${divider}\n§e§o"${ch.v}"§r`
      : "";
    const pageTag = pages.length > 1 ? `\n\n§6◈ §7Page ${page + 1} of ${pages.length} §6◈` : "";
    body = `${header}${pages[page]}${verseBox}${pageTag}`;
  } else {
    const footer = pages.length > 1 ? `\n\n§8Page ${page + 1} of ${pages.length}` : "";
    body = `${pages[page]}${footer}`;
  }

  const title = isStory ? `§6§l✦ ${ch.t}` : `§6${ch.b} ${ch.c}`;
  const form = new ActionFormData()
    .title(title)
    .body(body);

  const actions = [];
  if (page < pages.length - 1) {
    form.button(isStory ? "§eNext Page →" : "§aNext Page →");
    actions.push("next");
  }
  if (page > 0) {
    form.button("§7← Previous Page");
    actions.push("prev");
  }
  if (hasStory) {
    form.button(
      isStory ? "§6Read Full Scripture Chapter (WEB)" : "§6§l✦ §eRead Key Story",
      isStory ? "textures/items/scripture_scroll" : "textures/items/scripture_key_scroll"
    );
    actions.push("toggleMode");
  }
  form.button("§bShare Key Verse in Chat");
  actions.push("share");
  form.button("§7← Back to Chapters");
  actions.push("back");

  const res = await form.show(player);
  if (res.canceled) return;
  const act = actions[res.selection];
  if (act === "next") return openChapterReader(player, testament, bookName, chapters, ch, mode, page + 1, onCycleVerse);
  if (act === "prev") return openChapterReader(player, testament, bookName, chapters, ch, mode, page - 1, onCycleVerse);
  if (act === "toggleMode") {
    return openChapterReader(player, testament, bookName, chapters, ch, isStory ? "scripture" : "story", 0, onCycleVerse);
  }
  if (act === "share") {
    const color = testament === "ot" ? "§6" : "§b";
    world.sendMessage(`${color}✦ ${player.name} shared: §f§o"${ch.v}"`);
    return openChapterReader(player, testament, bookName, chapters, ch, mode, page, onCycleVerse);
  }
  return openBookChapters(player, testament, bookName, chapters, onCycleVerse);
}

/* ------------------------------------ Psalms & Proverbs Wisdom Reader -- */

async function openWisdomBooks(player, onCycleVerse) {
  const found = getWisdomFoundSet(player);
  const psalmsCh = new Map();
  const provCh = new Map();

  for (const blk of WISDOM_BLOCKS) {
    if (!found.has(blk.i)) continue;
    const map = blk.b === "Psalms" ? psalmsCh : provCh;
    if (!map.has(blk.c)) map.set(blk.c, []);
    map.get(blk.c).push(blk);
  }

  const form = new ActionFormData().title("§aPsalms & Proverbs");
  if (!psalmsCh.size && !provCh.size) {
    form
      .body("§7No wisdom verses uncovered yet.\n\n§fDig through the earth to gather verse blocks and slowly assemble the full books of Psalms and Proverbs.")
      .button("§7← Back");
    const res = await form.show(player);
    if (!res.canceled) return openBibleHome(player, onCycleVerse);
    return;
  }

  form.body("§7Wisdom verses gathered while exploring (separate from Sanctuary scrolls):");
  const actions = [];
  if (psalmsCh.size) {
    form.button("§aPsalms");
    actions.push("Psalms");
  }
  if (provCh.size) {
    form.button("§eProverbs");
    actions.push("Proverbs");
  }
  form.button("§7← Back");
  actions.push("back");

  const res = await form.show(player);
  if (res.canceled) return;
  const pick = actions[res.selection];
  if (pick === "Psalms") return openWisdomChapterList(player, "Psalms", psalmsCh, onCycleVerse);
  if (pick === "Proverbs") return openWisdomChapterList(player, "Proverbs", provCh, onCycleVerse);
  return openBibleHome(player, onCycleVerse);
}

async function openWisdomChapterList(player, bookName, chMap, onCycleVerse) {
  const nums = [...chMap.keys()].sort((a, b) => a - b);
  const form = new ActionFormData()
    .title(`§a${bookName}`)
    .body(`§7${bookName} chapters you have begun to assemble:`);

  for (const n of nums) {
    const blocks = chMap.get(n) || [];
    const preview = wisdomPreviewText(blocks[0], 42);
    const title = bookName === "Psalms" ? `§fPsalm ${n}` : `§fProverbs ${n}`;
    form.button(`${title}\n§7${preview}`, "textures/items/scripture_wisdom");
  }
  form.button("§7← Back");

  const res = await form.show(player);
  if (res.canceled) return;
  if (res.selection === nums.length) return openWisdomBooks(player, onCycleVerse);

  const chNum = nums[res.selection];
  return openWisdomReader(player, bookName, chMap, chNum, 0, onCycleVerse);
}

async function openWisdomReader(player, bookName, chMap, chNum, pageIdx, onCycleVerse) {
  const blocks = chMap.get(chNum) || [];
  const text = blocks.map((b) => b.t).join("\n\n");
  const pages = paginateText(text);
  const page = Math.max(0, Math.min(pageIdx, pages.length - 1));
  const footer = pages.length > 1 ? `\n\n§8Page ${page + 1} of ${pages.length}` : "";

  const title = bookName === "Psalms" ? `§aPsalm ${chNum}` : `§eProverbs ${chNum}`;
  const form = new ActionFormData()
    .title(title)
    .body(`${pages[page]}${footer}`);

  const actions = [];
  if (page < pages.length - 1) {
    form.button("§aNext Page →");
    actions.push("next");
  }
  if (page > 0) {
    form.button("§7← Previous Page");
    actions.push("prev");
  }
  form.button("§aPin Verse to Action Bar", "textures/items/scripture_wisdom");
  actions.push("pin");
  form.button("§7← Back to Chapters");
  actions.push("back");

  const res = await form.show(player);
  if (res.canceled) return;
  const act = actions[res.selection];
  if (act === "next") return openWisdomReader(player, bookName, chMap, chNum, page + 1, onCycleVerse);
  if (act === "prev") return openWisdomReader(player, bookName, chMap, chNum, page - 1, onCycleVerse);
  if (act === "pin") {
    const formatted = formatWisdomActionBarVerse(blocks[0], 0);
    if (formatted) {
      setPinnedVerse(player, formatted);
      setVerseBarEnabled(player, true);
      if (onCycleVerse) onCycleVerse(player, formatted);
      player.sendMessage(`§a✦ Pinned ${bookName === "Psalms" ? "Psalm" : "Proverbs"} ${chNum} to your action bar.`);
    }
    return openWisdomReader(player, bookName, chMap, chNum, page, onCycleVerse);
  }
  return openWisdomChapterList(player, bookName, chMap, onCycleVerse);
}

/* ----------------------------------------------- Sacred Map & Settings -- */

async function openSacredMap(player, onCycleVerse) {
  const otCount = getFoundSet(player, "ot").size;
  const ntCount = getFoundSet(player, "nt").size;
  const arkReady = isArkUnlocked(player);
  const tombReady = isTombUnlocked(player);
  const inSanct = isInSanctuary(player);

  const lines = [];
  if (arkReady) lines.push("§a✦ Sanctuary of the Lost Ark: §lREVEALED§r");
  else lines.push(mysteryHint(otCount, OT_GOAL));

  lines.push("");

  if (tombReady) lines.push("§b✦ Garden & Empty Tomb: §lREVEALED§r");
  else lines.push(mysteryHint(ntCount, NT_GOAL));

  const body = lines.join("\n");

  const form = new ActionFormData().title("§eSacred Map").body(body);
  const actions = [];

  if (inSanct) {
    form.button("§aReturn to the Overworld\n§8Teleport back where you came from");
    actions.push("home");
  }
  if (arkReady && inSanct !== "ark") {
    form.button("§6Travel to the Lost Ark\n§8Old Testament Sanctuary");
    actions.push("ark");
  }
  if (tombReady && inSanct !== "tomb") {
    form.button("§bTravel to the Empty Tomb\n§8New Testament Sanctuary");
    actions.push("tomb");
  }
  form.button("§7← Back");
  actions.push("back");

  const res = await form.show(player);
  if (res.canceled) return;
  const pick = actions[res.selection];
  if (pick === "home") return teleportHome(player);
  if (pick === "ark") return teleportToSanctuary(player, "ark");
  if (pick === "tomb") return teleportToSanctuary(player, "tomb");
  if (pick === "back") return openBibleHome(player, onCycleVerse);
}

async function openChooseVerse(player, onCycleVerse) {
  const found = getWisdomFoundSet(player);
  const collected = [];
  for (const blk of WISDOM_BLOCKS) {
    if (found.has(blk.i)) collected.push(blk);
  }
  const form = new ActionFormData().title("§aChoose Action Bar Verse");
  if (!collected.length) {
    form
      .body("§7You haven't uncovered any Psalms or Proverbs yet. Dig through the earth to collect your first wisdom verses!")
      .button("§7← Back");
    const res = await form.show(player);
    if (!res.canceled) return openSettings(player, onCycleVerse);
    return;
  }

  form.body("§7Pick a verse to pin above your action bar, or switch back to a random verse on every login:");
  form.button("§bRandom Verse on Login\n§8Cycle automatically each session");
  const shown = collected.slice(0, 40);
  for (const blk of shown) {
    const label = blk.b === "Psalms" ? `Psalm ${blk.c}:${blk.r}` : `Proverbs ${blk.c}:${blk.r}`;
    form.button(`§f${label}\n§7${wisdomPreviewText(blk, 42)}`, "textures/items/scripture_wisdom");
  }
  form.button("§7← Back");

  const res = await form.show(player);
  if (res.canceled) return;
  if (res.selection === 0) {
    setPinnedVerse(player, null);
    if (onCycleVerse) onCycleVerse(player, null);
    player.sendMessage("§b✦ Action bar set to a random Psalm or Proverb on every login.");
    return openSettings(player, onCycleVerse);
  }
  if (res.selection <= shown.length) {
    const blk = shown[res.selection - 1];
    const formatted = formatWisdomActionBarVerse(blk, 0);
    setPinnedVerse(player, formatted);
    setVerseBarEnabled(player, true);
    if (onCycleVerse) onCycleVerse(player, formatted);
    player.sendMessage(`§a✦ Pinned ${blk.b === "Psalms" ? "Psalm" : "Proverbs"} ${blk.c}:${blk.r} to your action bar.`);
    return openSettings(player, onCycleVerse);
  }
  return openSettings(player, onCycleVerse);
}

async function openSettings(player, onCycleVerse) {
  const on = getVerseBarEnabled(player);
  const pinned = getPinnedVerse(player);
  const modeLabel = pinned ? "§ePinned verse" : "§bRandom on login";
  const form = new ActionFormData()
    .title("§7Bible Settings")
    .body(
      `§fPsalms & Proverbs Action Bar Verse: ${on ? "§aON" : "§cOFF"}\n` +
      `§fMode: ${modeLabel}\n\n` +
      "§7Choose a specific verse from your collected Psalms & Proverbs, or let a random one greet you each time you log in."
    )
    .button(on ? "§cTurn Action Bar Verse OFF" : "§aTurn Action Bar Verse ON")
    .button("§aChoose Action Bar Verse\n§8Pin a verse or set random")
    .button("§bShow a New Random Verse")
    .button("§6Read the Prologue")
    .button("§7← Back");

  const res = await form.show(player);
  if (res.canceled) return;
  if (res.selection === 0) {
    setVerseBarEnabled(player, !on);
    if (on) player.onScreenDisplay.setActionBar("");
    return openSettings(player, onCycleVerse);
  }
  if (res.selection === 1) {
    return openChooseVerse(player, onCycleVerse);
  }
  if (res.selection === 2) {
    setPinnedVerse(player, null);
    if (onCycleVerse) onCycleVerse(player, null);
    return openSettings(player, onCycleVerse);
  }
  if (res.selection === 3) {
    await openPrologue(player);
    return openSettings(player, onCycleVerse);
  }
  return openBibleHome(player, onCycleVerse);
}
