/**
 * MusicViz brand constants shared by every bot module.
 *
 * Colors are taken directly from the extension dashboard genre palette
 * (GENRE_COLORS in src/App.tsx of the MusicViz repository) so the Discord
 * server visually matches the product.
 */
import { EmbedBuilder } from 'discord.js';

export const BRAND = {
  name: 'MusicViz',
  version: '1.7.0',
  tagline: 'Privacy-first YouTube Music listening analytics',
  description:
    'A privacy-first Manifest V3 extension that tracks YouTube Music listening and turns it into a live React analytics dashboard.',
  author: 'Vincent Bamps',
  repo: 'https://github.com/Vincentbamps/MusicViz',
  releases: 'https://github.com/Vincentbamps/MusicViz/releases',
  issues: 'https://github.com/Vincentbamps/MusicViz/issues',
  changelog: 'https://github.com/Vincentbamps/MusicViz/blob/main/CHANGELOG.md',
  license: 'https://github.com/Vincentbamps/MusicViz/blob/main/LICENSE',
  privacy: 'https://github.com/Vincentbamps/MusicViz#privacy-and-permissions',
  install: 'https://github.com/Vincentbamps/MusicViz#install',
};

/** Dashboard accent colors (GENRE_COLORS in the extension source). */
export const COLORS = {
  accent: '#b9f24c', // Pop / lime — the main MusicViz accent
  electronic: '#6968ff',
  orange: '#ff8a5b', // Hip-Hop
  red: '#ff6b6b', // Rock
  violet: '#d877ff', // R&B
  blue: '#56a8ff', // Alternative
  teal: '#46c9b5', // Indie
  yellow: '#ffce56', // House
  soul: '#a5dc62',
  gray: '#5a5a5a', // "Unknown" genre gray
};

/** Genres the dashboard colorizes; reused as /nowplaying choices. */
export const GENRES = [
  { name: 'Pop', color: '#b9f24c' },
  { name: 'Electronic', color: '#6968ff' },
  { name: 'Hip-Hop', color: '#ff8a5b' },
  { name: 'Rock', color: '#ff6b6b' },
  { name: 'R&B', color: '#d877ff' },
  { name: 'Alternative', color: '#56a8ff' },
  { name: 'Indie', color: '#46c9b5' },
  { name: 'House', color: '#ffce56' },
  { name: 'Latin', color: '#ff6b82' },
  { name: 'Soul', color: '#a5dc62' },
  { name: 'Jazz', color: '#42d6c5' },
  { name: 'Classical', color: '#d8b4fe' },
  { name: 'Country', color: '#d6a85f' },
  { name: 'Reggae', color: '#68d391' },
  { name: 'Ambient', color: '#70c1e8' },
];

/**
 * Resolve a display color for any genre name, falling back to a
 * deterministic palette pick so unknown genres still look on-brand.
 */
export function genreColor(genre) {
  const wanted = String(genre || '').trim().toLowerCase();
  const match = GENRES.find((g) => g.name.toLowerCase() === wanted);
  if (match) return match.color;
  let hash = 0;
  for (const ch of wanted) hash = (hash * 31 + ch.codePointAt(0)) % 997;
  return GENRES[hash % GENRES.length].color;
}

/**
 * Embed factory pre-stamped with MusicViz branding so every message the bot
 * sends looks consistent.
 */
export function brandEmbed(color = COLORS.accent) {
  return new EmbedBuilder()
    .setColor(color)
    .setFooter({ text: `${BRAND.name} ${BRAND.version} • ${BRAND.tagline}` })
    .setTimestamp();
}
