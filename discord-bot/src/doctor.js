/**
 * Live diagnostics for "the slash commands do nothing":
 *   npm run doctor
 *
 * Checks (read-only, via the REST API):
 *   1. token valid          2. bot identity
 *   3. command registration 4. guild membership
 *   5. bot permissions in GUILD_ID
 * and prints a verdict with concrete fixes.
 */
import 'dotenv/config';
import { PermissionsBitField, REST } from 'discord.js';
import { inviteUrl } from './permissions.js';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;

const results = [];
const ok = (msg) => results.push(['✅', msg]);
const warn = (msg) => results.push(['⚠️', msg]);
const fail = (msg) => results.push(['❌', msg]);

if (!token || !clientId) {
  console.error('Missing DISCORD_TOKEN or CLIENT_ID — check your .env file.');
  process.exit(1);
}
if (!guildId) {
  warn('GUILD_ID is not set in .env — guild-level checks skipped and command registration may take up to an hour to appear.');
}

const rest = new REST().setToken(token);

try {
  console.log('🔍 MusicViz bot doctor\n');

  // 1+2 — token & identity
  let me;
  try {
    me = await rest.get('/users/@me');
    ok(`Token valid — bot user: ${me.username} (id ${me.id})`);
  } catch (error) {
    fail(`Token rejected (${error?.status ?? error?.message}). Reset it in the Developer Portal → Bot and update .env.`);
    throw new Error('stop');
  }
  if (me.id !== clientId) {
    fail(`CLIENT_ID (${clientId}) does not match the bot's id (${me.id}). Copy the Application ID from Developer Portal → General Information.`);
  } else {
    ok('CLIENT_ID matches the bot user.');
  }

  // 3 — command registration
  const globalCommands = await rest.get(`/applications/${clientId}/commands`);
  if (globalCommands.length > 0) ok(`Global commands registered: ${globalCommands.map((c) => `/${c.name}`).join(' ')}`);
  else warn('No global commands registered.');

  let guildCommands = [];
  if (guildId) {
    guildCommands = await rest.get(`/applications/${clientId}/guilds/${guildId}/commands`);
    if (guildCommands.length > 0) ok(`Guild commands registered in ${guildId}: ${guildCommands.map((c) => `/${c.name}`).join(' ')}`);
    else warn(`No commands registered in guild ${guildId} yet.`);
  }
  if (globalCommands.length === 0 && guildCommands.length === 0) {
    fail('No slash commands registered anywhere → run `npm run deploy` (with GUILD_ID in .env for instant availability).');
  }

  // 4 — guild membership
  if (guildId) {
    const guilds = await rest.get('/users/@me/guilds');
    const guild = guilds.find((g) => g.id === guildId);
    if (!guild) {
      fail(`The bot is not in guild ${guildId} → invite it: ${inviteUrl(clientId)}`);
    } else {
      ok(`Bot is a member of "${guild.name}" (${guild.id}).`);

      // 5 — effective permissions
      const guildData = await rest.get(`/guilds/${guildId}`);
      const member = await rest.get(`/guilds/${guildId}/members/${me.id}`);
      let total = 0n;
      for (const roleId of [guildId, ...member.roles]) {
        const role = guildData.roles.find((r) => r.id === roleId);
        if (role) total |= BigInt(role.permissions);
      }
      const perms = new PermissionsBitField(total);
      const manageRoles = perms.has(PermissionsBitField.Flags.ManageRoles);
      const manageChannels = perms.has(PermissionsBitField.Flags.ManageChannels);
      const viewChannel = perms.has(PermissionsBitField.Flags.ViewChannel);
      const sendMessages = perms.has(PermissionsBitField.Flags.SendMessages);
      if (member.user.id === guildData.owner_id) ok('You own this server with the bot — full permissions.');
      else if (manageRoles && manageChannels && viewChannel && sendMessages) {
        ok('Bot has Manage Roles/Channels + View/Send — ready for /setup.');
      } else {
        const missingBits = [
          !manageRoles && 'Manage Roles',
          !manageChannels && 'Manage Channels',
          !viewChannel && 'View Channels',
          !sendMessages && 'Send Messages',
        ].filter(Boolean);
        fail(`Bot is missing permissions: ${missingBits.join(', ')} → re-invite with the link below or grant them in Server Settings → ${guild.name} → MusicViz roles.`);
        console.log(`\n   Invite: ${inviteUrl(clientId)}`);
      }
    }
  }

  // Verdict
  const hardFail = results.some(([icon]) => icon === '❌');
  console.log(results.map(([icon, msg]) => `  ${icon} ${msg}`).join('\n'));
  console.log(
    hardFail
      ? '\n🩺 Verdict: fix the ❌ items above (most common: run `npm run deploy`, or re-invite the bot with both `bot` + `applications.commands` scopes).'
      : guildCommands.length > 0
        ? "\n🩺 Verdict: registration looks good. If commands still don't respond: make sure `npm start` is running and shows '🎵 MusicViz bot online', then reload Discord (Ctrl+R). If you see 'The application did not respond', send me the console output."
        : '\n🩺 Verdict: looks okay — global commands can take up to an hour to appear. Add GUILD_ID to .env and re-run `npm run deploy` for instant guild commands.',
  );
} catch (error) {
  if (error?.message !== 'stop') console.error('Doctor failed unexpectedly:', error?.message ?? error);
  if (results.length) console.log(results.map(([icon, msg]) => `  ${icon} ${msg}`).join('\n'));
  process.exit(1);
}
