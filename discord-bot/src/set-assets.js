/**
 * Apply the branded assets to the bot user:
 *   npm run set-assets                       → icon + banner from assets/
 *   node src/set-assets.js --no-banner       → icon only
 *   node src/set-assets.js --icon path.png   → custom paths
 *
 * Uses PATCH /users/@me with base64 data URIs (works for bot users).
 * Changes can take a minute or two to propagate in the Discord client.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REST, Routes } from 'discord.js';

const assetDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const args = process.argv.slice(2);
const option = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);

const iconPath = option('--icon', join(assetDir, 'icon.png'));
const bannerPath = option('--banner', join(assetDir, 'banner.png'));

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('Missing DISCORD_TOKEN in the environment. Copy .env.example to .env first.');
  process.exit(1);
}

const dataUri = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

const body = {};
if (!args.includes('--no-icon')) body.avatar = dataUri(iconPath);
if (!args.includes('--no-banner')) body.banner = dataUri(bannerPath);

try {
  const rest = new REST().setToken(token);
  const me = await rest.patch({ url: Routes.user(), body });
  console.log(`✅ Branding applied to ${me.username} — avatar: ${body.avatar ? 'yes' : 'skipped'}, banner: ${body.banner ? 'yes' : 'skipped'}.`);
  console.log('   It can take a minute or two to show up in the Discord client.');
} catch (error) {
  console.error('Failed to apply assets:', error?.message ?? error);
  process.exit(1);
}
