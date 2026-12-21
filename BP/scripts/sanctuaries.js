import { world, system, ItemStack } from "@minecraft/server";
import {
  isArkUnlocked, isTombUnlocked,
  getReturnLocation, setReturnLocation,
  hasSanctuaryGift, markSanctuaryGift,
} from "./storage.js";

/**
 * The Two Grand Sanctuaries:
 *   1. Sanctuary of the Lost Ark (Old Testament) — far eastern sanctuary
 *   2. Garden & Empty Tomb (New Testament)       — far western sanctuary
 *
 * Built procedurally on first visit inside a protected sky-temple platform so
 * terrain height never interferes, grief-protected against block break/place,
 * and reachable ONLY by players who unlocked the respective Testament goal.
 */

export const ARK_ORIGIN = { x: 180000, y: 120, z: 180000 };
export const TOMB_ORIGIN = { x: -180000, y: 120, z: -180000 };
const SANCTUARY_RADIUS = 38;

const KEY_ARK_BUILT = "scripture:ark_built_v1";
const KEY_TOMB_BUILT = "scripture:tomb_built_v1";

function distXZ(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
}

export function isInSanctuary(entityOrLoc) {
  const loc = entityOrLoc.location || entityOrLoc;
  const dimId = entityOrLoc.dimension?.id || "minecraft:overworld";
  if (dimId !== "minecraft:overworld") return null;
  if (distXZ(loc, ARK_ORIGIN) <= SANCTUARY_RADIUS) return "ark";
  if (distXZ(loc, TOMB_ORIGIN) <= SANCTUARY_RADIUS) return "tomb";
  return null;
}

export function isProtectedBlock(dimId, loc) {
  if (dimId !== "minecraft:overworld") return false;
  return distXZ(loc, ARK_ORIGIN) <= SANCTUARY_RADIUS || distXZ(loc, TOMB_ORIGIN) <= SANCTUARY_RADIUS;
}

function setBlock(dim, x, y, z, typeId) {
  try {
    dim.getBlock({ x, y, z })?.setType(typeId);
  } catch { /* chunk edge guard */ }
}

function fillBox(dim, x1, y1, z1, x2, y2, z2, typeId) {
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  const minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        setBlock(dim, x, y, z, typeId);
      }
    }
  }
}

/**
 * Build the Sanctuary of the Lost Ark (Old Testament):
 * Grand sandstone & gold-trimmed Tabernacle courtyard, brass laver basin,
 * glowing golden lampstand, 6 OT story pillars, and the inner Holy of Holies
 * enshrining the Golden Ark of the Covenant.
 */
function buildArkSanctuary(dim) {
  const { x: ox, y: oy, z: oz } = ARK_ORIGIN;

  // Clear sky volume so no terrain intrudes
  fillBox(dim, ox - 18, oy, oz - 22, ox + 18, oy + 14, oz + 22, "minecraft:air");

  // Grand courtyard floor: smooth sandstone with gold trim & red carpet aisle
  fillBox(dim, ox - 16, oy - 1, oz - 20, ox + 16, oy - 1, oz + 20, "minecraft:smooth_sandstone");
  fillBox(dim, ox - 16, oy - 2, oz - 20, ox + 16, oy - 2, oz + 20, "minecraft:sandstone");
  fillBox(dim, ox - 2, oy - 1, oz - 16, ox + 2, oy - 1, oz + 16, "minecraft:red_wool");
  fillBox(dim, ox - 3, oy - 1, oz - 16, ox - 3, oy - 1, oz + 16, "minecraft:gold_block");
  fillBox(dim, ox + 3, oy - 1, oz - 16, ox + 3, oy - 1, oz + 16, "minecraft:gold_block");

  // Outer courtyard walls & sandstone colonnade with lanterns
  for (let x = -16; x <= 16; x++) {
    fillBox(dim, ox + x, oy, oz - 20, ox + x, oy + 3, oz - 20, "minecraft:cut_sandstone");
    fillBox(dim, ox + x, oy, oz + 20, ox + x, oy + 3, oz + 20, "minecraft:cut_sandstone");
  }
  for (let z = -20; z <= 20; z++) {
    fillBox(dim, ox - 16, oy, oz + z, ox - 16, oy + 3, oz + z, "minecraft:cut_sandstone");
    fillBox(dim, ox + 16, oy, oz + z, ox + 16, oy + 3, oz + z, "minecraft:cut_sandstone");
  }

  // Tall sandstone & gold pillars along the grand aisle (commemorating OT stories)
  for (let z = -12; z <= 12; z += 6) {
    for (const side of [-8, 8]) {
      fillBox(dim, ox + side, oy, oz + z, ox + side, oy + 7, oz + z, "minecraft:chiseled_sandstone");
      setBlock(dim, ox + side, oy + 8, oz + z, "minecraft:gold_block");
      setBlock(dim, ox + side, oy + 9, oz + z, "minecraft:lantern");
    }
  }

  // Brass Laver (water basin) in the front courtyard
  fillBox(dim, ox - 2, oy, oz + 9, ox + 2, oy, oz + 13, "minecraft:copper_block");
  fillBox(dim, ox - 1, oy, oz + 10, ox + 1, oy, oz + 12, "minecraft:water");

  // Inner Sanctuary (Holy of Holies) on a raised golden dais at north end (z = -12..-18)
  fillBox(dim, ox - 7, oy, oz - 18, ox + 7, oy, oz - 10, "minecraft:quartz_block");
  fillBox(dim, ox - 6, oy + 1, oz - 18, ox + 6, oy + 8, oz - 18, "minecraft:gold_block");
  fillBox(dim, ox - 6, oy + 1, oz - 18, ox - 6, oy + 8, oz - 10, "minecraft:quartz_pillar");
  fillBox(dim, ox + 6, oy + 1, oz - 18, ox + 6, oy + 8, oz - 10, "minecraft:quartz_pillar");
  fillBox(dim, ox - 6, oy + 9, oz - 18, ox + 6, oy + 9, oz - 10, "minecraft:smooth_quartz");

  // The Ark of the Covenant at the center of the dais
  fillBox(dim, ox - 2, oy + 1, oz - 15, ox + 2, oy + 1, oz - 13, "minecraft:gold_block");
  fillBox(dim, ox - 1, oy + 2, oz - 14, ox + 1, oy + 2, oz - 14, "minecraft:gold_block");
  setBlock(dim, ox - 2, oy + 2, oz - 14, "minecraft:end_rod");
  setBlock(dim, ox + 2, oy + 2, oz - 14, "minecraft:end_rod");
  setBlock(dim, ox, oy + 3, oz - 14, "minecraft:sea_lantern");

  // Golden Menorah lampstand beside the sanctuary
  fillBox(dim, ox - 5, oy + 1, oz - 11, ox - 5, oy + 3, oz - 11, "minecraft:gold_block");
  setBlock(dim, ox - 5, oy + 4, oz - 11, "minecraft:lantern");
  fillBox(dim, ox + 5, oy + 1, oz - 11, ox + 5, oy + 3, oz - 11, "minecraft:gold_block");
  setBlock(dim, ox + 5, oy + 4, oz - 11, "minecraft:lantern");

  // Memorial story pedestals along the left & right alcoves
  const memorials = [
    { x: -12, z: 6, block: "minecraft:oak_log", top: "minecraft:emerald_block" },       // Creation
    { x: -12, z: 0, block: "minecraft:oak_planks", top: "minecraft:blue_wool" },        // Noah's Ark
    { x: -12, z: -6, block: "minecraft:smooth_stone", top: "minecraft:glowstone" },     // Burning Bush / Sinai
    { x: 12, z: 6, block: "minecraft:cobblestone", top: "minecraft:iron_block" },       // David & Goliath
    { x: 12, z: 0, block: "minecraft:bricks", top: "minecraft:gold_block" },            // Solomon's Temple
    { x: 12, z: -6, block: "minecraft:deepslate_bricks", top: "minecraft:amethyst_block" }, // Daniel
  ];
  for (const m of memorials) {
    fillBox(dim, ox + m.x, oy, oz + m.z, ox + m.x, oy + 1, oz + m.z, m.block);
    setBlock(dim, ox + m.x, oy + 2, oz + m.z, m.top);
    setBlock(dim, ox + m.x, oy + 3, oz + m.z, "minecraft:lantern");
  }

  world.setDynamicProperty(KEY_ARK_BUILT, true);
}

/**
 * Build the Garden & Empty Tomb (New Testament):
 * Peaceful stone-walled olive & cherry garden, reflecting pool, blossom-lined
 * path, 6 Life-of-Jesus memorial alcoves, and the carved Empty Tomb with its
 * giant round stone rolled aside and warm golden light shining from within.
 */
function buildTombSanctuary(dim) {
  const { x: ox, y: oy, z: oz } = TOMB_ORIGIN;

  fillBox(dim, ox - 18, oy, oz - 22, ox + 18, oy + 14, oz + 22, "minecraft:air");

  // Lush garden floor surrounded by mossy stone walls
  fillBox(dim, ox - 16, oy - 1, oz - 20, ox + 16, oy - 1, oz + 20, "minecraft:grass_block");
  fillBox(dim, ox - 16, oy - 2, oz - 20, ox + 16, oy - 2, oz + 20, "minecraft:stone");

  // Peaceful white stone garden path leading to the tomb
  fillBox(dim, ox - 2, oy - 1, oz - 12, ox + 2, oy - 1, oz + 16, "minecraft:smooth_quartz");
  fillBox(dim, ox - 3, oy - 1, oz - 12, ox - 3, oy - 1, oz + 16, "minecraft:mossy_stone_bricks");
  fillBox(dim, ox + 3, oy - 1, oz - 12, ox + 3, oy - 1, oz + 16, "minecraft:mossy_stone_bricks");

  // Low garden boundary walls with glowing lanterns
  for (let x = -16; x <= 16; x++) {
    fillBox(dim, ox + x, oy, oz - 20, ox + x, oy + 2, oz - 20, "minecraft:stone_bricks");
    fillBox(dim, ox + x, oy, oz + 20, ox + x, oy + 2, oz + 20, "minecraft:stone_bricks");
  }
  for (let z = -20; z <= 20; z++) {
    fillBox(dim, ox - 16, oy, oz + z, ox - 16, oy + 2, oz + z, "minecraft:stone_bricks");
    fillBox(dim, ox + 16, oy, oz + z, ox + 16, oy + 2, oz + z, "minecraft:stone_bricks");
  }

  // Quiet reflecting pool in the garden center
  fillBox(dim, ox - 10, oy - 1, oz + 6, ox - 5, oy - 1, oz + 12, "minecraft:water");
  fillBox(dim, ox + 5, oy - 1, oz + 6, ox + 10, oy - 1, oz + 12, "minecraft:water");

  // Garden trees (cherry blossoms & azalea/oak)
  for (const [tx, tz, log, leaf] of [
    [-11, 14, "minecraft:cherry_log", "minecraft:cherry_leaves"],
    [11, 14, "minecraft:cherry_log", "minecraft:cherry_leaves"],
    [-11, -2, "minecraft:oak_log", "minecraft:flowering_azalea_leaves"],
    [11, -2, "minecraft:oak_log", "minecraft:flowering_azalea_leaves"],
  ]) {
    fillBox(dim, ox + tx, oy, oz + tz, ox + tx, oy + 4, oz + tz, log);
    fillBox(dim, ox + tx - 2, oy + 4, oz + tz - 2, ox + tx + 2, oy + 6, oz + tz + 2, leaf);
    fillBox(dim, ox + tx - 1, oy + 7, oz + tz - 1, ox + tx + 1, oy + 7, oz + tz + 1, leaf);
  }

  // Lantern-lit path posts
  for (let z = -8; z <= 14; z += 6) {
    for (const side of [-4, 4]) {
      setBlock(dim, ox + side, oy, oz + z, "minecraft:stone_brick_wall");
      setBlock(dim, ox + side, oy + 1, oz + z, "minecraft:stone_brick_wall");
      setBlock(dim, ox + side, oy + 2, oz + z, "minecraft:lantern");
    }
  }

  // The Carved Stone Hillside & Empty Tomb (z = -12..-19)
  fillBox(dim, ox - 7, oy, oz - 19, ox + 7, oy + 7, oz - 12, "minecraft:stone");
  fillBox(dim, ox - 6, oy + 8, oz - 18, ox + 6, oy + 8, oz - 13, "minecraft:grass_block");
  // Carve out the glowing interior chamber
  fillBox(dim, ox - 3, oy, oz - 17, ox + 3, oy + 4, oz - 13, "minecraft:air");
  // Open archway entrance
  fillBox(dim, ox - 1, oy, oz - 12, ox + 1, oy + 3, oz - 12, "minecraft:air");
  // Floor & empty stone slab inside with soft white linen & golden light
  fillBox(dim, ox - 3, oy - 1, oz - 17, ox + 3, oy - 1, oz - 12, "minecraft:smooth_quartz");
  fillBox(dim, ox - 1, oy, oz - 16, ox + 1, oy, oz - 15, "minecraft:quartz_block");
  setBlock(dim, ox, oy + 1, oz - 16, "minecraft:white_carpet");
  setBlock(dim, ox, oy + 4, oz - 15, "minecraft:sea_lantern");
  setBlock(dim, ox - 2, oy, oz - 16, "minecraft:end_rod");
  setBlock(dim, ox + 2, oy, oz - 16, "minecraft:end_rod");

  // The giant round stone rolled away to the right of the entrance
  fillBox(dim, ox + 3, oy, oz - 11, ox + 5, oy + 2, oz - 10, "minecraft:cobblestone");
  setBlock(dim, ox + 4, oy + 3, oz - 11, "minecraft:cobblestone");

  // Flowers scattered around the garden
  for (const [fx, fz, fl] of [
    [-6, 3, "minecraft:lily_of_the_valley"], [-7, 2, "minecraft:oxeye_daisy"],
    [6, 3, "minecraft:lily_of_the_valley"], [7, 2, "minecraft:oxeye_daisy"],
    [-6, -7, "minecraft:poppy"], [6, -7, "minecraft:poppy"],
  ]) {
    setBlock(dim, ox + fx, oy, oz + fz, fl);
  }

  world.setDynamicProperty(KEY_TOMB_BUILT, true);
}

function grantKeepsake(player, typeId, nameTag, lore) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const item = new ItemStack(typeId, 1);
  item.nameTag = nameTag;
  item.setLore(lore);
  inv.addItem(item);
}

export function teleportToSanctuary(player, which) {
  const isArk = which === "ark";
  if (isArk && !isArkUnlocked(player)) {
    player.sendMessage("§cYou have not yet gathered enough Old Testament scrolls to reveal this sanctuary.");
    return;
  }
  if (!isArk && !isTombUnlocked(player)) {
    player.sendMessage("§cYou have not yet gathered enough New Testament scrolls to reveal this sanctuary.");
    return;
  }

  // Save return location only if not already inside a sanctuary
  if (!isInSanctuary(player)) {
    setReturnLocation(player, {
      x: player.location.x,
      y: player.location.y,
      z: player.location.z,
      dim: player.dimension.id,
    });
  }

  const overworld = world.getDimension("minecraft:overworld");
  const origin = isArk ? ARK_ORIGIN : TOMB_ORIGIN;
  const dest = { x: origin.x + 0.5, y: origin.y + 1, z: origin.z + 15.5 };

  // Teleport first so the sanctuary chunks load around the player, then build if needed!
  player.teleport(dest, { dimension: overworld });

  system.runTimeout(() => {
    try {
      const builtKey = isArk ? KEY_ARK_BUILT : KEY_TOMB_BUILT;
      if (!world.getDynamicProperty(builtKey)) {
        if (isArk) buildArkSanctuary(overworld);
        else buildTombSanctuary(overworld);
      }
      // Ensure player stands safely on the sanctuary floor
      player.teleport({ x: origin.x + 0.5, y: origin.y + 0.2, z: origin.z + 15.5 }, { dimension: overworld });

      if (isArk) {
        player.onScreenDisplay.setTitle("§6Sanctuary of the Lost Ark", {
          subtitle: "§7The Covenant of the Old Testament",
          fadeInDuration: 20, stayDuration: 80, fadeOutDuration: 20,
        });
        if (!hasSanctuaryGift(player, "ark")) {
          markSanctuaryGift(player, "ark");
          grantKeepsake(player, "minecraft:gold_ingot", "§6Golden Tablet of Sinai", ["§7Commemorative relic from", "§7the Sanctuary of the Lost Ark"]);
          grantKeepsake(player, "minecraft:oak_sapling", "§aOlive Branch of Peace", ["§7Remembering Noah's dove", "§7and the rainbow promise"]);
          player.sendMessage("§6✦ You received commemorative keepsakes from the Sanctuary of the Lost Ark! Open your Bible → Sacred Map to return home anytime.");
        }
      } else {
        player.onScreenDisplay.setTitle("§bGarden & Empty Tomb", {
          subtitle: "§7\"He has risen! He is not here.\"",
          fadeInDuration: 20, stayDuration: 80, fadeOutDuration: 20,
        });
        if (!hasSanctuaryGift(player, "tomb")) {
          markSanctuaryGift(player, "tomb");
          grantKeepsake(player, "minecraft:lantern", "§eStar of Bethlehem Lantern", ["§7Commemorative relic from", "§7the Garden & Empty Tomb"]);
          grantKeepsake(player, "minecraft:lily_of_the_valley", "§fLily of the Resurrection", ["§7\"I am the resurrection and the life.\""]);
          player.sendMessage("§b✦ You received commemorative keepsakes from the Garden & Empty Tomb! Open your Bible → Sacred Map to return home anytime.");
        }
      }
    } catch { /* ignore if player disconnected mid-teleport */ }
  }, 15);
}

export function teleportHome(player) {
  const ret = getReturnLocation(player);
  const overworld = world.getDimension("minecraft:overworld");
  if (ret) {
    const dim = world.getDimension(ret.dim || "minecraft:overworld");
    player.teleport({ x: ret.x, y: ret.y, z: ret.z }, { dimension: dim });
    setReturnLocation(player, null);
    player.sendMessage("§aReturned safely from the sanctuary.");
    return;
  }
  const spawn = player.getSpawnPoint() || world.getDefaultSpawnLocation();
  player.teleport({ x: spawn.x, y: Math.max(spawn.y, 64), z: spawn.z }, { dimension: overworld });
  player.sendMessage("§aReturned to spawn.");
}

/** Gentle ambient light particles + peaceful sanctuary aura (clears hostile mobs inside). */
export function startSanctuaryAmbience() {
  const HOSTILES = new Set([
    "minecraft:zombie", "minecraft:skeleton", "minecraft:creeper", "minecraft:spider",
    "minecraft:enderman", "minecraft:witch", "minecraft:phantom", "minecraft:drowned",
    "minecraft:husk", "minecraft:stray", "minecraft:pillager", "minecraft:slime",
  ]);
  system.runInterval(() => {
    const overworld = world.getDimension("minecraft:overworld");
    for (const player of world.getAllPlayers()) {
      const which = isInSanctuary(player);
      if (!which) continue;
      const origin = which === "ark" ? ARK_ORIGIN : TOMB_ORIGIN;
      try {
        // Gentle golden light around the Ark or glowing Tomb entrance
        const px = origin.x + (Math.random() - 0.5) * 8;
        const py = origin.y + 1.5 + Math.random() * 3;
        const pz = origin.z - 14 + (Math.random() - 0.5) * 6;
        overworld.spawnParticle("minecraft:endrod", { x: px, y: py, z: pz });

        // Keep sanctuaries peaceful
        for (const ent of overworld.getEntities({ location: origin, maxDistance: SANCTUARY_RADIUS })) {
          if (HOSTILES.has(ent.typeId)) ent.remove();
        }
      } catch { /* ignore */ }
    }
  }, 30);
}
