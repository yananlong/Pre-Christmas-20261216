// Live builds (npm run live): true once a newer build of the app is on disk than the one this panel
// started with. The panel then offers "Update now"; it never reloads by itself, because a reload
// turns the camera off and loses the calibration.
import { useEffect, useState } from "react";

const read = () => fetch(chrome.runtime.getURL("build.json"), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export function useNewBuild() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // The first live build seen is this panel's. A normal build (live: false) or a failed read just
    // waits, so a panel opened before npm run live starts still hears about the next build.
    let mine = null;
    const check = async () => {
      const b = await read();
      if (!b?.live) return;
      if (mine === null) mine = b.id;
      else if (b.id !== mine) { setReady(true); clearInterval(id); }
    };
    check();
    const id = setInterval(check, 5000);
    return () => clearInterval(id);
  }, []);
  return ready;
}

export const updateNow = () => chrome.runtime.reload();
