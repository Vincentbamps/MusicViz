import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDirectory, '..');
const contentSource = await readFile(path.join(projectRoot, 'public/extension/js/content.js'), 'utf8');

function createParserFixture(html, url = 'https://music.youtube.com/watch?v=contract') {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
  dom.window.__MUSICVIZ_TEST_HOOKS__ = {};
  dom.window.eval(contentSource);
  return { dom, hooks: dom.window.__MUSICVIZ_TEST_HOOKS__ };
}

test('player contract parses the 2026 player bar (class controls, formatted bylines)', () => {
  // Mirrors the player-bar template shipped in music_polymer as of October
  // 2026: transport buttons are class-only `yt-icon-button` elements and each
  // byline value is its own `yt-formatted-string.byline`.
  const { dom, hooks } = createParserFixture(`
    <body>
      <ytmusic-player-bar>
        <div id="left-controls">
          <div class="left-controls-buttons">
            <yt-icon-button class="previous-button" label="Previous track"></yt-icon-button>
            <yt-icon-button id="play-pause-button" class="play-pause-button" label="Pause"></yt-icon-button>
            <yt-icon-button class="next-button" label="Next track"></yt-icon-button>
          </div>
          <span class="time-info">1:20 / 3:20</span>
        </div>
        <div class="middle-controls">
          <div class="thumbnail-image-wrapper">
            <img class="image" src="https://i.ytimg.com/vi/example/hqdefault.jpg">
          </div>
          <div class="content-info-wrapper">
            <yt-formatted-string class="title" title="Blinding Lights">Blinding Lights</yt-formatted-string>
            <span class="byline-wrapper">
              <div class="subtitle">
                <yt-formatted-string class="byline" text="The Weeknd"></yt-formatted-string>
                <yt-formatted-string class="byline" text="After Hours"></yt-formatted-string>
                <yt-formatted-string class="byline" text="2020"></yt-formatted-string>
              </div>
            </span>
          </div>
        </div>
        <div id="right-controls"><tp-yt-paper-slider id="progress-bar" value="80" max="200"></tp-yt-paper-slider></div>
      </ytmusic-player-bar>
    </body>
  `);

  const track = hooks.parseCurrentTrack();
  assert.deepEqual(
    {
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      position: track.position,
      isPlaying: track.isPlaying,
      artworkUrl: track.artworkUrl,
    },
    {
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      duration: 200,
      position: 80,
      isPlaying: true,
      artworkUrl: 'https://i.ytimg.com/vi/example/hqdefault.jpg',
    },
  );

  // The transport controls must resolve from their classes, not their ids:
  // `#next-button` now exists only inside YouTube Music's report dialog.
  assert.equal(hooks.firstControl('NEXT')?.getAttribute('class'), 'next-button');
  assert.equal(hooks.firstControl('PREVIOUS')?.getAttribute('class'), 'previous-button');
  assert.equal(hooks.firstControl('PLAY_PAUSE')?.id, 'play-pause-button');
  dom.window.close();
});

test('player contract keeps view counters out of the artist name', () => {
  // Verified against the live site on 2026-10-07: some layouts join every
  // byline value into one formatted string, e.g.
  // "ROSÉ & Bruno Mars • 2.7B views • 18M likes".
  const { dom, hooks } = createParserFixture(`
    <body>
      <ytmusic-player-bar>
        <div class="content-info-wrapper">
          <yt-formatted-string class="title">APT.</yt-formatted-string>
          <span class="byline-wrapper"><div class="subtitle">
            <yt-formatted-string class="byline">ROSÉ &amp; Bruno Mars • 2.7B views • 18M likes</yt-formatted-string>
          </div></span>
        </div>
        <span class="time-info">0:08 / 2:53</span>
        <yt-icon-button id="play-pause-button" class="play-pause-button" label="Pause"></yt-icon-button>
      </ytmusic-player-bar>
    </body>
  `);

  const track = hooks.parseCurrentTrack();
  assert.equal(track.title, 'APT.');
  assert.equal(track.artist, 'ROSÉ & Bruno Mars');
  assert.equal(track.album, 'YouTube Music');
  assert.equal(track.position, 8);
  assert.equal(track.duration, 173);
  dom.window.close();
});

test('player contract fails over to the modernized player-page controls', () => {
  // `ytmusic-player-controls` renders the same information with separate
  // current/total time spans and a hidden legacy play button.
  const { dom, hooks } = createParserFixture(`
    <body>
      <ytmusic-player-bar>
        <yt-icon-button id="play-pause-button" hidden label="Play"></yt-icon-button>
      </ytmusic-player-bar>
      <ytmusic-player-page>
        <ytmusic-player-controls>
          <div class="metadata-and-progress">
            <div class="content-info-wrapper">
              <yt-formatted-string class="title" text="Neon Weather"></yt-formatted-string>
              <yt-formatted-string class="byline" text="Avery Sloane"></yt-formatted-string>
            </div>
            <div class="progress-bar-container">
              <tp-yt-paper-slider id="progress-bar" value="30" max="207"></tp-yt-paper-slider>
              <span class="current-time">0:30</span>
              <span class="total-time">3:27</span>
            </div>
          </div>
          <div class="controls">
            <yt-icon-button class="previous-button" label="Previous track"></yt-icon-button>
            <div class="play-pause-button-wrapper">
              <yt-icon-button id="play-pause-button" class="play-pause-button" label="Pause"></yt-icon-button>
            </div>
            <yt-icon-button class="next-button" label="Next track"></yt-icon-button>
          </div>
        </ytmusic-player-controls>
      </ytmusic-player-page>
    </body>
  `);

  const track = hooks.parseCurrentTrack();
  assert.equal(track.title, 'Neon Weather');
  assert.equal(track.artist, 'Avery Sloane');
  assert.equal(track.position, 30);
  assert.equal(track.duration, 207);
  assert.equal(track.isPlaying, true);
  assert.equal(hooks.firstControl('NEXT')?.getAttribute('class'), 'next-button');
  dom.window.close();
});

test('player contract ignores hidden and disabled transport controls', () => {
  const { dom, hooks } = createParserFixture(`
    <body>
      <ytmusic-player-bar>
        <yt-icon-button class="next-button" disabled label="Next track"></yt-icon-button>
      </ytmusic-player-bar>
      <div id="player-bar-background">
        <yt-icon-button class="next-button" label="Next track"></yt-icon-button>
      </div>
    </body>
  `);
  const control = hooks.firstControl('NEXT');
  assert.equal(control?.closest('#player-bar-background') !== null, true);
  assert.equal(hooks.isEnabledControl(dom.window.document.querySelector('[disabled]')), false);
  dom.window.close();
});

test('player contract parses the primary YouTube Music player-bar selectors', () => {
  const { dom, hooks } = createParserFixture(`
    <body>
      <ytmusic-player-bar>
        <yt-formatted-string class="title" title="Blinding Lights">Blinding Lights</yt-formatted-string>
        <div class="byline">
          <a href="/channel/UCArtist">The Weeknd</a>
          <span> • </span>
          <a href="/browse/MPREAlbum">After Hours</a>
        </div>
        <ytmusic-thumbnail-renderer><img src="https://i.ytimg.com/vi/example/hqdefault.jpg"></ytmusic-thumbnail-renderer>
        <button id="play-pause-button" aria-label="Pause"></button>
        <div class="time-info">1:20 / 3:20</div>
        <tp-yt-paper-slider id="progress-bar" value="80" max="200"></tp-yt-paper-slider>
      </ytmusic-player-bar>
    </body>
  `);

  const track = hooks.parseCurrentTrack();
  assert.deepEqual(
    {
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      position: track.position,
      isPlaying: track.isPlaying,
      artworkUrl: track.artworkUrl,
    },
    {
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      duration: 200,
      position: 80,
      isPlaying: true,
      artworkUrl: 'https://i.ytimg.com/vi/example/hqdefault.jpg',
    },
  );
  dom.window.close();
});

test('player contract retains alternate data-testid fallbacks', () => {
  const { dom, hooks } = createParserFixture(`
    <body>
      <div data-testid="context-item-info-title">Fallback Song</div>
      <div data-testid="context-item-info-artist">Fallback Artist</div>
      <button data-testid="control-button-playpause" aria-label="Pause"></button>
      <div id="left-controls"><div class="time-info">0:42 / 4:01</div></div>
      <div id="progress-bar" value="42" max="241"></div>
    </body>
  `);

  const track = hooks.parseCurrentTrack();
  assert.equal(track.title, 'Fallback Song');
  assert.equal(track.artist, 'Fallback Artist');
  assert.equal(track.duration, 241);
  assert.equal(track.position, 42);
  assert.equal(track.isPlaying, true);
  dom.window.close();
});

test('playlist contract captures only materialized rows from a real PL playlist', () => {
  const playlistId = 'PLContractFixture123';
  const { dom, hooks } = createParserFixture(`
    <body>
      <ytmusic-detail-header-renderer>
        <yt-formatted-string class="title">Fixture playlist</yt-formatted-string>
        <div class="second-subtitle">3 songs</div>
      </ytmusic-detail-header-renderer>
      <ytmusic-playlist-shelf-renderer>
        <div id="contents">
          <ytmusic-responsive-list-item-renderer>
            <yt-formatted-string class="title">First Track</yt-formatted-string>
            <div class="secondary-flex-columns"><a href="/channel/UCA">Artist A</a></div>
            <div class="fixed-columns"><yt-formatted-string>3:20</yt-formatted-string></div>
            <ytmusic-thumbnail-renderer><img src="https://i.ytimg.com/vi/first/hqdefault.jpg"></ytmusic-thumbnail-renderer>
          </ytmusic-responsive-list-item-renderer>
          <ytmusic-responsive-list-item-renderer>
            <yt-formatted-string class="title">Second Track</yt-formatted-string>
            <div class="secondary-flex-columns"><a href="/browse/UCB">Artist B</a></div>
            <div class="fixed-columns"><yt-formatted-string>4:05</yt-formatted-string></div>
            <ytmusic-thumbnail-renderer><img src="https://i.ytimg.com/vi/second/hqdefault.jpg"></ytmusic-thumbnail-renderer>
          </ytmusic-responsive-list-item-renderer>
        </div>
      </ytmusic-playlist-shelf-renderer>
      <ytmusic-shelf-renderer aria-label="Suggestions">
        <ytmusic-responsive-list-item-renderer>
          <yt-formatted-string class="title">Suggested Track</yt-formatted-string>
        </ytmusic-responsive-list-item-renderer>
      </ytmusic-shelf-renderer>
    </body>
  `, `https://music.youtube.com/playlist?list=${playlistId}`);

  const playlist = hooks.parseOpenedPlaylist();
  assert.equal(playlist.id, playlistId);
  assert.equal(playlist.title, 'Fixture playlist');
  assert.equal(playlist.trackCount, 3);
  assert.equal(playlist.tracks.length, 2);
  const trackSummaries = JSON.parse(JSON.stringify(
    playlist.tracks.map(({ title, artist, duration }) => ({ title, artist, duration })),
  ));
  assert.deepEqual(
    trackSummaries,
    [
      { title: 'First Track', artist: 'Artist A', duration: 200 },
      { title: 'Second Track', artist: 'Artist B', duration: 245 },
    ],
  );
  assert.equal(playlist.tracks.some((track) => track.title === 'Suggested Track'), false);
  dom.window.close();
});

test('playlist contract reads the 2026 row layout with column texts and a11y durations', () => {
  // Current builds render `div.flex-column > yt-formatted-string` per column,
  // keep collaborative artists inside one column, and expose the duration as
  // plain `m:ss` text next to an accessibility label.
  const playlistId = 'PLNewLayoutFixture456';
  const { dom, hooks } = createParserFixture(`
    <body>
      <ytmusic-responsive-header-renderer>
        <yt-formatted-string class="title">Modern playlist</yt-formatted-string>
        <div class="second-subtitle">2 songs • 7 minutes</div>
      </ytmusic-responsive-header-renderer>
      <ytmusic-section-list-renderer>
        <ytmusic-playlist-shelf-renderer>
          <div id="contents">
            <ytmusic-responsive-list-item-renderer>
              <div class="flex-columns">
                <div class="title-column">
                  <yt-formatted-string class="title" text="APT."></yt-formatted-string>
                </div>
                <div class="secondary-flex-columns">
                  <div class="flex-column"><yt-formatted-string text="ROSÉ &amp; Bruno Mars"></yt-formatted-string></div>
                  <div class="flex-column"><yt-formatted-string text="rosie"></yt-formatted-string></div>
                </div>
              </div>
              <div class="fixed-columns">
                <yt-formatted-string class="fixed-column" aria-label="2 minutes, 54 seconds" text="2:54"></yt-formatted-string>
              </div>
              <ytmusic-thumbnail-renderer><img src="https://i.ytimg.com/vi/apt/hqdefault.jpg"></ytmusic-thumbnail-renderer>
            </ytmusic-responsive-list-item-renderer>
            <ytmusic-responsive-list-item-renderer>
              <div class="flex-columns">
                <div class="title-column">
                  <yt-formatted-string class="title" text="Night Bus 04"></yt-formatted-string>
                </div>
                <div class="secondary-flex-columns">
                  <div class="flex-column"><yt-formatted-string text="Kite Theory"></yt-formatted-string></div>
                </div>
              </div>
              <div class="fixed-columns">
                <yt-formatted-string class="fixed-column" text="5:18"></yt-formatted-string>
              </div>
            </ytmusic-responsive-list-item-renderer>
          </div>
        </ytmusic-playlist-shelf-renderer>
      </ytmusic-section-list-renderer>
    </body>
  `, `https://music.youtube.com/playlist?list=${playlistId}`);

  const playlist = hooks.parseOpenedPlaylist();
  assert.equal(playlist.id, playlistId);
  assert.equal(playlist.title, 'Modern playlist');
  assert.equal(playlist.trackCount, 2);
  const summaries = JSON.parse(JSON.stringify(
    playlist.tracks.map(({ title, artist, duration }) => ({ title, artist, duration })),
  ));
  assert.deepEqual(summaries, [
    { title: 'APT.', artist: 'ROSÉ & Bruno Mars', duration: 174 },
    { title: 'Night Bus 04', artist: 'Kite Theory', duration: 318 },
  ]);
  assert.equal(hooks.parseSpokenDuration('2 minutes, 54 seconds'), 174);
  assert.equal(hooks.parseSpokenDuration('1 hour, 2 minutes, 3 seconds'), 3723);
  dom.window.close();
});

test('player contract detects an advertisement in both player shells', () => {
  // Live markup (2026-10-07): while an ad is served the "Sponsored" badge is
  // visible and the regular metadata block is hidden. Treating the ad's media
  // element as the song stored a 15-30 second duration for a 3-minute track.
  const withBadge = createParserFixture(`
    <body>
      <ytmusic-player-bar>
        <span class="badge-style-type-ad-stark">Sponsored</span>
        <div class="content-info-wrapper" hidden>
          <yt-formatted-string class="title" text="APT."></yt-formatted-string>
        </div>
        <span class="time-info">0:05 / 0:30</span>
      </ytmusic-player-bar>
    </body>
  `);
  assert.equal(withBadge.hooks.isAdvertisementActive(), true);
  withBadge.dom.window.close();

  const hiddenBadge = createParserFixture(`
    <body>
      <ytmusic-player-bar>
        <span class="badge-style-type-ad-stark" hidden>Sponsored</span>
        <div class="content-info-wrapper">
          <yt-formatted-string class="title" text="APT."></yt-formatted-string>
        </div>
        <span class="time-info">0:42 / 2:54</span>
      </ytmusic-player-bar>
    </body>
  `);
  assert.equal(hiddenBadge.hooks.isAdvertisementActive(), false);
  hiddenBadge.dom.window.close();

  // The modernized player page hides the metadata block the same way.
  const modernShell = createParserFixture(`
    <body>
      <ytmusic-player-controls>
        <div class="content-info-wrapper" hidden></div>
      </ytmusic-player-controls>
    </body>
  `);
  assert.equal(modernShell.hooks.isAdvertisementActive(), true);
  modernShell.dom.window.close();
});

test('playlist contract rejects radio, mix, album, and queue identifiers', () => {
  for (const id of ['RDMM123', 'OLAK5uy_example', 'LM']) {
    const { dom, hooks } = createParserFixture('<body></body>', `https://music.youtube.com/watch?v=x&list=${id}`);
    assert.equal(hooks.playlistIdFromLocation(), '');
    assert.equal(hooks.parseOpenedPlaylist(), null);
    dom.window.close();
  }
});

test('time parser accepts m:ss and h:mm:ss while rejecting malformed values', () => {
  const { dom, hooks } = createParserFixture('<body></body>');
  assert.equal(hooks.parseTime('3:05'), 185);
  assert.equal(hooks.parseTime('1:02:03'), 3723);
  assert.equal(hooks.parseTime('not available'), 0);
  dom.window.close();
});
