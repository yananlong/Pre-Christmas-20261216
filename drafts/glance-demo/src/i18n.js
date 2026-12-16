// Languages for the calibration voice + screens. `stt` is the language hint sent to Voxtral
// transcription; `done` lists the words that finish calibration (matched loosely, accents ignored).
export const LANGS = {
  en: { name: "English", stt: "en", done: ["done", "finished", "finish", "continue", "next"],
    title: "Calibrate", intro: "Follow the dot with your eyes. About 40 seconds.", face: "Face found", noFace: "Looking for your face", distance: "Distance",
    cm: (n) => `${n} cm away`, back: "Move back, about 1 m is best", closer: "Move a little closer", start: "Start", cancel: "Cancel",
    optVoice: "Say “done” to finish", optBlink: "Look left or right and blink to finish", noCam: "Can't see your face. Check the camera and the light.",
    c: { check: "Quick check: look at the ring", fit: "Fitting…", travel: "Keep following the dot", trace: "Follow the dot along the line", capture: "Hold your gaze on it", pathReady: "Get ready to follow the dot", pointReady: "Look at the dot" },
    good: "Good", ok: "Okay", poor: "Try again", right: (a, b) => `Right quadrant ${a} of ${b}`, done: "Done", useAnyway: "Use anyway", again: "Again",
    hint: "Say “done”, or look left or right and blink", speakResult: "Calibration finished. Say done, or look left or right and blink, to continue." },
  fr: { name: "Français", stt: "fr", done: ["termine", "terminé", "fini", "finis", "fin", "suivant", "continuer", "ok"],
    title: "Calibrage", intro: "Suivez le point des yeux. Environ 40 secondes.", face: "Visage détecté", noFace: "Recherche de votre visage", distance: "Distance",
    cm: (n) => `à ${n} cm`, back: "Reculez, environ 1 m c’est idéal", closer: "Rapprochez-vous un peu", start: "Démarrer", cancel: "Annuler",
    optVoice: "Dites « terminé » pour finir", optBlink: "Regardez à gauche ou à droite et clignez pour finir", noCam: "Je ne vois pas votre visage. Vérifiez la caméra et la lumière.",
    c: { check: "Vérification : regardez l’anneau", fit: "Ajustement…", travel: "Continuez à suivre le point", trace: "Suivez le point le long de la ligne", capture: "Fixez le point", pathReady: "Préparez-vous à suivre le point", pointReady: "Regardez le point" },
    good: "Bien", ok: "Correct", poor: "Réessayez", right: (a, b) => `Bon quadrant ${a} sur ${b}`, done: "Terminé", useAnyway: "Utiliser quand même", again: "Recommencer",
    hint: "Dites « terminé », ou regardez à gauche ou à droite et clignez", speakResult: "Calibrage terminé. Dites terminé, ou regardez à gauche ou à droite et clignez, pour continuer." },
  es: { name: "Español", stt: "es", done: ["listo", "hecho", "terminado", "terminar", "continuar", "siguiente"],
    title: "Calibrar", intro: "Sigue el punto con los ojos. Unos 40 segundos.", face: "Cara detectada", noFace: "Buscando tu cara", distance: "Distancia",
    cm: (n) => `a ${n} cm`, back: "Aléjate, lo ideal es 1 m", closer: "Acércate un poco", start: "Empezar", cancel: "Cancelar",
    optVoice: "Di «listo» para terminar", optBlink: "Mira a la izquierda o a la derecha y parpadea para terminar", noCam: "No veo tu cara. Revisa la cámara y la luz.",
    c: { check: "Comprobación: mira el anillo", fit: "Ajustando…", travel: "Sigue el punto", trace: "Sigue el punto por la línea", capture: "Mantén la mirada en él", pathReady: "Prepárate para seguir el punto", pointReady: "Mira el punto" },
    good: "Bien", ok: "Correcto", poor: "Inténtalo de nuevo", right: (a, b) => `Cuadrante correcto ${a} de ${b}`, done: "Listo", useAnyway: "Usar igualmente", again: "Otra vez",
    hint: "Di «listo», o mira a la izquierda o a la derecha y parpadea", speakResult: "Calibración terminada. Di listo, o mira a la izquierda o a la derecha y parpadea, para continuar." },
  de: { name: "Deutsch", stt: "de", done: ["fertig", "erledigt", "weiter", "ende", "fertig."],
    title: "Kalibrieren", intro: "Folgen Sie dem Punkt mit den Augen. Etwa 40 Sekunden.", face: "Gesicht erkannt", noFace: "Suche Ihr Gesicht", distance: "Abstand",
    cm: (n) => `${n} cm entfernt`, back: "Weiter zurück, etwa 1 m ist ideal", closer: "Etwas näher heran", start: "Start", cancel: "Abbrechen",
    optVoice: "Sagen Sie „fertig“ zum Beenden", optBlink: "Nach links oder rechts schauen und blinzeln zum Beenden", noCam: "Ich sehe Ihr Gesicht nicht. Prüfen Sie Kamera und Licht.",
    c: { check: "Kurzer Test: Sehen Sie auf den Ring", fit: "Berechne…", travel: "Folgen Sie weiter dem Punkt", trace: "Folgen Sie dem Punkt entlang der Linie", capture: "Halten Sie den Blick darauf", pathReady: "Gleich folgen Sie dem Punkt", pointReady: "Sehen Sie auf den Punkt" },
    good: "Gut", ok: "Okay", poor: "Nochmal versuchen", right: (a, b) => `Richtiges Viertel ${a} von ${b}`, done: "Fertig", useAnyway: "Trotzdem nutzen", again: "Nochmal",
    hint: "Sagen Sie „fertig“, oder schauen Sie nach links oder rechts und blinzeln Sie", speakResult: "Kalibrierung abgeschlossen. Sagen Sie fertig, oder schauen Sie nach links oder rechts und blinzeln Sie, um fortzufahren." },
  it: { name: "Italiano", stt: "it", done: ["fatto", "finito", "fine", "avanti", "continua", "pronto"],
    title: "Calibra", intro: "Segui il punto con gli occhi. Circa 40 secondi.", face: "Volto rilevato", noFace: "Cerco il tuo volto", distance: "Distanza",
    cm: (n) => `a ${n} cm`, back: "Allontanati, l’ideale è circa 1 m", closer: "Avvicinati un po’", start: "Inizia", cancel: "Annulla",
    optVoice: "Di’ «fatto» per finire", optBlink: "Guarda a sinistra o a destra e sbatti le palpebre per finire", noCam: "Non vedo il tuo volto. Controlla la fotocamera e la luce.",
    c: { check: "Controllo rapido: guarda l’anello", fit: "Calcolo…", travel: "Continua a seguire il punto", trace: "Segui il punto lungo la linea", capture: "Mantieni lo sguardo sul punto", pathReady: "Preparati a seguire il punto", pointReady: "Guarda il punto" },
    good: "Bene", ok: "Va bene", poor: "Riprova", right: (a, b) => `Quadrante giusto ${a} su ${b}`, done: "Fatto", useAnyway: "Usa comunque", again: "Ancora",
    hint: "Di’ «fatto», oppure guarda a sinistra o a destra e sbatti le palpebre", speakResult: "Calibrazione completata. Di’ fatto, oppure guarda a sinistra o a destra e sbatti le palpebre, per continuare." },
  pt: { name: "Português", stt: "pt", done: ["pronto", "feito", "terminado", "concluído", "concluido", "continuar", "seguinte"],
    title: "Calibrar", intro: "Siga o ponto com os olhos. Cerca de 40 segundos.", face: "Rosto detetado", noFace: "A procurar o seu rosto", distance: "Distância",
    cm: (n) => `a ${n} cm`, back: "Afaste-se, o ideal é cerca de 1 m", closer: "Aproxime-se um pouco", start: "Começar", cancel: "Cancelar",
    optVoice: "Diga «pronto» para terminar", optBlink: "Olhe para a esquerda ou direita e pisque para terminar", noCam: "Não vejo o seu rosto. Verifique a câmara e a luz.",
    c: { check: "Verificação rápida: olhe para o anel", fit: "A ajustar…", travel: "Continue a seguir o ponto", trace: "Siga o ponto ao longo da linha", capture: "Mantenha o olhar nele", pathReady: "Prepare-se para seguir o ponto", pointReady: "Olhe para o ponto" },
    good: "Bom", ok: "Razoável", poor: "Tente de novo", right: (a, b) => `Quadrante certo ${a} de ${b}`, done: "Pronto", useAnyway: "Usar mesmo assim", again: "Outra vez",
    hint: "Diga «pronto», ou olhe para a esquerda ou direita e pisque", speakResult: "Calibração concluída. Diga pronto, ou olhe para a esquerda ou direita e pisque, para continuar." },
};

const KEY = "glance-lang";
export const initialLang = () => {
  try {
    const s = localStorage.getItem(KEY);
    if (s && LANGS[s]) return s;
  } catch { /* storage unavailable */ }
  const b = (navigator.language || "en").slice(0, 2);
  return LANGS[b] ? b : "en";
};
export const saveLang = (l) => { try { localStorage.setItem(KEY, l); } catch { /* ignore */ } };

const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\s]/gu, " ");
/** True if a transcript contains one of the language's "done" words. */
export const saysDone = (text, lang) => {
  const words = new Set(norm(text).split(/\s+/));
  return LANGS[lang].done.some((w) => words.has(norm(w).trim()));
};
