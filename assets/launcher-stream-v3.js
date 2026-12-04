(() => {
  const canvas = document.querySelector('#canvas');
  const entry = document.querySelector('#entry');
  const rotate = document.querySelector('#rotate');
  const status = document.querySelector('#status');
  const progress = document.querySelector('#progress');
  const playIntro = document.querySelector('#play-intro');
  const retry = document.querySelector('#retry');
  const rotateFullscreen = document.querySelector('#rotate-fullscreen');
  const introFullscreen = document.querySelector('#intro-fullscreen');
  const portrait = matchMedia('(orientation: portrait)');
  let phase = 'loading';
  let engine;
  let pauseGame;
  let showingIntro = false;
  let watchdog;
  let streamManifest;
  let inlineData;
  let foreground;
  let language = 'sk';
  try {
    if (localStorage.getItem('total-meltdown-language') === 'en') language = 'en';
  } catch {
    // Storage can be disabled. The game language still works for this session.
  }
  const phrases = {
    loading: ['Načítavam hru…', 'Loading the game…'],
    starting: ['Spúšťam intro…', 'Starting the intro…'],
    intro: ['Spustiť intro', 'Play intro'],
    retry: ['Načítať znova', 'Reload'],
    rotate: ['Otoč mobil na šírku', 'Turn your phone sideways'],
    fullscreen: ['Celá obrazovka', 'Fullscreen'],
    progress: ['Načítavanie hry', 'Loading the game'],
    failure: ['Hru sa nepodarilo spustiť.', 'The game could not start.'],
    timeout: ['Načítavanie trvá príliš dlho.', 'Loading took too long.'],
    webgl: ['Prehliadač musí podporovať WebGL 2 a gzip.', 'The browser must support WebGL 2 and gzip.'],
    checksum: ['Dáta majú inú kontrolnú sumu.', 'The data checksum does not match.'],
    source: ['Neplatný zdroj dát.', 'Invalid data source.'],
    range: ['Neplatný rozsah dát.', 'Invalid data range.'],
    packIndex: ['Neplatný index balíka.', 'Invalid pack index.'],
    packHeader: ['Poškodená hlavička balíka.', 'Corrupt pack header.'],
    inline: ['Neúplné lokálne dáta.', 'Incomplete local data.'],
    manifest: ['Neplatný zoznam kapitol.', 'Invalid chapter manifest.'],
  };
  const phrase = key => phrases[key][language === 'en' ? 1 : 0];

  function updateLanguage() {
    document.documentElement.lang = language;
    status.textContent = phrase(phase === 'starting' ? 'starting' : 'loading');
    document.querySelector('#rotate-message').textContent = phrase('rotate');
    playIntro.textContent = phrase('intro');
    retry.textContent = phrase('retry');
    rotateFullscreen.textContent = phrase('fullscreen');
    introFullscreen.textContent = phrase('fullscreen');
    progress.setAttribute('aria-label', phrase('progress'));
  }
  const downloadedPacks = new Set();
  const packJobs = new Map();
  const chapterPanel = document.querySelector('#chapter-loading');
  const chapterStatus = document.querySelector('#chapter-status');
  const chapterProgress = document.querySelector('#chapter-progress');
  const chapterRetry = document.querySelector('#chapter-retry');

  function updateFullscreenButtons() {
    const available = document.fullscreenEnabled && !document.fullscreenElement;
    rotateFullscreen.hidden = !available;
    introFullscreen.hidden = !available || !showingIntro || portrait.matches;
  }

  async function fullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    } catch {
      // A regular browser tab still fills its visible area if fullscreen is denied.
    } finally {
      updateFullscreenButtons();
    }
  }

  function updateOrientation() {
    rotate.hidden = !portrait.matches || phase === 'failed';
    entry.inert = !rotate.hidden;
    canvas.inert = portrait.matches || Boolean(foreground);
    pauseGame?.(portrait.matches || Boolean(foreground));
    updateFullscreenButtons();
    if (!canvas.inert && phase === 'playing') canvas.focus();
  }

  window.totalMeltdownLauncher = {
    get language() {
      return language;
    },
    setLanguage(value) {
      if (value !== 'sk' && value !== 'en') return;
      language = value;
      try {
        localStorage.setItem('total-meltdown-language', value);
      } catch {
        // Keep the selected language in memory.
      }
      updateLanguage();
    },
    toggleFullscreen() {
      if (document.fullscreenElement) {
        return document.exitFullscreen().catch(() => {});
      }
      return fullscreen();
    },
    introStarted() {
      showingIntro = true;
      updateFullscreenButtons();
    },
    introEnded() {
      showingIntro = false;
      updateFullscreenButtons();
    },
    registerOrientation(callback) {
      pauseGame = callback;
      updateOrientation();
    },
    chapterFor,
    prefetchNext,
    requestChapter,
    chapterReady(chapter) {
      if (foreground?.chapter !== chapter) return;
      foreground = undefined;
      chapterPanel.hidden = true;
      queueMicrotask(updateOrientation);
    },
    chapterMountFailed(chapter) {
      if (foreground?.chapter !== chapter) return;
      for (const pack of streamManifest.chapters[chapter]) downloadedPacks.delete(pack);
      showChapterError();
    },
  };

  function fail(error) {
    if (phase === 'failed') return;
    clearTimeout(watchdog);
    phase = 'failed';
    showingIntro = false;
    canvas.hidden = true;
    entry.hidden = false;
    progress.hidden = true;
    playIntro.hidden = true;
    retry.hidden = false;
    status.hidden = false;
    status.textContent = phrase('failure') + ' ' + (error?.message || '');
    updateOrientation();
    console.error(error);
  }

  function armTimeout() {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => fail(new Error(phrase('timeout'))), 120000);
  }

  async function fetchAsset(name, headers) {
    const response = await fetch(new URL('assets/' + name, document.baseURI), {headers, signal: AbortSignal.timeout?.(90000)});
    if (!response.ok) throw new Error((language === 'en' ? 'Missing file assets/' : 'Chýba súbor assets/') + name + ' (HTTP ' + response.status + ').');
    return response;
  }

  function chapterFor(path, screen) {
    if (path === 'res://resistance.tscn' && screen >= 40) return '40-48';
    return streamManifest?.routes[path] || '';
  }

  const nextChapter = {
    '01-05': '06-10', '06-10': '11-14', '11-14': '15-20',
    '15-20': '21-25', '21-25': '26-30', '26-30': '31-39',
    '31-39': '40-48', '40-48': '49',
  };

  async function checkDigest(bytes, expected) {
    if (!globalThis.crypto?.subtle) return;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const actual = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
    if (actual !== expected) throw new Error(phrase('checksum'));
  }

  function decode64(value) {
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
  }

  async function copyFromDonor(filename, requests, output) {
    const donor = streamManifest.donors[filename];
    if (!donor || !/^[a-z0-9-]+\.pck$/.test(filename)) throw new Error(phrase('source'));
    let full;
    for (const [start, end, copies] of requests) {
      let data;
      if (full) {
        data = full.subarray(start, end + 1);
      } else {
        const entire = start === 0 && end + 1 === donor.bytes;
        const response = await fetchAsset(filename, entire ? undefined : {Range: 'bytes=' + start + '-' + end});
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (response.status === 200 && bytes.length === donor.bytes) {
          full = bytes;
          data = full.subarray(start, end + 1);
        } else if (response.status === 206 && bytes.length === end - start + 1 &&
            response.headers.get('Content-Range') === 'bytes ' + start + '-' + end + '/' + donor.bytes) {
          data = bytes;
        } else {
          throw new Error(language === 'en' ? 'Incomplete or outdated pack: ' + filename + '.' : 'Balík ' + filename + ' je neúplný alebo má inú verziu.');
        }
      }
      for (const [source, target, length] of copies) {
        if (source < 0 || target < 0 || length < 0 || source + length > data.length ||
            target + length > output.length) {
          throw new Error(phrase('range'));
        }
        output.set(data.subarray(source, source + length), target);
      }
    }
  }

  function stagePack(name) {
    if (downloadedPacks.has(name)) return Promise.resolve('/' + name);
    if (packJobs.has(name)) return packJobs.get(name);
    const job = (async () => {
      const pack = streamManifest.packs[name];
      if (!pack || !/^[a-z0-9-]+\.pck$/.test(name) ||
          !Number.isSafeInteger(pack.bytes) || pack.bytes < 112) {
        throw new Error(phrase('packIndex'));
      }
      const contents = new Uint8Array(pack.bytes);
      const header = decode64(pack.header);
      const directory = decode64(pack.directory);
      if (header.length !== 112 || new DataView(header.buffer).getUint32(0, true) !== 0x43504447 ||
          new DataView(header.buffer).getBigUint64(32, true) !== BigInt(pack.bytes - directory.length)) {
        throw new Error(phrase('packHeader'));
      }
      contents.set(header);
      contents.set(directory, pack.bytes - directory.length);
      for (const [target, offset, length] of pack.inline) {
        if (offset < 0 || length < 0 || offset + length > inlineData.length) {
          throw new Error(phrase('inline'));
        }
        contents.set(inlineData.subarray(offset, offset + length), target);
      }
      const queue = Object.entries(pack.reads);
      async function worker() {
        let task;
        while ((task = queue.shift())) {
          await copyFromDonor(task[0], task[1], contents);
        }
      }
      await Promise.all(Array.from({length: Math.min(6, queue.length)}, worker));
      await checkDigest(contents, pack.sha256);
      engine.copyToFS('/' + name, contents.buffer);
      downloadedPacks.add(name);
      return '/' + name;
    })().finally(() => packJobs.delete(name));
    packJobs.set(name, job);
    return job;
  }

  const speculative = new Set();
  function prefetchNext(chapter) {
    const next = nextChapter[chapter];
    if (!next || speculative.has(next)) return;
    if (navigator.connection?.saveData) return;
    speculative.add(next);
    (async () => {
      for (const pack of streamManifest.chapters[next]) {
        if (foreground && foreground.chapter !== next) {
          speculative.delete(next);
          return;
        }
        await stagePack(pack);
      }
    })().catch(() => speculative.delete(next));
  }

  function requestChapter(chapter, language, callback) {
    if (foreground || !streamManifest.chapters[chapter]) return;
    foreground = {chapter, language, callback};
    chapterPanel.hidden = false;
    queueMicrotask(() => {
      updateOrientation();
      runChapterDownload();
    });
  }

  function showChapterError() {
    const english = foreground.language === 'en';
    chapterStatus.textContent = english ? 'The next part could not be loaded.' : 'Ďalšiu časť sa nepodarilo načítať.';
    chapterProgress.hidden = true;
    chapterRetry.textContent = english ? 'Try again' : 'Skúsiť znova';
    chapterRetry.hidden = false;
    if (!portrait.matches) chapterRetry.focus();
  }

  async function runChapterDownload() {
    if (!foreground) return;
    const {chapter, language, callback} = foreground;
    const title = chapter === 'test' ? '' : ' ' + chapter;
    chapterStatus.textContent = language === 'en' ? 'Loading part' + title + '…' : 'Načítavam časť' + title + '…';
    chapterProgress.hidden = false;
    chapterProgress.setAttribute('aria-label', language === 'en' ? 'Loading part' : 'Načítavanie kapitoly');
    chapterRetry.hidden = true;
    try {
      const paths = [];
      for (const pack of streamManifest.chapters[chapter]) paths.push(await stagePack(pack));
      callback(chapter, JSON.stringify(paths));
    } catch (error) {
      console.error(error);
      showChapterError();
    }
  }

  async function loadPack() {
    const [manifestResponse, inlineResponse] = await Promise.all([
      fetchAsset('stream-reuse-v3.json'), fetchAsset('stream-code-v3.bin'),
    ]);
    streamManifest = await manifestResponse.json();
    if (!streamManifest.boot || !streamManifest.chapters || !streamManifest.routes ||
        !streamManifest.donors || !streamManifest.inline) {
      throw new Error(phrase('manifest'));
    }
    inlineData = new Uint8Array(await inlineResponse.arrayBuffer());
    if (inlineData.length !== streamManifest.inline.bytes) throw new Error(phrase('inline'));
    await checkDigest(inlineData, streamManifest.inline.sha256);
    progress.removeAttribute('value');
    await stagePack(streamManifest.boot);
  }

  async function prepare() {
    try {
      if (typeof DecompressionStream === 'undefined' || !Engine.isWebGLAvailable(2)) {
        throw new Error(phrase('webgl'));
      }
      armTimeout();
      engine = new Engine({
        executable: 'index',
        canvas,
        focusCanvas: false,
        canvasResizePolicy: 2,
        persistentPaths: [],
        fileSizes: {'index.wasm': 37700666},
        onExit(code) {
          if (code === 0 && phase === 'playing') location.reload();
          else fail(new Error('Godot ' + code));
        },
      });
      await engine.init('index');
      if (phase === 'failed') return;
      armTimeout();
      await loadPack();
      if (phase === 'failed') return;
      clearTimeout(watchdog);
      phase = 'ready';
      progress.hidden = true;
      status.hidden = true;
      playIntro.hidden = false;
      updateOrientation();
    } catch (error) {
      fail(error);
    }
  }

  async function launch() {
    if (phase !== 'ready' || portrait.matches) return;
    phase = 'starting';
    void fullscreen();
    playIntro.hidden = true;
    status.hidden = false;
    status.textContent = phrase('starting');
    canvas.hidden = false;
    armTimeout();
    try {
      await engine.start({args: ['--main-pack', '/' + streamManifest.boot]});
      if (phase === 'failed') return;
      clearTimeout(watchdog);
      phase = 'playing';
      entry.hidden = true;
      updateOrientation();
    } catch (error) {
      fail(error);
    }
  }

  portrait.addEventListener('change', updateOrientation);
  document.addEventListener('fullscreenchange', updateFullscreenButtons);
  rotateFullscreen.addEventListener('click', fullscreen);
  introFullscreen.addEventListener('click', async () => {
    await fullscreen();
    canvas.focus();
  });
  playIntro.addEventListener('click', launch);
  chapterRetry.addEventListener('click', runChapterDownload);
  retry.addEventListener('click', () => location.reload());
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('unhandledrejection', event => {
    if (phase !== 'playing' || event.reason instanceof WebAssembly.RuntimeError) fail(event.reason);
  });
  window.addEventListener('error', event => {
    if (phase !== 'playing' || event.error instanceof WebAssembly.RuntimeError) fail(event.error);
  });
  updateLanguage();
  updateOrientation();
  prepare();
})();
