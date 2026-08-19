/**
 * Onboarding content the bot posts once into the channels it provisions.
 * Post functions return { title, payload } so setup.js can detect duplicates.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { BRAND, COLORS, brandEmbed } from './theme.js';
import { SELF_ASSIGNABLE_ROLES } from './blueprint.js';

export function linkRow(links) {
  return new ActionRowBuilder().addComponents(
    ...links.map(({ label, url }) => new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url)),
  );
}

function selfRolesRow() {
  return new ActionRowBuilder().addComponents(
    ...SELF_ASSIGNABLE_ROLES.map((role) =>
      new ButtonBuilder()
        .setCustomId(`mv:role:${role.key}`)
        .setLabel(role.name)
        .setStyle(ButtonStyle.Primary),
    ),
  );
}

export function welcomeMessage(guild) {
  const embed = brandEmbed()
    .setTitle(`🎧 Welcome to ${guild.name} — the home of ${BRAND.name}`)
    .setDescription(
      [
        `**${BRAND.name}** is a privacy-first browser extension that tracks your YouTube Music listening habits locally and turns them into a live analytics dashboard.`,
        '',
        '**What you will find here**',
        '• `#now-playing` — share the track you are on right now',
        '• `#share-your-stats` — post dashboard screenshots and CSV exports',
        '• `#help` — installation and usage support',
        '• `#roles` — pick self-service roles like Beta Tester',
        '',
        '**Getting started (5 minutes)**',
        `1. Download the extension from [Releases](${BRAND.releases})`,
        '2. Open `chrome://extensions` → enable **Developer mode** → **Load unpacked**',
        '3. Play music on [YouTube Music](https://music.youtube.com)',
        '4. Click the MusicViz toolbar icon to open your dashboard',
      ].join('\n'),
    )
    .addFields({
      name: '🔒 Your data stays yours',
      value:
        'All analytics stay in `chrome.storage.local`. Optional genre enrichment sends only a normalized song title and artist to MusicBrainz or Deezer — nothing else ever leaves your browser.',
    });
  return {
    title: embed.data.title,
    payload: {
      embeds: [embed],
      components: [linkRow([
        { label: '⬇️ Download', url: BRAND.releases },
        { label: 'GitHub', url: BRAND.repo },
        { label: 'Privacy', url: BRAND.privacy },
      ])],
    },
  };
}

export function selfRolesMenu() {
  const embed = brandEmbed(COLORS.electronic)
    .setTitle('🎭 Pick your roles')
    .setDescription(
      [
        'Click a button to add or remove that role.',
        '',
        ...SELF_ASSIGNABLE_ROLES.map((role) => `**${role.name}** — ${role.description}`),
      ].join('\n'),
    );
  return {
    title: embed.data.title,
    payload: { embeds: [embed], components: [selfRolesRow()] },
  };
}

export function installGuide() {
  const embed = brandEmbed()
    .setTitle(`⬇️ Install ${BRAND.name} ${BRAND.version}`)
    .setDescription(
      [
        '**Use the packaged extension**',
        `1. Download and unzip \`musicviz-extension.zip\` from the latest [release](${BRAND.releases}).`,
        '2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, `opera://extensions`).',
        '3. Enable **Developer mode** (top-right toggle).',
        '4. Select **Load unpacked** and choose the extracted `extension` folder.',
        '5. Reload any open YouTube Music tab, play something, and open MusicViz from the toolbar.',
        '',
        'Works in every Chromium browser with Manifest V3 support.',
      ].join('\n'),
    );
  return {
    title: embed.data.title,
    payload: { embeds: [embed], components: [linkRow([{ label: '⬇️ Latest release', url: BRAND.releases }])] },
  };
}

export function faqMessage() {
  const embed = brandEmbed(COLORS.teal)
    .setTitle('❓ Frequently asked questions')
    .addFields(
      {
        name: 'Where is my listening data stored?',
        value: 'Everything stays in `chrome.storage.local` on your machine — plays, listening time, skips, playlists and daily history. Nothing is uploaded.',
      },
      {
        name: 'Which browsers are supported?',
        value: 'Chrome, Edge, Brave and Opera — anything Chromium with Manifest V3.',
      },
      {
        name: 'How does genre detection work?',
        value: 'MusicBrainz metadata with normalized credits, retries and a Deezer album-genre fallback. Only a normalized title and artist are ever sent.',
      },
      {
        name: 'Does tracking keep running in the background?',
        value: 'Yes — sessions keep timing while the YouTube Music tab is hidden or the browser is minimized, thanks to the alarms API.',
      },
      {
        name: 'Can I export my data?',
        value: 'Settings → **Export complete backup** (JSON), or **Export filtered tracks as CSV** from the listening history.',
      },
      {
        name: 'Is it free?',
        value: `Yes — open source under the MIT licence. See the [repository](${BRAND.repo}).`,
      },
    );
  return { title: embed.data.title, payload: { embeds: [embed] } };
}

/** Seed content per blueprint channel `seed` key. */
export function seedFor(key, guild) {
  const seeds = {
    welcome: () => welcomeMessage(guild),
    selfRoles: () => selfRolesMenu(),
    releases: () => installGuide(),
    faq: () => faqMessage(),
    announcements: () => ({
      title: '📣 Announcements',
      payload: {
        embeds: [brandEmbed(COLORS.orange)
          .setTitle('📣 Announcements')
          .setDescription(`Official ${BRAND.name} news: releases, features and community events. Follow this channel!`)],
      },
    }),
    roadmap: () => ({
      title: '🗺️ Roadmap',
      payload: {
        embeds: [brandEmbed(COLORS.blue)
          .setTitle('🗺️ Roadmap')
          .setDescription(`The roadmap lives with the code — watch the [repository](${BRAND.repo}) and the [releases page](${BRAND.releases}) to see what is coming next.`)],
      },
    }),
    nowPlaying: () => ({
      title: '🎧 Now Playing',
      payload: {
        embeds: [brandEmbed()
          .setTitle('🎧 Now Playing')
          .setDescription(
            [
              'Use `/nowplaying` to share the track you are listening to right now.',
              '',
              'Example: `/nowplaying title: Nightcall artist: Kavinsky genre: Electronic`',
              'You can also attach a YouTube Music link.',
            ].join('\n'),
          )],
      },
    }),
    bugs: () => ({
      title: '🐞 Bug reports',
      payload: {
        embeds: [brandEmbed(COLORS.red)
          .setTitle('🐞 Bug reports')
          .setDescription(
            [
              'Found something broken? Include:',
              '• Extension version (see Settings)',
              '• Browser and OS',
              '• What you expected vs. what happened',
              '',
              `You can also open an issue on [GitHub](${BRAND.issues}).`,
            ].join('\n'),
          )],
      },
    }),
    features: () => ({
      title: '💡 Feature requests',
      payload: {
        embeds: [brandEmbed(COLORS.violet)
          .setTitle('💡 Feature requests')
          .setDescription(`One idea per post, with the problem you are trying to solve. The best requests make it onto the [roadmap](${BRAND.repo}).`)],
      },
    }),
    github: () => ({
      title: '🐙 GitHub activity',
      payload: {
        embeds: [brandEmbed(COLORS.gray)
          .setTitle('🐙 GitHub activity')
          .setDescription(`Point the [repository webhook](${BRAND.repo}/settings/hooks) for **Vincentbamps/MusicViz** at this channel to mirror commits, issues and releases here.`)],
      },
    }),
  };
  return seeds[key]?.() ?? null;
}

/**
 * Send seed content to a channel unless the bot already posted the same
 * embed title there (keeps /setup idempotent and re-runs spam-free).
 */
export async function postOnce(channel, seed, guild) {
  const seedContent = seedFor(seed, guild);
  if (!seedContent) return false;
  let recent;
  try {
    recent = await channel.messages.fetch({ limit: 20 });
  } catch {
    recent = null;
  }
  const alreadyPosted = recent?.some(
    (message) =>
      message.author.id === channel.client.user.id &&
      message.embeds.some((embed) => embed.title === seedContent.title),
  );
  if (alreadyPosted) return false;
  await channel.send(seedContent.payload);
  return true;
}
