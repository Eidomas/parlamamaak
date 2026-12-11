(() => {
  const GAS_URL = "https://script.google.com/macros/s/AKfycbwBIAaIpVKO-itgZHwTKu7fSMfqEE3cmyONTcYr_oGqb2AmJZaO4v4OaVUIErUT2RE/exec";
  const GAS_TOKEN = 'PARLAMANAK_CLUB_2026';
  const DRAFT_KEY = 'parlamanak_draft_v1';

  let mediaRecorder = null;
  let audioChunks = [];
  let isRecording = false;
  let activeStream = null;

  try {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved && !msg.value.trim()) msg.value = saved;
  } catch (e) {}

  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, msg.value); } catch (e) {}
  }

  msg.addEventListener('input', saveDraft);

  function setUI(recording, text) {
    mic.classList.toggle('listening', recording);
    document.body.classList.toggle('is-listening', recording);
    hint.textContent = text || (recording ? 'بسجّل الشكوى... اضغط تاني للتحويل' : 'اضغط على المايك واتكلم');
  }

  function cleanupStream() {
    if (activeStream) {
      activeStream.getTracks().forEach(t => t.stop());
      activeStream = null;
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : '';
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function transcribeViaAppsScript(blob) {
    setUI(false, 'جاري تحويل صوتك لكلام...');
    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch(GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'transcribe',
          token: GAS_TOKEN,
          mimeType: blob.type || 'audio/mp4',
          audioBase64
        })
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'فشل التفريغ');
      }

      const newText = (data.text || '').trim();
      if (newText) {
        const oldText = msg.value.trim();
        msg.value = oldText ? `${oldText} ${newText}` : newText;
        saveDraft();
        setUI(false, 'تم تحويل الصوت! اضغط تاني لو حابب تكمل');
      } else {
        setUI(false, 'مسمعتش صوت واضح، جرّب تاني');
      }
    } catch (err) {
      setUI(false);
      say('تعذر تحويل الصوت الآن، جرّب تاني أو اكتب الشكوى يدويًا', true);
    }
  }

  async function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say('المتصفح مش بيدعم المايك، افتح في Safari أو Chrome', true);
      return;
    }

    try {
      activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];

      const mimeType = (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4'))
        ? 'audio/mp4'
        : (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm'))
        ? 'audio/webm'
        : '';

      mediaRecorder = mimeType
        ? new MediaRecorder(activeStream, { mimeType })
        : new MediaRecorder(activeStream);

      mediaRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) audioChunks.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const type = mediaRecorder.mimeType || 'audio/mp4';
        const blob = new Blob(audioChunks, { type });
        cleanupStream();
        if (blob.size > 1000) {
          transcribeViaAppsScript(blob);
        } else {
          setUI(false, 'التسجيل قصير جدًا، اضغط واتكلم');
        }
      };

      mediaRecorder.start();
      isRecording = true;
      setUI(true);
    } catch (e) {
      cleanupStream();
      isRecording = false;
      setUI(false);
      say('اسمح للموقع باستخدام المايك من إعدادات المتصفح', true);
    }
  }

  function stopRecording() {
    isRecording = false;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    } else {
      cleanupStream();
      setUI(false);
    }
  }

  mic.onclick = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const sendBtn = $('send');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      if (isRecording) stopRecording();
      setTimeout(() => {
        if (!msg.value.trim()) {
          try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
        }
      }, 600);
    }, true);
  }

  setUI(false);
})();