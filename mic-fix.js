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
let rec = null, wantMic = false, silent = 0, timer;

function micUI(on, text) {
  mic.classList.toggle('listening', on);
  document.body.classList.toggle('is-listening', on);
  hint.textContent = text || (on ? 'بسمعك... اتكلم' : noMic ? NO_MIC : 'اضغط وابدأ تكلم');
}

function stopMic(discard) {
  wantMic = false;
  clearTimeout(timer);
  micUI(false);
  if (!rec) return;
  if (discard) rec.onresult = null;
  try { discard ? rec.abort() : rec.stop(); } catch (e) {}
}

function listen() {
  const r = new SR(), base = msg.value.trim();
  let heard = false;
  r.lang = 'ar-EG';
  r.continuous = false;   // true بيكرر الكلام على أندرويد
  r.interimResults = true;
  r.onstart = () => { clearTimeout(timer); if (wantMic) micUI(true); };
  r.onresult = e => {
    heard = true;
    msg.value = (base + ' ' + e.results[e.results.length - 1][0].transcript).trim();
  };
  r.onerror = e => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    stopMic(true);
    say(MIC_ERRORS[e.error] || 'المايك وقف، جرّب تاني', true);
  };
  r.onend = () => {
    if (rec !== r) return;
    rec = null;
    silent = heard ? 0 : silent + 1;
    if (wantMic && silent < 3) {
      setTimeout(() => { if (wantMic && !rec) listen(); }, 250);
    } else {
      const quiet = wantMic;
      stopMic();
      if (quiet) hint.textContent = 'مسمعتش صوت، اضغط المايك تاني';
    }
  };
  rec = r;
  clearTimeout(timer);
  timer = setTimeout(() => { stopMic(true); say('المايك مش بيستجيب. ' + NO_MIC, true); }, 10000);
  try { r.start(); } catch (e) { stopMic(true); say('المايك مشغول، اضغط تاني', true); }
}

mic.onclick = () => {
  if (wantMic) return stopMic();
  if (noMic) return say(NO_MIC, true);
  wantMic = true;
  silent = 0;
  micUI(false, 'جاري تشغيل المايك...');
  listen();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) stopMic(); });
micUI(false);

$('send').addEventListener('click', () => stopMic(true), true);
document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
  /* الشاشة الرئيسية تعمل scroll على الموبايلات الصغيرة */
  #main { justify-content: flex-start; overflow-y: auto; }
  #main > * { flex-shrink: 0; }
  #main > h1 { margin-top: auto; }
  #main > #toAbout { margin-bottom: auto; }
` }));
})();