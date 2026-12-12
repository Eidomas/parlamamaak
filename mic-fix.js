(() => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById('mic');
  const msgBox = document.getElementById('msg');
  const hintEl = document.getElementById('hint');

  if (!micBtn || !msgBox) return;

  function setHint(text) {
    if (hintEl) hintEl.textContent = text;
  }

  function showMsg(text, isErr) {
    if (typeof window.say === 'function') {
      window.say(text, Boolean(isErr));
    } else {
      setHint(text);
    }
  }

  if (!SpeechRecognition) {
    setHint('المتصفح لا يدعم الإملاء الصوتي، يمكنك كتابة شكواك مباشرة');
    micBtn.addEventListener('click', () => {
      showMsg('المايك غير مدعوم على هذا المتصفح، اكتب شكواك في الخانة مباشرة', true);
      msgBox.focus();
    });
    return;
  }

  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/i.test(ua);
  const avoidAutoRestart = isIOS || isSafari;

  let recognition = null;
  let wantListening = false;
  let manualStopping = false;
  let baseText = '';
  let finalTranscript = '';
  let restartTimer = null;
  let watchdogTimer = null;
  let lastError = '';
  let sessionToken = 0;

  function clearTimers() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  }

  function setListeningUI(active) {
    micBtn.classList.toggle('listening', active);
    document.body.classList.toggle('is-listening', active);
    micBtn.setAttribute('aria-label', active ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(active ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function detachAndClose(rec) {
    if (!rec) return;
    rec.onstart = null;
    rec.onaudiostart = null;
    rec.onspeechstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try { rec.abort(); } catch (e) {}
    try { rec.stop(); } catch (e) {}
  }

  function stopSession(byUser = true) {
    sessionToken += 1;
    wantListening = false;
    manualStopping = Boolean(byUser);
    clearTimers();
    setListeningUI(false);

    const current = recognition;
    recognition = null;
    detachAndClose(current);
  }

  function resetWatchdog(token) {
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    if (!avoidAutoRestart || !wantListening || token !== sessionToken) return;

    // على iOS أحيانًا الجلسة تعلق بصمت بعد قفل وفتح متكرر؛ نجددها بهدوء لو مفيش أي استجابة
    watchdogTimer = setTimeout(() => {
      if (!wantListening || token !== sessionToken) return;
      startSession(150);
    }, 12000);
  }

  function startSession(delayMs = 0) {
    clearTimers();
    sessionToken += 1;
    const token = sessionToken;
    wantListening = true;
    manualStopping = false;
    lastError = '';

    const run = () => {
      if (!wantListening || token !== sessionToken) return;

      const prev = recognition;
      recognition = null;
      detachAndClose(prev);

      const rec = new SpeechRecognition();
      rec.lang = 'ar-EG';
      rec.continuous = !avoidAutoRestart;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (token !== sessionToken || !wantListening) return;
        setListeningUI(true);
        resetWatchdog(token);
      };

      rec.onspeechstart = () => {
        if (token !== sessionToken || !wantListening) return;
        resetWatchdog(token);
      };

      rec.onresult = (event) => {
        if (token !== sessionToken || !wantListening) return;
        resetWatchdog(token);

        let interimTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript.trim();
          if (!piece) continue;

          if (event.results[i].isFinal) {
            finalTranscript = finalTranscript ? `${finalTranscript} ${piece}` : piece;
          } else {
            interimTranscript = interimTranscript ? `${interimTranscript} ${piece}` : piece;
          }
        }

        const speechPart = [finalTranscript, interimTranscript].filter(Boolean).join(' ').trim();
        msgBox.value = [baseText, speechPart].filter(Boolean).join(' ');
      };

      rec.onerror = (event) => {
        if (token !== sessionToken) return;
        lastError = event.error || '';

        if (lastError === 'not-allowed' || lastError === 'service-not-allowed') {
          stopSession(false);
          showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
        } else if (lastError === 'audio-capture') {
          stopSession(false);
          showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
        } else if (lastError === 'no-speech' || lastError === 'aborted') {
          // عادي أثناء الصمت أو تبديل الجلسة
        } else if (avoidAutoRestart) {
          stopSession(false);
          showMsg('حدثت مشكلة أثناء التسجيل الصوتي', true);
        }
      };

      rec.onend = () => {
        if (token !== sessionToken) return;
        if (watchdogTimer) {
          clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }

        if (!wantListening || manualStopping) {
          manualStopping = false;
          setListeningUI(false);
          return;
        }

        if (lastError === 'not-allowed' || lastError === 'service-not-allowed' || lastError === 'audio-capture') {
          stopSession(false);
          return;
        }

        if (avoidAutoRestart) {
          wantListening = false;
          setListeningUI(false);
          return;
        }

        restartTimer = setTimeout(() => {
          if (wantListening && token === sessionToken) {
            startSession(0);
          }
        }, 350);
      };

      recognition = rec;

      try {
        rec.start();
        setListeningUI(true);
        resetWatchdog(token);
      } catch (err) {
        if (token !== sessionToken) return;
        stopSession(false);
        showMsg('تعذر تشغيل المايك، جرّب الضغط مرة أخرى', true);
      }
    };

    if (delayMs > 0) {
      restartTimer = setTimeout(run, delayMs);
    } else {
      run();
    }
  }

  micBtn.addEventListener('click', () => {
    if (wantListening) {
      stopSession(true);
      return;
    }

    baseText = msgBox.value.trim();
    finalTranscript = '';
    startSession(avoidAutoRestart ? 300 : 120);
  });
})();
