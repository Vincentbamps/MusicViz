/*
 * MusicViz YouTube Music observer
 * --------------------------------
 * This file intentionally stays framework-free and is wrapped in an IIFE so it
 * cannot leak names into YouTube Music's page. The primary selectors target
 * music.youtube.com; data-testid fallbacks are retained for resilient parsing
 * if the player is rendered through an alternate shell.
 */
(() => {
  'use strict';

  const POLL_INTERVAL_MS = 2_000;
  const SKIP_COOLDOWN_MS = 3_000;
  const PLAYLIST_REPORT_COOLDOWN_MS = 4_000;
  const DEFAULT_SETTINGS = {
    trackingEnabled: true,
    backgroundTracking: true,
    playlistTracking: true,
    skipTracking: true,
    earlySkipSeconds: 30,
    positionJumpSeconds: 15,
    naturalEndGraceSeconds: 5,
    heartbeatSeconds: 30,
    loadArtwork: true,
  };
  let settings = { ...DEFAULT_SETTINGS };
  let trackingSuspendedReported = false;

  let lastSongKey = '';
  let lastPosition = 0;
  let maxPositionForTrack = 0;
  let lastDurationForTrack = 0;
  let lastSkipReportAt = 0;
  let lastPlayingState = null;
  let heartbeatTimer = null;
  let mutationTimer = null;
  let playlistTimer = null;
  let lastPlaylistSignature = '';
  let lastPlaylistReportAt = 0;
  let messageChain = Promise.resolve();

  /** Parse m:ss or h:mm:ss, returning zero for malformed labels. */
  function parseTime(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
    const clean = String(value || '').trim().replace(/[^\d:]/g, '');
    if (!clean) return 0;
    const parts = clean.split(':').map(Number);
    if (parts.some((part) => !Number.isFinite(part))) return 0;
    return parts.reduce((seconds, part) => seconds * 60 + part, 0);
  }

  function cleanText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function firstElement(selectors, root = document) {
    for (const selector of selectors) {
      const element = root.querySelector(selector);
      if (element) return element;
    }
    return null;
  }

  function firstText(selectors, root = document) {
    for (const selector of selectors) {
      const element = root.querySelector(selector);
      const text = cleanText(element?.getAttribute('title') || element?.textContent);
      if (text) return text;
    }
    return '';
  }

  /** Return the same thumbnail URL YouTube Music currently renders. */
  function artworkSource(root = document) {
    if (!settings.loadArtwork) return '';
    const image = firstElement([
      'ytmusic-thumbnail-renderer img',
      'img#img',
      '.thumbnail img',
      'img[src*="googleusercontent.com"]',
      'img[src*="ytimg.com"]',
    ], root);
    let source = cleanText(image?.currentSrc || image?.getAttribute('src'));
    if (source.startsWith('//')) source = `https:${source}`;
    return /^https:\/\//i.test(source) ? source : '';
  }

  /**
   * sendMessage can throw after an extension reload. Reading lastError inside
   * the callback prevents Chromium from logging an unhandled rejection when
   * its MV3 worker is waking up or has just been replaced.
   */
  function safeSend(message) {
    return new Promise((resolve) => {
      try {
        if (!globalThis.chrome?.runtime?.id) {
          resolve(false);
          return;
        }
        chrome.runtime.sendMessage(message, (response) => {
          const error = chrome.runtime.lastError;
          if (error) {
            // Expected during extension reload/service-worker replacement.
            console.debug('[MusicViz] message not delivered:', error.message);
            resolve(false);
            return;
          }
          resolve(response ?? true);
        });
      } catch (error) {
        console.debug('[MusicViz] extension context unavailable:', error);
        resolve(false);
      }
    });
  }

  /** Keep skip/change messages strictly ordered at the service worker. */
  function enqueueMessage(message) {
    messageChain = messageChain.catch(() => false).then(() => safeSend(message));
    return messageChain;
  }

  async function loadSettings() {
    const response = await safeSend({ type: 'GET_SETTINGS' });
    if (response && typeof response === 'object' && response.settings) {
      settings = { ...DEFAULT_SETTINGS, ...response.settings };
      stopHeartbeat();
      inspectPlayer();
    }
  }

  function parseByline() {
    const playerBar = firstElement(['ytmusic-player-bar', '#player-bar-background']);
    if (!playerBar) return { artist: '', album: '' };

    const anchors = Array.from(playerBar.querySelectorAll(
      '.byline a, .subtitle a, a[href^="/channel/"], a[href^="/browse/"]',
    )).map((anchor) => ({
      text: cleanText(anchor.textContent || anchor.getAttribute('title')),
      href: anchor.getAttribute('href') || '',
    })).filter((item) => item.text);

    // Channel links are the strongest artist signal. YouTube Music album links
    // usually use a /browse/MPRE… identifier; use a later byline link as album.
    const artistLinks = anchors.filter((item) => /\/channel\/|\/browse\/UC/i.test(item.href));
    const albumLinks = anchors.filter((item) => /\/browse\/MPRE|\/playlist\?list=/i.test(item.href));
    let artist = artistLinks.map((item) => item.text).join(', ');
    let album = albumLinks.at(-1)?.text || '';

    const byline = firstText([
      'ytmusic-player-bar .byline',
      'ytmusic-player-bar .subtitle',
      '#player-bar-background .byline',
    ], playerBar);
    const parts = byline.split(/\s*[•·]\s*/).map(cleanText).filter(Boolean);
    if (!artist) artist = parts[0] || anchors[0]?.text || '';
    if (!album && parts.length > 1) album = parts[1] || '';
    return { artist, album };
  }

  function readClock(media) {
    const timeInfo = firstText([
      'ytmusic-player-bar .time-info',
      '#left-controls .time-info',
      '.time-info.ytmusic-player-bar',
    ]);
    const clockParts = timeInfo.split('/').map((part) => parseTime(part));

    const slider = firstElement([
      'ytmusic-player-bar #progress-bar',
      'tp-yt-paper-slider#progress-bar',
      '#progress-bar',
    ]);
    const sliderPosition = Number(slider?.value ?? slider?.getAttribute('value'));
    const sliderDuration = Number(slider?.max ?? slider?.getAttribute('max'));

    return {
      position: Number.isFinite(media?.currentTime)
        ? Math.floor(media.currentTime)
        : (Number.isFinite(sliderPosition) ? sliderPosition : (clockParts[0] || 0)),
      duration: Number.isFinite(media?.duration) && media.duration !== Infinity
        ? Math.floor(media.duration)
        : (Number.isFinite(sliderDuration) && sliderDuration > 0 ? sliderDuration : (clockParts[1] || 0)),
    };
  }

  /** Extract one normalized snapshot from the current player bar. */
  function parseCurrentTrack() {
    const mediaElements = Array.from(document.querySelectorAll('video, audio'));
    const media = mediaElements.find((item) => !item.paused && !item.ended)
      || mediaElements.find((item) => Number(item.currentTime) > 0)
      || mediaElements.find((item) => Number.isFinite(item.duration) && item.duration > 0)
      || null;
    const title = firstText([
      'ytmusic-player-bar .title',
      'ytmusic-player-bar yt-formatted-string.title',
      '#player-bar-background .title',
      '[data-testid="context-item-info-title"]',
      '[data-title][data-video-id]',
    ]);

    const byline = parseByline();
    let artist = byline.artist || firstText([
      'ytmusic-player-bar .byline a',
      'ytmusic-player-bar .subtitle a',
      '[data-testid="context-item-info-artist"]',
    ]);
    // An alternate shell can expose several artist anchors.
    const alternateArtists = Array.from(document.querySelectorAll('[data-testid="context-item-info-artist"] a'))
      .map((anchor) => cleanText(anchor.textContent))
      .filter(Boolean);
    if (alternateArtists.length) artist = alternateArtists.join(', ');

    const alternateAlbum = firstText([
      'ytmusic-player-bar .byline a[href*="MPRE"]',
      'ytmusic-player-bar a[href^="/album"]',
      'a[href^="/album"]',
    ]);
    const clock = readClock(media);
    const playerRoot = firstElement(['ytmusic-player-bar', '#player-bar-background']) || document;
    const artworkUrl = artworkSource(playerRoot);
    const playButton = firstElement([
      'ytmusic-player-bar #play-pause-button',
      '#play-pause-button',
      'ytmusic-player-bar .play-pause-button',
      '[data-testid="control-button-playpause"]',
    ]);
    const actionLabel = cleanText(
      playButton?.getAttribute('aria-label') || playButton?.getAttribute('title'),
    ).toLowerCase();
    const isPlaying = actionLabel
      ? /pause|pausieren|mettre en pause|pausar|pauzeren/i.test(actionLabel)
      : Boolean(media && !media.paused && !media.ended);

    return {
      title,
      artist: artist || 'Unknown artist',
      album: byline.album || alternateAlbum || 'YouTube Music',
      artworkUrl,
      duration: clock.duration,
      position: clock.position,
      isPlaying,
    };
  }

  function stopHeartbeat() {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startHeartbeat() {
    if (heartbeatTimer !== null) return;
    heartbeatTimer = window.setInterval(() => {
      const track = parseCurrentTrack();
      // Keep reporting while the YTM media element is playing, even if the tab
      // is in the background. The worker's alarm fills gaps when Chromium
      // throttles this interval on a hidden page.
      if (settings.trackingEnabled && track.title && track.isPlaying &&
          (settings.backgroundTracking || !document.hidden)) {
        enqueueMessage({
          type: 'HEARTBEAT',
          payload: {
            position: track.position,
            duration: track.duration,
            observedAt: Date.now(),
            playlistId: settings.playlistTracking ? playlistIdFromLocation() : '',
          },
        });
      }
    }, Math.max(15, Number(settings.heartbeatSeconds) || 30) * 1_000);
  }

  function updateHeartbeat(playing) {
    if (settings.trackingEnabled && playing && (settings.backgroundTracking || !document.hidden)) startHeartbeat();
    else stopHeartbeat();
  }

  /** Evaluate the player after mutations and from the two-second fallback poll. */
  function inspectPlayer() {
    if (!settings.trackingEnabled) {
      stopHeartbeat();
      if (!trackingSuspendedReported && lastSongKey) {
        trackingSuspendedReported = true;
        enqueueMessage({ type: 'SESSION_ENDED' });
        lastSongKey = '';
        lastPosition = 0;
        maxPositionForTrack = 0;
      }
      return;
    }
    trackingSuspendedReported = false;
    const track = parseCurrentTrack();
    if (!track.title) {
      updateHeartbeat(false);
      return;
    }

    const songKey = `${track.title}|||${track.artist}`.trim().toLowerCase();
    const changed = Boolean(lastSongKey && songKey !== lastSongKey);

    if (!lastSongKey || changed) {
      const previousWasShort = changed && maxPositionForTrack < Number(settings.earlySkipSeconds || 30);
      if (settings.skipTracking && previousWasShort && Date.now() - lastSkipReportAt > SKIP_COOLDOWN_MS) {
        lastSkipReportAt = Date.now();
        enqueueMessage({
          type: 'SKIP_DETECTED',
          payload: {
            reason: 'track-changed-before-30s',
            position: lastPosition,
            maxPosition: maxPositionForTrack,
            duration: lastDurationForTrack,
          },
        });
      }
      const playlistId = settings.playlistTracking ? playlistIdFromLocation() : '';
      const playlistTitle = playlistId ? firstText([
        'ytmusic-detail-header-renderer .title',
        'ytmusic-responsive-header-renderer .title',
        'ytmusic-player-queue-item[selected] #playlist-title',
      ]) : '';
      enqueueMessage({
        type: 'SONG_CHANGED',
        payload: {
          title: track.title,
          artist: track.artist,
          album: track.album,
          artworkUrl: track.artworkUrl,
          duration: track.duration,
          isPlaying: track.isPlaying,
          playlistId,
          playlistTitle,
        },
      });
      lastSongKey = songKey;
      lastPosition = track.position;
      maxPositionForTrack = track.position;
      lastDurationForTrack = track.duration;
      lastPlayingState = track.isPlaying;
      updateHeartbeat(track.isPlaying);
      return;
    }

    // A large backwards jump is interpreted as a manual previous/restart action.
    // Do not count the normal end-of-song reset as a skip when the player briefly
    // reaches zero before the next title is painted.
    const naturalEndGrace = Number(settings.naturalEndGraceSeconds) || 5;
    const positionJumpThreshold = Number(settings.positionJumpSeconds) || 15;
    const previousWasNearNaturalEnd = lastDurationForTrack > 0 && lastPosition >= lastDurationForTrack - naturalEndGrace;
    const restartedSameTrack = previousWasNearNaturalEnd && track.position <= naturalEndGrace &&
      lastPosition - track.position > positionJumpThreshold && track.isPlaying;
    if (restartedSameTrack) {
      enqueueMessage({
        type: 'SONG_CHANGED',
        payload: {
          title: track.title,
          artist: track.artist,
          album: track.album,
          artworkUrl: track.artworkUrl,
          duration: track.duration,
          isPlaying: true,
          playlistId: settings.playlistTracking ? playlistIdFromLocation() : '',
          forceNewSession: true,
        },
      });
      lastPosition = track.position;
      maxPositionForTrack = track.position;
      lastDurationForTrack = track.duration;
      updateHeartbeat(true);
      return;
    }
    if (settings.skipTracking && !previousWasNearNaturalEnd &&
        lastPosition - track.position > positionJumpThreshold &&
        Date.now() - lastSkipReportAt > SKIP_COOLDOWN_MS) {
      lastSkipReportAt = Date.now();
      enqueueMessage({
        type: 'SKIP_DETECTED',
        payload: {
          reason: 'position-jump',
          position: track.position,
          maxPosition: maxPositionForTrack,
          duration: lastDurationForTrack,
        },
      });
    }

    if (lastPlayingState !== track.isPlaying) {
      enqueueMessage({ type: 'PLAYBACK_STATE', payload: { isPlaying: track.isPlaying } });
      lastPlayingState = track.isPlaying;
    }

    lastPosition = track.position;
    maxPositionForTrack = Math.max(maxPositionForTrack, track.position);
    lastDurationForTrack = Math.max(lastDurationForTrack, track.duration);
    updateHeartbeat(track.isPlaying);
  }

  function playlistIdFromLocation() {
    try {
      const url = new URL(location.href);
      const id = url.searchParams.get('list') || (url.pathname.includes('/playlist/') ? url.pathname.split('/').pop() : '');
      // User-created and saved YouTube Music playlists use PL… IDs. Exclude
      // radio/mix (RD…), album (OLAK…), liked-music and queue contexts.
      return /^PL[\w-]+$/i.test(id || '') ? id : '';
    } catch {
      return '';
    }
  }

  function parsePlaylistDuration(row) {
    const durationText = firstText([
      '.fixed-columns yt-formatted-string',
      '.fixed-column yt-formatted-string',
      '[aria-label*="minute"]',
      '[aria-label*="second"]',
    ], row);
    return parseTime(durationText);
  }

  /** Collect currently materialized rows; repeated reports grow as users scroll. */
  function parseOpenedPlaylist() {
    const id = playlistIdFromLocation();
    if (!id) return null;

    const title = firstText([
      'ytmusic-detail-header-renderer .title',
      'ytmusic-responsive-header-renderer .title',
      'ytmusic-editable-playlist-detail-header-renderer .title',
      'ytmusic-header-renderer h1',
      'h1 yt-formatted-string',
    ]) || cleanText(document.title.replace(/\s*-\s*YouTube Music.*$/i, '')) || 'Untitled playlist';

    const countLabel = firstText([
      'ytmusic-detail-header-renderer .second-subtitle',
      'ytmusic-responsive-header-renderer .second-subtitle',
      '#header .subtitle',
    ]);
    const declaredCount = Number(countLabel.match(/([\d,.]+)\s+(songs?|tracks?)/i)?.[1]?.replace(/[,.]/g, '')) || 0;

    // Only inspect the playlist's own shelf. A page-wide selector also sees the
    // “Suggestions”, “You might also like”, queue, and carousel renderers that
    // YouTube Music appends below the real playlist.
    const playlistShelf = firstElement([
      'ytmusic-section-list-renderer ytmusic-playlist-shelf-renderer',
      'ytmusic-playlist-shelf-renderer',
      'ytmusic-editable-playlist-detail-header-renderer ~ * ytmusic-playlist-shelf-renderer',
    ]);
    if (!playlistShelf) {
      return { id, title, tracks: [], trackCount: declaredCount, url: location.href };
    }

    const rows = Array.from(playlistShelf.querySelectorAll(
      '#contents > ytmusic-responsive-list-item-renderer, #contents > ytmusic-two-row-item-renderer',
    )).filter((row) => {
      // Defensive guard for future DOM refactors that nest recommendation shelves.
      if (row.closest('ytmusic-playlist-shelf-renderer') !== playlistShelf) return false;
      const recommendationContainer = row.closest(
        'ytmusic-shelf-renderer, ytmusic-carousel-shelf-renderer, ytmusic-watch-playlist-panel-renderer, #automix-contents',
      );
      return !recommendationContainer;
    });

    const tracks = rows.map((row) => {
      const trackTitle = firstText([
        'yt-formatted-string.title',
        '.title-column a',
        'a.title',
        'a[title]',
      ], row);
      const artistAnchors = Array.from(row.querySelectorAll(
        '.secondary-flex-columns a, a[href^="/channel/"], a[href^="/browse/UC"]',
      )).map((anchor) => cleanText(anchor.textContent || anchor.getAttribute('title'))).filter(Boolean);
      const fallbackByline = firstText([
        '.secondary-flex-columns',
        'yt-formatted-string.subtitle',
        '.subtitle',
      ], row).split(/\s*[•·]\s*/)[0];
      return {
        title: trackTitle,
        artist: artistAnchors[0] || cleanText(fallbackByline) || 'Unknown artist',
        duration: parsePlaylistDuration(row),
        artworkUrl: artworkSource(row),
      };
    }).filter((track) => track.title && !/^music$/i.test(track.title));

    // Deduplicate responsive clones, then hard-cap at YouTube Music's declared
    // song count. The cap is a second guarantee that recommendations never leak
    // into the saved playlist even if YTM changes its shelf nesting again.
    const uniqueTracks = Array.from(new Map(
      tracks.map((track) => [`${track.title.toLowerCase()}|||${track.artist.toLowerCase()}`, track]),
    ).values()).slice(0, declaredCount || 1000);

    return { id, title, tracks: uniqueTracks, trackCount: declaredCount || uniqueTracks.length, url: location.href };
  }

  function inspectPlaylist() {
    if (!settings.trackingEnabled || !settings.playlistTracking) {
      lastPlaylistSignature = '';
      return;
    }
    const playlist = parseOpenedPlaylist();
    if (!playlist) {
      lastPlaylistSignature = '';
      return;
    }
    const artworkSignature = playlist.tracks.map((track) => track.artworkUrl || '-').join('|');
    const signature = `${playlist.id}|${playlist.title}|${playlist.tracks.length}|${playlist.tracks.at(-1)?.title || ''}|${artworkSignature}`;
    const now = Date.now();
    if (signature === lastPlaylistSignature || now - lastPlaylistReportAt < PLAYLIST_REPORT_COOLDOWN_MS) return;
    lastPlaylistSignature = signature;
    lastPlaylistReportAt = now;
    enqueueMessage({ type: 'PLAYLIST_OPENED', payload: playlist });
  }

  function scheduleInspection() {
    if (mutationTimer !== null) clearTimeout(mutationTimer);
    mutationTimer = window.setTimeout(() => {
      mutationTimer = null;
      inspectPlayer();
    }, 120);

    if (playlistTimer !== null) clearTimeout(playlistTimer);
    playlistTimer = window.setTimeout(() => {
      playlistTimer = null;
      inspectPlaylist();
    }, 900);
  }

  function boot() {
    void loadSettings();
    inspectPlayer();
    inspectPlaylist();

    try {
      chrome.storage?.onChanged?.addListener((changes, areaName) => {
        const next = changes.musicviz_data?.newValue?.settings;
        if (areaName !== 'local' || !next) return;
        settings = { ...DEFAULT_SETTINGS, ...next };
        stopHeartbeat();
        inspectPlayer();
        inspectPlaylist();
      });
    } catch {
      // The runtime message path remains available when storage events do not.
    }

    const observer = new MutationObserver(scheduleInspection);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['title', 'aria-label', 'value', 'class', 'src'],
      characterData: true,
    });

    // YouTube Music periodically refactors or virtualizes DOM regions; polling
    // is an intentional backup if a relevant mutation happens outside a selector.
    window.setInterval(() => {
      inspectPlayer();
      inspectPlaylist();
    }, POLL_INTERVAL_MS);

    // A direct Next-button click is the clearest skip signal, including when it
    // happens after the first 30 seconds. The subsequent song-change signal is
    // deduplicated by the cooldown here and by the worker's per-session flag.
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const button = target?.closest(
        'ytmusic-player-bar #next-button, #player-bar-background #next-button, [data-testid="control-button-skip-forward"]',
      );
      if (!button || !lastSongKey || !settings.trackingEnabled || !settings.skipTracking) return;
      const grace = Number(settings.naturalEndGraceSeconds) || 5;
      const nearNaturalEnd = lastDurationForTrack > 0 && lastPosition >= lastDurationForTrack - grace;
      if (!nearNaturalEnd && Date.now() - lastSkipReportAt > SKIP_COOLDOWN_MS) {
        lastSkipReportAt = Date.now();
        enqueueMessage({
          type: 'SKIP_DETECTED',
          payload: {
            reason: 'next-button',
            position: lastPosition,
            maxPosition: maxPositionForTrack,
            duration: lastDurationForTrack,
          },
        });
      }
    }, true);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !settings.backgroundTracking) {
        stopHeartbeat();
        if (lastPlayingState) {
          enqueueMessage({ type: 'PLAYBACK_STATE', payload: { isPlaying: false } });
          lastPlayingState = false;
        }
        return;
      }
      inspectPlayer();
      if (!document.hidden) inspectPlaylist();
    });

    // Media events are delivered even when regular timers are throttled. They
    // let the worker stop timestamp accounting immediately on a real pause/end.
    const handleMediaEvent = (event) => {
      if (!(event.target instanceof HTMLMediaElement) || !settings.trackingEnabled ||
          (document.hidden && !settings.backgroundTracking)) return;
      const isPlaying = event.type === 'play' || event.type === 'playing';
      if (event.type === 'ended') {
        lastPlayingState = false;
        const duration = Number.isFinite(event.target.duration) ? event.target.duration : lastDurationForTrack;
        enqueueMessage({
          type: 'TRACK_ENDED',
          payload: { position: event.target.currentTime || duration, duration },
        });
      } else if (event.type === 'pause' || isPlaying) {
        lastPlayingState = isPlaying;
        enqueueMessage({ type: 'PLAYBACK_STATE', payload: { isPlaying } });
      }
      window.setTimeout(inspectPlayer, 0);
    };
    document.addEventListener('play', handleMediaEvent, true);
    document.addEventListener('playing', handleMediaEvent, true);
    document.addEventListener('pause', handleMediaEvent, true);
    document.addEventListener('ended', handleMediaEvent, true);
    document.addEventListener('seeking', () => window.setTimeout(inspectPlayer, 0), true);

    window.addEventListener('pagehide', () => {
      stopHeartbeat();
      enqueueMessage({ type: 'SESSION_ENDED' });
    }, { once: true });
  }

  // Contract tests run these parsers against small, versioned YTM DOM fixtures.
  // The hook exists only when the test harness creates it before this IIFE runs;
  // no test API or page-global object is exposed in the real extension.
  if (globalThis.__MUSICVIZ_TEST_HOOKS__) {
    Object.assign(globalThis.__MUSICVIZ_TEST_HOOKS__, {
      parseCurrentTrack,
      parseOpenedPlaylist,
      parseTime,
      playlistIdFromLocation,
    });
    return;
  }

  try {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== 'PLAYER_COMMAND') return false;
      const selectors = {
        PREVIOUS: [
          'ytmusic-player-bar #previous-button',
          '#player-bar-background #previous-button',
          'ytmusic-player-bar [aria-label*="Previous"]',
          'ytmusic-player-bar [aria-label*="Vorige"]',
        ],
        PLAY_PAUSE: [
          'ytmusic-player-bar #play-pause-button',
          '#player-bar-background #play-pause-button',
          'ytmusic-player-bar .play-pause-button',
          '[data-testid="control-button-playpause"]',
        ],
        NEXT: [
          'ytmusic-player-bar #next-button',
          '#player-bar-background #next-button',
          'ytmusic-player-bar [aria-label*="Next"]',
          'ytmusic-player-bar [aria-label*="Volgende"]',
        ],
      };
      const button = firstElement(selectors[message.command] || []);
      if (!button || typeof button.click !== 'function') {
        sendResponse({ ok: false, error: `${message.command || 'Playback'} control not found` });
        return false;
      }
      button.click();
      window.setTimeout(inspectPlayer, 80);
      sendResponse({ ok: true, command: message.command });
      return false;
    });
  } catch {
    // The page observer remains functional if the extension was reloaded.
  }

  if (document.body) boot();
  else window.addEventListener('DOMContentLoaded', boot, { once: true });
})();
