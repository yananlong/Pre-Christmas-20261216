import React from "react";
import { Composition, continueRender, delayRender, staticFile } from "remotion";
import "./styles.css";
import { FILM_FRAMES, Film } from "./film/Film";

// Fonts, loaded before any frame is drawn: Hyperlegible Sans (the extension's own font) and
// TL Circular Bold (the parody site's headline face, from the local-only strainline folder).
const fontsReady = delayRender("fonts");
const load = async (family: string, file: string, weight: number) => {
  const face = new FontFace(family, `url(${staticFile(file)})`, { weight: String(weight) });
  await face.load();
  document.fonts.add(face);
};
Promise.all([
  load("Hyperlegible Sans", "fonts/HyperlegibleSans-Regular.woff2", 400),
  load("Hyperlegible Sans", "fonts/HyperlegibleSans-Medium.woff2", 500),
  load("Hyperlegible Sans", "fonts/HyperlegibleSans-Bold.woff2", 700),
  load("TLCircular", "strainline/TLCircular-Bold.woff2", 700),
]).then(() => continueRender(fontsReady));

const size = { width: 1920, height: 1080 };

export function Root() {
  return (
    <>
      <Composition id="film" component={Film} durationInFrames={FILM_FRAMES} fps={30} {...size} />
    </>
  );
}
