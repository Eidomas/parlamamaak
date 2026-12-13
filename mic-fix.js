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
  let startTimer = null;
  let genId = 0;
  let hasPrimedAudio = false;

  function clearStartTimer() {
    if (startTimer) {
      clearTimeout(startTimer);
      startTimer = null;
    }
  }

  function setUI(listening) {
    isListening = listening;
    micBtn.classList.toggle('listening', listening);
    document.body.classList.toggle('is-listening', listening);
    micBtn.setAttribute('aria-label', listening ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(listening ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function releaseSession(rec) {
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

  function hardStop() {
    genId += 1;
    clearStartTimer();
    const old = activeRecognition;
    activeRecognition = null;
    releaseSession(old);
    setUI(false);
  }

  async function primeMicOnce() {
    if (hasPrimedAudio || !isAppleWebKit) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') return;
    hasPrimedAudio = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch (e) {}
  }

  function launchInstance(myGen, attempt = 0) {
    if (myGen !== genId) return;

    const prev = activeRecognition;
    activeRecognition = null;
    releaseSession(prev);

    const rec = new SpeechRecognition();
    rec.lang = 'ar-EG';
    rec.continuous = !isAppleWebKit;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let gotResult = false;
    let hadFatalError = false;

    rec.onstart = () => {
      if (myGen !== genId) return;
      setUI(true);
    };

    rec.onresult = (event) => {
      if (myGen !== genId) return;
      gotResult = true;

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
        hadFatalError = true;
        hardStop();
        showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
      } else if (err === 'audio-capture') {
        hadFatalError = true;
        hardStop();
        showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
      } else if (isAppleWebKit && attempt < 2) {
        const backoff = [450, 1200][attempt] || 1200;
        startTimer = setTimeout(() => launchInstance(myGen, attempt + 1), backoff);
      } else {
        hadFatalError = true;
        hardStop();
        showMsg('حدثت مشكلة أثناء التسجيل الصوتي، اضغط المايك للمحاولة مرة أخرى', true);
      }
    };

    rec.onend = () => {
      if (myGen !== genId) return;

      activeRecognition = null;
      releaseSession(rec);

      if (hadFatalError) {
        setUI(false);
        return;
      }

      if (isAppleWebKit) {
        if (!gotResult && attempt < 2) {
          const backoff = [500, 1300][attempt] || 1300;
          startTimer = setTimeout(() => launchInstance(myGen, attempt + 1), backoff);
          return;
        }
        setUI(false);
        return;
      }

      startTimer = setTimeout(() => {
        if (myGen === genId) {
          launchInstance(myGen, 0);
        }
      }, 300);
    };

    activeRecognition = rec;

    try {
      rec.start();
      setUI(true);
    } catch (e) {
      if (myGen !== genId) return;
      if (isAppleWebKit && attempt < 2) {
        const backoff = [500, 1300][attempt] || 1300;
        startTimer = setTimeout(() => launchInstance(myGen, attempt + 1), backoff);
        return;
      }
      hardStop();
      showMsg('تعذر تشغيل المايك، جرّب الضغط مرة أخرى', true);
    }
  }

  micBtn.addEventListener('click', async () => {
    if (isListening || startTimer) {
      hardStop();
      return;
    }

    genId += 1;
    const myGen = genId;
    baseText = msgBox.value.trim();
    finalTranscript = '';

    const old = activeRecognition;
    activeRecognition = null;
    releaseSession(old);
    setUI(true);

    if (isAppleWebKit && myGen > 1) {
      await primeMicOnce();
    }

    startTimer = setTimeout(() => {
      launchInstance(myGen, 0);
    }, isAppleWebKit ? 400 : 100);
  });
})();
