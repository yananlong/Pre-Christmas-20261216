// Chrome cannot show a camera prompt inside a side panel, so the panel opens this tab once.
// Once the extension's origin has camera (and microphone, for dictation) access, the panel can use them.
import "../panel/glass.css";

const root = document.getElementById("root");
root.innerHTML = `
  <div class="field" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  <div style="min-height:100vh;display:grid;place-items:center;padding:24px">
    <div class="glass card hero" style="max-width:440px">
      <div class="orb"></div>
      <h1>Let Wink Wink, Nudge Nudge see you</h1>
      <p class="lead">Wink Wink, Nudge Nudge uses your webcam to follow your eyes and your microphone for dictation.
        Video and audio stay on this computer, except dictation clips, which go to Mistral Voxtral for transcription.</p>
      <button class="btn primary" id="go">Allow camera &amp; microphone</button>
      <p class="muted" id="msg" style="margin-top:12px"></p>
    </div>
  </div>`;

const msg = document.getElementById("msg");
async function ask() {
  msg.textContent = "Choose Allow in the prompt at the top of the window…";
  try {
    let s;
    try { s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); }
    catch { s = await navigator.mediaDevices.getUserMedia({ video: true }); } // no microphone attached
    s.getTracks().forEach((t) => t.stop());
    msg.textContent = "All set. You can close this tab; Wink Wink, Nudge Nudge is ready in the side panel.";
    chrome.runtime.sendMessage({ glance: true, type: "perm-granted" }).catch(() => {});
    setTimeout(() => window.close(), 1500);
  } catch (e) {
    msg.textContent = `Camera blocked (${e.name}). Click the camera icon in the address bar, allow it, then press the button again.`;
  }
}
document.getElementById("go").onclick = ask;
ask();
