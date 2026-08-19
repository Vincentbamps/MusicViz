/**
 * Permissions the bot needs when invited, plus an invite URL helper.
 * The bot only requires the GatewayIntentBits.Guilds intent — no privileged
 * intents — which is reflected in the invite link (no `permissions=` for
 * intents beyond the default).
 */
import { PermissionsBitField } from 'discord.js';

export const REQUIRED_BOT_PERMISSIONS = [
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.SendMessagesInThreads,
  PermissionsBitField.Flags.EmbedLinks,
  PermissionsBitField.Flags.AttachFiles,
  PermissionsBitField.Flags.AddReactions,
  PermissionsBitField.Flags.ReadMessageHistory,
  PermissionsBitField.Flags.UseExternalEmojis,
  PermissionsBitField.Flags.ManageMessages,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.ManageRoles,
  PermissionsBitField.Flags.ModerateMembers,
  PermissionsBitField.Flags.Connect,
  PermissionsBitField.Flags.Speak,
];

export const PERMISSIONS_INTEGER = new PermissionsBitField(REQUIRED_BOT_PERMISSIONS).bitfield.toString();

export function inviteUrl(clientId) {
  const scopes = encodeURIComponent('bot applications.commands');
  return `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=${scopes}&permissions=${PERMISSIONS_INTEGER}`;
}
