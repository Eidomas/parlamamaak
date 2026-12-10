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
  let isListening = false;
  let baseText = '';
  let finalSoFar = '';
  let timer = null;

  function micUI(on, text) {
    mic.classList.toggle('listening', on);
    document.body.classList.toggle('is-listening', on);
    hint.textContent = text || (on ? 'بسمعك... اتكلم (اضغط للوقوف)' : noMic ? NO_MIC : 'اضغط وابدأ تكلم');
  }

  function joinParts(a, b) {
    const x = (a || '').trim();
    const y = (b || '').trim();
    if (!x) return y;
    if (!y) return x;
    return x + ' ' + y;
  }

  function cleanup() {
    clearTimeout(timer);
    timer = null;
    isListening = false;
    micUI(false);

    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch (e) {}
      try {
        rec.abort();
      } catch (e) {}
      rec = null;
    }
  }

  function startMic() {
    if (noMic) {
      say(NO_MIC, true);
      return;
    }

    cleanup();

    baseText = msg.value.trim();
    finalSoFar = '';
    isListening = true;
    micUI(false, 'جاري تشغيل المايك...');

    const r = new SR();
    rec = r;
    r.lang = 'ar-EG';
    r.continuous = false;
    r.interimResults = true;

    r.onstart = () => {
      if (rec !== r || !isListening) return;
      clearTimeout(timer);
      micUI(true);
    };

    r.onresult = e => {
      if (rec !== r || !isListening) return;
      let interim = '';
      let finals = '';

      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const txt = res && res[0] ? res[0].transcript : '';
        if (!txt) continue;
        if (res.isFinal) {
          finals += ' ' + txt;
        } else {
          interim += ' ' + txt;
        }
      }

      if (finals.trim()) {
        finalSoFar = joinParts(finalSoFar, finals);
      }

      const combined = joinParts(baseText, joinParts(finalSoFar, interim));
      if (combined) {
        msg.value = combined;
      }
    };

    r.onerror = e => {
      if (rec !== r) return;
      if (e.error === 'no-speech') {
        cleanup();
        hint.textContent = 'مسمعتش صوت، اضغط المايك تاني';
        return;
      }
      if (e.error === 'aborted') {
        cleanup();
        return;
      }
      cleanup();
      say(MIC_ERRORS[e.error] || 'المايك وقف، جرّب تاني', true);
    };

    r.onend = () => {
      if (rec !== r) return;
      // ثبّت آخر نص ظاهر في المربع
      const currentVal = msg.value.trim();
      if (currentVal) {
        msg.value = currentVal;
      }
      cleanup();
    };

    timer = setTimeout(() => {
      if (rec !== r) return;
      // لو في كلام اتكتب بالفعل ننهي الجلسة بهدوء ونحتفظ بالكلام
      if (msg.value.trim() !== baseText) {
        cleanup();
        return;
      }
      cleanup();
      say('المايك مش بيستجيب. ' + NO_MIC, true);
    }, 15000);

    try {
      r.start();
    } catch (e) {
      cleanup();
      say('المايك مشغول، اضغط تاني', true);
    }
  }

  mic.onclick = () => {
    if (isListening) {
      cleanup();
    } else {
      startMic();
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isListening) cleanup();
  });

  micUI(false);

  const sendBtn = $('send');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => cleanup(), true);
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