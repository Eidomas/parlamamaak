(() => {
  const DRAFT_KEY = 'parlamanak_draft_v1';
  const KEY_STORAGE = 'groq_api_key_v1';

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

  function getApiKey() {
    let k = '';
    try { k = (localStorage.getItem(KEY_STORAGE) || '').trim(); } catch (e) {}
    if (!k) {
      k = (window.prompt('اكتب مفتاح Groq API هنا (هيتحفظ على جهازك بس):') || '').trim();
      if (k) {
        try { localStorage.setItem(KEY_STORAGE, k); } catch (e) {}
      }
    }
    return k;
  }

  function setUI(recording, text) {
    mic.classList.toggle('listening', recording);
    document.body.classList.toggle('is-listening', recording);
    hint.textContent = text || (recording ? 'بسجّل صوتك... اضغط تاني للتحويل' : 'اضغط على المايك واتكلم');
  }

  function cleanupStream() {
    if (activeStream) {
      activeStream.getTracks().forEach(t => t.stop());
      activeStream = null;
    }
  }

  async function transcribeAudio(blob, apiKey) {
    setUI(false, 'جاري تحويل صوتك لكلام...');
    try {
      const ext = (blob.type || '').includes('mp4') ? 'm4a' : 'webm';
      const formData = new FormData();
      formData.append('file', blob, `audio.${ext}`);
      formData.append('model', 'whisper-large-v3-turbo');
      formData.append('language', 'ar');
      formData.append('response_format', 'json');

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`
        },
        body: formData
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'فشل التحويل');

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
      say('حصلت مشكلة في تحويل الصوت، جرّب تاني', true);
    }
  }

  async function startRecording() {
    const apiKey = getApiKey();
    if (!apiKey) {
      setUI(false, 'محتاج مفتاح Groq عشان يحوّل الصوت');
      return;
    }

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
          transcribeAudio(blob, apiKey);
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
    if (mediaRecorder && mediaRecorder.state !== 'inactive')