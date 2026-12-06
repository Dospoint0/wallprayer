import type { Language, Reminder } from "./index";

const COPY = {
  en: { close: "Close", pin: "Pin this reminder", unpin: "Unpin reminder", pinned: "Pinned", grade: "Sahih", quran: "Quran verse",
    by: "graded by", times: (n: string) => "Repeat " + n + " times" },
  ar: { close: "إغلاق", pin: "تثبيت هذا التذكير", unpin: "إلغاء تثبيت التذكير", pinned: "مثبّت", grade: "صحيح", quran: "آية قرآنية",
    by: "صححه", times: (n: string) => "التكرار: " + n + " مرات" },
} as const;

function citation(item: Reminder, language: Language) {
  const copy = COPY[language];
  const grade = item.grading.level === "quran" ? copy.quran : copy.grade;
  const grader = item.grading.by?.[language];
  return item.source[language] + " · " + grade + (grader ? " (" + grader + ")" : "");
}

/** Compact wallpaper excerpt with a keyboard-accessible bilingual reading view. */
export function mountReminderCard(root: HTMLElement, clock: HTMLElement, onPin: (id: string | null) => void) {
  root.insertAdjacentHTML("beforeend", `
    <aside class="wall-reminder" data-led-widget="reminder" hidden>
      <button class="reminder-open" type="button" aria-haspopup="dialog">
        <span class="reminder-preview"><span class="reminder-excerpt" data-led="text"></span><span class="reminder-source" data-led="text"></span></span>
        <span class="reminder-chevron" dir="ltr" aria-hidden="true" data-led="text">›</span>
      </button>
    </aside>
    <dialog class="reminder-dialog">
      <header class="reminder-dialog-header"><h2></h2><button class="reminder-close" type="button"></button></header>
      <blockquote class="reminder-arabic" dir="rtl" lang="ar"></blockquote>
      <p class="reminder-transliteration" dir="ltr" lang="en"></p>
      <p class="reminder-english" dir="ltr" lang="en"></p>
      <p class="reminder-repeat"></p>
      <p class="reminder-notes"></p>
      <div class="reminder-dialog-footer"><a target="_blank" rel="noopener noreferrer"></a><button class="reminder-pin" type="button" aria-pressed="false"></button></div>
      <p class="reminder-grader" hidden></p>
      <p class="reminder-related" hidden><a target="_blank" rel="noopener noreferrer"></a></p>
    </dialog>
  `);
  const panel = root.querySelector<HTMLElement>(".wall-reminder")!;
  clock.after(panel);
  const dialog = root.querySelector<HTMLDialogElement>(".reminder-dialog")!;
  const open = panel.querySelector<HTMLButtonElement>("button")!;
  const close = dialog.querySelector<HTMLButtonElement>(".reminder-close")!;
  const pin = dialog.querySelector<HTMLButtonElement>(".reminder-pin")!;
  const source = dialog.querySelector<HTMLAnchorElement>(".reminder-dialog-footer a")!;
  const related = dialog.querySelector<HTMLAnchorElement>(".reminder-related a")!;
  let shown: Reminder | null = null;
  let lang: Language = "en";
  let pinId: string | null = null;
  let decimal = new Intl.NumberFormat("en");
  let key = "";
  const write = (container: Element, selector: string, text: string) => {
    const element = container.querySelector<HTMLElement>(selector)!;
    if (element.textContent !== text) element.textContent = text;
    return element;
  };

  function syncPin(id: string | null) {
    if (!shown) return;
    pinId = id;
    const pinned = shown.id === pinId;
    const copy = COPY[lang];
    const label = pinned ? copy.unpin : copy.pin;
    if (pin.textContent !== label) {
      pin.textContent = label;
      pin.setAttribute("aria-pressed", String(pinned));
    }
    const count = shown.repeatCount ? " · " + copy.times(decimal.format(shown.repeatCount)) : "";
    write(panel, ".reminder-source", citation(shown, lang) + count + (pinned ? " · " + copy.pinned : ""));
  }

  open.onclick = () => dialog.showModal();
  close.onclick = () => dialog.close();
  pin.onclick = () => {
    if (shown) onPin(shown.id === pinId ? null : shown.id);
  };

  return {
    get reading() { return dialog.open; },
    syncPin,
    update(item: Reminder | null, language: Language, pinnedId: string | null, digits: "latn" | "arab") {
      const nextKey = JSON.stringify([item?.id, language, pinnedId, digits]);
      if (key === nextKey) return;
      key = nextKey;
      shown = item;
      panel.hidden = !item;
      root.toggleAttribute("data-reminder-visible", !!item);
      if (!item) {
        if (dialog.open) dialog.close();
        return;
      }

      lang = language;
      decimal = new Intl.NumberFormat(language, { numberingSystem: digits });
      const copy = COPY[lang];
      panel.lang = dialog.lang = lang;
      panel.dir = dialog.dir = lang === "ar" ? "rtl" : "ltr";
      const excerpt = lang === "ar" ? item.arabic : item.translation.en;
      write(panel, ".reminder-excerpt", excerpt.length <= (lang === "ar" ? 64 : 78) ? excerpt : item.title[lang]);
      write(panel, ".reminder-chevron", lang === "ar" ? "‹" : "›");
      open.setAttribute("aria-label", item.title[lang] + " · " + citation(item, lang));
      dialog.setAttribute("aria-label", item.title[lang]);
      write(dialog, "h2", item.title[lang]);
      write(dialog, ".reminder-arabic", item.arabic);
      write(dialog, ".reminder-english", item.translation.en);
      write(dialog, ".reminder-transliteration", item.transliteration ?? "").hidden = !item.transliteration;
      write(dialog, ".reminder-repeat", item.repeatCount ? copy.times(decimal.format(item.repeatCount)) : "").hidden = !item.repeatCount;
      write(dialog, ".reminder-notes", item.notes[lang]);
      source.href = item.source.url;
      source.textContent = citation(item, lang);
      related.parentElement!.hidden = !item.related;
      if (item.related) {
        related.href = item.related.url;
        related.textContent = item.related[lang];
      }
      const grader = item.grading.reference?.[lang];
      write(dialog, ".reminder-grader", grader && item.grading.by ? copy.by + " " + item.grading.by[lang] + " · " + grader : "").hidden = !grader;
      close.textContent = copy.close;
      syncPin(pinnedId);
    },
  };
}
