import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../src/engine.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});

export const engine = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
