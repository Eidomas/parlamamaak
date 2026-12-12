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

  const recognition = new SpeechRecognition();
  recognition.lang = 'ar-EG';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let isListening = false;
  let baseText = '';
  let finalTranscript = '';

  function setListeningUI(active) {
    isListening = active;
    micBtn.classList.toggle('listening', active);
    document.body.classList.toggle('is-listening', active);
    micBtn.setAttribute('aria-label', active ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
    setHint(active ? 'جاري الاستماع... اتكلم أو اضغط للإيقاف' : 'اضغط وابدأ تكلم');
  }

  micBtn.addEventListener('click', () => {
    if (isListening) {
      recognition.stop();
      return;
    }

    baseText = msgBox.value.trim();
    finalTranscript = '';

    try {
      recognition.start();
      setListeningUI(true);
    } catch (err) {
      setListeningUI(false);
      showMsg('تعذر تشغيل المايك، جرّب مرة أخرى', true);
    }
  });

  recognition.onresult = (event) => {
    let interimTranscript = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += (finalTranscript ? ' ' : '') + transcript.trim();
      } else {
        interimTranscript += transcript;
      }
    }

    const combinedSpeech = [finalTranscript, interimTranscript].filter(Boolean).join(' ').trim();
    msgBox.value = [baseText, combinedSpeech].filter(Boolean).join(' ');
  };

  recognition.onerror = (event) => {
    setListeningUI(false);
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      showMsg('اسمح بالوصول للميكروفون من إعدادات المتصفح', true);
    } else if (event.error === 'no-speech') {
      showMsg('لم يتم التقاط صوت، جرّب التحدث مرة أخرى', true);
    } else if (event.error === 'audio-capture') {
      showMsg('لا يوجد ميكروفون متاح على الجهاز', true);
    } else {
      showMsg('حدثت مشكلة أثناء التسجيل الصوتي', true);
    }
  };

  recognition.onend = () => {
    setListeningUI(false);
  };
})();
