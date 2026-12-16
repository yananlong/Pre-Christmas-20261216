// Same alias as remotion.config.ts, for scripts that bundle without the CLI.
import path from "node:path";
const OVERLAY = path.resolve(process.cwd(), "../extension/src/overlay");
export default (config) => ({ ...config, resolve: { ...(config.resolve ?? {}), alias: { ...(config.resolve?.alias ?? {}), "glance-overlay": OVERLAY } } });
