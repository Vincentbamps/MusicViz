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
  // Rewind / fast-forward clicks suppress the position-jump skip detector for
  // a few seconds: seeking is navigation, not a skip.
  const SEEK_SUPPRESSION_MS = 4_000;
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
  // Timestamp of the last deliberate seek (rewind / fast-forward button or a
  // drag on the progress bar). A position jump right after a seek is
  // navigation inside the track, never a skip.
  let lastUserSeekAt = 0;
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

  /**
   * Attribute text of a Polymer element.
   * Guards against unrendered `[[binding]]` markers, which appear when a
   * template is inspected before Polymer stamps it.
   */
  function attributeText(element) {
    const value = cleanText(element?.getAttribute('title') || element?.getAttribute('text'));
    return /^\[\[/.test(value) ? '' : value;
  }

  function firstText(selectors, root = document) {
    for (const selector of selectors) {
      const element = root.querySelector(selector);
      const text = attributeText(element) || cleanText(element?.textContent);
      if (text) return text;
    }
    return '';
  }

  /**
   * Label of a transport control.
   * `yt-icon-button` receives its label through the `label` property and
   * mirrors it onto the inner native button as `aria-label`/`title`, so both
   * the host and its descendants are inspected.
   */
  function controlLabel(element) {
    if (!element) return '';
    const nodes = [element, ...Array.from(element.querySelectorAll('[aria-label], [title], [label]'))];
    for (const node of nodes) {
      const text = cleanText(
        node.getAttribute('aria-label') || node.getAttribute('label') || node.getAttribute('title'),
      );
      if (text) return text;
    }
    return '';
  }

  /** Icon name of a transport control (`pause`, `play_arrow`, `skip_next`…). */
  function controlIconName(element) {
    const icon = element?.querySelector('yt-icon');
    return cleanText(icon?.getAttribute('icon') || icon?.getAttribute('icon-name')).toLowerCase();
  }

  /*
   * Player shells
   * -------------
   * YouTube Music currently renders two player shells: the persistent bottom
   * bar (`ytmusic-player-bar`) and the modernized controls used on the player
   * page (`ytmusic-player-controls`). The same markup is reused inside
   * `#player-bar-background` when the bar is painted into the layout.
   * Every selector list below keeps both shells plus the legacy ids so a
   * YouTube Music rollout cannot silently disable tracking again.
   */
  const PLAYER_SHELL_SELECTORS = [
    'ytmusic-player-bar',
    'ytmusic-player-controls',
    '#player-bar-background',
  ];

  /*
   * Transport controls
   * ------------------
   * Before the 2026 player-bar update the buttons carried ids
   * (`#next-button`, `#previous-button`). The current build switched to
   * class-only `yt-icon-button` elements, and `#next-button` is now only used
   * inside the "report" dialog. Class selectors are therefore the primary
   * contract; ids stay as fallbacks for older builds.
   */
  const CONTROL_SELECTORS = {
    PREVIOUS: [
      'ytmusic-player-bar .previous-button',
      'ytmusic-player-controls .previous-button',
      '#player-bar-background .previous-button',
      'ytmusic-player-bar #previous-button',
      'ytmusic-player-controls #previous-button',
      '[data-testid="control-button-skip-back"]',
    ],
    PLAY_PAUSE: [
      'ytmusic-player-bar #play-pause-button',
      'ytmusic-player-controls #play-pause-button',
      'ytmusic-player-bar #play-pause-button-mweb',
      '#player-bar-background #play-pause-button',
      'ytmusic-player-controls .play-pause-button',
      '[data-testid="control-button-playpause"]',
    ],
    NEXT: [
      'ytmusic-player-bar .next-button',
      'ytmusic-player-controls .next-button',
      '#player-bar-background .next-button',
      'ytmusic-player-bar #next-button',
      'ytmusic-player-controls #next-button',
      '[data-testid="control-button-skip-forward"]',
    ],
  };

  /*
   * Seek buttons ("rewind 10s" / "fast forward 30s" / the fullscreen variants)
   * are intentionally tracked separately: a seek is navigation inside a track
   * and must never be counted as a skip.
   */
  const SEEK_BUTTON_SELECTOR = [
    'ytmusic-player-bar .rewind-button',
    'ytmusic-player-bar .fast-forward-button',
    'ytmusic-player-controls .seek-back-button',
    'ytmusic-player-controls .seek-forward-button',
    'ytmusic-player-bar [aria-label*="Rewind"]',
    'ytmusic-player-bar [aria-label*="Fast forward"]',
    '[data-testid="control-button-rewind"]',
    '[data-testid="control-button-fastforward"]',
  ].join(', ');

  /** Neither the element nor an ancestor hides or disables it. */
  function isEnabledControl(element) {
    if (!element) return false;
    if (element.hasAttribute('hidden')) return false;
    if (element.closest('[hidden]')) return false;
    if (element.hasAttribute('disabled')) return false;
    if (element.getAttribute('aria-disabled') === 'true') return false;
    return true;
  }

  /** True when the browser reports a rendered box for the element. */
  function hasLayoutBoxes(element) {
    try {
      return (element.getClientRects?.().length ?? 0) > 0;
    } catch {
      return false;
    }
  }

  /** False in environments without layout (for example the jsdom contract tests). */
  function layoutIsAvailable() {
    try {
      return (document.body?.getClientRects?.().length ?? 0) > 0;
    } catch {
      return false;
    }
  }

  /** Visible to the user: not hidden, and painted when the environment has layout. */
  function isVisible(element) {
    if (!element) return false;
    if (element.hasAttribute('hidden')) return false;
    if (element.closest('[hidden]')) return false;
    return layoutIsAvailable() ? hasLayoutBoxes(element) : true;
  }

  /**
   * Is an advertisement playing?
   *
   * YouTube Music marks ads in the player bar: the "Sponsored" badge becomes
   * visible and the regular metadata block (`.content-info-wrapper`) is hidden.
   * Both signals are checked because the badge can appear a moment after the ad
   * itself starts (measured on the live site, 2026-10-07).
   *
   * Advertisements are not songs: their media element reports the ad's own
   * duration and position, so trusting it would store a 15-30 second duration
   * for a three-minute track and credit ad time as listening time.
   */
  function isAdvertisementActive(playerBar = firstElement(PLAYER_SHELL_SELECTORS)) {
    if (!playerBar) return false;
    if (isVisible(playerBar.querySelector('.badge-style-type-ad-stark'))) return true;
    const metadata = playerBar.querySelector('.content-info-wrapper');
    return Boolean(metadata && metadata.hasAttribute('hidden'));
  }

  /**
   * First visible, enabled transport control for the requested command.
   * Controls that painted a box win over markup-only duplicates (for example
   * the mweb play button while the desktop bar is on screen). When layout
   * information is unavailable — jsdom in the contract tests, for instance —
   * the first enabled control is used instead of failing closed.
   */
  function firstControl(command, root = document) {
    const candidates = (CONTROL_SELECTORS[command] || []).flatMap((selector) => (
      Array.from(root.querySelectorAll(selector)).filter(isEnabledControl)
    ));
    return candidates.find(hasLayoutBoxes) || candidates[0] || null;
  }

  /** The clickable node inside a Polymer `yt-icon-button`. */
  function clickableNode(element) {
    return element.querySelector('button, tp-yt-paper-icon-button') || element;
  }

  /** Return the same thumbnail URL YouTube Music currently renders. */
  function artworkSource(root = document) {
    if (!settings.loadArtwork) return '';
    const image = firstElement([
      'ytmusic-player-bar .thumbnail-image-wrapper img',
      'ytmusic-player-bar img.image',
      'ytmusic-player-controls .thumbnail-image-wrapper img',
      'ytmusic-player-bar img.thumbnail',
      'ytmusic-player-controls img.thumbnail',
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

  /**
   * Read the player byline.
   *
   * The 2026 player-bar update renders the byline as one
   * `yt-formatted-string.byline` element per metadata value inside
   * `.subtitle` (artist, album, year) instead of anchors with
   * `/channel/` or `/browse/MPRE` links. Both shapes are supported:
   * anchors first (older builds and playlist links), then the formatted
   * strings, then a `•`-separated fallback.
   */
  function parseByline() {
    const playerBar = firstElement(PLAYER_SHELL_SELECTORS);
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

    // Current builds: each byline value is its own formatted string.
    const bylineParts = Array.from(playerBar.querySelectorAll(
      '.subtitle yt-formatted-string.byline, .byline-wrapper yt-formatted-string.byline, yt-formatted-string.byline',
    )).map((element) => cleanText(
      element.getAttribute('text') || element.getAttribute('title') || element.textContent,
    )).filter(Boolean);

    // Last resort: the whole subtitle split on the visual separators.
    const subtitle = firstText([
      'ytmusic-player-bar .byline',
      'ytmusic-player-bar .subtitle',
      'ytmusic-player-controls .byline',
      '#player-bar-background .byline',
    ], playerBar);
    const subtitleParts = subtitle.split(/\s*[•·]\s*/).map(cleanText).filter(Boolean);

    /*
     * Some layouts ship one formatted string per value, others join everything
     * into a single element ("Artist • 2.7B views • 18M likes"). Splitting every
     * collected value into atomic parts keeps the artist name clean in both
     * cases — a polluted artist would create phantom top artists and break the
     * MusicBrainz/Deezer genre lookup.
     */
    const values = (bylineParts.length ? bylineParts : subtitleParts)
      .flatMap((value) => value.split(/\s*[•·]\s*/))
      .map(cleanText)
      .filter(Boolean);
    const isCounter = (value) => /\b(views?|likes?|subscribers?|plays?|listeners?|videos?)\b/i.test(value);

    if (!artist) artist = values.find((value) => !isCounter(value) && !/^\d{4}$/.test(value)) || anchors[0]?.text || '';
    if (!album) {
      // The next value is the album when it is not a year or a view counter.
      const index = values.indexOf(artist);
      const candidate = values.slice(index + 1).find((value) => !/^\d{4}$/.test(value) && !isCounter(value));
      album = candidate || '';
    }
    return { artist, album };
  }

  /** Media element driving playback, preferring the audible one. */
  function currentMediaElement() {
    const mediaElements = Array.from(document.querySelectorAll('video, audio'));
    return mediaElements.find((item) => !item.paused && !item.ended)
      || mediaElements.find((item) => Number(item.currentTime) > 0)
      || mediaElements.find((item) => Number.isFinite(item.duration) && item.duration > 0)
      || null;
  }

  function readClock(media) {
    const timeInfo = firstText([
      'ytmusic-player-bar .time-info',
      'ytmusic-player-controls .time-info',
      '#left-controls .time-info',
      '.time-info.ytmusic-player-bar',
    ]);
    const clockParts = timeInfo.split('/').map((part) => parseTime(part));

    // The modernized controls and the persistent bar reuse `#progress-bar` as
    // a `tp-yt-paper-slider`; `value` is the position and `max` the duration.
    const slider = firstElement([
      'ytmusic-player-bar #progress-bar',
      'ytmusic-player-controls #progress-bar',
      'tp-yt-paper-slider#progress-bar',
      '#player-bar-background #progress-bar',
      '#progress-bar',
    ]);
    const sliderPosition = Number(slider?.value ?? slider?.getAttribute('value'));
    const sliderDuration = Number(slider?.max ?? slider?.getAttribute('max'));

    // `ytmusic-player-controls` publishes the same information as two spans.
    const separateCurrent = parseTime(firstText(['ytmusic-player-controls .current-time']));
    const separateTotal = parseTime(firstText(['ytmusic-player-controls .total-time']));

    const mediaPosition = Number.isFinite(media?.currentTime) ? Math.floor(media.currentTime) : NaN;
    const mediaDuration = Number.isFinite(media?.duration) && media.duration !== Infinity
      ? Math.floor(media.duration)
      : NaN;

    return {
      position: Number.isFinite(mediaPosition)
        ? mediaPosition
        : (Number.isFinite(sliderPosition) ? sliderPosition : (clockParts[0] || separateCurrent || 0)),
      duration: Number.isFinite(mediaDuration)
        ? mediaDuration
        : (Number.isFinite(sliderDuration) && sliderDuration > 0
          ? sliderDuration
          : (clockParts[1] || separateTotal || 0)),
    };
  }

  /** Extract one normalized snapshot from the current player shell. */
  function parseCurrentTrack() {
    const media = currentMediaElement();
    const title = firstText([
      'ytmusic-player-bar .content-info-wrapper yt-formatted-string.title',
      'ytmusic-player-bar .title',
      'ytmusic-player-bar yt-formatted-string.title',
      'ytmusic-player-controls .content-info-wrapper yt-formatted-string.title',
      'ytmusic-player-controls .title',
      '#player-bar-background .title',
      '[data-testid="context-item-info-title"]',
      '[data-title][data-video-id]',
    ]);

    const byline = parseByline();
    let artist = byline.artist || firstText([
      'ytmusic-player-bar .byline a',
      'ytmusic-player-bar .subtitle a',
      'ytmusic-player-bar yt-formatted-string.byline',
      'ytmusic-player-controls yt-formatted-string.byline',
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
    const playerRoot = firstElement(PLAYER_SHELL_SELECTORS) || document;
    const artworkUrl = artworkSource(playerRoot);
    const playButton = firstControl('PLAY_PAUSE');
    // Playing state, most reliable signal first: the localized button label,
    // then the icon YouTube Music paints (pause icon = playing), then the media
    // element itself.
    const actionLabel = controlLabel(playButton).toLowerCase();
    const actionIcon = controlIconName(playButton);
    const isPlaying = actionLabel
      ? /pause|pausieren|mettre en pause|pausar|pauzeren/i.test(actionLabel)
      : actionIcon
        ? /pause/.test(actionIcon)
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

    // Advertisements: pause the accounting and forget the current song, so the
    // track is registered again — with its own duration and position — once the
    // ad finishes. Without this, the ad's media element (15-30 s) was stored as
    // the song's duration and ad time was credited as listening time.
    if (isAdvertisementActive()) {
      if (lastPlayingState !== false) {
        enqueueMessage({ type: 'PLAYBACK_STATE', payload: { isPlaying: false } });
        lastPlayingState = false;
      }
      stopHeartbeat();
      lastSongKey = '';
      lastPosition = 0;
      maxPositionForTrack = 0;
      lastDurationForTrack = 0;
      return;
    }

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
      /*
       * Playlist name for the current session.
       * Watching from a playlist shows it in the queue header ("Playing from
       * <name>"); browsing the playlist shows it in the detail header. The old
       * `#playlist-title` selector no longer exists in the current build.
       */
      const playlistTitle = playlistId ? firstText([
        'ytmusic-queue-header-renderer .container-name .subtitle',
        'ytmusic-queue-header-renderer .subtitle',
        'ytmusic-detail-header-renderer .title',
        'ytmusic-responsive-header-renderer .title',
        'ytmusic-editable-playlist-detail-header-renderer .title',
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
    // A backwards jump is only a skip when it was not caused by the rewind or
    // fast-forward buttons of the current player bar.
    const seekedRecently = Date.now() - lastUserSeekAt < SEEK_SUPPRESSION_MS;
    if (settings.skipTracking && !previousWasNearNaturalEnd && !seekedRecently &&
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

    /*
     * Duration correction.
     *
     * When a song starts while an advertisement is still being served, the first
     * snapshot can carry the ad's duration. Once the real duration is known the
     * track is registered again: the track id is unchanged, so the worker keeps
     * the same session and takes the longer duration instead of creating a new
     * play.
     */
    if (track.isPlaying && lastDurationForTrack > 0 &&
        track.duration > lastDurationForTrack + 5 && track.position <= 20) {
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
        },
      });
      lastDurationForTrack = track.duration;
      lastPosition = track.position;
      maxPositionForTrack = Math.max(maxPositionForTrack, track.position);
      updateHeartbeat(true);
      return;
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

  /** Text of a Polymer `yt-formatted-string` (attribute, then rendered text). */
  function formattedText(element) {
    if (!element) return '';
    return attributeText(element) || cleanText(element.textContent);
  }

  /**
   * Best-effort text of a container or `yt-formatted-string` element.
   * Rendered rows carry the text in the DOM, while freshly stamped or
   * server-rendered rows still expose it through the `text` attribute.
   */
  function elementText(element) {
    if (!element) return '';
    return formattedText(element)
      || formattedText(element.querySelector('yt-formatted-string'))
      || cleanText(element.getAttribute('aria-label'))
      || cleanText(element.textContent);
  }

  /**
   * Parse "2 minutes, 54 seconds"-style accessibility labels.
   * Newer YouTube Music rows expose the duration only through these labels.
   */
  function parseSpokenDuration(value) {
    const text = cleanText(value).toLowerCase();
    const hours = Number(text.match(/(\d+)\s*(?:h|hr|hour)/)?.[1] || 0);
    const minutes = Number(text.match(/(\d+)\s*(?:min|minute)/)?.[1] || 0);
    const seconds = Number(text.match(/(\d+)\s*(?:sec|second)/)?.[1] || 0);
    return hours * 3600 + minutes * 60 + seconds;
  }

  /**
   * Duration of one playlist row.
   * The current build keeps the duration in the last `.fixed-columns` cell as
   * plain `m:ss` text; older builds exposed it through `aria-label` values.
   */
  function parsePlaylistDuration(row) {
    const candidates = Array.from(row.querySelectorAll(
      '.fixed-columns yt-formatted-string, .fixed-columns .fixed-column, .fixed-column, [aria-label*="minute"], [aria-label*="second"]',
    ));
    for (const element of candidates) {
      const text = cleanText(
        element.getAttribute('text') || element.textContent || element.getAttribute('aria-label'),
      );
      if (/^\d{1,2}:\d{2}$/.test(text)) return parseTime(text);
    }
    for (const element of candidates) {
      const spoken = parseSpokenDuration(
        element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent,
      );
      if (spoken) return spoken;
    }
    return parseTime(firstText([
      '.fixed-columns yt-formatted-string',
      '.fixed-column yt-formatted-string',
      '[aria-label*="minute"]',
      '[aria-label*="second"]',
    ], row));
  }

  /** Title of one playlist row across every row layout YouTube Music ships. */
  function rowTitle(row) {
    const direct = firstText([
      '.title-column yt-formatted-string.title',
      'yt-formatted-string.title',
      '.title-column a',
      'a.title',
      'a[title]',
    ], row);
    if (direct) return direct;
    // Server-rendered rows mirror the plain title on the row anchor's label.
    const label = firstText(['.title-column a[aria-label]', 'a.yt-simple-endpoint[aria-label]', 'a[aria-label]'], row);
    return cleanText(label.split(';')[0]);
  }

  /**
   * Artist of one playlist row.
   *
   * Current builds render each secondary column as
   * `div.flex-column > yt-formatted-string`, with collaborative artists joined
   * inside a single column ("ROSÉ & Bruno Mars"), so the full column text is
   * preferred over a single anchor. Older builds linked each artist with a
   * `/channel/` anchor; that shape is kept as the second strategy.
   */
  function rowArtist(row) {
    const columns = Array.from(row.querySelectorAll(
      '.secondary-flex-columns .flex-column, .secondary-flex-columns > yt-formatted-string',
    )).map(elementText).filter(Boolean);
    if (columns.length) return columns[0];

    const anchors = Array.from(row.querySelectorAll(
      '.secondary-flex-columns a, a[href^="/channel/"], a[href^="/browse/UC"]',
    )).map((anchor) => cleanText(anchor.textContent || anchor.getAttribute('title'))).filter(Boolean);
    if (anchors.length) return anchors.join(', ');

    // Older rows expose one `•`-separated byline instead of separate columns.
    const byline = Array.from(row.querySelectorAll(
      '.secondary-flex-columns yt-formatted-string, yt-formatted-string.subtitle, .subtitle',
    )).map(elementText).filter(Boolean).join(' • ')
      || firstText(['.secondary-flex-columns', '.subtitle'], row);
    return byline.split(/\s*[•·]\s*/).map(cleanText).filter(Boolean)[0] || '';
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

    const tracks = rows.map((row) => ({
      title: rowTitle(row),
      artist: rowArtist(row) || 'Unknown artist',
      duration: parsePlaylistDuration(row),
      artworkUrl: artworkSource(row),
    })).filter((track) => track.title && !/^music$/i.test(track.title));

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
    // The selector matches the class-only buttons the current player bar ships
    // as well as the legacy ids and the modernized player-page controls.
    const NEXT_BUTTON_MATCHER = [
      'ytmusic-player-bar .next-button',
      'ytmusic-player-controls .next-button',
      '#player-bar-background .next-button',
      'ytmusic-player-bar #next-button',
      'ytmusic-player-controls #next-button',
      '[data-testid="control-button-skip-forward"]',
    ].join(', ');
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      // Seeking inside a track (rewind 10s / fast forward 30s) is not a skip.
      // Remember the moment so the position-jump detector below ignores it.
      if (target.closest(SEEK_BUTTON_SELECTOR)) {
        lastUserSeekAt = Date.now();
        return;
      }

      const button = target.closest(NEXT_BUTTON_MATCHER);
      if (!button || !isEnabledControl(button)) return;
      if (!lastSongKey || !settings.trackingEnabled || !settings.skipTracking) return;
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
    document.addEventListener('seeking', () => {
      // Dragging the progress bar is a seek as well; it must not be reported
      // as a skip when the listener observes the resulting backwards jump.
      lastUserSeekAt = Date.now();
      window.setTimeout(inspectPlayer, 0);
    }, true);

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
      parseSpokenDuration,
      playlistIdFromLocation,
      firstControl,
      isEnabledControl,
      isAdvertisementActive,
    });
    return;
  }

  try {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== 'PLAYER_COMMAND') return false;
      // `firstControl` resolves the visible button for both player shells, so
      // the dashboard buttons keep working after YouTube Music moves a control
      // from an id to a class or into the modernized player page.
      const button = firstControl(message.command);
      if (!button) {
        sendResponse({ ok: false, error: `${message.command || 'Playback'} control not found` });
        return false;
      }
      const node = clickableNode(button);
      if (typeof node.click !== 'function') {
        sendResponse({ ok: false, error: `${message.command || 'Playback'} control is not clickable` });
        return false;
      }
      node.click();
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
