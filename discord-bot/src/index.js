/**
 * MusicViz Discord bot entry point.
 *
 * Intents: Guilds only — no privileged intents required.
 */
import 'dotenv/config';
import { Client, Events, GatewayIntentBits, Partials } from 'discord.js';
import { commands, dispatch } from './commands.js';
import { executeRoleButton, executeSetupCancel, executeSetupConfirm, safeExecute } from './handlers.js';
import { inviteUrl } from './permissions.js';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;

if (!token || !clientId) {
  console.error(
    [
      'Missing configuration.',
      'Copy .env.example to .env and fill in DISCORD_TOKEN and CLIENT_ID',
      '(Developer Portal → your app → Bot for the token, General Information for the application id).',
    ].join('\n'),
  );
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  partials: [Partials.Channel],
});

client.once(Events.ClientReady, (ready) => {
  console.log(`🎵 MusicViz bot online as ${ready.user.tag} — ${commands.length} slash commands loaded.`);
  console.log(`Invite link: ${inviteUrl(clientId)}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      await safeExecute(interaction, () => dispatch(interaction));
      return;
    }
    if (interaction.isButton()) {
      const [namespace, action] = interaction.customId.split(':');
      if (namespace !== 'mv') return;
      if (action === 'role') {
        await safeExecute(interaction, () => executeRoleButton(interaction));
        return;
      }
      if (action === 'setup-confirm') {
        await safeExecute(interaction, () => executeSetupConfirm(interaction));
        return;
      }
      if (action === 'setup-cancel') {
        await safeExecute(interaction, () => executeSetupCancel(interaction));
      }
    }
  } catch (error) {
    console.error('[interaction] unhandled error:', error);
    if (interaction.isRepliable()) {
      const content = formatError(error);
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content, embeds: [], components: [] }).catch(() => {});
      } else {
        await interaction.reply({ content, ephemeral: true }).catch(() => {});
      }
    }
  }
});

client.login(token).catch((error) => {
  console.error('Failed to log in:', error?.message ?? error);
  console.error('Check DISCORD_TOKEN in your .env file.');
  process.exit(1);
});
