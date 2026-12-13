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
  const isAppleWebKit = isIOS || isSafari;

  let recognition = null;
  let wantListening = false;
  let manualStopping = false;
  let baseText = '';
  let finalTranscript = '';
  let restartTimer = null;
  let stuckTimer = null;
  let lastError = '';
  let sessionToken = 0;

  function clearTimers() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (stuckTimer) {
      clearTimeout(stuckTimer);
      stuckTimer = null;
    }
  }

  function setListeningUI(active) {
    micBtn.classList.toggle('listening', active);
    document.body.classList.toggle('is-listening', active);
    micBtn.setAttribute('aria-label', active ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(active ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function stopRecognizerSoft(rec) {
    if (!rec) return;
    rec.onstart = null;
    rec.onaudiostart = null;
    rec.onspeechstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (typeof rec.stop === 'function') rec.stop();
    } catch (e) {}
  }

  function stopSession(byUser = true) {
    sessionToken += 1;
    wantListening = false;
    manualStopping = Boolean(byUser);
    clearTimers();
    setListeningUI(false);

    const current = recognition;
    recognition = null;
    stopRecognizerSoft(current);
  }

  function armStuckGuard(token, hadAnyResultRef) {
    if (stuckTimer) {
      clearTimeout(stuckTimer);
      stuckTimer = null;
    }
    if (!isAppleWebKit || !wantListening || token !== sessionToken) return;

    // لو بعد ضغطة إعادة التشغيل على iOS عدّت 7 ثواني ومفيش أي استجابة، نعيد بناء الجلسة مرة واحدة
    stuckTimer = setTimeout(() => {
      if (!wantListening || token !== sessionToken) return;
      if (!hadAnyResultRef.value) {
        startSession(250, true);
      }
    }, 7000);
  }

  function startSession(delayMs = 0, isAutoRecovery = false) {
    clearTimers();
    sessionToken += 1;
    const token = sessionToken;
    wantListening = true;
    manualStopping = false;
    lastError = '';
    const hadAnyResultRef = { value: false };

    const run = () => {
      if (!wantListening || token !== sessionToken) return;

      const prev = recognition;
      recognition = null;
      stopRecognizerSoft(prev);

      const rec = new SpeechRecognition();
      rec.lang = 'ar-EG';
      rec.continuous = !isAppleWebKit;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (!wantListening || token !== sessionToken) return;
        setListeningUI(true);
        armStuckGuard(token, hadAnyResultRef);
      };

      rec.onresult = (event) => {
        if (!wantListening || token !== sessionToken) return;
        hadAnyResultRef.value = true;
        if (stuckTimer) {
          clearTimeout(stuckTimer);
          stuckTimer = null;
        }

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
          // طبيعي عند السكات أو إغلاق الجلسة
        } else if (!wantListening && !isAutoRecovery) {
          showMsg('حدثت مشكلة أثناء التسجيل الصوتي', true);
        }
      };

      rec.onend = () => {
        if (token !== sessionToken) return;
        if (stuckTimer) {
          clearTimeout(stuckTimer);
          stuckTimer = null;
        }

        const stale = recognition;
        recognition = null;
        stopRecognizerSoft(stale);

        if (!wantListening || manualStopping) {
          manualStopping = false;
          setListeningUI(false);
          return;
        }

        if (lastError === 'not-allowed' || lastError === 'service-not-allowed' || lastError === 'audio-capture') {
          stopSession(false);
          return;
        }

        if (isAppleWebKit) {
          // على iOS نرجع الزر لوضعه الطبيعي بعد ما الجلسة تقفل عشان الضغطة الجاية تبدأ جلسة نظيفة
          wantListening = false;
          setListeningUI(false);
          return;
        }

        restartTimer = setTimeout(() => {
          if (wantListening && token === sessionToken) {
            startSession(0, false);
          }
        }, 350);
      };

      recognition = rec;

      try {
        rec.start();
        setListeningUI(true);
        armStuckGuard(token, hadAnyResultRef);
      } catch (err) {
        if (token !== sessionToken) return;
        if (isAppleWebKit && !isAutoRecovery) {
          restartTimer = setTimeout(() => {
            if (wantListening && token === sessionToken) {
              startSession(0, true);
            }
          }, 400);
          return;
        }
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
    startSession(isAppleWebKit ? 400 : 120, false);
  });
})();
