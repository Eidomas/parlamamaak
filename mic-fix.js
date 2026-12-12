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
    clearRestartTimer();
    setListeningUI(false);
    try {
      recognition.stop();
    } catch (e) {}
  }

  function startRecognitionSafe() {
    clearRestartTimer();
    lastError = '';
    try {
      recognition.start();
      setListeningUI(true);
    } catch (err) {
      if (wantListening) {
        restartTimer = setTimeout(() => {
          if (wantListening) startRecognitionSafe();
        }, 350);
      } else {
        setListeningUI(false);
        showMsg('تعذر تشغيل المايك، جرّب مرة أخرى', true);
      }
    }
  }

  micBtn.addEventListener('click', () => {
    if (wantListening) {
      stopSession();
      return;
    }

    wantListening = true;
    baseText = msgBox.value.trim();
    finalTranscript = '';
    startRecognitionSafe();
  });

  recognition.onresult = (event) => {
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
    } else if (lastError === 'no-speech') {
      // طبيعي أثناء الصمت؛ سيُعاد التشغيل تلقائيًا عبر onend إذا ظل wantListening مفعّلًا
    } else if (wantListening) {
      showMsg('انقطع الاتصال مؤقتًا، جاري إعادة تشغيل المايك...', false);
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

    clearRestartTimer();
    restartTimer = setTimeout(() => {
      if (wantListening) {
        startRecognitionSafe();
      }
    }, 200);
  };
})();
