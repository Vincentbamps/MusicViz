/**
 * Slash-command executors and button handlers.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { BRAND, COLORS, GENRES, brandEmbed, genreColor } from './theme.js';
import { CATEGORIES, ROLES, SELF_ASSIGNABLE_ROLES } from './blueprint.js';
import { getGuildSetup } from './state.js';
import { runSetup, SetupError } from './setup.js';
import { linkRow, selfRolesMenu } from './content.js';

const PROGRESS_BAR = '▶ ──────────────── ⏹';

/** Live-updating progress feed inside one (deferred) ephemeral reply. */
function makeProgress(interaction, dryRun) {
  const lines = [];
  return {
    step: async (line) => {
      lines.push(line);
      const embed = brandEmbed()
        .setTitle(dryRun ? '🧪 MusicViz setup — dry run' : '🚧 Setting up your MusicViz server…')
        .setDescription(lines.slice(-12).map((entry) => `> ${entry}`).join('\n'));
      try {
        await interaction.editReply({ embeds: [embed], components: [] });
      } catch {
        /* the interaction may be too old to edit; keep provisioning */
      }
    },
  };
}

function summaryEmbed(summary) {
  const { roles, categories, channels, seeds } = summary;
  const problems = [
    ...roles.failed,
    ...categories.failed,
    ...channels.failed,
    ...summary.seedFailures,
  ].slice(0, 10);
  const embed = brandEmbed(summary.dryRun ? COLORS.blue : COLORS.accent)
    .setTitle(problems.length ? '⚠️ MusicViz setup finished with warnings' : summary.dryRun ? '🧪 Dry run — nothing was changed' : `✅ ${BRAND.name} server ready!`)
    .setDescription(
      summary.reset && !summary.dryRun
        ? 'The old MusicViz structure was removed and rebuilt from scratch.'
        : 'Everything from the MusicViz blueprint is in place. Safe to re-run any time — it only fills gaps.',
    )
    .addFields(
      {
        name: '🎭 Roles',
        value: [
          `➕ ${roles.created.length} created • ♻️ ${roles.reused.length} reused`,
          roles.failed.length ? `❌ ${roles.failed.length} failed` : '',
        ].filter(Boolean).join('\n'),
        inline: true,
      },
      {
        name: '📁 Categories',
        value: [
          `➕ ${categories.created.length} created • ♻️ ${categories.reused.length} reused`,
          categories.failed.length ? `❌ ${categories.failed.length} failed` : '',
        ].filter(Boolean).join('\n'),
        inline: true,
      },
      {
        name: '#️⃣ Channels',
        value: [
          `➕ ${channels.created.length} created • ♻️ ${channels.reused.length} reused`,
          channels.failed.length ? `❌ ${channels.failed.length} failed` : '',
        ].filter(Boolean).join('\n'),
        inline: true,
      },
      {
        name: '🌱 Onboarding posts',
        value: [
          seeds.length ? `${seeds.length} posted` : '',
          summary.seedFailures.length ? `❌ ${summary.seedFailures.length} failed` : '',
          !seeds.length && !summary.seedFailures.length ? 'Already present — nothing re-posted' : '',
        ].filter(Boolean).join('\n'),
      },
    );
  if (problems.length) {
    embed.addFields({ name: '⚠️ Details', value: problems.map((line) => `• ${line}`).join('\n').slice(0, 1024) });
  }
  embed.addFields({
    name: '✅ Next steps',
    value: summary.notes.map((note) => `• ${note}`).join('\n') || '• You are all set!',
  });
  if (summary.afkSet) embed.addFields({ name: '😴 AFK', value: 'AFK Island set with a 5-minute timeout', inline: true });
  return embed;
}

async function runSetupAndReply(interaction, options) {
  await interaction.deferReply({ ephemeral: true });
  const progress = makeProgress(interaction, options.dryRun);
  const summary = await runSetup(interaction.guild, { ...options, onStep: progress.step });
  await interaction.editReply({ embeds: [summaryEmbed(summary)], components: [] });
}

/** /setup — admin provisioning command. */
export async function executeSetup(interaction) {
  const reset = interaction.options.getBoolean('reset') ?? false;
  const dryRun = interaction.options.getBoolean('dry_run') ?? false;

  if (!interaction.inGuild()) {
    return interaction.reply({ content: 'Run this command inside your server.', ephemeral: true });
  }

  if (reset && !dryRun) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('mv:setup-confirm').setLabel('🗑️ Confirm reset & rebuild').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('mv:setup-cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary),
    );
    const embed = brandEmbed(COLORS.red)
      .setTitle('⚠️ Confirm MusicViz reset')
      .setDescription(
        [
          'This will **delete every role, category and channel from the MusicViz blueprint** and then rebuild everything from scratch.',
          '',
          '• Messages inside those channels will be lost.',
          '• Roles, channels and categories **not** in the blueprint are left untouched.',
          '• Existing items with the same name are reused when deletion is not possible.',
        ].join('\n'),
      );
    return interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
  }

  await runSetupAndReply(interaction, { reset, dryRun });
}

/** Danger button: reset + rebuild. */
export async function executeSetupConfirm(interaction) {
  await interaction.message.edit({ components: [] }).catch(() => {});
  await runSetupAndReply(interaction, { reset: true, dryRun: false });
}

export async function executeSetupCancel(interaction) {
  await interaction.update({ content: 'Reset cancelled — nothing was changed.', embeds: [], components: [] });
}

/** /roles — (re)post the self-service role menu. */
export async function executeRolesMenu(interaction) {
  const menu = selfRolesMenu();
  await interaction.channel.send(menu.payload);
  return interaction.reply({ content: 'Role menu posted. 🎭', ephemeral: true });
}

/** Role toggle buttons. */
export async function executeRoleButton(interaction) {
  const key = interaction.customId.split(':')[2];
  const def = ROLES.find((role) => role.key === key);
  if (!def || !def.selfAssignable) {
    return interaction.reply({ content: 'That role is not self-assignable.', ephemeral: true });
  }
  const { guild, member } = interaction;
  const setup = await getGuildSetup(guild.id);
  const role =
    guild.roles.cache.get(setup?.roleIds?.[key]) ??
    guild.roles.cache.find((candidate) => candidate.name === def.name);
  if (!role) {
    return interaction.reply({ content: 'I could not find that role — ask an admin to run `/setup` first.', ephemeral: true });
  }
  if (!role.editable) {
    return interaction.reply({
      content: 'I cannot manage that role — an admin should move my role above it in **Server Settings → Roles**.',
      ephemeral: true,
    });
  }
  const has = member.roles.cache.has(role.id);
  await member.roles[has ? 'remove' : 'add'](role, 'MusicViz self-service roles');
  return interaction.reply({
    content: `${has ? ' ➖ Removed' : ' ➕ Added'} **${role.name}**`,
    ephemeral: true,
  });
}

/** /nowplaying — share the current track, styled like the dashboard card. */
export async function executeNowPlaying(interaction) {
  const title = interaction.options.getString('title', true);
  const artist = interaction.options.getString('artist', true);
  const genre = interaction.options.getString('genre', false);
  const link = interaction.options.getString('link', false);
  const { member, user, guild } = interaction;

  const searchUrl = link ?? `https://music.youtube.com/search?q=${encodeURIComponent(`${title} ${artist}`)}`;
  const embed = brandEmbed(genre ? genreColor(genre) : COLORS.accent)
    .setAuthor({ name: member?.displayName ?? user.username, iconURL: member?.displayAvatarURL() ?? user.displayAvatarURL() })
    .setTitle(`🎧 ${title}`)
    .setDescription(`by **${artist}**\n${PROGRESS_BAR}`)
    .addFields(
      { name: 'Genre', value: genre ?? 'Unknown', inline: true },
      { name: 'Shared by', value: `<@${user.id}>`, inline: true },
    );

  const target =
    guild.channels.cache.find((channel) => channel.name === 'now-playing' && channel.isTextBased()) ??
    interaction.channel;

  await target.send({ content: `<@${user.id}>`, embeds: [embed], components: [linkRow([{ label: '▶ Open in YouTube Music', url: searchUrl }])] });
  return interaction.reply({
    content: target.id === interaction.channelId ? 'Posted! 🎧' : `Posted in <#${target.id}> 🎧`,
    ephemeral: true,
  });
}

/** /stats — KPI legend + how to share your (local-only) dashboard. */
export async function executeStats(interaction) {
  const embed = brandEmbed(COLORS.electronic)
    .setTitle('📊 Reading your MusicViz dashboard')
    .setDescription(
      'MusicViz analytics live **entirely in your browser** (`chrome.storage.local`), so there is no account to link — this command explains the KPI cards.',
    )
    .addFields(
      { name: '⏱️ Minutes listened', value: 'Total listening time in the selected date range.' },
      { name: '▶️ Plays & completion', value: 'Completed plays and average completion across tracks.' },
      { name: '⏭️ Skips', value: 'Track changes inside the early-skip window, plus detected jump-backs.' },
      { name: '🌟 Top artists', value: 'Artists ranked by your plays and listening time.' },
      { name: '🎨 Genre mix', value: 'MusicBrainz genres (with Deezer fallback) shown as the colored donut.' },
      { name: '💿 Playlist insights', value: 'Familiarity, top artists, leading genre, plays, time and skips per playlist.' },
      { name: '📤 Sharing your stats', value: 'Screenshot the dashboard, or use **Settings → Export** for a JSON backup / CSV of the filtered history. Then post it in `#share-your-stats`!' },
    );
  return interaction.reply({ embeds: [embed], ephemeral: true });
}

/** /download — install steps + link. */
export async function executeDownload(interaction) {
  const embed = brandEmbed()
    .setTitle(`⬇️ Install ${BRAND.name} ${BRAND.version}`)
    .setDescription(
      [
        `1. Grab \`musicviz-extension.zip\` from [Releases](${BRAND.releases}).`,
        '2. Open `chrome://extensions` and enable **Developer mode**.',
        '3. **Load unpacked** → select the extracted `extension` folder.',
        '4. Play music on YouTube Music and open MusicViz from the toolbar.',
        '',
        `Full guide on the [install page](${BRAND.install}).`,
      ].join('\n'),
    );
  return interaction.reply({
    embeds: [embed],
    components: [linkRow([{ label: '⬇️ Latest release', url: BRAND.releases }])],
  });
}

/** /privacy — permission table straight from the README. */
export async function executePrivacy(interaction) {
  const embed = brandEmbed(COLORS.teal)
    .setTitle('🔒 Privacy & permissions')
    .setDescription(`${BRAND.name} is privacy-first: **no listening totals, playlists, skips or browser identifiers are ever sent to metadata providers.**`)
    .addFields(
      { name: '`storage`', value: 'Store analytics and settings locally.' },
      { name: '`tabs`', value: 'Find the YouTube Music tab and send playback controls.' },
      { name: '`alarms`', value: 'Keep background timing accurate.' },
      { name: '`music.youtube.com`', value: 'Observe playback and playlist pages.' },
      { name: '`musicbrainz.org`', value: 'Optional genre lookup.' },
      { name: '`api.deezer.com`', value: 'Optional fallback album genre.' },
      { name: 'Where does my data live?', value: 'In `chrome.storage.local` on your device. Export or reset it any time from Settings.' },
    );
  return interaction.reply({ embeds: [embed] });
}

/** /changelog — recent highlights. */
export async function executeChangelog(interaction) {
  const embed = brandEmbed(COLORS.orange)
    .setTitle('📜 Recent changes')
    .addFields(
      {
        name: `v${BRAND.version}`,
        value: 'Accessible custom dashboard menus, playlist-favorite track pages, popup scroll polish and clamped Playing-now progress labels.',
      },
      {
        name: 'v1.6.0',
        value: 'Newest-first listening history, previous/play/pause/next controls, live Playing-now panel, better MusicBrainz matching with Deezer fallback.',
      },
      {
        name: 'v1.4.0',
        value: 'Dedicated Settings tab with a data-reset danger zone.',
      },
    )
    .addFields({ name: 'Full history', value: `[CHANGELOG.md](${BRAND.changelog})` });
  return interaction.reply({ embeds: [embed] });
}

/** /links — quick links. */
export async function executeLinks(interaction) {
  const embed = brandEmbed()
    .setTitle('🔗 MusicViz links')
    .setDescription(
      [
        `• [Repository](${BRAND.repo}) — source, docs and issues`,
        `• [Releases](${BRAND.releases}) — download the latest build`,
        `• [Report a bug](${BRAND.issues}) — GitHub issues`,
        `• [Changelog](${BRAND.changelog}) — what changed recently`,
        `• [Privacy](${BRAND.privacy}) — what the extension can and cannot see`,
      ].join('\n'),
    );
  return interaction.reply({ embeds: [embed] });
}

/** /help — command overview. */
export async function executeHelp(interaction) {
  const embed = brandEmbed()
    .setTitle('🎧 MusicViz bot — commands')
    .addFields(
      {
        name: 'Community',
        value: ['`/nowplaying` — share the track you are on', '`/stats` — dashboard KPI legend', '`/roles` — post the role menu'].join('\n'),
      },
      {
        name: 'MusicViz info',
        value: ['`/download` — install the extension', '`/privacy` — permissions & privacy', '`/changelog` — recent changes', '`/links` — quick links'].join('\n'),
      },
      {
        name: 'Admin',
        value: [
          '`/setup` — provision the whole server',
          '`/setup dry_run: true` — preview only',
          '`/setup reset: true` — delete & rebuild the MusicViz structure',
          '`/ping` — bot health',
        ].join('\n'),
      },
      {
        name: 'Server map',
        value: CATEGORIES.map((category) => `**${category.name}** — ${category.channels.map((channel) => `\`#${channel.name}\``).join(' ')}`).join('\n'),
      },
    );
  return interaction.reply({ embeds: [embed] });
}

/** /ping */
export async function executePing(interaction) {
  const start = Date.now();
  await interaction.reply({ content: '🏓 Pinging…', ephemeral: true });
  const roundtrip = Date.now() - start;
  return interaction.editReply({
    content: `🏓 Pong! Roundtrip **${roundtrip}ms** • Gateway **${interaction.client.ws.ping}ms** • ${SELF_ASSIGNABLE_ROLES.length} self-service roles • ${ROLES.length} roles • ${CATEGORIES.reduce((total, category) => total + category.channels.length, 0)} channels in the blueprint`,
  });
}

/** Human-readable error detail for the user; full stack goes to the console. */
export function formatError(error) {
  if (error instanceof SetupError) return `⚠️ ${error.message}`;
  const bits = ['⚠️ Something went wrong:'];
  if (error?.code !== undefined) bits.push(`\`${error.code}\``);
  if (error?.message) bits.push(`\`${String(error.message).slice(0, 200)}\``);
  return bits.filter(Boolean).join(' ');
}

/** Central error wrapper used by the interaction router. */
export async function safeExecute(interaction, executor) {
  try {
    await (typeof executor === 'function' ? executor() : executor);
  } catch (error) {
    console.error(`[commands] ${interaction.commandName ?? interaction.customId} failed:`, error);
    const content = formatError(error);
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content, embeds: [], components: [] }).catch(() => {});
    } else {
      await interaction.reply({ content, ephemeral: true }).catch(() => {});
    }
  }
}
