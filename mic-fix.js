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

  let activeRecognition = null;
  let isListening = false;
  let baseText = '';
  let sessionFinal = '';
  let restartTimer = null;
  let genId = 0;

  function clearRestartTimer() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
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
    clearRestartTimer();
    const old = activeRecognition;
    activeRecognition = null;
    detachInstance(old);
    setUI(false);
  }

  function launchSession(myGen, delayMs = 0) {
    if (myGen !== genId) return;

    clearRestartTimer();

    const run = () => {
      if (myGen !== genId || !isListening) return;

      const prev = activeRecognition;
      activeRecognition = null;
      detachInstance(prev);

      // نثبّت النص السابق كقاعدة قبل بدء أي جلسة جديدة لتجنب التكرار
      baseText = msgBox.value.trim();
      sessionFinal = '';

      const rec = new SpeechRecognition();
      rec.lang = 'ar-EG';
      rec.continuous = !isAppleWebKit;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let fatalError = false;
      let gotFinalOnIOS = false;

      rec.onstart = () => {
        if (myGen !== genId) return;
        setUI(true);
      };

      rec.onresult = (event) => {
        if (myGen !== genId) return;

        let interim = '';
        let newlyFinal = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript.trim();
          if (!chunk) continue;
          if (event.results[i].isFinal) {
            newlyFinal = newlyFinal ? `${newlyFinal} ${chunk}` : chunk;
          } else {
            interim = interim ? `${interim} ${chunk}` : chunk;
          }
        }

        if (newlyFinal) {
          sessionFinal = sessionFinal ? `${sessionFinal} ${newlyFinal}` : newlyFinal;
          if (isAppleWebKit) {
            gotFinalOnIOS = true;
          }
        }

        const spoken = [sessionFinal, interim].filter(Boolean).join(' ').trim();
        msgBox.value = [baseText, spoken].filter(Boolean).join(' ');

        // على iOS/Safari بعد اكتمال جملة نهائية نجدد الجلسة بمهلة قصيرة إذا كان المستخدم لا يزال في وضع الاستماع
        if (isAppleWebKit && gotFinalOnIOS && isListening) {
          const currentRec = rec;
          activeRecognition = null;
          detachInstance(currentRec);
          launchSession(myGen, 750);
        }
      };

      rec.onerror = (event) => {
        if (myGen !== genId) return;
        const err = event.error || '';

        if (err === 'no-speech' || err === 'aborted') {
          return;
        }

        fatalError = true;
        stopHard();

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

        activeRecognition = null;
        detachInstance(rec);

        if (fatalError || isAppleWebKit) {
          setUI(false);
          return;
        }

        restartTimer = setTimeout(() => {
          if (myGen === genId && isListening) {
            launchSession(myGen, 0);
          }
        }, 300);
      };

      activeRecognition = rec;

      try {
        rec.start();
        setUI(true);
      } catch (e) {
        if (myGen !== genId) return;
        stopHard();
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
    if (isListening || restartTimer) {
      stopHard();
      return;
    }

    genId += 1;
    const myGen = genId;
    setUI(true);
    launchSession(myGen, isAppleWebKit ? 150 : 50);
  });
})();