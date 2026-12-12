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
  let isStarting = false;
  let baseText = '';
  let finalTranscript = '';
  let restartTimer = null;
  let lastError = '';
  let sessionToken = 0;

  function clearRestartTimer() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  }

  function setListeningUI(active) {
    micBtn.classList.toggle('listening', active);
    document.body.classList.toggle('is-listening', active);
    micBtn.setAttribute('aria-label', active ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(active ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function closeRecognizer(rec, useAbort = false) {
    if (!rec) return;
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (useAbort && typeof rec.abort === 'function') {
        rec.abort();
      } else if (typeof rec.stop === 'function') {
        rec.stop();
      }
    } catch (e) {}
  }

  function stopSession(byUser = true) {
    sessionToken += 1;
    wantListening = false;
    manualStopping = Boolean(byUser);
    isStarting = false;
    clearRestartTimer();
    setListeningUI(false);

    const current = recognition;
    recognition = null;
    closeRecognizer(current, avoidAutoRestart);
  }

  function startSession(delayMs = 0) {
    clearRestartTimer();
    if (isStarting) return;

    sessionToken += 1;
    const token = sessionToken;
    wantListening = true;
    manualStopping = false;
    lastError = '';

    const run = () => {
      if (!wantListening || token !== sessionToken) {
        isStarting = false;
        return;
      }

      isStarting = true;
      const prev = recognition;
      recognition = null;
      closeRecognizer(prev, false);

      const rec = new SpeechRecognition();
      rec.lang = 'ar-EG';
      rec.continuous = !avoidAutoRestart;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (token !== sessionToken || !wantListening) return;
        isStarting = false;
        setListeningUI(true);
      };

      rec.onresult = (event) => {
        if (token !== sessionToken || !wantListening) return;
        isStarting = false;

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
        isStarting = false;
        lastError = event.error || '';

        if (lastError === 'not-allowed' || lastError === 'service-not-allowed') {
          stopSession(false);
          showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
        } else if (lastError === 'audio-capture') {
          stopSession(false);
          showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
        } else if (lastError === 'no-speech' || lastError === 'aborted') {
          // تجاهل الأخطاء العادية أثناء الصمت أو الإيقاف
        } else if (!wantListening) {
          showMsg('حدثت مشكلة أثناء التسجيل الصوتي', true);
        }
      };

      rec.onend = () => {
        if (token !== sessionToken) return;
        isStarting = false;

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
      } catch (err) {
        isStarting = false;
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
    if (wantListening || isStarting) {
      stopSession(true);
      return;
    }

    baseText = msgBox.value.trim();
    finalTranscript = '';
    startSession(avoidAutoRestart ? 400 : 120);
  });
})();
