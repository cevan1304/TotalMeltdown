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
    canvas.inert = portrait.matches;
    pauseGame?.(portrait.matches);
    updateFullscreenButtons();
    if (!portrait.matches && phase === 'playing') canvas.focus();
  }

  window.totalMeltdownLauncher = {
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
    status.textContent = 'Hru sa nepodarilo spustiť. ' + (error?.message || '');
    updateOrientation();
    console.error(error);
  }

  function armTimeout() {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => fail(new Error('Načítavanie trvá príliš dlho.')), 120000);
  }

  async function fetchAsset(name) {
    const response = await fetch(new URL('assets/' + name, document.baseURI));
    if (!response.ok) throw new Error('Chýba súbor assets/' + name + ' (HTTP ' + response.status + ').');
    return response;
  }

  async function downloadPack(pack) {
    const response = await fetchAsset(pack.file);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== pack.bytes || bytes.length < 4 || new DataView(bytes.buffer).getUint32(0, true) !== 0x43504447) {
      throw new Error('Súbor ' + pack.file + ' je neúplný alebo poškodený.');
    }
    if (globalThis.crypto?.subtle) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const checksum = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
      if (checksum !== pack.sha256) throw new Error('Súbor ' + pack.file + ' má nesprávnu verziu.');
    }
    return bytes;
  }

  async function loadPack() {
    const [manifestResponse, layoutResponse] = await Promise.all([
      fetchAsset('packs.json?v=2'), fetchAsset('pack-layout.bin?v=2'),
    ]);
    const manifest = await manifestResponse.json();
    const layout = new Uint8Array(await layoutResponse.arrayBuffer());
    const {size, base, directory, packs} = manifest;
    if (!Number.isSafeInteger(size) || size <= 0 || !Array.isArray(packs) || packs.length === 0 ||
        base < 40 || directory < base || base + size - directory !== layout.byteLength) {
      throw new Error('Index herných dát je poškodený.');
    }
    const reconstructed = new Uint8Array(size);
    reconstructed.set(layout.subarray(0, base));
    reconstructed.set(layout.subarray(base), directory);
    const queue = [...packs].sort((a, b) => b.bytes - a.bytes);
    const downloadSize = queue.reduce((total, pack) => total + pack.bytes, 0);
    let loaded = 0;

    async function worker() {
      while (queue.length && phase !== 'failed') {
        const pack = queue.shift();
        const contents = await downloadPack(pack);
        if (phase === 'failed') return;
        for (const [source, target, length] of pack.ranges) {
          if (source < base || source + length > contents.length || target < base || target + length > directory) {
            throw new Error('Neplatný index balíka ' + pack.file + '.');
          }
          reconstructed.set(contents.subarray(source, source + length), target);
        }
        loaded += pack.bytes;
        progress.value = Math.floor(100 * loaded / downloadSize);
        armTimeout();
      }
    }

    await Promise.all(Array.from({length: 4}, worker));
    if (phase !== 'failed') engine.copyToFS('/index.pck', reconstructed.buffer);
  }

  async function prepare() {
    try {
      if (typeof DecompressionStream === 'undefined' || !Engine.isWebGLAvailable(2)) {
        throw new Error('Prehliadač musí podporovať WebGL 2 a gzip.');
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
    status.textContent = 'Spúšťam intro…';
    canvas.hidden = false;
    armTimeout();
    try {
      await engine.start({args: ['--main-pack', '/index.pck']});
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
  retry.addEventListener('click', () => location.reload());
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('unhandledrejection', event => {
    if (phase !== 'playing' || event.reason instanceof WebAssembly.RuntimeError) fail(event.reason);
  });
  window.addEventListener('error', event => {
    if (phase !== 'playing' || event.error instanceof WebAssembly.RuntimeError) fail(event.error);
  });
  updateOrientation();
  prepare();
})();
