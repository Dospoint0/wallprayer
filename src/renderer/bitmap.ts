const fiveBySeven = [
  ["01110", "11011", "10001", "10001", "10001", "11011", "01110"],
  ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  ["01111", "10001", "10001", "01111", "00001", "00001", "01110"],
] as const;

// Seven segments in top, upper right, lower right, bottom, lower left, upper left, center order.
const segments = [
  "abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg",
] as const;

const stencil = [
  "..aaa..", ".aaaaa.", "ff...bb", "ff...bb", ".ggggg.", "ee...cc", "ee...cc", ".ddddd.", "..ddd..",
];

export function clockBitmap(text: string, face: "5x7" | "7-segment"): string[] | null {
  if (!/^[0-9:]+$/.test(text)) return null;
  const height = face === "5x7" ? 7 : 9;
  const output: string[] = Array.from({ length: height }, () => "");
  for (const digit of text) {
    const rows = digit === ":"
      ? Array.from({ length: height }, (_, row) => row === 2 || row === height - 3 ? "11" : "00")
      : face === "5x7" ? fiveBySeven[Number(digit)] : stencil.map(row =>
        [...row].map(segment => segments[Number(digit)].includes(segment) ? "1" : "0").join(""));
    rows.forEach((row, y) => { output[y] += (output[y] ? "0" : "") + row; });
  }
  return output;
}
