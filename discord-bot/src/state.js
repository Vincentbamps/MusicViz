/**
 * Tiny JSON persistence for per-guild setup results.
 *
 * Stores the Discord snowflake ids the bot created so role/channel lookups
 * survive restarts even if an admin renames something.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const STATE_FILE = join(DATA_DIR, 'state.json');

/** Read the whole state document (always returns an object). */
export async function readState() {
  try {
    return JSON.parse(await readFile(STATE_FILE, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return {};
    throw error;
  }
}

/** Persist the whole state document. */
export async function writeState(state) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

/** Persist setup results for one guild. */
export async function saveGuildSetup(guildId, { roleIds = {}, channelIds = {}, setupAt = new Date().toISOString() } = {}) {
  const state = await readState();
  state.guilds ??= {};
  state.guilds[guildId] = { roleIds, channelIds, setupAt };
  await writeState(state);
  return state.guilds[guildId];
}

/** Forget a guild (used before a reset rebuild). */
export async function clearGuildSetup(guildId) {
  const state = await readState();
  if (state.guilds?.[guildId]) {
    delete state.guilds[guildId];
    await writeState(state);
  }
}

/** Look up stored ids for a guild. */
export async function getGuildSetup(guildId) {
  const state = await readState();
  return state.guilds?.[guildId] ?? null;
}
