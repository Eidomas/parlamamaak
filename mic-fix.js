(() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const noMic = !SR || /FBAN|FBAV|Instagram|; wv\)/.test(ua);
  const NO_MIC = 'المايك مش شغال هنا، افتح اللينك في Chrome أو Safari أو استخدم مايك الكيبورد';
  const DRAFT_KEY = 'parlamanak_draft_v1';

  const MIC_ERRORS = {
    'not-allowed': 'اسمح للموقع باستخدام المايك من إعدادات المتصفح',
    'service-not-allowed': 'خدمة الصوت مقفولة. على الآيفون فعّل الإملاء (Dictation) واستخدم Safari',
    'audio-capture': 'مش لاقي مايك، أو تطبيق تاني مستخدمه',
    'network': 'تحويل الصوت محتاج إنترنت، راجع الاتصال',
    'language-not-supported': 'المتصفح ده مش بيدعم العربي'
  };

  let rec = null;
  let active = false;
  let started = false;
  let baseText = '';
  let finalText = '';
  let delayTimer = null;
  let bootTimer = null;

  try {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved && !msg.value.trim()) msg.value = saved;
  } catch (e) {}

  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, msg.value); } catch (e) {}
  }

  msg.addEventListener('input', saveDraft);

  function joinWords(a, b) {
    const x = (a || '').trim();
    const y = (b || '').trim();
    if (!x) return y;
    if (!y) return x;
    return x + ' ' + y;
  }

  function clearAllTimers() {
    clearTimeout(delayTimer);
    clearTimeout(bootTimer);
    delayTimer = null;
    bootTimer = null;
  }

  function setUI(listening, text) {
    mic.classList.toggle('listening', listening);
    document.body.classList.toggle('is-listening', listening);
    hint.textContent = text || (listening ? 'بسمعك... اضغط تاني للوقوف' : noMic ? NO_MIC : 'اضغط وابدأ تكلم');
  }

  function killInstance(inst) {
    if (!inst) return;
    inst.onstart = null;
    inst.onresult = null;
    inst.onerror = null;
    inst.onend = null;
    try { inst.stop(); } catch (e) {}
    try { inst.abort(); } catch (e) {}
  }

  function stopRecording(messageOverride) {
    clearAllTimers();
    active = false;
    started = false;
    saveDraft();

    const old = rec;
    rec = null;
    killInstance(old);

    setUI(false, messageOverride);
  }

  function openEngine() {
    if (!active || noMic) return;

    killInstance(rec);
    rec = null;
    started = false;

    baseText = msg.value.trim();
    finalText = '';

    const r = new SR();
    rec = r;
    r.lang = 'ar-EG';
    r.continuous = false;
    r.interimResults = true;

    r.onstart = () => {
      if (!active || rec !== r) return;
      started = true;
      clearTimeout(bootTimer);
      bootTimer = null;
      setUI(true);
    };

    r.onresult = e => {
      if (!active || rec !== r) return;
      let finals = '';
      let interim = '';

      for (let i = e.resultIndex; i < e.results.length; i++) {
        const item = e.results[i];
        const t = item && item[0] ? item[0].transcript : '';
        if (!t) continue;
        if (item.isFinal) {
          finals += ' ' + t;
        } else {
          interim += ' ' + t;
        }
      }

      if (finals.trim()) {
        finalText = joinWords(finalText, finals);
      }

      const full = joinWords(baseText, joinWords(finalText, interim));
      if (full) {
        msg.value = full;
        saveDraft();
      }
    };

    r.onerror = e => {
      if (rec !== r) return;
      if (e.error === 'no-speech') {
        stopRecording('مسمعتش صوت واضح، اضغط المايك تاني');
        return;
      }
      if (e.error === 'aborted') {
        stopRecording();
        return;
      }
      stopRecording();
      say(MIC_ERRORS[e.error] || 'المايك وقف، جرّب تاني', true);
    };

    r.onend = () => {
      if (rec !== r) return;
      stopRecording();
    };

    bootTimer = setTimeout(() => {
      if (!active || rec !== r || started) return;
      stopRecording(
        isIOS
          ? 'المايك على الآيفون قفل أو محتاج ضغطة كمان (أو مايك الكيبورد)'
          : 'المايك لم يبدأ، جرّب الضغط مرة أخرى'
      );
    }, 2000);

    try {
      r.start();
    } catch (e) {
      stopRecording('المايك مشغول، اضغط تاني');
    }
  }

  mic.onclick = () => {
    if (noMic) {
      say(NO_MIC, true);
      return;
    }

    if (active || delayTimer || bootTimer) {
      stopRecording();
      return;
    }

    active = true;
    started = false;
    setUI(false, 'جاري تشغيل المايك...');

    delayTimer = setTimeout(() => {
      delayTimer = null;
      openEngine();
    }, isIOS ? 500 : 120);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active) stopRecording();
  });

  const sendBtn = $('send');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      stopRecording();
      setTimeout(() => {
        if (!msg.value.trim()) {
          try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
        }
      }, 600);
    }, true);
  }

  setUI(false);

  document.head.appendChild(Object.assign(document.createElement('style'), {
    textContent: `
      #main { justify-content: flex-start; overflow-y: auto; }
      #main > * { flex-shrink: 0; }
      #main > h1 { margin-top: auto; }
      #main > #toAbout { margin-bottom: auto; }
    `
  }));
})();