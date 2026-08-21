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
