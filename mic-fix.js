(() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const noMic = !SR || /FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent);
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
  let isListening = false;
  let baseText = '';
  let finalParts = '';
  let startTimer = null;

  // استرجاع المسودة لو حصل خروج أو تحديث مفاجئ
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
    hint.textContent = text || (on ? 'بسمعك... اضغط تاني لما تخلص الجملة' : noMic ? NO_MIC : 'اضغط وابدأ تكلم');
  }

  function cleanup(keepMessage = true) {
    clearTimeout(startTimer);
    startTimer = null;
    isListening = false;
    micUI(false);

    if (keepMessage) {
      saveDraft();
    }

    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.stop(); } catch (e) {}
      try { rec.abort(); } catch (e) {}
      rec = null;
    }
  }

  function startMic() {
    if (noMic) {
      say(NO_MIC, true);
      return;
    }

    cleanup(true);

    baseText = msg.value.trim();
    finalParts = '';
    isListening = true;
    micUI(false, 'جاري تشغيل المايك...');

    const r = new SR();
    rec = r;
    r.lang = 'ar-EG';
    r.continuous = false;
    r.interimResults = true;

    r.onstart = () => {
      if (rec !== r || !isListening) return;
      clearTimeout(startTimer);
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
        cleanup(true);
        return;
      }
      cleanup(true);
      say(MIC_ERRORS[e.error] || 'المايك وقف، اضغط تاني للتكملة', true);
    };

    r.onend = () => {
      if (rec !== r) return;
      saveDraft();
      cleanup(true);
    };

    startTimer = setTimeout(() => {
      if (rec !== r) return;
      cleanup(true);
      say('المايك لم يستجب. جرّب الضغط مرة أخرى أو استخدم مايك الكيبورد', true);
    }, 12000);

    try {
      r.start();
    } catch (e) {
      cleanup(true);
      say('المايك مشغول، اضغط تاني', true);
    }
  }

  mic.onclick = () => {
    if (isListening) {
      cleanup(true);
    } else {
      startMic();
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cleanup(true);
  });

  // مسح المسودة بعد نجاح الإرسال
  const sendBtn = $('send');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      cleanup(true);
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