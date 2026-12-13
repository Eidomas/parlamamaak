(() => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById('mic');
  const msgBox = document.getElementById('msg');
  const hintEl = document.getElementById('hint');

  if (!micBtn || !msgBox) return;

  // منع تركيب السكربت أكثر من مرة لو تم تضمينه مرتين في HTML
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
  let finalTranscript = '';
  let restartTimer = null;
  let noAudioGuardTimer = null;
  let genId = 0;
  let primedOnce = false;

  function clearAllTimers() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (noAudioGuardTimer) {
      clearTimeout(noAudioGuardTimer);
      noAudioGuardTimer = null;
    }
  }

  function setUI(listening) {
    isListening = listening;
    micBtn.classList.toggle('listening', listening);
    document.body.classList.toggle('is-listening', listening);
    micBtn.setAttribute('aria-label', listening ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(listening ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function releaseInstance(rec) {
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
    clearAllTimers();
    const old = activeRecognition;
    activeRecognition = null;
    releaseInstance(old);
    setUI(false);
  }

  // تنشيط سريع لقناة الميكروفون على iOS عند الحاجة لتفادي الجلسة الصامتة العالقة
  async function nudgeAudioSessionOnIOS() {
    if (!isAppleWebKit || primedOnce) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') return;
    primedOnce = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {}
  }

  function startFreshSession(myGen, allowRecover = true) {
    if (myGen !== genId) return;

    const prev = activeRecognition;
    activeRecognition = null;
    releaseInstance(prev);

    const rec = new SpeechRecognition();
    rec.lang = 'ar-EG';
    rec.continuous = !isAppleWebKit;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let gotAudioOrText = false;
    let fatalError = false;

    const markLive = () => {
      gotAudioOrText = true;
      if (noAudioGuardTimer) {
        clearTimeout(noAudioGuardTimer);
        noAudioGuardTimer = null;
      }
    };

    rec.onstart = () => {
      if (myGen !== genId) return;
      setUI(true);

      // لو بدأ على iOS ولم يلتقط صوتًا أو نتيجة خلال 4 ثواني بعد جلسة سابقة، نعيد تهيئته مرة واحدة
      if (isAppleWebKit && allowRecover) {
        noAudioGuardTimer = setTimeout(async () => {
          if (myGen !== genId || !isListening || gotAudioOrText) return;
          releaseInstance(rec);
          activeRecognition = null;
          await nudgeAudioSessionOnIOS();
          if (myGen === genId && isListening) {
            startFreshSession(myGen, false);
          }
        }, 4000);
      }
    };

    rec.onaudiostart = () => {
      if (myGen !== genId) return;
      markLive();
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
      if (noAudioGuardTimer) {
        clearTimeout(noAudioGuardTimer);
        noAudioGuardTimer = null;
      }

      activeRecognition = null;
      releaseInstance(rec);

      if (fatalError || isAppleWebKit) {
        setUI(false);
        return;
      }

      restartTimer = setTimeout(() => {
        if (myGen === genId) {
          startFreshSession(myGen, true);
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
  }

  micBtn.addEventListener('click', () => {
    if (isListening || restartTimer) {
      stopHard();
      return;
    }

    genId += 1;
    const myGen = genId;
    baseText = msgBox.value.trim();
    finalTranscript = '';
    clearAllTimers();

    startFreshSession(myGen, true);
  });
})();