export class PrayTime {
  constructor(method: string);
  location(coordinates: [number, number]): this;
  adjust(parameters: { asr: "Standard" | "Hanafi"; highLats: "None"; maghrib?: string }): this;
  format(format: "x"): this;
  round(method: "none"): this;
  getTimes(date: [number, number, number]): Record<string, number | string>;
}
