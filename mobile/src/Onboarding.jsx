import React, { useEffect, useRef } from 'react';

/** Phone-sized first-run and repeatable eye setup. Calibration itself uses the shared tracker. */
export function Onboarding({ step, gaze, issue, starting, looking, armed, blinkMs, onBegin, onCamera, onSettings, onLater, onSkipPractice, onDone }) {
  const primary = useRef(null);
  useEffect(() => { primary.current?.focus({ preventScroll: true }); }, [step]);

  if (!step) return null;
  if (step === 'practice') return <section className="setup-practice" role="dialog" aria-label="Practice eye selection">
    <div className="practice-copy" aria-live="polite"><h1>Try choosing with your eyes</h1>
      <p>Look at Finish setup. Hold either eye closed for {blinkMs} ms and release; repeat on the same tile within 8 seconds.</p>
      <p>{armed === 'practice' ? 'Armed. Hold and release either eye again to confirm.' : looking === 'practice' ? 'Finish setup is in focus.' : 'Look at the bottom-right tile.'}</p>
      <button onClick={onSkipPractice}>Finish using touch instead</button>
    </div>
    <div className={'practice-target' + (looking === 'practice' ? ' looking' : '') + (armed === 'practice' ? ' armed' : '')} aria-hidden="true">Finish setup{armed === 'practice' && <small>Hold and release again</small>}</div>
  </section>;

  return <section className="eye-setup" role="dialog" aria-modal="true" aria-label="Eye tracking setup" data-step={step}>
    <div className="eye-setup-card" aria-live="polite">
      <div className="setup-mark" aria-hidden="true">◉</div>
      {step === 'welcome' && <><h1>Use Wink Wink, Nudge Nudge with your eyes</h1><p>Look at a choice, then deliberately hold and release either eye. Setup guides you through the camera, calibration and a short practice.</p>
        <button ref={primary} className="primary" onClick={onBegin}>Set up eye tracking</button><button className="plain" onClick={onLater}>Not now</button></>}
      {step === 'camera' && <><h1>Turn on the front camera</h1><p>Wink Wink, Nudge Nudge processes camera frames on this device to estimate where you look. Android will ask for camera permission; you can stop it at any time.</p>
        {issue && <p className="setup-error" role="alert">{issue}</p>}
        <button ref={primary} className="primary" onClick={onCamera} disabled={starting || gaze.status === 'loading'}>{starting || gaze.status === 'loading' ? (gaze.progress === 'model' ? 'Loading eye tracker…' : 'Starting camera…') : 'Turn on camera'}</button>
        {issue && onSettings && <button onClick={onSettings}>Open app settings</button>}<button className="plain" onClick={onLater}>Set up later</button></>}
      {step === 'position' && <><div className={'face-indicator' + (gaze.face.found ? ' found' : '')} aria-hidden="true">◉</div>
        <h1>{gaze.face.found ? 'Hold still' : 'Looking for your face'}</h1><p>Place your phone steadily at a comfortable distance. Face the front camera and use even light. When your face is visible, calibration starts automatically.</p>
        <p role="status">{gaze.face.found ? 'Face detected. Getting ready…' : 'No face detected yet. Check the camera and lighting.'}</p><button ref={primary} className="plain" onClick={onLater}>Set up later</button></>}
      {step === 'done' && <><h1>You’re all set</h1><p>Your eye calibration lasts while the camera session stays active. You can replay setup any time.</p>
        <ul><li>Look at a choice, hold either eye closed and release, then repeat to confirm.</li><li>In another app, approve the app first. In browsing mode, look at the top or bottom centre for half a second to scroll, then return to the middle before repeating.</li><li>Open Controls for Back, Head motion, Pause or Close. Scrolling pauses while these choices are open. Stop the session in Wink Wink, Nudge Nudge settings or its Android notification.</li></ul>
        <button ref={primary} className="primary" onClick={onDone}>Done</button></>}
    </div>
  </section>;
}
