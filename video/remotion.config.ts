import path from "path";
import { Config } from "@remotion/cli/config";

Config.setConcurrency(4);
Config.setOverwriteOutput(true);
Config.setVideoImageFormat("png");
Config.setCodec("h264");

// The tiles come straight from the extension (extension/src/overlay), so the video always shows the
// shipped design. process.cwd() is this folder (video/).
const OVERLAY = path.resolve(process.cwd(), "../extension/src/overlay");
Config.overrideWebpackConfig((config) => {
  config.resolve = config.resolve ?? {};
  config.resolve.alias = { ...(config.resolve.alias ?? {}), "glance-overlay": OVERLAY };
  return config;
});
