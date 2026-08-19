/**
 * Server blueprint: every role and channel /setup provisions.
 *
 * Order matters for ROLES: roles are created top-of-hierarchy first, so the
 * first entry ends up highest (Discord inserts new roles just above @everyone).
 * Channel groups keep their order inside each category.
 */
import { PermissionFlagsBits } from 'discord.js';
import { COLORS } from './theme.js';

export const ROLES = [
  {
    key: 'team',
    name: '👑 MusicViz Team',
    color: COLORS.yellow,
    hoist: true,
    mentionable: false,
    selfAssignable: false,
    description: 'Maintainers and staff of the MusicViz project',
    permissions: [
      PermissionFlagsBits.ManageGuild,
      PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.ManageRoles,
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ViewAuditLog,
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.BanMembers,
      PermissionFlagsBits.ModerateMembers,
      PermissionFlagsBits.MentionEveryone,
    ],
  },
  {
    key: 'moderator',
    name: '🛠️ Moderator',
    color: COLORS.blue,
    hoist: true,
    mentionable: false,
    selfAssignable: false,
    description: 'Keeps the community in tune',
    permissions: [
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ViewAuditLog,
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.ModerateMembers,
    ],
  },
  {
    key: 'muted',
    name: '🔇 Muted',
    color: COLORS.gray,
    hoist: false,
    mentionable: false,
    selfAssignable: false,
    description: 'Timeout helper role — denied in all MusicViz channels',
    permissions: [],
  },
  {
    key: 'contributor',
    name: '🎨 Contributor',
    color: COLORS.violet,
    hoist: false,
    mentionable: true,
    selfAssignable: false,
    description: 'Helped build MusicViz — code, design or docs',
    permissions: [],
  },
  {
    key: 'beta',
    name: '🧪 Beta Tester',
    color: COLORS.teal,
    hoist: false,
    mentionable: true,
    selfAssignable: true,
    description: 'Gets early access to new builds',
    permissions: [],
  },
  {
    key: 'now-playing',
    name: '🎧 Now Playing',
    color: COLORS.accent,
    hoist: true,
    mentionable: true,
    selfAssignable: true,
    description: 'Active listeners — shows as its own sidebar section',
    permissions: [],
  },
  {
    key: 'stats',
    name: '📊 Stats Master',
    color: COLORS.electronic,
    hoist: false,
    mentionable: true,
    selfAssignable: true,
    description: 'Dashboard nerds who live in the KPI cards',
    permissions: [],
  },
  {
    key: 'track-hunter',
    name: '🎵 Track Hunter',
    color: COLORS.orange,
    hoist: false,
    mentionable: true,
    selfAssignable: true,
    description: 'Deep-divers into track details and history',
    permissions: [],
  },
  {
    key: 'playlist-curator',
    name: '💿 Playlist Curator',
    color: COLORS.red,
    hoist: false,
    mentionable: true,
    selfAssignable: true,
    description: 'Playlist insights enthusiasts',
    permissions: [],
  },
];

/** Roles members can toggle themselves via the button menu. */
export const SELF_ASSIGNABLE_ROLES = ROLES.filter((role) => role.selfAssignable);

/** Channel types used in the blueprint. */
export const CHANNEL_TYPE = { TEXT: 'text', VOICE: 'voice' };

/**
 * Categories and channels. `locked` = only Team/Moderator/bot may send.
 * `seed` = onboarding message the bot posts once after creating the channel.
 */
export const CATEGORIES = [
  {
    key: 'hq',
    name: '📌 MUSICVIZ HQ',
    channels: [
      { key: 'welcome', name: 'welcome', type: CHANNEL_TYPE.TEXT, locked: true, seed: 'welcome', topic: 'Start here — what MusicViz is and how to get started.' },
      { key: 'announcements', name: 'announcements', type: CHANNEL_TYPE.TEXT, locked: true, seed: 'announcements', topic: 'Official announcements from the MusicViz team.' },
      { key: 'releases', name: 'releases', type: CHANNEL_TYPE.TEXT, locked: true, seed: 'releases', topic: 'Extension releases and install guides.' },
      { key: 'roadmap', name: 'roadmap', type: CHANNEL_TYPE.TEXT, locked: true, seed: 'roadmap', topic: 'What is coming next for MusicViz.' },
      { key: 'faq', name: 'faq', type: CHANNEL_TYPE.TEXT, locked: true, seed: 'faq', topic: 'Frequently asked questions — data, privacy and features.' },
      { key: 'roles', name: 'roles', type: CHANNEL_TYPE.TEXT, locked: true, seed: 'selfRoles', topic: 'Pick your roles below — click a button to add or remove one.' },
    ],
  },
  {
    key: 'listening',
    name: '📊 NOW PLAYING',
    channels: [
      { key: 'now-playing', name: 'now-playing', type: CHANNEL_TYPE.TEXT, seed: 'nowPlaying', topic: "Share what's playing right now with /nowplaying." },
      { key: 'share-your-stats', name: 'share-your-stats', type: CHANNEL_TYPE.TEXT, topic: 'Post screenshots or CSV exports of your MusicViz dashboard.' },
      { key: 'top-tracks', name: 'top-tracks', type: CHANNEL_TYPE.TEXT, topic: 'Your all-time favourites, top artists and genre mixes.' },
      { key: 'playlists', name: 'playlists', type: CHANNEL_TYPE.TEXT, topic: 'Share playlists and their MusicViz insights.' },
    ],
  },
  {
    key: 'community',
    name: '💬 COMMUNITY',
    channels: [
      { key: 'general', name: 'general', type: CHANNEL_TYPE.TEXT, topic: 'General chat about music, MusicViz and everything in between.' },
      { key: 'off-topic', name: 'off-topic', type: CHANNEL_TYPE.TEXT, topic: 'Anything that is not music analytics.' },
    ],
  },
  {
    key: 'support',
    name: '🆘 SUPPORT',
    channels: [
      { key: 'help', name: 'help', type: CHANNEL_TYPE.TEXT, topic: 'Installing or using MusicViz? Ask here.' },
      { key: 'bug-reports', name: 'bug-reports', type: CHANNEL_TYPE.TEXT, slowmode: 10, seed: 'bugs', topic: 'Found a bug? Report it here or on GitHub Issues.' },
      { key: 'feature-requests', name: 'feature-requests', type: CHANNEL_TYPE.TEXT, slowmode: 15, seed: 'features', topic: 'Ideas and feature requests that shape the roadmap.' },
    ],
  },
  {
    key: 'development',
    name: '🛠️ DEVELOPMENT',
    channels: [
      { key: 'dev-log', name: 'dev-log', type: CHANNEL_TYPE.TEXT, locked: true, topic: 'Notes from the maintainer about extension development.' },
      { key: 'github-activity', name: 'github-activity', type: CHANNEL_TYPE.TEXT, locked: true, seed: 'github', topic: 'GitHub commits, issues and releases. Point the repo webhook here.' },
    ],
  },
  {
    key: 'voice',
    name: '🔊 LISTENING ROOMS',
    channels: [
      { key: 'listening-room', name: '🎧 Listening Room', type: CHANNEL_TYPE.VOICE, topic: 'Hang out and listen together.' },
      { key: 'focus-lounge', name: '🌙 Focus Lounge', type: CHANNEL_TYPE.VOICE, topic: 'Low-key ambient listening.' },
      { key: 'afk', name: '😴 AFK Island', type: CHANNEL_TYPE.VOICE, afk: true, topic: 'Idle listeners drift here automatically.' },
    ],
  },
];

/** Flat list of every text/voice channel in the blueprint. */
export const ALL_CHANNELS = CATEGORIES.flatMap((category) => category.channels);
