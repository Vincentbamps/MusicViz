/**
 * Slash-command definitions and the dispatch table.
 */
import { PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { GENRES } from './theme.js';
import {
  executeChangelog,
  executeDownload,
  executeHelp,
  executeLinks,
  executeNowPlaying,
  executePing,
  executePrivacy,
  executeRolesMenu,
  executeSetup,
  executeStats,
} from './handlers.js';

const guildOnly = (builder) => builder.setDMPermission(false);

export const commands = [
  {
    data: guildOnly(
      new SlashCommandBuilder()
        .setName('setup')
        .setDescription('Provision this server with the full MusicViz theme: roles, channels and onboarding posts.')
        .addBooleanOption((option) =>
          option
            .setName('reset')
            .setDescription('Delete the existing MusicViz roles/channels first (asks for confirmation)')
            .setRequired(false),
        )
        .addBooleanOption((option) =>
          option
            .setName('dry_run')
            .setDescription('Preview what would be created without changing anything')
            .setRequired(false),
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
    ),
    execute: executeSetup,
  },
  {
    data: guildOnly(
      new SlashCommandBuilder()
        .setName('nowplaying')
        .setDescription('Share the track you are listening to right now.')
        .addStringOption((option) =>
          option.setName('title').setDescription('Track title').setRequired(true).setMaxLength(120),
        )
        .addStringOption((option) =>
          option.setName('artist').setDescription('Artist name').setRequired(true).setMaxLength(120),
        )
        .addStringOption((option) =>
          option
            .setName('genre')
            .setDescription('Genre — picks the matching dashboard color')
            .setRequired(false)
            .addChoices(...GENRES.map((genre) => ({ name: genre.name, value: genre.name }))),
        )
        .addStringOption((option) =>
          option.setName('link').setDescription('Direct link (YouTube Music, video, …)').setRequired(false),
        ),
    ),
    execute: executeNowPlaying,
  },
  {
    data: guildOnly(new SlashCommandBuilder().setName('stats').setDescription('What every KPI card on the MusicViz dashboard means.')),
    execute: executeStats,
  },
  {
    data: guildOnly(new SlashCommandBuilder().setName('download').setDescription('How to install the MusicViz extension.')),
    execute: executeDownload,
  },
  {
    data: guildOnly(new SlashCommandBuilder().setName('privacy').setDescription('MusicViz privacy model and permissions.')),
    execute: executePrivacy,
  },
  {
    data: guildOnly(new SlashCommandBuilder().setName('changelog').setDescription('Recent MusicViz releases.')),
    execute: executeChangelog,
  },
  {
    data: guildOnly(new SlashCommandBuilder().setName('links').setDescription('Quick links: repo, releases, issues, docs.')),
    execute: executeLinks,
  },
  {
    data: guildOnly(new SlashCommandBuilder().setName('roles').setDescription('Post the self-service role menu in this channel.')),
    execute: executeRolesMenu,
  },
  {
    data: guildOnly(new SlashCommandBuilder().setName('help').setDescription('Everything this bot can do.')),
    execute: executeHelp,
  },
  {
    data: new SlashCommandBuilder().setName('ping').setDescription('Bot health check.'),
    execute: executePing,
  },
];

/** Serialised definitions for the deploy script. */
export const commandData = commands.map((command) => command.data.toJSON());

/** Route a chat-input command interaction to its executor. */
export function dispatch(interaction) {
  const command = commands.find((entry) => entry.data.name === interaction.commandName);
  if (!command) {
    return interaction.reply({ content: 'Unknown command — try re-deploying with `npm run deploy`.', ephemeral: true });
  }
  return command.execute(interaction);
}
