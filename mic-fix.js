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

  // ===== الآيفون / الآيباد فقط: تسجيل صوتي + تحويل عبر Groq من خلال Apps Script =====
  const GROQ_GAS_URL = "https://script.google.com/macros/s/AKfycbwBIAaIpVKO-itgZHwTKu7fSMfqEE3cmyONTcYr_oGqb2AmJZaO4v4OaVUIErUT2RE/exec";
  const GROQ_GAS_TOKEN = "PARLAMANAK_CLUB_2026";
  const MAX_RECORD_MS = 60000;

  const uaText = navigator.userAgent || '';
  const isIOSDevice =
    /iPhone|iPad|iPod/i.test(uaText) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  if (isIOSDevice) {
    const sendBtn = document.getElementById('send');
    let recorder = null;
    let stream = null;
    let isRecording = false;
    let isBusy = false;
    let maxTimer = null;
    let stopGuardTimer = null;

    const styleEl = document.createElement('style');
    styleEl.textContent = '#mic:disabled { opacity: .5; }';
    document.head.appendChild(styleEl);

    function updateIOSUI(customHint) {
      micBtn.classList.toggle('listening', isRecording);
      document.body.classList.toggle('is-listening', isRecording);
      micBtn.setAttribute('aria-label', isRecording ? 'إيقاف التسجيل' : 'ابدأ التسجيل');
      setHint(
        customHint ||
          (isRecording ? 'جاري التسجيل... اضغط المايك تاني للإيقاف' : 'اضغط وابدأ تكلم')
      );
    }

    function releaseMicStream() {
      if (maxTimer) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
      if (stream) {
        stream.getTracks().forEach(track => {
          try {
            track.stop();
          } catch (e) {}
        });
        stream = null;
      }
      recorder = null;
    }

    function resetBusyState(noteText) {
      if (stopGuardTimer) {
        clearTimeout(stopGuardTimer);
        stopGuardTimer = null;
      }
      isBusy = false;
      micBtn.disabled = false;
      if (sendBtn) sendBtn.disabled = false;
      updateIOSUI(noteText || '');
    }

    function blobToBase64(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const base64Part = result.includes(',') ? result.split(',')[1] : '';
          resolve(base64Part);
        };
        reader.onerror = () => reject(reader.error || new Error('read_error'));
        reader.readAsDataURL(blob);
      });
    }

    async function transcribeWithGroq(audioBlob) {
      updateIOSUI('جاري تحويل صوتك لكلام...');
      let nextNote = '';

      try {
        if (!audioBlob || audioBlob.size < 1000) {
          throw new Error('short_audio');
        }

        const audioBase64 = await blobToBase64(audioBlob);
        if (!audioBase64) {
          throw new Error('empty_base64');
        }

        const response = await fetch(GROQ_GAS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'transcribe',
            token: GROQ_GAS_TOKEN,
            mimeType: audioBlob.type || 'audio/mp4',
            audioBase64: audioBase64
          })
        });

        const data = await response.json();
        if (!data || !data.ok) {
          throw new Error((data && data.error) || 'transcribe_failed');
        }

        const transcript = String(data.text || '').trim();
        if (transcript) {
          const currentVal = msgBox.value.trim();
          if (!currentVal.endsWith(transcript)) {
            msgBox.value = [currentVal, transcript].filter(Boolean).join(' ');
          }
          nextNote = 'راجع الكلام وبعدين دوس إرسال';
        } else {
          nextNote = 'لم يتضح الصوت، جرّب التسجيل مرة أخرى';
        }
      } catch (err) {
        showMsg('تعذر تحويل الصوت، جرّب تاني أو اكتب شكواك مباشرة', true);
      }

      resetBusyState(nextNote);
    }

    async function startRecording() {
      if (isBusy || isRecording) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        showMsg('التسجيل الصوتي غير مدعوم هنا، افتح الصفحة في Safari أو اكتب شكواك', true);
        return;
      }

      isBusy = true;
      if (sendBtn) sendBtn.disabled = true;
      micBtn.disabled = true;
      updateIOSUI('جاري تشغيل المايك...');

      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks = [];
        const preferredTypes = ['audio/mp4', 'audio/webm'];
        const chosenMime =
          preferredTypes.find(t => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t)) || '';

        const rec = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);

        rec.ondataavailable = event => {
          if (event.data && event.data.size > 0) {
            chunks.push(event.data);
          }
        };

        rec.onstop = () => {
          if (stopGuardTimer) {
            clearTimeout(stopGuardTimer);
            stopGuardTimer = null;
          }
          const finalMime = rec.mimeType || chosenMime || 'audio/mp4';
          releaseMicStream();
          const audioBlob = new Blob(chunks, { type: finalMime });
          transcribeWithGroq(audioBlob);
        };

        rec.onerror = () => {
          releaseMicStream();
          isRecording = false;
          resetBusyState('');
          showMsg('حدثت مشكلة أثناء التسجيل، جرّب مرة أخرى', true);
        };

        rec.start();
        recorder = rec;
        isRecording = true;
        isBusy = false;
        micBtn.disabled = false;
        updateIOSUI();

        maxTimer = setTimeout(() => {
          if (isRecording) {
            stopRecording();
          }
        }, MAX_RECORD_MS);
      } catch (err) {
        releaseMicStream();
        isRecording = false;
        resetBusyState('');
        if (err && err.name === 'NotAllowedError') {
          showMsg('اسمح بالوصول للميكروفون من إعدادات Safari', true);
        } else {
          showMsg('تعذر تشغيل المايك، تأكد من صلاحية الميكروفون وجرّب تاني', true);
        }
      }
    }

    function stopRecording() {
      if (!isRecording) return;
      isRecording = false;
      isBusy = true;
      micBtn.disabled = true;
      if (sendBtn) sendBtn.disabled = true;

      if (maxTimer) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }

      updateIOSUI('ثانية واحدة جاري معالجة الصوت...');

      const currentRecorder = recorder;
      if (currentRecorder && currentRecorder.state === 'recording') {
        stopGuardTimer = setTimeout(() => {
          releaseMicStream();
          resetBusyState('');
          showMsg('انتهت مهلة إيقاف التسجيل، جرّب مرة أخرى', true);
        }, 4000);

        try {
          currentRecorder.stop();
        } catch (e) {
          releaseMicStream();
          resetBusyState('');
        }
      } else {
        releaseMicStream();
        resetBusyState('');
      }
    }

    micBtn.addEventListener('click', () => {
      if (isBusy) return;
      if (isRecording) {
        stopRecording();
      } else {
        startRecording();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && isRecording) {
        stopRecording();
      }
    });

    updateIOSUI('');
    return;
  }

  // ===== أندرويد / كمبيوتر / متصفحات أخرى: SpeechRecognition بدون تكرار =====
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
  let finalChunks = [];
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
    finalChunks = [];
    setUI(false);
  }

  function normalizeSpace(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function launchSession(myGen, delayMs = 0) {
    if (myGen !== genId) return;

    clearRestartTimer();

    const run = () => {
      if (myGen !== genId || !isListening) return;

      const prev = activeRecognition;
      activeRecognition = null;
      detachInstance(prev);

      baseText = normalizeSpace(msgBox.value);
      finalChunks = [];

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
        let gotNewFinal = false;

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const chunk = normalizeSpace(res[0] && res[0].transcript);
          if (!chunk) continue;

          if (res.isFinal) {
            const combinedSoFar = normalizeSpace([baseText, ...finalChunks].join(' '));
            const lastAdded = finalChunks.length ? finalChunks[finalChunks.length - 1] : '';
            if (chunk !== lastAdded && !combinedSoFar.endsWith(chunk)) {
              finalChunks.push(chunk);
              gotNewFinal = true;
            }
          } else {
            interim = chunk;
          }
        }

        if (gotNewFinal && isAppleWebKit) {
          gotFinalOnIOS = true;
        }

        const finalPart = normalizeSpace(finalChunks.join(' '));
        const cleanInterim =
          interim && interim !== finalPart && !finalPart.endsWith(interim) ? interim : '';

        msgBox.value = normalizeSpace([baseText, finalPart, cleanInterim].filter(Boolean).join(' '));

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