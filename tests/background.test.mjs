import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackgroundHarness } from './helpers/background-harness.mjs';

function addTrack(hooks, state, now, overrides = {}) {
  const payload = {
    title: 'Contract Song',
    artist: 'Test Artist',
    album: 'Test Album',
    duration: 200,
    ...overrides,
  };
  const id = hooks.trackIdFor(payload.title, payload.artist);
  state.tracks[id] = hooks.createTrack(payload, id, now);
  return state.tracks[id];
}

function createSession(hooks, state, track, now, overrides = {}) {
  const session = {
    trackId: track.id,
    startedAt: now,
    listenTime: 0,
    maxPosition: 0,
    skipped: false,
    skipCounted: false,
    playCounted: false,
    active: false,
    lastTickAt: now,
    dailyDate: hooks.dayKey(now),
    playlistId: '',
    playlistTitle: '',
    endedNaturally: false,
    completionFinalized: false,
    ...overrides,
  };
  state.currentSession = session;
  hooks.registerSession(state, session, now);
  return session;
}

test('commitSession records one play and finalizes completion exactly once', async () => {
  const { hooks } = await createBackgroundHarness();
  const startedAt = Date.UTC(2026, 7, 21, 10, 0, 0);
  const state = hooks.createEmptyState();
  state.settings.genreEnrichment = false;
  const track = addTrack(hooks, state, startedAt);
  const session = createSession(hooks, state, track, startedAt, { maxPosition: 184 });

  hooks.commitSession(state, session, startedAt + 190_000);
  hooks.commitSession(state, session, startedAt + 191_000);

  const daily = state.daily[hooks.dayKey(startedAt)];
  assert.equal(track.plays, 1);
  assert.equal(state.totalPlays, 1);
  assert.equal(daily.plays, 1);
  assert.equal(daily.byTrack[track.id].plays, 1);
  assert.equal(track.sessionCount, 1);
  assert.equal(track.completedSessions, 1);
  assert.equal(track.lastCompletion, 0.92);
  assert.equal(track.totalCompletion, 0.92);
  assert.equal(session.completionFinalized, true);
});

test('a skipped session is counted once and never becomes a completed play', async () => {
  const { clock, hooks, storage } = await createBackgroundHarness();
  const state = hooks.createEmptyState();
  state.settings.genreEnrichment = false;
  const track = addTrack(hooks, state, clock.now);
  createSession(hooks, state, track, clock.now, { maxPosition: 18 });
  storage[hooks.STORAGE_KEY] = structuredClone(state);

  const first = await hooks.handleSkip({ payload: { reason: 'next-button', position: 18 } });
  const second = await hooks.handleSkip({ payload: { reason: 'next-button', position: 19 } });
  await hooks.handleSessionEnded();

  const saved = storage[hooks.STORAGE_KEY];
  assert.equal(first.trackId, track.id);
  assert.equal(second.ignored, true);
  assert.equal(saved.totalSkips, 1);
  assert.equal(saved.tracks[track.id].skips, 1);
  assert.equal(saved.totalPlays, 0);
  assert.equal(saved.tracks[track.id].plays, 0);
  assert.equal(saved.currentSession, null);
});

test('commitSession attributes playlist metrics only to a real session playlist', async () => {
  const { hooks } = await createBackgroundHarness();
  const startedAt = Date.UTC(2026, 7, 21, 13, 0, 0);
  const state = hooks.createEmptyState();
  const track = addTrack(hooks, state, startedAt);
  const playlistId = 'PLUnitContract123';
  const session = createSession(hooks, state, track, startedAt, {
    maxPosition: 150,
    playlistId,
    playlistTitle: 'Unit test playlist',
  });

  hooks.commitSession(state, session, startedAt + 160_000);

  assert.equal(state.playlists[playlistId].plays, 1);
  assert.equal(state.playlists[playlistId].byTrack[track.id].plays, 1);
  assert.equal(state.playlists[playlistId].byTrack[track.id].sessions, 1);
  assert.equal(state.playlists[playlistId].byTrack[track.id].completionTotal, 0.75);
});

test('IMPORT_DATA validates backups, clears stale sessions, and persists normalized state', async () => {
  const { hooks, sendMessage, storage } = await createBackgroundHarness();
  const invalid = await sendMessage({ type: 'IMPORT_DATA', payload: { data: { tracks: {} } } });
  assert.equal(invalid.imported, false);
  assert.match(invalid.error, /Invalid MusicViz backup/);

  const backup = hooks.createEmptyState();
  backup.settings.heartbeatSeconds = 999;
  const track = addTrack(hooks, backup, Date.UTC(2026, 7, 20, 8, 0, 0));
  backup.daily['2026-08-20'] = {
    date: '2026-08-20',
    plays: 1,
    listenTime: 190,
    skips: 0,
    uniqueTracks: 1,
    byTrack: {
      [track.id]: { plays: 1, listenTime: 190, skips: 0, sessions: 1, completionTotal: 0.95 },
    },
  };
  backup.currentSession = { trackId: track.id, active: true, startedAt: Date.now() - 5_000 };

  const result = await sendMessage({ type: 'IMPORT_DATA', payload: { data: backup } });
  const saved = storage[hooks.STORAGE_KEY];
  assert.equal(result.ok, true);
  assert.equal(result.imported, true);
  assert.equal(saved.currentSession, null);
  assert.equal(saved.settings.heartbeatSeconds, 30);
  assert.equal(Object.keys(saved.tracks).length, 1);
  assert.equal(saved.preferences.leadingGenre, saved.tracks[track.id].genre);
});

test('IMPORT_DATA rejects a backup before it can exceed the local storage budget', async () => {
  const { hooks } = await createBackgroundHarness();
  const oversized = hooks.createEmptyState();
  oversized.padding = 'x'.repeat(hooks.MAX_IMPORT_BYTES + 1);

  const result = await hooks.handleImportData({ payload: { data: oversized } });

  assert.equal(result.imported, false);
  assert.match(result.error, /too large/i);
});
