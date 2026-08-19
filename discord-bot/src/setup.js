/**
 * Provisioning engine: creates the MusicViz roles, categories, channels,
 * permission overwrites and onboarding posts for a guild.
 *
 * The run is idempotent — existing blueprint items are reused, only gaps are
 * filled — unless `reset` is used, which first removes everything the
 * blueprint defines (never anything else).
 */
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { CATEGORIES, ROLES, ALL_CHANNELS, CHANNEL_TYPE } from './blueprint.js';
import { clearGuildSetup, saveGuildSetup } from './state.js';
import { postOnce } from './content.js';

/** User-facing setup failure with a friendly message. */
export class SetupError extends Error {}

const DISCORD_TYPE = {
  [CHANNEL_TYPE.TEXT]: ChannelType.GuildText,
  [CHANNEL_TYPE.VOICE]: ChannelType.GuildVoice,
};

function findChannel(guild, name, type) {
  return guild.channels.cache.find(
    (channel) => channel.name === name && channel.type === DISCORD_TYPE[type],
  );
}

function findCategory(guild, name) {
  return guild.channels.cache.find(
    (channel) => channel.type === ChannelType.GuildCategory && channel.name === name,
  );
}

/** Permission overwrites for a channel we are about to create. */
function channelOverwrites(channelDef, guild, roleMap, me) {
  const overwrites = [];
  const muted = roleMap.get('muted');
  const staff = [roleMap.get('team'), roleMap.get('moderator')].filter(Boolean);

  if (channelDef.locked) {
    overwrites.push({
      id: guild.roles.everyone.id,
      deny: [
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.CreatePublicThreads,
        PermissionFlagsBits.CreatePrivateThreads,
      ],
    });
  }

  if (muted && channelDef.type === CHANNEL_TYPE.TEXT) {
    overwrites.push({
      id: muted.id,
      deny: [
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.AddReactions,
      ],
    });
  }
  if (muted && channelDef.type === CHANNEL_TYPE.VOICE) {
    overwrites.push({ id: muted.id, deny: [PermissionFlagsBits.Speak] });
  }

  for (const role of staff) {
    const allow = [PermissionFlagsBits.ManageMessages];
    if (channelDef.locked || channelDef.type === CHANNEL_TYPE.VOICE) {
      allow.push(PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads);
    }
    overwrites.push({ id: role.id, allow });
  }

  if (channelDef.locked && me) {
    overwrites.push({
      id: me.id,
      allow: [
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
      ],
    });
  }

  return overwrites;
}

/**
 * Run the full provisioning flow for a guild.
 *
 * @param {import('discord.js').Guild} guild
 * @param {{ reset?: boolean, dryRun?: boolean, onStep?: (line: string) => Promise<void> }} options
 * @returns {Promise<object>} summary used to build the final embed
 */
export async function runSetup(guild, { reset = false, dryRun = false, onStep = async () => {} } = {}) {
  const me = guild.members.me;
  const missing = [PermissionFlagsBits.ManageRoles, PermissionFlagsBits.ManageChannels].filter(
    (bit) => !me.permissions.has(bit),
  );
  if (missing.length > 0) {
    throw new SetupError(
      `I need the **Manage Roles** and **Manage Channels** permissions to set this server up. Re-invite me with the permission link from my README, or grant them in Server Settings.`,
    );
  }

  const summary = {
    reset,
    dryRun,
    roles: { created: [], reused: [], skipped: [] },
    categories: { created: [], reused: [] },
    channels: { created: [], reused: [] },
    seeds: [],
    afkSet: false,
    notes: [],
  };

  await onStep('🔎 Scanning existing server structure…');
  await guild.roles.fetch();
  await guild.channels.fetch();

  if (reset && !dryRun) {
    await onStep('🗑️ Reset — removing MusicViz channels…');
    for (const def of ALL_CHANNELS) {
      const existing = findChannel(guild, def.name, def.type);
      if (existing) await existing.delete(`MusicViz reset (${def.name})`);
    }
    await onStep('🗑️ Reset — removing MusicViz categories…');
    for (const def of CATEGORIES) {
      const existing = findCategory(guild, def.name);
      if (existing) await existing.delete(`MusicViz reset (${def.name})`);
    }
    await onStep('🗑️ Reset — removing MusicViz roles…');
    for (const def of ROLES) {
      const existing = guild.roles.cache.find((role) => role.name === def.name);
      if (existing && !existing.managed) {
        await existing.delete(`MusicViz reset (${def.name})`).catch(() => {
          summary.notes.push(`Could not delete **${def.name}** — it sits above my role. I reused it instead.`);
        });
      }
    }
    await clearGuildSetup(guild.id);
  }

  // --- Roles (created in blueprint order = hierarchy order, first = highest)
  const roleMap = new Map();
  for (const def of ROLES) {
    const existing = guild.roles.cache.find((role) => role.name === def.name);
    if (existing) {
      if (existing.managed) {
        summary.roles.skipped.push(def.name);
        summary.notes.push(`**${def.name}** is a managed role (another bot/integration) — skipped it.`);
        roleMap.set(def.key, existing);
      } else {
        roleMap.set(def.key, existing);
        summary.roles.reused.push(def.name);
        await onStep(`♻️ Role ${def.name} already exists — reused`);
      }
      continue;
    }
    if (dryRun) {
      roleMap.set(def.key, null);
      summary.roles.created.push(def.name);
      await onStep(`➕ Would create role ${def.name}`);
      continue;
    }
    const created = await guild.roles.create({
      name: def.name,
      color: def.color,
      hoist: def.hoist ?? false,
      mentionable: def.mentionable ?? false,
      permissions: def.permissions ?? [],
      reason: 'MusicViz server setup',
    });
    roleMap.set(def.key, created);
    summary.roles.created.push(def.name);
    await onStep(`➕ Role ${def.name} created`);
  }

  // --- Categories + channels
  const channelMap = new Map();
  for (const categoryDef of CATEGORIES) {
    let category = findCategory(guild, categoryDef.name);
    if (category) {
      summary.categories.reused.push(categoryDef.name);
      await onStep(`♻️ Category ${categoryDef.name} — reusing`);
    } else if (!dryRun) {
      category = await guild.channels.create({
        name: categoryDef.name,
        type: ChannelType.GuildCategory,
        reason: 'MusicViz server setup',
      });
      summary.categories.created.push(categoryDef.name);
      await onStep(`➕ Category ${categoryDef.name} created`);
    } else {
      summary.categories.created.push(categoryDef.name);
      await onStep(`➕ Would create category ${categoryDef.name}`);
    }

    for (const def of categoryDef.channels) {
      const existing = findChannel(guild, def.name, def.type);
      if (existing) {
        if (category && existing.parentId !== category.id) {
          if (!dryRun) {
            await existing.setParent(category.id, { lockPermissions: false });
          }
        }
        channelMap.set(def.key, existing);
        summary.channels.reused.push(def.name);
        continue;
      }
      if (dryRun) {
        channelMap.set(def.key, null);
        summary.channels.created.push(def.name);
        continue;
      }
      const created = await guild.channels.create({
        name: def.name,
        type: DISCORD_TYPE[def.type],
        parent: category?.id,
        permissionOverwrites: channelOverwrites(def, guild, roleMap, me),
        reason: 'MusicViz server setup',
        // text-only fields must not be sent for voice channels (50035 otherwise)
        ...(def.type === CHANNEL_TYPE.TEXT
          ? { topic: def.topic, rateLimitPerUser: def.slowmode ?? 0 }
          : {}),
      });
      channelMap.set(def.key, created);
      summary.channels.created.push(def.name);
    }
    await onStep(`📁 ${categoryDef.name} — ${categoryDef.channels.length} channels ready`);
  }

  // --- AFK channel
  const afkChannel = channelMap.get('afk');
  if (afkChannel && !dryRun) {
    await guild.setAFKChannel(afkChannel, 'MusicViz server setup');
    await guild.setAFKTimeout(300, 'MusicViz server setup');
    summary.afkSet = true;
    await onStep(`😴 AFK channel set to ${afkChannel.name} (5 min timeout)`);
  }

  // --- Onboarding content (only once per channel)
  if (!dryRun) {
    await onStep('🌱 Posting onboarding content…');
    for (const def of ALL_CHANNELS) {
      const channel = channelMap.get(def.key);
      if (def.seed && channel?.isTextBased()) {
        // eslint-disable-next-line no-await-in-loop -- sequential on purpose
        const posted = await postOnce(channel, def.seed, guild);
        if (posted) summary.seeds.push(def.name);
      }
    }
  }

  summary.notes.push('Point the GitHub webhook for Vincentbamps/MusicViz at **#github-activity** to mirror repo events.');

  if (!dryRun) {
    await saveGuildSetup(guild.id, {
      roleIds: Object.fromEntries([...roleMap.entries()].filter(([, role]) => role).map(([key, role]) => [key, role.id])),
      channelIds: Object.fromEntries([...channelMap.entries()].filter(([, channel]) => channel).map(([key, channel]) => [key, channel.id])),
    });
    await onStep('💾 Setup state saved');
  }

  return summary;
}
