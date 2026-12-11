// المايك: كل ضغطة جلسة جديدة، والزرار في إيدينا مش في إيد المتصفح
(() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const noMic = !SR || /FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent);
  const NO_MIC = 'استخدم مايك الكيبورد، أو افتح اللينك في Chrome أو Safari';
  const ERRORS = {
    'not-allowed': 'اسمح للموقع باستخدام المايك من إعدادات المتصفح',
    'service-not-allowed': 'على الآيفون فعّل الإملاء (Dictation) واستخدم Safari',
    'network': 'المايك محتاج إنترنت',
    'audio-capture': 'مش لاقي مايك، أو تطبيق تاني مستخدمه'
  };
  const DRAFT = 'parlamanak_draft_v1';
  let rec = null, on = false, empty = 0, idle, killer;

  const save = () => { try { localStorage.setItem(DRAFT, msg.value); } catch (e) {} };
  try { msg.value = msg.value || localStorage.getItem(DRAFT) || ''; } catch (e) {}
  msg.addEventListener('input', save);
  window.addEventListener('pagehide', save);

  function ui(note) {
    mic.classList.toggle('listening', on);
    document.body.classList.toggle('is-listening', on);
    mic.textContent = on ? '⏹️' : '🎤';
    hint.textContent = note || (on ? 'بسمعك... دوس تاني للإيقاف' : 'اضغط وابدأ تكلم');
  }

  function drop() { // يقفل الجلسة القديمة نهائيًا
    clearTimeout(killer);
    if (!rec) return;
    rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
    try { rec.abort(); } catch (e) {}
    rec = null;
  }

  // مفيش جلسة جديدة إلا لما القديمة تقفل خالص (مهم للآيفون)
  function stop(note, discard) {
    on = false;
    clearTimeout(idle);
    clearTimeout(killer);
    const r = rec;
    if (!r) return ui(note);
    mic.disabled = true;
    ui('ثانية واحدة...');
    const done = () => {
      if (rec !== r) return;
      drop();
      setTimeout(() => { mic.disabled = false; ui(note); }, 500);
    };
    r.onstart = r.onerror = null;
    if (discard) r.onresult = null;
    r.onend = done;
    killer = setTimeout(done, 1500);
    try { discard ? r.abort() : r.stop(); } catch (e) { done(); }
  }

  function wait() { // 15 ثانية من غير كلام = اقفل
    clearTimeout(idle);
    idle = setTimeout(() => stop('وقف عشان مفيش صوت، دوس تاني', true), 15000);
  }

  function listen(again) {
    drop();
    const r = new SR(), base = msg.value.trim();
    let heard = false;
    r.lang = 'ar-EG';
    r.continuous = /iPad|iPhone|iPod/.test(navigator.userAgent); // الآيفون يفضل فاتح، وأندرويد بيكرر لو true
    r.interimResults = true;
    r.onstart = () => { if (on) ui(); };
    r.onresult = e => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) {
        const part = e.results[i][0].transcript.trim();
        text = part.startsWith(text) ? part : text + ' ' + part; // يمنع التكرار
      }
      if (!text) return;
      heard = true;
      empty = 0;
      msg.value = (base + ' ' + text).trim();
      save();
      if (on) wait();
    };
    r.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // onend يكمل
      stop('', true);
      say(again ? 'دوس المايك تاني تكمل' : ERRORS[e.error] || 'المايك وقف، جرّب تاني', true);
    };
    r.onend = () => {
      rec = null;
      if (!on) return;
      if (!heard && ++empty >= 3) return stop('مسمعتش صوت، دوس تاني');
      setTimeout(() => { if (on && !rec) listen(true); }, 400);
    };
    rec = r;
    try { r.start(); } catch (e) { stop('دوس المايك تاني', true); }
  }

  mic.onclick = () => {
    if (on) return stop();
    if (noMic) { msg.focus(); return say(NO_MIC, true); }
    on = true;
    empty = 0;
    ui('ثانية واحدة...');
    wait();
    listen(); // من جوه الضغطة مباشرة، من غير تأخير
  };

  $('send').addEventListener('click', () => stop('', true), true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && on) stop('', true); });

  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
    #main { justify-content: flex-start; overflow-y: auto; }
    #main > * { flex-shrink: 0; }
    #main > h1 { margin-top: auto; }
    #main > #toAbout { margin-bottom: auto; }
    #mic:disabled { opacity: .5; }
  ` }));
  ui(noMic ? NO_MIC : '');
})();