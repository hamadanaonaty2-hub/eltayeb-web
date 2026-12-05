/* AL TAYEB — أول تسجيل دخول: إنشاء بروفايل + اسم مستخدم (أو تخطي) ثم قرع طبول ثم الروبوتات تحيّيك ثم إطار صورتك بجانب الحساب */
(function () {
  "use strict";
  if (window.AltaOnboard) return;
  var LG = function () { try { return (typeof L !== "undefined" && L) || "ar"; } catch (e) { return "ar"; } };
  var TT = {
    ar: { h: "أهلاً بيك في الطيب!", p: "كمّل ملفك الشخصي علشان تقدر تنشر وتراسل وتبيع في Elteab. تقدر تتخطى وتعمله بعدين.", name: "الاسم الظاهر", user: "اسم المستخدم (ID) — إنجليزي/أرقام/_", photo: "صورتك الشخصية (اختياري)", ok: "إنشاء ملفي الشخصي", skip: "تخطي", drum: "استعد...", err: "حدث خطأ، حاول مرة أخرى.", hello: "تم إنشاء ملفك" },
    en: { h: "Welcome to Eltaeb!", p: "Complete your profile to post, message and sell on Elteab. You can skip and do it later.", name: "Display name", user: "Username (ID) — letters/numbers/_", photo: "Profile photo (optional)", ok: "Create my profile", skip: "Skip", drum: "Get ready...", err: "Something went wrong, try again.", hello: "Profile created" }
  };
  TT.fr = TT.en; TT.es = TT.en;
  var tt = function () { return TT[LG()] || TT.ar; };
  var tok = function () { try { var s = JSON.parse(localStorage.getItem("tses") || "null"); return s && s.token && (!s.exp || s.exp > Date.now()) ? s.token : ""; } catch (e) { return ""; } };
  async function api(url, body) {
    var o = { headers: { authorization: "Bearer " + tok() } };
    if (body !== undefined) { o.method = "POST"; o.headers["content-type"] = "application/json"; o.body = JSON.stringify(body); }
    var r = await fetch(url, o), j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) { var e = new Error(j.error || tt().err); e.data = j; throw e; } return j;
  }
  var css = ".ob-ov{position:fixed;inset:0;background:#000a;z-index:99989;display:flex;align-items:center;justify-content:center;padding:14px}" +
    ".ob-card{background:var(--card,#fff);color:var(--text,#111);border-radius:22px;max-width:420px;width:100%;padding:20px;box-shadow:0 24px 70px #000a;max-height:92vh;overflow:auto}" +
    ".ob-card h3{margin:0 0 6px;font-size:21px}.ob-card p{margin:0 0 10px;font-size:14px;opacity:.8;line-height:1.7}.ob-card label{display:block;font-size:13px;margin:10px 0 4px;opacity:.75}" +
    ".ob-card input{width:100%;border:1px solid #8884;background:var(--light,#f6f4f4);color:inherit;border-radius:12px;padding:10px 12px;font:inherit;font-size:15px;box-sizing:border-box}" +
    ".ob-pv{display:flex;align-items:center;gap:12px}.ob-pv img{width:64px;height:64px;border-radius:50%;object-fit:cover;background:#000;border:3px solid #d4141c}" +
    ".ob-row{display:flex;gap:8px;margin-top:16px}.ob-row button{flex:1;padding:12px;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:15px;cursor:pointer}.ob-go{background:#d4141c;color:#fff}.ob-sk{background:var(--light,#eee);color:inherit}" +
    ".ob-err{color:#d4141c;font-size:13px;min-height:18px;margin-top:8px}" +
    ".ob-drum{position:fixed;inset:0;z-index:99991;background:radial-gradient(circle,#2a0509,#000 70%);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;gap:10px;transition:opacity .5s}" +
    ".ob-drum.out{opacity:0}.ob-drum b{font-size:24px;letter-spacing:1px}.ob-drum svg{width:210px;height:210px}" +
    ".ob-s1{transform-origin:70px 40px;animation:obs1 .12s ease-in-out infinite alternate}.ob-s2{transform-origin:130px 40px;animation:obs1 .12s ease-in-out infinite alternate-reverse}@keyframes obs1{from{transform:rotate(-14deg)}to{transform:rotate(12deg)}}" +
    ".ob-dr{transform-origin:100px 130px;animation:obsh .09s linear infinite alternate}@keyframes obsh{from{transform:translateY(0) scale(1)}to{transform:translateY(2px) scale(1.012)}}" +
    ".ab-av{position:relative;flex:none;width:40px;height:40px;border-radius:50%;padding:3px;background:conic-gradient(#d4141c,#5c070d,#ff6a73,#d4141c);box-shadow:0 0 12px #d4141caa;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;animation:abav .7s cubic-bezier(.2,1.5,.4,1) both}" +
    ".ab-av img,.ab-av span{width:100%;height:100%;border-radius:50%;object-fit:cover;background:#111;border:2px solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:15px;box-sizing:border-box}" +
    ".ab-av:before{content:'';position:absolute;inset:-4px;border-radius:50%;border:2px solid #d4141c88;animation:abring 2.2s ease-out infinite}" +
    "@keyframes abav{from{transform:scale(0) rotate(-120deg);opacity:0}to{transform:none;opacity:1}}@keyframes abring{from{transform:scale(.9);opacity:1}to{transform:scale(1.35);opacity:0}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  /* ---------- صوت قرع الطبول ---------- */
  function drumSound() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; var c = new AC(), sr = c.sampleRate;
      var buf = c.createBuffer(1, sr * 0.25, sr), d = buf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      var hit = function (t, vol) { var s = c.createBufferSource(); s.buffer = buf; var f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1800; var g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09); s.connect(f); f.connect(g); g.connect(c.destination); s.start(t); s.stop(t + 0.1);
        var o = c.createOscillator(), og = c.createGain(); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.08); og.gain.setValueAtTime(vol * .5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(og); og.connect(c.destination); o.start(t); o.stop(t + 0.11); };
      var t = c.currentTime + 0.05, gap = 0.12; for (var n = 0; t < c.currentTime + 1.9; n++) { hit(t, 0.25 + Math.min(n * 0.012, 0.5)); t += gap; gap = Math.max(0.045, gap * 0.955); }
      var s2 = c.createBufferSource(); s2.buffer = buf; s2.loop = true; var hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 5000; var g2 = c.createGain(); g2.gain.setValueAtTime(0.0001, t); g2.gain.linearRampToValueAtTime(0.5, t + 0.01); g2.gain.exponentialRampToValueAtTime(0.001, t + 1.1); s2.connect(hp); hp.connect(g2); g2.connect(c.destination); s2.start(t); s2.stop(t + 1.2);
    } catch (e) {}
  }
  function drumRoll() {
    return new Promise(function (res) {
      var o = document.createElement("div"); o.className = "ob-drum";
      o.innerHTML = "<svg viewBox='0 0 200 200'><g class='ob-dr'><ellipse cx='100' cy='120' rx='62' ry='16' fill='#f5f5f5'/><path d='M38 120v40c0 9 28 16 62 16s62-7 62-16v-40' fill='#d4141c'/><ellipse cx='100' cy='120' rx='62' ry='16' fill='none' stroke='#222' stroke-width='3'/><path d='M50 130l24 40M82 134l12 44M118 134l-12 44M150 130l-24 40' stroke='#fff' stroke-width='2.5' opacity='.7'/></g><g class='ob-s1'><rect x='66' y='6' width='7' height='84' rx='3.5' fill='#e9d3a8' transform='rotate(14 70 40)'/></g><g class='ob-s2'><rect x='126' y='6' width='7' height='84' rx='3.5' fill='#e9d3a8' transform='rotate(-14 130 40)'/></g></svg><b></b>";
      o.querySelector("b").textContent = tt().drum; document.body.appendChild(o); drumSound();
      setTimeout(function () { o.classList.add("out"); setTimeout(function () { o.remove(); res(); }, 500); }, 2200);
    });
  }

  /* ---------- إطار صورة البروفايل بجانب الحساب ---------- */
  var AV = { src: "", name: "", has: false, fresh: false };
  function ensureAv() {
    if (!AV.has) { var e = document.getElementById("abAv"); if (e) e.remove(); return; }
    var host = document.getElementById("lgb"); if (!host || !host.parentNode) return;
    var a = document.getElementById("abAv");
    if (!a) { a = document.createElement("a"); a.id = "abAv"; a.className = "ab-av"; a.href = "/media.html"; a.title = AV.name; host.parentNode.insertBefore(a, host); }
    if (a.nextSibling !== host) host.parentNode.insertBefore(a, host);
    a.innerHTML = AV.src ? "<img alt='' src='" + AV.src.replace(/'/g, "%27") + "'>" : "<span></span>";
    if (!AV.src) a.firstChild.textContent = (AV.name || "?").trim().charAt(0).toUpperCase();
    if (!AV.fresh) a.style.animation = "none";
  }
  var q = false; new MutationObserver(function () { if (!q) { q = true; requestAnimationFrame(function () { q = false; ensureAv(); }); } }).observe(document.documentElement, { childList: true, subtree: true });

  /* ---------- المعالج ---------- */
  var busy = false, lastTok = null;
  function fileToJpeg(f, max) {
    return new Promise(function (res, rej) {
      var im = new Image(), u = URL.createObjectURL(f);
      im.onload = function () { var s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", .86)); };
      im.onerror = function () { rej(new Error("الصورة غير صالحة")); }; im.src = u;
    });
  }
  function wizard(me) {
    if (document.querySelector(".ob-ov")) return; var T = tt(), photo = "";
    var o = document.createElement("div"); o.className = "ob-ov"; o.dir = LG() === "ar" ? "rtl" : "ltr";
    o.innerHTML = "<div class='ob-card'><h3></h3><p></p><label class='l1'></label><input class='n' maxlength='40'><label class='l2'></label><input class='h' maxlength='20' dir='ltr' autocapitalize='off' autocomplete='off'><label class='l3'></label><div class='ob-pv'><img alt='' src='/favicon.png'><input type='file' accept='image/*'></div><div class='ob-err'></div><div class='ob-row'><button class='ob-go' type='button'></button><button class='ob-sk' type='button'></button></div></div>";
    var $ = function (s) { return o.querySelector(s); };
    $("h3").textContent = T.h; $("p").textContent = T.p; $(".l1").textContent = T.name; $(".l2").textContent = T.user; $(".l3").textContent = T.photo; $(".ob-go").textContent = T.ok; $(".ob-sk").textContent = T.skip;
    $(".n").value = me.name || ""; $(".h").placeholder = "ahmed_aswan";
    $("input[type=file]").onchange = async function () { try { if (this.files[0]) { photo = await fileToJpeg(this.files[0], 512); $(".ob-pv img").src = photo; } } catch (e) { $(".ob-err").textContent = e.message; } };
    $(".ob-sk").onclick = async function () { try { await api("/api/media/onboard", {}); } catch (e) {} o.remove(); };
    $(".ob-go").onclick = async function () {
      var b = this; b.disabled = true; $(".ob-err").textContent = "";
      try {
        var name = $(".n").value.trim();
        await api("/api/media/account", { handle: $(".h").value.trim().toLowerCase(), name: name, bio: "", avatar: photo || undefined });
        o.remove(); await refresh(true); await drumRoll();
        if (window.AltaRobot) { AltaRobot.play("squad", { welcome: true, name: name }); await new Promise(function (r) { setTimeout(r, 2500); });
          await new Promise(function (r) { var t = setInterval(function () { if (!AltaRobot.state.run) { clearInterval(t); r(); } }, 600); setTimeout(function () { clearInterval(t); r(); }, 30000); }); }
        AV.fresh = true; AV.has = true; var old = document.getElementById("abAv"); if (old) old.remove(); ensureAv();
      } catch (e) { $(".ob-err").textContent = e.message; b.disabled = false; }
    };
    document.body.appendChild(o);
  }
  async function refresh(quiet) {
    var t = tok(); if (!t) { AV.has = false; ensureAv(); return null; }
    try {
      var me = await api("/api/media/me"); if (!me.loggedIn) { AV.has = false; ensureAv(); return me; }
      AV.src = me.account ? me.account.avatar || "" : ""; AV.name = me.account ? me.account.name : me.name; AV.has = !!me.account && !quiet; ensureAv(); return me;
    } catch (e) { return null; }
  }
  async function check() {
    var t = tok(); if (t === lastTok || busy) return; lastTok = t; busy = true;
    var me = await refresh(false); busy = false;
    if (me && me.loggedIn && !me.onboarded) setTimeout(function () { wizard(me); }, 1200);
  }
  function init() { check(); setInterval(check, 2500); }
  window.AltaOnboard = { check: check, refresh: function () { return refresh(false); }, wizard: wizard };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
