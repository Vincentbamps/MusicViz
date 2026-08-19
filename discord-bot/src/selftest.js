/**
 * Offline self-test: validates the blueprint, embed builders and command
 * definitions without touching the Discord API. Run with `npm run check`.
 */
import { CATEGORIES, ROLES, SELF_ASSIGNABLE_ROLES, ALL_CHANNELS } from './blueprint.js';
import { COLORS, GENRES, genreColor, brandEmbed } from './theme.js';
import { commandData } from './commands.js';
import { seedFor } from './content.js';
import { PERMISSIONS_INTEGER, inviteUrl } from './permissions.js';

let failures = 0;
const check = (ok, label, detail = '') => {
  if (ok) {
    console.log(`  ✅ ${label}`);
  } else {
    failures += 1;
    console.error(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
  }
};

console.log('Blueprint: roles');
const roleKeys = ROLES.map((role) => role.key);
const roleNames = ROLES.map((role) => role.name);
check(new Set(roleKeys).size === ROLES.length, 'unique role keys');
check(new Set(roleNames).size === ROLES.length, 'unique role names');
check(ROLES.every((role) => role.name.length <= 100), 'role names ≤ 100 chars');
check(ROLES.every((role) => /^#[0-9a-f]{6}$/i.test(role.color)), 'role colors are valid hex');
check(ROLES[0].key === 'team' && ROLES[1].key === 'moderator', 'team & moderator highest in hierarchy');
check(!SELF_ASSIGNABLE_ROLES.some((role) => ['team', 'moderator', 'muted', 'contributor'].includes(role.key)), 'staff roles not self-assignable');
check(SELF_ASSIGNABLE_ROLES.length <= 25, '≤ 25 self-assignable roles (button row limit)');

console.log('Blueprint: channels');
const channelKeys = ALL_CHANNELS.map((channel) => channel.key);
check(new Set(channelKeys).size === ALL_CHANNELS.length, 'unique channel keys');
check(
  ALL_CHANNELS.filter((channel) => channel.type === 'text').every((channel) => /^[a-z0-9-]+$/.test(channel.name)),
  'text channel names are lowercase/dash (Discord normalisation)',
);
check(ALL_CHANNELS.every((channel) => channel.name.length <= 90), 'channel names ≤ 90 chars');
check(ALL_CHANNELS.every((channel) => (channel.topic ?? '').length <= 1024), 'topics ≤ 1024 chars');
check(new Set(CATEGORIES.map((category) => category.key)).size === CATEGORIES.length, 'unique category keys');
check(new Set(CATEGORIES.map((category) => category.name)).size === CATEGORIES.length, 'unique category names');
check(ALL_CHANNELS.some((channel) => channel.afk), 'an AFK voice channel is defined');

console.log('Theme & content');
check(GENRES.length <= 25, '≤ 25 genre choices for /nowplaying');
check(genreColor('Techno Experimental XYZ') !== undefined, 'genreColor falls back for unknown genres');
const fakeGuild = { name: 'Selftest Guild' };
for (const channel of ALL_CHANNELS.filter((c) => c.seed)) {
  const seed = seedFor(channel.seed, fakeGuild);
  check(Boolean(seed?.title && seed?.payload?.embeds?.length), `seed content builds: ${channel.seed}`);
}
for (const role of SELF_ASSIGNABLE_ROLES) {
  check(role.name.length <= 80, `button label fits: ${role.name}`);
}

console.log('Commands');
check(commandData.length >= 10, 'all commands registered');
check(new Set(commandData.map((command) => command.name)).size === commandData.length, 'unique command names');
check(commandData.every((command) => command.name.length <= 32 && /^[a-z0-9-]+$/.test(command.name)), 'command names valid');
const setup = commandData.find((command) => command.name === 'setup');
check(Boolean(setup?.default_member_permissions), '/setup requires Manage Guild by default');
const nowplaying = commandData.find((command) => command.name === 'nowplaying');
check(
  nowplaying?.options?.find((option) => option.name === 'genre')?.choices?.length === GENRES.length,
  '/nowplaying genre choices present',
);
const embed = brandEmbed();
check(Boolean(embed.data.footer?.text?.includes('MusicViz')), 'brand embed carries the MusicViz footer');

console.log('Invite');
console.log(`  → Bot permissions integer: ${PERMISSIONS_INTEGER}`);
console.log(`  → Invite URL (placeholder id): ${inviteUrl('YOUR_APP_ID')}`);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll checks passed. 🎧');
