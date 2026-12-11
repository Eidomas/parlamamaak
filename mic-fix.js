(() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ua = navigator.userAgent || '';
  const noMic = !SR || /FBAN|FBAV|Instagram|; wv\)/.test(ua);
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
  let listening = false;
  let base = '';
  let confirmed = '';

  try {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved && !msg.value.trim()) msg.value = saved;
  } catch (e) {}

  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, msg.value); } catch (e) {}
  }

  msg.addEventListener('input', saveDraft);

  function combine(a, b) {
    const x = (a || '').trim();
    const y = (b || '').trim();
    if (!x) return y;
    if (!y) return x;
    return x + ' ' + y;
  }

  function ui(on, text) {
    mic.classList.toggle('listening', on);
    document.body.classList.toggle('is-listening', on);
    hint.textContent = text || (on ? 'بسمعك... اتكلم (اضغط تاني للإيقاف)' : noMic ? NO_MIC : 'اضغط وابدأ تكلم');
  }

  function stopMic() {
    listening = false;
    saveDraft();
    const current = rec;
    rec = null;
    if (current) {
      current.onstart = null;
      current.onresult = null;
      current.onerror = null;
      current.onend = null;
      try { current.stop(); } catch (e) {}
      try { current.abort(); } catch (e) {}
    }
    ui(false);
  }

  function startMic() {
    if (noMic) return say(NO_MIC, true);
    stopMic();

    base = msg.value.trim();
    confirmed = '';
    listening = true;
    ui(false, 'جاري تشغيل المايك...');

    const r = new SR();
    rec = r;
    r.lang = 'ar-EG';
    r.continuous = false;
    r.interimResults = true;

    r.onstart = () => {
      if (rec !== r || !listening) return;
      ui(true);
    };

    r.onresult = e => {
      if (rec !== r || !listening) return;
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

      if (finals.trim()) confirmed = combine(confirmed, finals);
      const out = combine(base, combine(confirmed, interim));
      if (out) {
        msg.value = out;
        saveDraft();
      }
    };

    r.onerror = e => {
      if (rec !== r) return;
      if (e.error === 'no-speech' || e.error === 'aborted') {
        stopMic();
        return;
      }
      stopMic();
      say(MIC_ERRORS[e.error] || 'المايك وقف، اضغط تاني للتكملة', true);
    };

    r.onend = () => {
      if (rec !== r) return;
      stopMic();
    };

    try {
      r.start();
    } catch (e) {
      stopMic();
      say('المايك مشغول، اضغط تاني', true);
    }
  }

  mic.onclick = () => (listening ? stopMic() : startMic());

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && listening) stopMic();
  });

  const sendBtn = $('send');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      stopMic();
      setTimeout(() => {
        if (!msg.value.trim()) {
          try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
        }
      }, 600);
    }, true);
  }

  ui(false);

  document.head.appendChild(Object.assign(document.createElement('style'), {
    textContent: `
      #main { justify-content: flex-start; overflow-y: auto; }
      #main > * { flex-shrink: 0; }
      #main > h1 { margin-top: auto; }
      #main > #toAbout { margin-bottom: auto; }
    `
  }));
})();
