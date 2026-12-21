import { world, system, ItemStack, ItemLockMode } from "@minecraft/server";
import { OLD_TESTAMENT } from "./data/old_testament.js";
import { NEW_TESTAMENT } from "./data/new_testament.js";
import { WISDOM_BLOCKS } from "./data/wisdom.js";
import {
  OT_GOAL, NT_GOAL,
  getFoundSet, getWisdomFoundSet,
  unlockChapter, pickRandomUnfound,
  unlockWisdomBlock, pickRandomUnfoundWisdom,
  formatWisdomActionBarVerse, pickRandomUnlockedWisdomVerse,
  isArkUnlocked, isTombUnlocked, getVerseBarEnabled,
  getPinnedVerse, hasSeenIntro, markIntroSeen,
} from "./storage.js";
import { openBibleHome, openPrologue } from "./ui.js";
import { isProtectedBlock, startSanctuaryAmbience } from "./sanctuaries.js";
import { HISTORIAN_TAG, openHistorianDialog, spawnHistorianNear, startHistorianLoop } from "./historians.js";

/**
 * Living Scripture — Main entry point.
 *
 * Features:
 *   - Personal locked Holy Bible (`scripture:bible`) for every player (cannot drop or lose on death)
 *   - Very rare ancient scroll discoveries while digging (~1 per 3-5 play sessions)
 *   - Organic Bible growth (only discovered books & chapters appear; no raw counter)
 *   - Persistent random New Testament verse above the action bar on every login (toggleable)
 *   - Two per-player locked grand Sanctuaries (Lost Ark & Empty Tomb) at ~82% of each Testament
 *   - Outdoor-only Wandering Historian NPCs offering Key Story chapters
 */

const BIBLE_ID = "scripture:bible";

// ~1 in 1,200 natural blocks dug for OT/NT Sanctuary chapters (~1 every 2-3 sessions).
const BASE_SCROLL_CHANCE = 1 / 1200;
const ARCHAEOLOGY_SCROLL_CHANCE = 1 / 350;

// ~1 in 320 natural blocks dug for Psalms & Proverbs verse blocks (~1-2 every session).
const BASE_WISDOM_CHANCE = 1 / 320;
const ARCHAEOLOGY_WISDOM_CHANCE = 1 / 120;

const DIGGABLE_BLOCKS = new Set([
  "minecraft:stone",
  "minecraft:deepslate",
  "minecraft:dirt",
  "minecraft:grass_block",
  "minecraft:coarse_dirt",
  "minecraft:rooted_dirt",
  "minecraft:podzol",
  "minecraft:mycelium",
  "minecraft:sand",
  "minecraft:red_sand",
  "minecraft:gravel",
  "minecraft:clay",
  "minecraft:mud",
  "minecraft:sandstone",
  "minecraft:red_sandstone",
  "minecraft:terracotta",
  "minecraft:granite",
  "minecraft:diorite",
  "minecraft:andesite",
  "minecraft:tuff",
  "minecraft:calcite",
  "minecraft:dripstone_block",
  "minecraft:netherrack",
  "minecraft:soul_sand",
  "minecraft:soul_soil",
]);

const ARCHAEOLOGY_BLOCKS = new Set([
  "minecraft:suspicious_sand",
  "minecraft:suspicious_gravel",
]);

// Per-player active login verse + temporary pause timestamp (while a discovery toast is shown)
const activeVerse = new Map();      // player.id -> string
const versePauseUntil = new Map();  // player.id -> tick

/** Ensure the player always has their personal locked Holy Bible in inventory. */
function ensureBible(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) {
    const st = inv.getItem(i);
    if (st && st.typeId === BIBLE_ID) {
      if (st.lockMode !== ItemLockMode.inventory || !st.keepOnDeath) {
        st.lockMode = ItemLockMode.inventory;
        st.keepOnDeath = true;
        inv.setItem(i, st);
      }
      return;
    }
  }
  const bible = new ItemStack(BIBLE_ID, 1);
  bible.lockMode = ItemLockMode.inventory;
  bible.keepOnDeath = true;
  bible.setLore([
    "§7Use to open your personal Bible",
    "§8Bound to your soul — never lost",
  ]);
  inv.addItem(bible);
}

function pickLoginVerse(player, explicitVerse = undefined) {
  if (explicitVerse) {
    activeVerse.set(player.id, explicitVerse);
    return;
  }
  const pinned = explicitVerse === null ? null : getPinnedVerse(player);
  const verse = pinned || pickRandomUnlockedWisdomVerse(player);
  if (verse) {
    activeVerse.set(player.id, verse);
  } else {
    activeVerse.delete(player.id);
  }
}

function announceDiscovery(player, ch, source = "dig") {
  const isOt = ch.testament === "ot";
  const color = isOt ? "§6" : "§b";
  const testamentLabel = isOt ? "Old Testament" : "New Testament";

  try {
    player.playSound("random.levelup", { pitch: 1.25, volume: 0.7 });
    player.dimension.spawnParticle("minecraft:totem_particle", {
      x: player.location.x,
      y: player.location.y + 1.2,
      z: player.location.z,
    });
  } catch { /* ignore */ }

  const prefix = source === "historian" ? "Key Story Transcribed" : (ch.k ? "Key Story Uncovered" : "Ancient Scroll Discovered");
  player.sendMessage(`${color}✦ ${prefix}: §f${ch.b} Ch. ${ch.c} — §e${ch.t}§r §7(${testamentLabel})`);

  // Key Stories get a special illuminated title banner when discovered!
  if (ch.k) {
    try {
      player.onScreenDisplay.setTitle("§6§l✦ Key Story ✦", {
        subtitle: `§e${ch.t} §7(${ch.b} ${ch.c})`,
        fadeInDuration: 15, stayDuration: 70, fadeOutDuration: 20,
      });
    } catch { /* ignore */ }
  }

  // Pause the persistent Psalms/Proverbs verse briefly so the discovery flash is clearly readable.
  versePauseUntil.set(player.id, system.currentTick + 80);
  player.onScreenDisplay.setActionBar(`${color}✦ Scroll added to your Bible: §f${ch.b} Ch. ${ch.c}`);

  // Check if this discovery just unlocked one of the two Sanctuaries!
  const set = getFoundSet(player, ch.testament);
  const goal = isOt ? OT_GOAL : NT_GOAL;
  if (set.size === goal) {
    const sanctName = isOt ? "§6Sanctuary of the Lost Ark" : "§bGarden & Empty Tomb";
    player.onScreenDisplay.setTitle(sanctName, {
      subtitle: "§eRevealed on your Bible's Sacred Map!",
      fadeInDuration: 15, stayDuration: 90, fadeOutDuration: 20,
    });
    player.sendMessage(`§e✦ Your Sacred Map glows! Open your Holy Bible → Sacred Map to travel to the ${sanctName}§e.`);
  }
}

/* ----------------------------------------------------------------- events -- */

world.afterEvents.playerSpawn.subscribe((ev) => {
  const { player, initialSpawn } = ev;
  ensureBible(player);
  if (initialSpawn) {
    pickLoginVerse(player);
    if (!hasSeenIntro(player)) {
      markIntroSeen(player);
      system.runTimeout(() => {
        try {
          if (player.isValid) openPrologue(player);
        } catch { /* ignore */ }
      }, 60);
    }
  }
});

world.afterEvents.playerLeave.subscribe((ev) => {
  activeVerse.delete(ev.playerId);
  versePauseUntil.delete(ev.playerId);
});

// Open the Bible when used
world.afterEvents.itemUse.subscribe((ev) => {
  const { source: player, itemStack } = ev;
  if (!itemStack || itemStack.typeId !== BIBLE_ID) return;
  openBibleHome(player, (p, v) => pickLoginVerse(p, v));
});

function announceWisdom(player, blk) {
  try {
    player.playSound("note.chime", { pitch: 1.15, volume: 0.65 });
  } catch { /* ignore */ }
  const label = blk.b === "Psalms" ? `Psalm ${blk.c}:${blk.r}` : `Proverbs ${blk.c}:${blk.r}`;
  player.sendMessage(`§a✦ Wisdom Verses Discovered: §f${label} §7(Added to Psalms & Proverbs)`);
  const verse = formatWisdomActionBarVerse(blk);
  if (verse) {
    activeVerse.set(player.id, verse);
    if (getVerseBarEnabled(player)) {
      player.onScreenDisplay.setActionBar(verse);
      return;
    }
  }
  versePauseUntil.set(player.id, system.currentTick + 70);
  player.onScreenDisplay.setActionBar(`§a✦ Added to your Bible: §f${label}`);
}

// Rare digging scroll discovery (OT/NT chapters) + frequent Psalms/Proverbs verse blocks
world.afterEvents.playerBreakBlock.subscribe((ev) => {
  const { player, brokenBlockPermutation } = ev;
  if (!player || !brokenBlockPermutation) return;
  const id = brokenBlockPermutation.type.id;

  const isArch = ARCHAEOLOGY_BLOCKS.has(id);
  const isDig = isArch || DIGGABLE_BLOCKS.has(id);
  if (!isDig) return;

  // 1. Rare OT/NT Sanctuary Chapter roll
  const scrollChance = isArch ? ARCHAEOLOGY_SCROLL_CHANCE : BASE_SCROLL_CHANCE;
  if (Math.random() < scrollChance) {
    const first = Math.random() < 0.5 ? "ot" : "nt";
    const second = first === "ot" ? "nt" : "ot";
    const ch = pickRandomUnfound(player, first) || pickRandomUnfound(player, second);
    if (ch && unlockChapter(player, ch.testament, ch.i)) {
      announceDiscovery(player, ch, "dig");
      return;
    }
  }

  // 2. Separate, more frequent Psalms & Proverbs Verse Block roll (1-2 per session)
  const wisdomChance = isArch ? ARCHAEOLOGY_WISDOM_CHANCE : BASE_WISDOM_CHANCE;
  if (Math.random() < wisdomChance) {
    const blk = pickRandomUnfoundWisdom(player);
    if (blk && unlockWisdomBlock(player, blk.i)) {
      announceWisdom(player, blk);
    }
  }
});

// Sanctuary grief protection (no breaking or placing inside Lost Ark / Empty Tomb)
world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  if (isProtectedBlock(ev.dimension.id, ev.block.location)) {
    ev.cancel = true;
  }
});

world.beforeEvents.playerPlaceBlock.subscribe((ev) => {
  if (isProtectedBlock(ev.dimension.id, ev.block.location)) {
    ev.cancel = true;
  }
});

// Wandering Historian interaction (replaces vanilla villager trading)
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  const { player, target } = ev;
  if (!target || !target.hasTag(HISTORIAN_TAG)) return;
  ev.cancel = true;
  system.run(() => {
    openHistorianDialog(player, target, (p, ch, src) => announceDiscovery(p, ch, src));
  });
});

// Persistent random New Testament verse above the action bar (refreshed every 2s)
system.runInterval(() => {
  const now = system.currentTick;
  for (const player of world.getAllPlayers()) {
    if (!getVerseBarEnabled(player)) continue;
    const paused = versePauseUntil.get(player.id) || 0;
    if (now < paused) continue;
    let verse = activeVerse.get(player.id);
    if (!verse) {
      pickLoginVerse(player);
      verse = activeVerse.get(player.id);
    }
    if (verse) {
      try { player.onScreenDisplay.setActionBar(verse); } catch { /* ignore */ }
    }
  }
}, 40);

// Ensure players who joined before the add-on was installed receive their Bible
system.runTimeout(() => {
  for (const player of world.getAllPlayers()) {
    ensureBible(player);
    pickLoginVerse(player);
  }
}, 40);

// Start outdoor Wandering Historian loop & sanctuary ambience
startHistorianLoop();
startSanctuaryAmbience();

/* --------------------------------------------------- admin / test helpers -- */
// Run from server console or op chat, e.g.:
//   /scriptevent scripture:grant_ot 5
//   /scriptevent scripture:grant_nt 5
//   /scriptevent scripture:historian
//   /scriptevent scripture:status
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  const { id, message, sourceEntity } = ev;
  if (!id.startsWith("scripture:")) return;

  const targets = sourceEntity ? [sourceEntity] : world.getAllPlayers();
  const cmd = id.slice("scripture:".length);

  for (const player of targets) {
    if (cmd === "grant_ot" || cmd === "grant_nt") {
      const test = cmd === "grant_ot" ? "ot" : "nt";
      const n = Math.max(1, Math.min(200, Number(message) || 1));
      let last = null;
      let added = 0;
      for (let k = 0; k < n; k++) {
        const ch = pickRandomUnfound(player, test);
        if (!ch) break;
        if (unlockChapter(player, test, ch.i)) {
          last = ch;
          added++;
        }
      }
      if (last) announceDiscovery(player, last, "dig");
      if (added > 1) player.sendMessage(`§7(Added ${added} ${test.toUpperCase()} chapters for testing)`);
    } else if (cmd === "grant_wisdom") {
      const n = Math.max(1, Math.min(200, Number(message) || 1));
      let last = null;
      let added = 0;
      for (let k = 0; k < n; k++) {
        const blk = pickRandomUnfoundWisdom(player);
        if (!blk) break;
        if (unlockWisdomBlock(player, blk.i)) {
          last = blk;
          added++;
        }
      }
      if (last) announceWisdom(player, last);
      if (added > 1) player.sendMessage(`§7(Added ${added} Psalms/Proverbs verse blocks for testing)`);
    } else if (cmd === "historian") {
      const npc = spawnHistorianNear(player, { ignoreCooldown: true });
      if (!npc) player.sendMessage("§cCould not spawn Historian here (must be outdoors under open sky in the Overworld).");
    } else if (cmd === "status") {
      const ot = getFoundSet(player, "ot").size;
      const nt = getFoundSet(player, "nt").size;
      const wis = getWisdomFoundSet(player).size;
      player.sendMessage(
        `§7[Living Scripture] OT: ${ot}/${OLD_TESTAMENT.length} (Ark ${isArkUnlocked(player) ? "UNLOCKED" : "locked"}) | ` +
        `NT: ${nt}/${NEW_TESTAMENT.length} (Tomb ${isTombUnlocked(player) ? "UNLOCKED" : "locked"}) | ` +
        `Psalms & Proverbs: ${wis}/${WISDOM_BLOCKS.length} blocks`
      );
    }
  }
});
