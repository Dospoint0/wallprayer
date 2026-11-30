/* Phase photographs from Wikimedia Commons. Each source page records the NPS
   photographer and public-domain status. The illustrated landscape is local. */
(() => {
  const phases = {
    fajr: {
      file: 'Denali, seen from Wonder Lake, around 2-30 am. (2701cb23-1071-4701-a4b6-09ffe990e291).jpg', author: 'NPS / Mary Lewandowski',
      sky: ['#172537', '#59506a', '#c58f84'], rock: ['#726578', '#18212d'], stars: 0.55, sun: false
    },
    sunrise: {
      file: 'Morning Light on Dunes (50365974052).jpg', author: 'NPS / Patrick Myers',
      sky: ['#38465a', '#a28188', '#efbb8e'], rock: ['#8d7376', '#242c36'], stars: 0.13, sun: true
    },
    dhuhr: {
      file: 'Mesquite Flat Sand Dunes.jpg', author: 'National Park Service',
      sky: ['#294653', '#6f9299', '#b9b4a0'], rock: ['#858882', '#25363a'], stars: 0, sun: false
    },
    asr: {
      file: 'Evening Light on Dunes, Early Summer (52135598349).jpg', author: 'NPS / Patrick Myers',
      sky: ['#384957', '#8e8580', '#cfab82'], rock: ['#94806d', '#2c3131'], stars: 0, sun: true
    },
    maghrib: {
      file: 'Sunset over the Dunes (53849501124).jpg', author: 'NPS / Patrick Myers',
      sky: ['#2d3449', '#946775', '#e9a776'], rock: ['#947887', '#262533'], stars: 0.17, sun: true
    },
    isha: {
      file: 'Milky Way over Dunes (41586295991).jpg', author: 'NPS / Patrick Myers',
      sky: ['#101a30', '#293950', '#786879'], rock: ['#55536a', '#101d29'], stars: 1, sun: false
    }
  };

  const active = new WeakMap();
  const illustrations = new Map();
  const photographs = new Map();
  const width = 1200;
  const height = 540;

  function random(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  const seeded = random(962);
  const noiseTable = Float32Array.from({length: 256 * 256}, seeded);
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = t => Math.min(1, Math.max(0, t));
  const smooth = t => t * t * (3 - 2 * t);
  const rgb = hex => hex.slice(1).match(/../g).map(value => parseInt(value, 16));

  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const tx = smooth(x - ix), ty = smooth(y - iy);
    const row = (iy & 255) << 8, next = ((iy + 1) & 255) << 8;
    const left = ix & 255, right = (ix + 1) & 255;
    return mix(mix(noiseTable[row + left], noiseTable[row + right], tx),
               mix(noiseTable[next + left], noiseTable[next + right], tx), ty);
  }

  function relief(x, y) {
    return noise(x, y) * 0.56 + noise(x * 2.17, y * 2.17) * 0.26
      + noise(x * 4.61, y * 4.61) * 0.12 + noise(x * 10.13, y * 10.13) * 0.06;
  }

  const ridges = [
    // Horizon height, mountain relief, texture scale, distance from viewpoint.
    [0.61, 0.15, 8, 0.04], [0.67, 0.22, 4, 0.17], [0.76, 0.32, 4.8, 0.32],
    [0.80, 0.25, 3.2, 0.50], [0.91, 0.33, 3.4, 0.70], [1.10, 0.43, 2.5, 0.91]
  ];

  function illustration(key) {
    if (illustrations.has(key)) return illustrations.get(key);
    const phase = phases[key];
    const [zenith, mid, horizon] = phase.sky.map(rgb);
    const [far, near] = phase.rock.map(rgb);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const bitmap = ctx.createImageData(width, height);
    const pixels = bitmap.data;
    const grain = random(35923);
    const sunX = 0.46, sunY = key === 'asr' ? 0.25 : 0.49;

    // Scattered cloud banks and airborne dust above the distant ridgeline.
    for (let y = 0; y < height; y++) {
      const v = y / height;
      const skyBlend = smooth(clamp(v / 0.38));
      const haze = smooth(clamp((v - 0.25) / 0.39));
      const sky = zenith.map((c, i) => mix(mix(c, mid[i], skyBlend), horizon[i], haze));
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const distance = Math.hypot((u - sunX) * width / height, v - sunY);
        const glow = Math.max(0, 1 - distance / 0.45);
        const clouds = relief(u * 3.2 + v * 2.7, v * 24 + 17.4);
        const veil = Math.max(0, clouds - 0.53) * Math.max(0, 1 - Math.abs(v - 0.35) / 0.39);
        const brightness = glow * glow * (phase.sun ? 22 : 9) + veil * 37 + (grain() - 0.5) * 4;
        const i = (x + y * width) * 4;
        pixels[i] = sky[0] + brightness;
        pixels[i + 1] = sky[1] + brightness * 0.84;
        pixels[i + 2] = sky[2] + brightness * 0.69;
        pixels[i + 3] = 255;
      }
    }

    ctx.putImageData(bitmap, 0, 0);
    if (phase.sun) {
      ctx.fillStyle = 'rgba(255,221,173,.75)';
      ctx.beginPath();
      ctx.arc(sunX * width, sunY * height, height * 0.014, 0, 2 * Math.PI);
      ctx.fill();
    }
    const stars = random(4249);
    for (let i = 0; i < 320 * phase.stars; i++) {
      const x = stars() * width, y = stars() * height * 0.47;
      const opacity = (0.22 + stars() * 0.62) * (1 - y / (height * 0.55)) * phase.stars;
      ctx.fillStyle = 'rgba(233,235,226,' + opacity + ')';
      ctx.fillRect(x, y, i % 11 === 0 ? 1.7 : 1, i % 11 === 0 ? 1.7 : 1);
    }
    // Draw only the visible face of each range. Warped coordinates and
    // directional derivatives give the slopes gullies and asymmetric light.
    const terrain = ctx.getImageData(0, 0, width, height);
    const data = terrain.data;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      let bottom = height;
      for (let layer = ridges.length - 1; layer >= 0; layer--) {
        const [base, amplitude, frequency, depth] = ridges[layer];
        const seed = 33.8 + layer * 12.7;
        const edge = 0.65 + 0.65 * Math.abs(u - 0.5);
        const major = relief(u * frequency + 4, seed);
        const erosion = relief(u * 43, seed + 9) * 0.13 + noise(u * 135, seed) * 0.025;
        const ridgeY = Math.round(height * (base - amplitude * (major + erosion) * edge));
        const stone = far.map((c, i) => mix(c, near[i], depth));
        for (let y = Math.max(0, ridgeY); y < bottom; y++) {
          const fall = (y - ridgeY) / height;
          const wx = u * (18 + depth * 5) + fall * (9 * Math.sin(major * 17) - 4);
          const wy = fall * 6 + seed;
          const face = noise(wx, wy);
          const light = (noise(wx + 0.045, wy) - face) * 85;
          const flutes = noise(wx * 5.1 + face * 2.8, wy * 2.4);
          const shade = 5 + light + (flutes - 0.5) * 8 - fall * 55 + (grain() - 0.5) * 5;
          const i = (x + y * width) * 4;
          data[i] = stone[0] + shade;
          data[i + 1] = stone[1] + shade * 0.92;
          data[i + 2] = stone[2] + shade * 0.88;
        }
        bottom = Math.min(bottom, ridgeY);
      }
    }
    ctx.putImageData(terrain, 0, 0);
    illustrations.set(key, canvas);
    return canvas;
  }

  async function photoUrl(phase) {
    if (photographs.has(phase.file)) return photographs.get(phase.file);
    const query = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', origin: '*', prop: 'imageinfo',
      iiprop: 'url', iiurlwidth: '1280', titles: 'File:' + phase.file
    });
    const response = await fetch('https://commons.wikimedia.org/w/api.php?' + query, {credentials: 'omit'});
    if (!response.ok) throw new Error('Photo lookup failed');
    const payload = await response.json();
    const info = payload.query?.pages?.[0]?.imageinfo?.[0];
    const url = new URL(info?.thumburl || info?.url);
    if (url.origin !== 'https://upload.wikimedia.org') throw new Error('Unexpected photo host');
    photographs.set(phase.file, url.href);
    return url.href;
  }

  function mount(container, eventName, mode = 'adaptive') {
    const key = String(eventName || '').toLowerCase();
    const phaseKey = Object.hasOwn(phases, key) ? key : 'fajr';
    const id = mode === 'black' ? 'black' : phaseKey;
    if (active.get(container)?.id === id) return;
    const state = {id};
    active.set(container, state);
    container.replaceChildren();
    container.style.background = '#000';
    if (mode === 'black') return;

    const phase = phases[phaseKey];
    container.style.background = 'linear-gradient(' + phase.sky.join(',') + ')';
    const backdropStyle = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;';
    const artwork = illustration(phaseKey);
    if (artwork) {
      const copy = document.createElement('canvas');
      copy.width = width;
      copy.height = height;
      copy.style.cssText = backdropStyle;
      copy.setAttribute('aria-hidden', 'true');
      copy.getContext('2d').drawImage(artwork, 0, 0);
      container.append(copy);
    }

    photoUrl(phase).then(url => {
      if (active.get(container) !== state) return;
      const img = new Image();
      img.alt = '';
      img.title = phase.file + ' — ' + phase.author + ' / Wikimedia Commons';
      img.style.cssText = backdropStyle + 'filter:brightness(.72) saturate(.75);';
      img.onload = () => {
        if (active.get(container) === state) container.replaceChildren(img);
      };
      img.src = url;
    }).catch(() => { /* Keep the locally rendered panorama. */ });
  }

  window.SalahLandscape = Object.freeze({mount});
})();
