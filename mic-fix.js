(() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const noMic = !SR || /FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent);
  const NO_MIC = 'المايك مش شغال هنا، افتح اللينك في Chrome أو Safari';
  const DRAFT_KEY = 'parlamanak_draft_v1';

  const MIC_ERRORS = {
    'not-allowed': 'اسمح للموقع باستخدام المايك من إعدادات المتصفح',
    'service-not-allowed': 'خدمة الصوت مقفولة. على الآيفون فعّل الإملاء (Dictation) واستخدم Safari',
    'audio-capture': 'مش لاقي مايك، أو تطبيق تاني مستخدمه',
    'network': 'تحويل الصوت محتاج إنترنت، راجع الاتصال',
    'language-not-supported': 'المتصفح ده مش بيدعم العربي'
  };

  let rec = null;
  let isListening = false;
  let openTimer = null;
  let baseText = '';
  let finalParts = '';

  try {
    const savedDraft = localStorage.getItem(DRAFT_KEY);
    if (savedDraft && !msg.value.trim()) {
      msg.value = savedDraft;
    }
  } catch (e) {}

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, msg.value);
    } catch (e) {}
  }

  msg.addEventListener('input', saveDraft);

  function joinText(a, b) {
    const x = (a || '').trim();
    const y = (b || '').trim();
    if (!x) return y;
    if (!y) return x;
    return x + ' ' + y;
  }

  function micUI(on, text) {
    mic.classList.toggle('listening', on);
    document.body.classList.toggle('is-listening', on);
    hint.textContent = text || (on ? 'بسمعك... اضغط تاني للوقوف' : noMic ? NO_MIC : 'اضغط وابدأ تكلم');
  }

  function releaseRec(instance) {
    if (!instance) return;
    instance.onstart = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    try { instance.stop(); } catch (e) {}
    try { instance.abort(); } catch (e) {}
  }

  function stopNow() {
    clearTimeout(openTimer);
    openTimer = null;
    isListening = false;
    micUI(false);
    saveDraft();

    const old = rec;
    rec = null;
    releaseRec(old);
  }

  function startSession() {
    if (!isListening || noMic) return;

    const old = rec;
    rec = null;
    releaseRec(old);

    baseText = msg.value.trim();
    finalParts = '';

    const r = new SR();
    rec = r;
    r.lang = 'ar-EG';
    r.continuous = false;
    r.interimResults = true;

    r.onstart = () => {
      if (rec !== r || !isListening) return;
      micUI(true);
    };

    r.onresult = e => {
      if (rec !== r || !isListening) return;

      let interim = '';
      let finals = '';

      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const t = res && res[0] ? res[0].transcript : '';
        if (!t) continue;
        if (res.isFinal) {
          finals += ' ' + t;
        } else {
          interim += ' ' + t;
        }
      }

      if (finals.trim()) {
        finalParts = joinText(finalParts, finals);
      }

      const nextText = joinText(baseText, joinText(finalParts, interim));
      if (nextText) {
        msg.value = nextText;
        saveDraft();
      }
    };

    r.onerror = e => {
      if (rec !== r) return;
      if (e.error === 'no-speech' || e.error === 'aborted') {
        stopNow();
        return;
      }
      stopNow();
      say(MIC_ERRORS[e.error] || 'المايك وقف، جرّب تاني', true);
    };

    r.onend = () => {
      if (rec !== r) return;
      stopNow();
    };

    try {
      r.start();
    } catch (e) {
      stopNow();
      say('المايك مشغول، اضغط تاني', true);
    }
  }

  mic.onclick = () => {
    if (noMic) {
      say(NO_MIC, true);
      return;
    }

    if (isListening || openTimer) {
      stopNow();
      return;
    }

    isListening = true;
    micUI(false, 'جاري تشغيل المايك...');

    openTimer = setTimeout(() => {
      openTimer = null;
      startSession();
    }, isIOS ? 450 : 150);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopNow();
  });

  const sendBtn = $('send');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      stopNow();
      setTimeout(() => {
        if (!msg.value.trim()) {
          try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
        }
      }, 600);
    }, true);
  }

  micUI(false);

  document.head.appendChild(Object.assign(document.createElement('style'), {
    textContent: `
      #main { justify-content: flex-start; overflow-y: auto; }
      #main > * { flex-shrink: 0; }
      #main > h1 { margin-top: auto; }
      #main > #toAbout { margin-bottom: auto; }
    `
  }));
})();