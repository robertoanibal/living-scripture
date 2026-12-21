import { world, system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { pickRandomKeyStory, unlockChapter } from "./storage.js";
import { isInSanctuary } from "./sanctuaries.js";

/**
 * Outdoor-only Wandering Historian NPCs.
 *
 * Uses a tagged friendly villager (`scripture_historian`) so it renders cleanly
 * with zero custom-entity texture/geometry conflicts across Switch 2, iOS, and PC.
 * Spawns ONLY outdoors under open sky (never inside caves or houses) and offers
 * players a thematic vanilla-item quest to transcribe a Key Story chapter straight
 * into their personal Bible.
 */

export const HISTORIAN_TAG = "scripture_historian";
const HISTORIAN_NAMES = [
  "§eHistorian Ezra",
  "§eHistorian Miriam",
  "§eHistorian Luke",
  "§eHistorian Phoebe",
  "§eHistorian Simeon",
  "§eHistorian Lydia",
];

// Active quest offered by each historian per player: `${entityId}:${playerId}` -> chapter
const offeredQuests = new Map();
// Spawn timestamp per historian entity so ignored ones depart gracefully
const historianBornAt = new Map();
const MAX_LIFETIME_TICKS = 20 * 60 * 15; // 15 minutes
const KEY_LAST_HISTORIAN = "scripture:last_historian_ms";
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000; // Once per real-world week (Animal Crossing Saharah style)

/** True only if there are no solid blocks above (x, y, z) all the way to sky height. */
export function hasOpenSky(dim, x, y, z) {
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  const startY = Math.floor(y) + 2;
  const maxY = Math.min(319, startY + 96);
  for (let cy = startY; cy <= maxY; cy++) {
    try {
      const blk = dim.getBlock({ x: bx, y: cy, z: bz });
      if (blk && !blk.isAir && !blk.isLiquid && !blk.typeId.includes("leaves")) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

/** Find a safe outdoor ground block 8–18 blocks away from `player`. */
function findOutdoorSpot(player) {
  if (player.dimension.id !== "minecraft:overworld") return null;
  if (isInSanctuary(player)) return null;
  const dim = player.dimension;
  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y);
  const pz = Math.floor(player.location.z);

  if (py < 58) return null; // Underground / deep cavern

  for (let attempt = 0; attempt < 10; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 9 + Math.random() * 10;
    const tx = Math.floor(px + Math.cos(angle) * dist);
    const tz = Math.floor(pz + Math.sin(angle) * dist);

    for (let dy = 6; dy >= -6; dy--) {
      const y = py + dy;
      if (y < 60 || y > 240) continue;
      try {
        const ground = dim.getBlock({ x: tx, y: y - 1, z: tz });
        const feet = dim.getBlock({ x: tx, y, z: tz });
        const head = dim.getBlock({ x: tx, y: y + 1, z: tz });
        if (!ground || ground.isAir || ground.isLiquid) continue;
        if (!feet || !feet.isAir || !head || !head.isAir) continue;
        if (!hasOpenSky(dim, tx, y, tz)) continue;
        return { x: tx + 0.5, y, z: tz + 0.5 };
      } catch { /* unloaded chunk */ }
    }
  }
  return null;
}

export function spawnHistorianNear(player, { ignoreCooldown = false } = {}) {
  if (!ignoreCooldown) {
    const last = Number(player.getDynamicProperty(KEY_LAST_HISTORIAN) || 0);
    if (last > 0 && Date.now() - last < ONE_WEEK_MS) return null;
  }

  const spot = findOutdoorSpot(player);
  if (!spot) return null;

  // Don't crowd the player with multiple historians
  const existing = player.dimension.getEntities({
    location: player.location,
    maxDistance: 48,
    tags: [HISTORIAN_TAG],
  });
  if (existing.length > 0) return null;

  try {
    // Randomize robed scholar looks across 4 distinct robe styles:
    //   1. Librarian (scholarly red/gold robe & book hat)
    //   2. Cleric (purple hooded robe)
    //   3. Cartographer (explorer robe & golden monocle)
    //   4. Wandering Scholar (royal blue & gold hooded cloak)
    const styles = [
      { entity: "minecraft:villager_v2", event: "minecraft:become_librarian" },
      { entity: "minecraft:villager_v2", event: "minecraft:become_cleric" },
      { entity: "minecraft:villager_v2", event: "minecraft:become_cartographer" },
      { entity: "minecraft:wandering_trader", event: null },
    ];
    const style = styles[Math.floor(Math.random() * styles.length)];
    const npc = player.dimension.spawnEntity(style.entity, spot);
    npc.addTag(HISTORIAN_TAG);
    npc.nameTag = HISTORIAN_NAMES[Math.floor(Math.random() * HISTORIAN_NAMES.length)];
    if (style.event) {
      try { npc.triggerEvent(style.event); } catch { /* ignore */ }
    }
    historianBornAt.set(npc.id, system.currentTick);
    player.sendMessage(`§e✦ A ${npc.nameTag}§e has wandered nearby outdoors! Speak with them to learn a Key Story.`);
    return npc;
  } catch {
    return null;
  }
}

function countItem(player, typeId) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return 0;
  let total = 0;
  for (let i = 0; i < inv.size; i++) {
    const st = inv.getItem(i);
    if (st && st.typeId === typeId) total += st.amount;
  }
  return total;
}

function consumeItem(player, typeId, needed) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  let left = needed;
  for (let i = 0; i < inv.size && left > 0; i++) {
    const st = inv.getItem(i);
    if (!st || st.typeId !== typeId) continue;
    if (st.amount <= left) {
      left -= st.amount;
      inv.setItem(i, undefined);
    } else {
      st.amount -= left;
      inv.setItem(i, st);
      left = 0;
    }
  }
  return left === 0;
}

export async function openHistorianDialog(player, npc, onChapterUnlocked) {
  // Count this week's Historian visit only once the player actually interacts.
  player.setDynamicProperty(KEY_LAST_HISTORIAN, Date.now());

  const key = `${npc.id}:${player.id}`;
  let ch = offeredQuests.get(key);
  if (!ch) {
    ch = pickRandomKeyStory(player);
    if (ch) offeredQuests.set(key, ch);
  }

  const name = npc.nameTag || "§eWandering Historian";
  if (!ch || !ch.k) {
    const form = new ActionFormData()
      .title(name)
      .body("§f\"Greetings, friend! You have already gathered every Key Story in my satchel. Keep digging and exploring to complete your Bible!\"")
      .button("§7Farewell");
    await form.show(player);
    return;
  }

  const q = ch.k;
  const have = countItem(player, q.item);
  const ready = have >= q.count;

  const form = new ActionFormData()
    .title(name)
    .body(
      `§6Key Story: §e${ch.b} — ${ch.t}§r\n\n` +
      `§f"${q.intro}"\n\n` +
      `§7Requested: §f${q.label} §7(You have ${have})`
    );

  if (ready) {
    form.button(`§aGive ${q.label}\n§8Transcribe this chapter into your Bible`);
  }
  form.button("§7Maybe later");

  const res = await form.show(player);
  if (res.canceled) return;
  if (ready && res.selection === 0) {
    if (!consumeItem(player, q.item, q.count)) {
      player.sendMessage("§cYou no longer have the requested items.");
      return;
    }
    offeredQuests.delete(key);
    const added = unlockChapter(player, ch.testament, ch.i);
    if (added && onChapterUnlocked) {
      onChapterUnlocked(player, ch, "historian");
    } else {
      player.sendMessage(`§e${name}§f: "It is done! May this story stay with you."`);
    }
    // Let the historian depart peacefully after completing their work
    system.runTimeout(() => {
      try {
        if (npc.isValid) {
          npc.dimension.spawnParticle("minecraft:totem_particle", npc.location);
          npc.remove();
        }
      } catch { /* ignore */ }
    }, 60);
  }
}

/** Periodic outdoor Historian spawner + cleanup (runs every 15 minutes). */
export function startHistorianLoop() {
  system.runInterval(() => {
    const now = system.currentTick;
    const overworld = world.getDimension("minecraft:overworld");

    // Clean up old historians that were never interacted with
    try {
      for (const npc of overworld.getEntities({ tags: [HISTORIAN_TAG] })) {
        const born = historianBornAt.get(npc.id);
        if (!born) {
          historianBornAt.set(npc.id, now);
        } else if (now - born > MAX_LIFETIME_TICKS) {
          historianBornAt.delete(npc.id);
          npc.remove();
        }
      }
    } catch { /* ignore */ }

    // Check eligible outdoor players once every 15 minutes; if their 7-day
    // cooldown is up, ~35% chance to appear so a visit feels natural during play.
    for (const player of world.getAllPlayers()) {
      if (Math.random() < 0.35) {
        spawnHistorianNear(player);
      }
    }
  }, 20 * 900);
}
