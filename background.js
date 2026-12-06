/* Each Wikimedia Commons file page records its photographer and public-domain status. */
(() => {
  const phases = {
    fajr: {
      file: "Denali, seen from Wonder Lake, around 2-30 am. (2701cb23-1071-4701-a4b6-09ffe990e291).jpg",
      author: "NPS / Mary Lewandowski",
      sky: ["#172537", "#59506a", "#c58f84"],
    },
    sunrise: {
      file: "Morning Light on Dunes (50365974052).jpg",
      author: "NPS / Patrick Myers",
      sky: ["#38465a", "#a28188", "#efbb8e"],
    },
    dhuhr: {
      file: "Mesquite Flat Sand Dunes.jpg",
      author: "National Park Service",
      sky: ["#294653", "#6f9299", "#b9b4a0"],
    },
    asr: {
      file: "Evening Light on Dunes, Early Summer (52135598349).jpg",
      author: "NPS / Patrick Myers",
      sky: ["#384957", "#8e8580", "#cfab82"],
    },
    maghrib: {
      file: "Sunset over the Dunes (53849501124).jpg",
      author: "NPS / Patrick Myers",
      sky: ["#2d3449", "#946775", "#e9a776"],
    },
    isha: {
      file: "Milky Way over Dunes (41586295991).jpg",
      author: "NPS / Patrick Myers",
      sky: ["#101a30", "#293950", "#786879"],
    },
  };

  const active = new WeakMap();
  const photographs = new Map();

  async function photoUrl(phase) {
    if (photographs.has(phase.file)) return photographs.get(phase.file);
    const query = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      origin: "*",
      prop: "imageinfo",
      iiprop: "url",
      iiurlwidth: "1280",
      titles: "File:" + phase.file,
    });
    const response = await fetch("https://commons.wikimedia.org/w/api.php?" + query, {
      credentials: "omit",
    });
    if (!response.ok) throw new Error("Photo lookup failed");
    const payload = await response.json();
    const info = payload.query?.pages?.[0]?.imageinfo?.[0];
    const url = new URL(info?.thumburl || info?.url);
    if (url.origin !== "https://upload.wikimedia.org") throw new Error("Unexpected photo host");
    photographs.set(phase.file, url.href);
    return url.href;
  }

  function mount(container, eventName, mode = "adaptive-local") {
    const key = String(eventName || "").toLowerCase();
    const phaseKey = Object.hasOwn(phases, key) ? key : "isha";
    const id = mode === "black" || mode === "courtyard" ? mode : mode + ":" + phaseKey;
    if (active.get(container)?.id === id) return;
    const state = { id };
    active.set(container, state);
    container.replaceChildren();
    container.style.removeProperty("background");
    if (mode === "black" || mode === "courtyard") return;

    const phase = phases[phaseKey];
    container.style.background = "linear-gradient(" + phase.sky.join(",") + ")";
    if (mode !== "adaptive") return;
    const backdropStyle =
      "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;";
    photoUrl(phase)
      .then((url) => {
        if (active.get(container) !== state) return;
        const img = new Image();
        img.alt = "";
        img.title = phase.file + " — " + phase.author + " / Wikimedia Commons";
        img.style.cssText = backdropStyle + "filter:brightness(.72) saturate(.75);";
        img.onload = () => {
          if (active.get(container) === state) container.replaceChildren(img);
        };
        img.src = url;
      })
      .catch(() => {
        /* Keep the phase gradient. */
      });
  }

  window.SalahLandscape = Object.freeze({ mount });
})();
