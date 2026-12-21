import { OLD_TESTAMENT } from "./data/old_testament.js";
import { NEW_TESTAMENT } from "./data/new_testament.js";
import { WISDOM_BLOCKS } from "./data/wisdom.js";

/**
 * Per-player persistent storage via Bedrock dynamic properties.
 * Each player builds their own independent Bible stored as compact hex bitfields
 * (only ~45 chars per Testament — tiny, fast, and unlimited-player safe).
 */

export const OT_GOAL = Math.ceil(OLD_TESTAMENT.length * 0.82); // ~82% of Old Testament
export const NT_GOAL = Math.ceil(NEW_TESTAMENT.length * 0.82); // ~82% of New Testament

const KEY_OT = "scripture:ot_bits";
const KEY_NT = "scripture:nt_bits";
const KEY_WISDOM = "scripture:wisdom_bits";
const KEY_VERSE_BAR = "scripture:verse_bar";
const KEY_PINNED_VERSE = "scripture:pinned_verse";
const KEY_INTRO_SEEN = "scripture:intro_seen";
const KEY_RETURN = "scripture:return_loc";
const KEY_ARK_GIFT = "scripture:ark_gift";
const KEY_TOMB_GIFT = "scripture:tomb_gift";

function decodeBits(hex, maxLen) {
  const set = new Set();
  if (typeof hex !== "string" || !hex.length) return set;
  for (let i = 0; i < hex.length; i++) {
    const nib = parseInt(hex[i], 16);
    if (Number.isNaN(nib)) continue;
    for (let b = 0; b < 4; b++) {
      const idx = i * 4 + b;
      if (idx < maxLen && (nib & (1 << b))) set.add(idx);
    }
  }
  return set;
}

function encodeBits(set, maxLen) {
  const nibbles = Math.ceil(maxLen / 4);
  let out = "";
  for (let i = 0; i < nibbles; i++) {
    let nib = 0;
    for (let b = 0; b < 4; b++) {
      if (set.has(i * 4 + b)) nib |= 1 << b;
    }
    out += nib.toString(16);
  }
  return out;
}

export function getFoundSet(player, testament) {
  const isOt = testament === "ot";
  const maxLen = isOt ? OLD_TESTAMENT.length : NEW_TESTAMENT.length;
  const raw = player.getDynamicProperty(isOt ? KEY_OT : KEY_NT);
  return decodeBits(raw, maxLen);
}

export function saveFoundSet(player, testament, set) {
  const isOt = testament === "ot";
  const maxLen = isOt ? OLD_TESTAMENT.length : NEW_TESTAMENT.length;
  player.setDynamicProperty(isOt ? KEY_OT : KEY_NT, encodeBits(set, maxLen));
}

/** Unlock one specific chapter index for a player. Returns true if newly added. */
export function unlockChapter(player, testament, index) {
  const set = getFoundSet(player, testament);
  if (set.has(index)) return false;
  set.add(index);
  saveFoundSet(player, testament, set);
  return true;
}

/** Pick a random unfound diggable chapter in a testament (skips Historian-exclusive Key Stories). */
export function pickRandomUnfound(player, testament, { includeExclusive = false } = {}) {
  const list = testament === "ot" ? OLD_TESTAMENT : NEW_TESTAMENT;
  const found = getFoundSet(player, testament);
  const missing = [];
  for (let i = 0; i < list.length; i++) {
    if (found.has(i)) continue;
    if (!includeExclusive && list[i].k?.exclusive) continue;
    missing.push(list[i]);
  }
  if (!missing.length) return null;
  return missing[Math.floor(Math.random() * missing.length)];
}

/** Pick a random unfound Key Story chapter (for Wandering Historians). */
export function pickRandomKeyStory(player) {
  const otFound = getFoundSet(player, "ot");
  const ntFound = getFoundSet(player, "nt");
  const pool = [];
  for (const ch of OLD_TESTAMENT) {
    if (ch.k && !otFound.has(ch.i)) pool.push(ch);
  }
  for (const ch of NEW_TESTAMENT) {
    if (ch.k && !ntFound.has(ch.i)) pool.push(ch);
  }
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Pick a random unlocked New Testament chapter (for the persistent login verse). */
export function pickRandomUnlockedNt(player) {
  const found = [...getFoundSet(player, "nt")];
  if (!found.length) return null;
  const idx = found[Math.floor(Math.random() * found.length)];
  return NEW_TESTAMENT[idx] || null;
}

export function isArkUnlocked(player) {
  return getFoundSet(player, "ot").size >= OT_GOAL;
}

export function isTombUnlocked(player) {
  return getFoundSet(player, "nt").size >= NT_GOAL;
}

export function getVerseBarEnabled(player) {
  const v = player.getDynamicProperty(KEY_VERSE_BAR);
  return v === undefined ? true : Boolean(v);
}

export function setVerseBarEnabled(player, enabled) {
  player.setDynamicProperty(KEY_VERSE_BAR, Boolean(enabled));
}

export function getPinnedVerse(player) {
  const v = player.getDynamicProperty(KEY_PINNED_VERSE);
  return typeof v === "string" && v.length ? v : null;
}

export function setPinnedVerse(player, verse) {
  player.setDynamicProperty(KEY_PINNED_VERSE, verse ? String(verse) : "");
}

export function hasSeenIntro(player) {
  return Boolean(player.getDynamicProperty(KEY_INTRO_SEEN));
}

export function markIntroSeen(player) {
  player.setDynamicProperty(KEY_INTRO_SEEN, true);
}

export function getReturnLocation(player) {
  const raw = player.getDynamicProperty(KEY_RETURN);
  if (typeof raw !== "string" || !raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setReturnLocation(player, loc) {
  if (!loc) {
    player.setDynamicProperty(KEY_RETURN, "");
    return;
  }
  player.setDynamicProperty(KEY_RETURN, JSON.stringify({
    x: Math.floor(loc.x) + 0.5,
    y: Math.floor(loc.y),
    z: Math.floor(loc.z) + 0.5,
    dim: loc.dim || "minecraft:overworld",
  }));
}

export function hasSanctuaryGift(player, which) {
  return Boolean(player.getDynamicProperty(which === "ark" ? KEY_ARK_GIFT : KEY_TOMB_GIFT));
}

export function markSanctuaryGift(player, which) {
  player.setDynamicProperty(which === "ark" ? KEY_ARK_GIFT : KEY_TOMB_GIFT, true);
}

/* -------------------------------------- Psalms & Proverbs Wisdom Blocks -- */

export function getWisdomFoundSet(player) {
  return decodeBits(player.getDynamicProperty(KEY_WISDOM), WISDOM_BLOCKS.length);
}

export function unlockWisdomBlock(player, index) {
  const set = getWisdomFoundSet(player);
  if (set.has(index)) return false;
  set.add(index);
  player.setDynamicProperty(KEY_WISDOM, encodeBits(set, WISDOM_BLOCKS.length));
  return true;
}

export function pickRandomUnfoundWisdom(player) {
  const found = getWisdomFoundSet(player);
  const missing = [];
  for (let i = 0; i < WISDOM_BLOCKS.length; i++) {
    if (!found.has(i)) missing.push(WISDOM_BLOCKS[i]);
  }
  if (!missing.length) return null;
  return missing[Math.floor(Math.random() * missing.length)];
}

/** Wrap text neatly into at most 2 compact lines so it never clips on Switch 2 or iPhone. */
function wrapTwoLines(text, maxLine = 48) {
  const words = String(text || "").trim().split(/\s+/);
  let l1 = "";
  let l2 = "";
  for (const w of words) {
    if (!l2 && (l1 ? `${l1} ${w}` : w).length <= maxLine) {
      l1 = l1 ? `${l1} ${w}` : w;
    } else {
      const next = l2 ? `${l2} ${w}` : w;
      if (next.length <= maxLine - 3) {
        l2 = next;
      } else {
        if (l2) l2 = `${l2}...`;
        else l1 = `${l1.slice(0, maxLine - 3)}...`;
        break;
      }
    }
  }
  return l2 ? `${l1}\n§a§o${l2}` : l1;
}

/** Format a single concise verse from a Psalms/Proverbs block for the action bar (2-line compact). */
export function formatWisdomActionBarVerse(blk, lineIndex = -1) {
  if (!blk || !blk.t) return null;
  const lines = blk.t.split("\n").filter(Boolean);
  if (!lines.length) return null;
  const idx = lineIndex >= 0 && lineIndex < lines.length ? lineIndex : Math.floor(Math.random() * lines.length);
  const line = lines[idx].replace(/§./g, "").trim();
  const m = /^(\d+)\s+(.+)$/.exec(line);
  const vNum = m ? m[1] : blk.r;
  const txt = m ? m[2] : line;
  const book = blk.b === "Psalms" ? "Psalm" : "Proverbs";
  return `§a§o"${wrapTwoLines(txt, 46)}"\n§7— ${book} ${blk.c}:${vNum}`;
}

/** Plain short preview snippet (for 2-line Psalm/Proverb list buttons). */
export function wisdomPreviewText(blk, maxLen = 42) {
  if (!blk || !blk.t) return "";
  const first = blk.t.split("\n")[0].replace(/§./g, "").replace(/^\d+\s+/, "").trim();
  return first.length > maxLen ? `${first.slice(0, maxLen - 3).trimEnd()}...` : first;
}

/** Pick a random unlocked Psalms or Proverbs verse for the persistent login action bar. */
export function pickRandomUnlockedWisdomVerse(player) {
  const found = [...getWisdomFoundSet(player)];
  if (!found.length) return null;
  const blk = WISDOM_BLOCKS[found[Math.floor(Math.random() * found.length)]];
  return formatWisdomActionBarVerse(blk);
}
