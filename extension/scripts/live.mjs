// npm run live: keep this checkout on the latest pushed code and rebuild it, so the copy of the app
// that Chrome loads (Load unpacked → extension/dist) is always current. Leave it running.
//
// Every minute it fetches. When the branch's upstream has new commits and you have no local edits,
// it pulls (fast-forward only), reinstalls packages if the lockfile changed, and rebuilds. Editing
// src/lib/keys.local.js also triggers a rebuild. Each build writes dist/build.json; the extension
// sees the new id and reloads itself while the side panel is closed, or offers "Update now" if open.
//
//   npm run live                 # check every 60 s
//   npm run live -- --every 20   # check every 20 s
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const every = Number(process.argv[process.argv.indexOf("--every") + 1]) || 60;
const keysFile = path.join(root, "src/lib/keys.local.js");
const run = (cmd, quiet = true) => String(execSync(cmd, { cwd: root, stdio: quiet ? "pipe" : "inherit" }) ?? "").trim();
const git = (args) => run(`git ${args}`);
const time = () => new Date().toLocaleTimeString();
const log = (msg) => console.log(`${time()}  ${msg}`);
const keysStamp = () => (existsSync(keysFile) ? statSync(keysFile).mtimeMs : 0);

// Builds into dist-next and swaps it in only when every step worked, so Chrome never sees a half-built
// dist. A failed build leaves the last good one in place and is tried again on the next check.
const dist = path.join(root, "dist"), next = path.join(root, "dist-next"), old = path.join(root, "dist-old");
let builtCommit = "";

function build(reason) {
  log(`Building (${reason})…`);
  const t0 = Date.now();
  const commit = git("rev-parse --short HEAD");
  const env = { ...process.env, EYENAV_OUT: "dist-next" };
  const step = (cmd) => execSync(cmd, { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  try {
    rmSync(next, { recursive: true, force: true });
    step("npm run assets");
    step("npx vite build");
    step("npx vite build -c vite.overlay.config.js");
    step("npx vite build -c vite.sim.config.js");
    mkdirSync(path.join(next, "sim/look"), { recursive: true });
    for (const f of ["index.html", "page.html", "wiki.png"]) cpSync(path.join(root, "sim", f), path.join(next, "sim", f));
    cpSync(path.join(root, "sim/look"), path.join(next, "sim/look"), { recursive: true });
    writeFileSync(path.join(next, "build.json"), JSON.stringify({ live: true, id: `${commit}-${Date.now()}`, commit, builtAt: new Date().toISOString() }) + "\n");
    rmSync(old, { recursive: true, force: true });
    if (existsSync(dist)) renameSync(dist, old);
    renameSync(next, dist);
    rmSync(old, { recursive: true, force: true });
  } catch (e) {
    log(`Build failed: ${String(e.stderr || e.message || e).trim().split("\n").slice(-3).join(" | ")}`);
    log("Wink Wink, Nudge Nudge keeps the last good build. Trying again at the next check.");
    builtCommit = "";
    return false;
  }
  builtCommit = commit;
  log(`Built ${commit} in ${Math.round((Date.now() - t0) / 1000)} s. Chrome picks it up the next time the Wink Wink, Nudge Nudge panel is closed.`);
  return true;
}

let keys = keysStamp();
if (!keys) log("No src/lib/keys.local.js yet: Wink Wink, Nudge Nudge will ask for keys in Settings. See keys.local.example.js.");
let upstream = "";
try { upstream = git("rev-parse --abbrev-ref --symbolic-full-name @{u}"); } catch { /* no upstream */ }
log(upstream ? `Following ${upstream}, checking every ${every} s. Load extension/dist in chrome://extensions once.` : "This branch has no upstream, so only local rebuilds happen.");
build("start");

let busy = false;
setInterval(() => {
  if (busy) return;
  busy = true;
  try {
    if (keysStamp() !== keys) { keys = keysStamp(); build("keys changed"); }
    else if (!builtCommit) build("retry");
    if (!upstream) return;
    git("fetch --quiet");
    const here = git("rev-parse HEAD"), there = git("rev-parse @{u}");
    if (here === there) return;
    if (git("status --porcelain --untracked-files=no")) { log(`New commits on ${upstream}, but you have local edits here. Commit or stash them to get updates.`); return; }
    try { git("merge-base --is-ancestor HEAD @{u}"); } catch { log(`This branch and ${upstream} have both moved on. Pull by hand to sort it out.`); return; }
    const lockChanged = git(`diff --name-only ${here} ${there} -- package-lock.json`) !== "";
    git("pull --ff-only --quiet");
    log(`Pulled ${git(`log --oneline ${here}..HEAD`).split("\n").length} new commit(s).`);
    if (lockChanged) { log("Packages changed, installing…"); run("npm ci", false); }
    build("new commits");
  } catch (e) {
    log(`Update check failed: ${String(e.message || e).split("\n")[0]}`);
  } finally { busy = false; }
}, every * 1000);
