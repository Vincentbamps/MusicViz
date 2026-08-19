/**
 * Register the slash commands with Discord.
 *
 * - With GUILD_ID set in .env: instant availability on that one server.
 * - Without GUILD_ID: global registration (may take up to an hour to appear).
 */
import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { commandData } from './commands.js';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;

if (!token || !clientId) {
  console.error('Missing DISCORD_TOKEN or CLIENT_ID in the environment. Copy .env.example to .env first.');
  process.exit(1);
}

const rest = new REST().setToken(token);

try {
  console.log(`⏳ Registering ${commandData.length} slash commands (${guildId ? `guild ${guildId}` : 'global'})…`);
  const route = guildId
    ? Routes.applicationGuildCommands(clientId, guildId)
    : Routes.applicationCommands(clientId);
  const registered = await rest.put({ url: route }, { body: commandData });
  console.log(`✅ Registered: ${registered.map((command) => `/${command.name}`).join(' ')}`);
} catch (error) {
  console.error('Registration failed:', error);
  process.exit(1);
}
