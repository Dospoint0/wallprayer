(() => {
  const paths = {
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    studio: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
    book: '<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2zM12 6v14"/>',
    expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    mountain: '<path d="m2 19 7-12 4 7 3-5 6 10H2Zm5-9 2 2 2-2"/><circle cx="17" cy="5" r="1.5"/>',
    sliders:
      '<path d="M4 6h8m4 0h4M4 12h2m4 0h10M4 18h10m4 0h2"/><circle cx="14" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
    palette:
      '<path d="M12 3a9 9 0 1 0 0 18c2 0 3-1 2-3s0-3 2-3h2c2 0 3-2 3-4 0-5-4-8-9-8Z"/><path d="M7 11h.02M10 7h.02m5 1h.02" stroke-width="3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    braces:
      '<path d="M8 3H6v6c0 2-2 3-3 3 1 0 3 1 3 3v6h2m8-18h2v6c0 2 2 3 3 3-1 0-3 1-3 3v6h-2"/>',
    reset: '<path d="M4 5v6h6M4 11a8 8 0 1 1 1 7"/>',
    target:
      '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    close: '<path d="m5 5 14 14M19 5 5 19"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  };
  window.salahIcon = (name) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || "") +
    "</svg>";
  window.fillSalahIcons = (root) =>
    root.querySelectorAll("[data-icon]").forEach((el) => {
      el.innerHTML = salahIcon(el.dataset.icon);
    });
})();
