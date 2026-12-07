// Store ZIP entries uncompressed. All of the runtime assets and fonts are small.
(() => {
  const encoder = new TextEncoder();
  const table = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let bit = 0; bit < 8; bit++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
    return i >>> 0;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const b of bytes) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function header(size, fields) {
    const buffer = new Uint8Array(size),
      view = new DataView(buffer.buffer);
    for (const [position, value, width] of fields)
      if (width === 4) view.setUint32(position, value, true);
      else view.setUint16(position, value, true);
    return buffer;
  }
  function zip(entries) {
    const contents = [],
      directory = [];
    let offset = 0,
      dirSize = 0;
    for (const [name, data] of entries) {
      const path = encoder.encode(name),
        crc = crc32(data),
        size = data.length;
      const local = header(30, [
        [0, 0x04034b50, 4],
        [4, 20],
        [12, 33],
        [14, crc, 4],
        [18, size, 4],
        [22, size, 4],
        [26, path.length],
      ]);
      const central = header(46, [
        [0, 0x02014b50, 4],
        [4, 20],
        [6, 20],
        [14, 33],
        [16, crc, 4],
        [20, size, 4],
        [24, size, 4],
        [28, path.length],
        [42, offset, 4],
      ]);
      contents.push(local, path, data);
      directory.push(central, path);
      offset += local.length + path.length + size;
      dirSize += central.length + path.length;
    }
    const end = header(22, [
      [0, 0x06054b50, 4],
      [8, entries.length],
      [10, entries.length],
      [12, dirSize, 4],
      [16, offset, 4],
    ]);
    return new Blob([...contents, ...directory, end], { type: "application/zip" });
  }
  const configText = (config) =>
    "// Edit these values, save, then reload the wallpaper.\nwindow.SALAH_CONFIG = " +
    JSON.stringify(config, null, 2) +
    ";\n";
  function save(blob, name) {
    const link = document.createElement("a"),
      url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function exportConfig(config) {
    save(new Blob([configText(config)], { type: "text/javascript" }), "config.js");
  }
  /** Build the wallpaper ZIP. `extras` are additional [path, Uint8Array] entries (custom background). */
  async function bundle(config, extras = []) {
    const entries = Object.entries(window.MIQAT_ASSETS ?? {}).map(([name, encoded]) => [
      name === "wallpaper.html" ? "index.html" : name,
      Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0)),
    ]);
    entries.push(["config.js", encoder.encode(configText(config))]);
    for (const [name, data] of extras) if (!entries.some(([existing]) => existing === name)) entries.push([name, data]);
    return zip(entries);
  }
  window.MiqatExport = {
    config: exportConfig,
    wallpaper: async (config, extras) => save(await bundle(config, extras), "miqat-wallpaper.zip"),
    bundle,
    save,
  };
})();
