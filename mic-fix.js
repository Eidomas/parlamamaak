(() => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById('mic');
  const msgBox = document.getElementById('msg');
  const hintEl = document.getElementById('hint');

  if (!micBtn || !msgBox) return;
  if (window.__parlamaMicFixLoaded) return;
  window.__parlamaMicFixLoaded = true;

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

  const IOS_BACKOFFS = [300, 1000, 2000, 3500];

  let activeRecognition = null;
  let isListening = false;
  let baseText = '';
  let finalTranscript = '';
  let retryTimer = null;
  let silentWatchTimer = null;
  let genId = 0;
  let primedOnce = false;

  function clearTimers() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (silentWatchTimer) {
      clearTimeout(silentWatchTimer);
      silentWatchTimer = null;
    }
  }

  function setUI(listening) {
    isListening = listening;
    micBtn.classList.toggle('listening', listening);
    document.body.classList.toggle('is-listening', listening);
    micBtn.setAttribute('aria-label', listening ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(listening ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function detachInstance(rec) {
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

  function stopHard() {
    genId += 1;
    clearTimers();
    const old = activeRecognition;
    activeRecognition = null;
    detachInstance(old);
    setUI(false);
  }

  // تهيئة الميكروفون مرة واحدة فقط قبل أول محاولة على iOS/Safari
  async function primeOnceBeforeFirstAttempt() {
    if (!isAppleWebKit || primedOnce) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') return;
    primedOnce = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch (e) {}
  }

  function scheduleIosRetry(myGen, retryIndex) {
    if (!isAppleWebKit || myGen !== genId || !isListening) return;
    if (retryIndex >= IOS_BACKOFFS.length) {
      stopHard();
      return;
    }

    const delay = IOS_BACKOFFS[retryIndex];
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      if (myGen === genId && isListening) {
        launchAttempt(myGen, retryIndex + 1);
      }
    }, delay);
  }

  function launchAttempt(myGen, retryIndex = 0) {
    if (myGen !== genId) return;

    const prev = activeRecognition;
    activeRecognition = null;
    detachInstance(prev);

    const rec = new SpeechRecognition();
    rec.lang = 'ar-EG';
    rec.continuous = !isAppleWebKit;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let gotAnySpeech = false;
    let fatalError = false;

    const markLive = () => {
      gotAnySpeech = true;
      if (silentWatchTimer) {
        clearTimeout(silentWatchTimer);
        silentWatchTimer = null;
      }
    };

    rec.onstart = () => {
      if (myGen !== genId) return;
      setUI(true);

      // لو بدأ على iOS ولم يلتقط أي صوت أو نتيجة خلال 4 ثواني نجرب إعادة المحاولة المتدرجة
      if (isAppleWebKit) {
        if (silentWatchTimer) clearTimeout(silentWatchTimer);
        silentWatchTimer = setTimeout(() => {
          if (myGen !== genId || !isListening || gotAnySpeech) return;
          scheduleIosRetry(myGen, retryIndex);
        }, 4000);
      }
    };

    rec.onspeechstart = () => {
      if (myGen !== genId) return;
      markLive();
    };

    rec.onresult = (event) => {
      if (myGen !== genId) return;
      markLive();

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

      if (err === 'not-allowed' || err === 'service-not-allowed') {
        fatalError = true;
        stopHard();
        showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
        return;
      }

      if (err === 'audio-capture') {
        fatalError = true;
        stopHard();
        showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
        return;
      }

      if (isAppleWebKit) {
        scheduleIosRetry(myGen, retryIndex);
        return;
      }

      fatalError = true;
      stopHard();
      showMsg('حدثت مشكلة أثناء التسجيل الصوتي، اضغط المايك للمحاولة مرة أخرى', true);
    };

    rec.onend = () => {
      if (myGen !== genId) return;
      if (silentWatchTimer) {
        clearTimeout(silentWatchTimer);
        silentWatchTimer = null;
      }

      activeRecognition = null;
      detachInstance(rec);

      if (fatalError) {
        setUI(false);
        return;
      }

      if (isAppleWebKit) {
        // لو قفل بعد سكات أو بدون التقاط صوت بعد ضغطة جديدة، نجرب الإعادة المتدرجة
        if (!gotAnySpeech && isListening) {
          scheduleIosRetry(myGen, retryIndex);
        } else {
          isListening = false;
          setUI(false);
        }
        return;
      }

      retryTimer = setTimeout(() => {
        if (myGen === genId && isListening) {
          launchAttempt(myGen, 0);
        }
      }, 300);
    };

    activeRecognition = rec;

    try {
      rec.start();
      setUI(true);
    } catch (e) {
      if (myGen !== genId) return;
      if (isAppleWebKit) {
        scheduleIosRetry(myGen, retryIndex);
        return;
      }
      stopHard();
      showMsg('تعذر تشغيل المايك، جرّب الضغط مرة أخرى', true);
    }
  }

  micBtn.addEventListener('click', async () => {
    if (isListening || retryTimer) {
      stopHard();
      return;
    }

    genId += 1;
    const myGen = genId;
    baseText = msgBox.value.trim();
    finalTranscript = '';
    clearTimers();
    setUI(true);

    await primeOnceBeforeFirstAttempt();
    if (myGen !== genId) return;

    launchAttempt(myGen, 0);
  });
})();