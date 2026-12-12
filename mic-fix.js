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

  const isAppleDevice = /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent) && !/Chrome|CriOS/i.test(navigator.userAgent);

  let recognition = null;
  let wantListening = false;
  let baseText = '';
  let finalTranscript = '';
  let restartTimer = null;
  let lastError = '';
  let retryCount = 0;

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

  function createRecognizer() {
    const rec = new SpeechRecognition();
    rec.lang = 'ar-EG';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      retryCount = 0;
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
      lastError = event.error || '';

      if (lastError === 'not-allowed' || lastError === 'service-not-allowed') {
        stopSession(false);
        showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
      } else if (lastError === 'audio-capture') {
        stopSession(false);
        showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
      } else if (lastError === 'no-speech' || lastError === 'aborted') {
        // أخطاء شائعة عند الصمت أو تبديل الجلسة ولا تستدعي إظهار خطأ للمستخدم
      } else if (!wantListening) {
        showMsg('حدثت مشكلة أثناء التسجيل الصوتي', true);
      }
    };

    rec.onend = () => {
      if (!wantListening) {
        setListeningUI(false);
        return;
      }

      if (lastError === 'not-allowed' || lastError === 'service-not-allowed' || lastError === 'audio-capture') {
        stopSession(false);
        return;
      }

      const delay = isAppleDevice ? 500 : 350;
      startRecognitionSafe(delay);
    };

    return rec;
  }

  function stopSession(abortCurrent = true) {
    wantListening = false;
    retryCount = 0;
    clearRestartTimer();
    setListeningUI(false);

    if (recognition && abortCurrent) {
      try {
        recognition.abort();
      } catch (e) {
        try {
          recognition.stop();
        } catch (err) {}
      }
    }
  }

  function startRecognitionSafe(delayMs = 0) {
    clearRestartTimer();
    if (!wantListening) return;

    const runStart = () => {
      if (!wantListening) return;
      lastError = '';

      try {
        recognition = createRecognizer();
        recognition.start();
        setListeningUI(true);
      } catch (err) {
        retryCount += 1;
        if (retryCount <= 4 && wantListening) {
          restartTimer = setTimeout(() => startRecognitionSafe(0), 500 * retryCount);
        } else {
          stopSession(false);
          showMsg('تعذر تشغيل المايك، جرّب الضغط مرة أخرى', true);
        }
      }
    };

    if (delayMs > 0) {
      restartTimer = setTimeout(runStart, delayMs);
    } else {
      runStart();
    }
  }

  micBtn.addEventListener('click', () => {
    if (wantListening) {
      stopSession(true);
      return;
    }

    wantListening = true;
    retryCount = 0;
    baseText = msgBox.value.trim();
    finalTranscript = '';
    startRecognitionSafe(isAppleDevice ? 350 : 150);
  });
})();
