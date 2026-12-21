#!/usr/bin/env node
/**
 * Packages Living Scripture into `dist/Living-Scripture-v1.0.0.mcaddon`
 * ready for CurseForge, Minecraft Bedrock worlds, Realms, or Dedicated Servers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, 'Living-Scripture-v1.0.0.mcaddon');

fs.mkdirSync(DIST, { recursive: true });
if (fs.existsSync(OUT)) fs.rmSync(OUT, { force: true });

execFileSync('tar', ['-a', '-cf', OUT, '-C', ROOT, 'BP', 'RP'], { stdio: 'inherit' });
console.log(`Built ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB)`);
