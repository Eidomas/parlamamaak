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

  let activeRecognition = null;
  let isListening = false;
  let baseText = '';
  let finalTranscript = '';
  let restartTimer = null;
  let silentStartTimer = null;
  let genId = 0;

  function clearTimers() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (silentStartTimer) {
      clearTimeout(silentStartTimer);
      silentStartTimer = null;
    }
  }

  function setUI(listening) {
    isListening = listening;
    micBtn.classList.toggle('listening', listening);
    document.body.classList.toggle('is-listening', listening);
    micBtn.setAttribute('aria-label', listening ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(listening ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function cleanupInstance(rec) {
    if (!rec) return;
    rec.onstart = null;
    rec.onaudiostart = null;
    rec.onspeechstart = null;
    rec.onspeechend = null;
    rec.onaudioend = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.stop();
    } catch (e) {}
  }

  function stopNow() {
    genId += 1;
    clearTimers();
    const old = activeRecognition;
    activeRecognition = null;
    cleanupInstance(old);
    setUI(false);
  }

  function createAndStart(myGen, allowSilentRetry = true) {
    if (myGen !== genId) return;

    const prev = activeRecognition;
    activeRecognition = null;
    cleanupInstance(prev);

    const rec = new SpeechRecognition();
    rec.lang = 'ar-EG';
    rec.continuous = !isAppleWebKit;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let receivedAnyEvent = false;
    let hadFatalError = false;

    const markActivity = () => {
      receivedAnyEvent = true;
      if (silentStartTimer) {
        clearTimeout(silentStartTimer);
        silentStartTimer = null;
      }
    };

    rec.onstart = () => {
      if (myGen !== genId) return;
      setUI(true);

      // على iOS أحيانًا يبدأ rec بدون التقاط صوت بعد جلسة سابقة؛ نعيد إنشاءه مرة واحدة لو لم يلتقط أي صوت خلال 3.5 ثانية
      if (isAppleWebKit && allowSilentRetry) {
        silentStartTimer = setTimeout(() => {
          if (myGen !== genId || !isListening || receivedAnyEvent) return;
          createAndStart(myGen, false);
        }, 3500);
      }
    };

    rec.onspeechstart = () => {
      if (myGen !== genId) return;
      markActivity();
    };

    rec.onaudiostart = () => {
      if (myGen !== genId) return;
      markActivity();
    };

    rec.onresult = (event) => {
      if (myGen !== genId) return;
      markActivity();

      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript.trim();
        if (!chunk) continue;
        if (event.results[i].isFinal) {
          finalTranscript = finalTranscript ? `${finalTranscript} ${chunk}` : chunk;
        } else {
          interim = interim ? `${interim} ${chunk}` : chunk;
        }
      }

      const spoken = [finalTranscript, interim].filter(Boolean).join(' ').trim();
      msgBox.value = [baseText, spoken].filter(Boolean).join(' ');
    };

    rec.onerror = (event) => {
      if (myGen !== genId) return;
      const err = event.error || '';

      if (err === 'no-speech' || err === 'aborted') {
        return;
      }

      hadFatalError = true;
      stopNow();

      if (err === 'not-allowed' || err === 'service-not-allowed') {
        showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
      } else if (err === 'audio-capture') {
        showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
      } else {
        showMsg('حدثت مشكلة أثناء التسجيل الصوتي، اضغط المايك للمحاولة مرة أخرى', true);
      }
    };

    rec.onend = () => {
      if (myGen !== genId) return;
      if (silentStartTimer) {
        clearTimeout(silentStartTimer);
        silentStartTimer = null;
      }

      activeRecognition = null;
      cleanupInstance(rec);

      if (hadFatalError || isAppleWebKit) {
        setUI(false);
        return;
      }

      restartTimer = setTimeout(() => {
        if (myGen === genId) {
          createAndStart(myGen, true);
        }
      }, 300);
    };

    activeRecognition = rec;

    try {
      rec.start();
      setUI(true);
    } catch (e) {
      if (myGen !== genId) return;
      stopNow();
      showMsg('تعذر تشغيل المايك، جرّب الضغط مرة أخرى', true);
    }
  }

  micBtn.addEventListener('click', () => {
    if (isListening || restartTimer) {
      stopNow();
      return;
    }

    genId += 1;
    const myGen = genId;
    baseText = msgBox.value.trim();
    finalTranscript = '';
    clearTimers();

    // نبدأ مباشرة داخل النقرة على iOS ليحتفظ Safari بصلاحية التفاعل المباشر للمستخدم
    createAndStart(myGen, true);
  });
})();