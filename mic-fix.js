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

  const recognition = new SpeechRecognition();
  recognition.lang = 'ar-EG';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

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

  function stopSession() {
    wantListening = false;
    retryCount = 0;
    clearRestartTimer();
    setListeningUI(false);
    try {
      recognition.abort();
    } catch (e) {
      try {
        recognition.stop();
      } catch (err) {}
    }
  }

  function startRecognitionSafe(delayMs = 0) {
    clearRestartTimer();
    if (!wantListening) return;

    const runStart = () => {
      if (!wantListening) return;
      lastError = '';
      try {
        recognition.start();
        setListeningUI(true);
      } catch (err) {
        retryCount += 1;
        if (retryCount <= 4 && wantListening) {
          restartTimer = setTimeout(() => startRecognitionSafe(0), 450 * retryCount);
        } else {
          stopSession();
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
      stopSession();
      return;
    }

    wantListening = true;
    retryCount = 0;
    baseText = msgBox.value.trim();
    finalTranscript = '';
    startRecognitionSafe(180);
  });

  recognition.onresult = (event) => {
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

  recognition.onerror = (event) => {
    lastError = event.error || '';

    if (lastError === 'not-allowed' || lastError === 'service-not-allowed') {
      stopSession();
      showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
    } else if (lastError === 'audio-capture') {
      stopSession();
      showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
    } else if (lastError === 'no-speech' || lastError === 'aborted') {
      // أخطاء عادية أثناء الصمت أو إعادة الجلسة؛ تُعالج في onend
    } else if (!wantListening) {
      showMsg('حدثت مشكلة أثناء التسجيل الصوتي', true);
    }
  };

  recognition.onend = () => {
    if (!wantListening) {
      setListeningUI(false);
      return;
    }

    if (lastError === 'not-allowed' || lastError === 'service-not-allowed' || lastError === 'audio-capture') {
      stopSession();
      return;
    }

    startRecognitionSafe(400);
  };
})();
