(() => {
  // ===== المايك: تحويل الصوت لكلام =====
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const noMic = !SR || /FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent);
  const NO_MIC = 'المايك مش شغال هنا، افتح اللينك في Chrome أو Safari';
  const MIC_ERRORS = {
    'not-allowed': 'اسمح للموقع باستخدام المايك من إعدادات المتصفح',
    'service-not-allowed': 'خدمة الصوت مقفولة. على الآيفون فعّل الإملاء (Dictation) واستخدم Safari',
    'audio-capture': 'مش لاقي مايك، أو تطبيق تاني مستخدمه',
    'network': 'تحويل الصوت محتاج إنترنت، راجع الاتصال',
    'language-not-supported': 'المتصفح ده مش بيدعم العربي'
  };

  let rec = null;
  let wantMic = false;
  let silent = 0;
  let timer = null;
  let restartTimer = null;

  function clearTimers() {
    clearTimeout(timer);
    clearTimeout(restartTimer);
    timer = null;
    restartTimer = null;
  }

  function micUI(on, text) {
    mic.classList.toggle('listening', on);
    document.body.classList.toggle('is-listening', on);
    hint.textContent = text || (on ? 'بسمعك... اتكلم' : noMic ? NO_MIC : 'اضغط وابدأ تكلم');
  }

  function destroyRec(instance) {
    if (!instance) return;
    instance.onstart = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    try {
      instance.abort();
    } catch (e) {}
  }

  function stopMic(discard = false) {
    wantMic = false;
    clearTimers();
    micUI(false);

    const current = rec;
    rec = null;
    if (!current) return;

    if (discard) {
      destroyRec(current);
      return;
    }

    current.onstart = null;
    current.onerror = null;
    current.onend = () => destroyRec(current);

    try {
      current.stop();
      setTimeout(() => destroyRec(current), 400);
    } catch (e) {
      destroyRec(current);
    }
  }

  function listen() {
    if (!wantMic || noMic) return;

    // تأكد إن أي جلسة سابقة اتقفلت تمامًا قبل بدء واحدة جديدة
    if (rec) {
      destroyRec(rec);
      rec = null;
    }
    clearTimers();

    const r = new SR();
    const base = msg.value.trim();
    let heard = false;

    r.lang = 'ar-EG';
    r.continuous = false;
    r.interimResults = true;

    r.onstart = () => {
      if (rec !== r || !wantMic) return;
      clearTimeout(timer);
      micUI(true);
    };

    r.onresult = e => {
      if (rec !== r || !wantMic) return;
      heard = true;
      const lastResult = e.results[e.results.length - 1];
      const transcript = lastResult && lastResult[0] ? lastResult[0].transcript : '';
      msg.value = (base + ' ' + transcript).trim();
    };

    r.onerror = e => {
      if (rec !== r) return;
      if (e.error === 'no-speech' || e.error === 'aborted') return;

      stopMic(true);
      say(MIC_ERRORS[e.error] || 'المايك وقف، جرّب تاني', true);
    };

    r.onend = () => {
      if (rec !== r) return;
      rec = null;
      clearTimeout(timer);
      destroyRec(r);

      if (!wantMic) {
        micUI(false);
        return;
      }

      silent = heard ? 0 : silent + 1;
      if (silent < 3) {
        restartTimer = setTimeout(() => {
          if (wantMic && !rec) listen();
        }, 300);
      } else {
        stopMic(true);
        hint.textContent = 'مسمعتش صوت، اضغط المايك تاني';
      }
    };

    rec = r;

    timer = setTimeout(() => {
      if (rec !== r) return;
      stopMic(true);
      say('المايك مش بيستجيب. ' + NO_MIC, true);
    }, 10000);

    try {
      r.start();
    } catch (e) {
      stopMic(true);
      say('المايك مشغول، اضغط تاني', true);
    }
  }

  mic.onclick = () => {
    if (wantMic) {
      stopMic(false);
      return;
    }
    if (noMic) {
      say(NO_MIC, true);
      return;
    }

    wantMic = true;
    silent = 0;
    micUI(false, 'جاري تشغيل المايك...');

    // مهلة قصيرة تسمح للمتصفح بتحرير المايك لو كان مقفول للتو
    restartTimer = setTimeout(() => {
      if (wantMic) listen();
    }, 120);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopMic(true);
  });

  micUI(false);

  const sendBtn = $('send');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => stopMic(true), true);
  }

  document.head.appendChild(Object.assign(document.createElement('style'), {
    textContent: `
      #main { justify-content: flex-start; overflow-y: auto; }
      #main > * { flex-shrink: 0; }
      #main > h1 { margin-top: auto; }
      #main > #toAbout { margin-bottom: auto; }
    `
  }));
})();