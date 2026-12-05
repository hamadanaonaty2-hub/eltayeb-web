/* AL TAYEB — روبوت الطيب (مفاصل متحركة + تعبيرات جسد + ذكاء اصطناعي)
   مشاهد: ترحيب / تنظيف الموقع / الوقوف فوق زر / فريق من 4 روبوتات (فضي + أحمر + أسود + أحمر/أسود)
   يطير عند المغادرة. يتصل بـ /api/chat في server.js */
(function () {
  "use strict";
  if (window.AltaRobot) return;

  /* ---------- ألوان الروبوتات ---------- */
  var SCH = {
    silver: { s1: "#f4f5f7", s2: "#b3b9c2", d1: "#2b2d33", d2: "#0d0e11", acc: "#e11d2e", glow: "#9ff0ff" },
    red:    { s1: "#ff4d5b", s2: "#b3121f", d1: "#2a0b0e", d2: "#0d0405", acc: "#ffffff", glow: "#ffe9a8" },
    black:  { s1: "#44464f", s2: "#15161a", d1: "#14151a", d2: "#050506", acc: "#ff2a3a", glow: "#ff6670" },
    armor:  { s1: "#e6e9ee", s2: "#646b77", d1: "#25272d", d2: "#0b0c0f", acc: "#ffc400", glow: "#ffc400", armor: true },
    split:  { s1: "#ff3b4a", s2: "#25262c", d1: "#1a1b20", d2: "#08080a", acc: "#ffffff", glow: "#ffd2d6", split: true }
  };

  /* ---------- رسم الروبوت (SVG بمفاصل منفصلة) ---------- */
  function svg(c) {
    var u = "r" + Math.random().toString(36).slice(2, 8), S = "url(#" + u + "s)", D = "url(#" + u + "d)", G = c.glow, A = c.acc;
    var sg = c.split
      ? '<stop offset="0" stop-color="' + c.s1 + '"/><stop offset=".5" stop-color="' + c.s1 + '"/><stop offset=".5" stop-color="' + c.s2 + '"/><stop offset="1" stop-color="' + c.s2 + '"/>'
      : '<stop offset="0" stop-color="' + c.s1 + '"/><stop offset="1" stop-color="' + c.s2 + '"/>';
    var tool = function (x) { return '<g class="tool"><rect x="' + (x - 3) + '" y="198" width="6" height="22" rx="3" fill="' + D + '"/><rect x="' + (x - 17) + '" y="218" width="34" height="7" rx="3" fill="#bfefff"/></g>'; };
    var SIGN = function (x) { return '<rect class="sgp" x="' + (x - 2) + '" y="196" width="4" height="18" fill="' + D + '"/><g class="sign" transform="rotate(180 ' + x + ' 234)"><path d="M' + x + ' 210L' + (x + 26) + ' 258L' + (x - 26) + ' 258Z" fill="#ffd400" stroke="#1b1b1b" stroke-width="4" stroke-linejoin="round"/><rect x="' + (x - 2.5) + '" y="226" width="5" height="17" rx="2" fill="#1b1b1b"/><circle cx="' + x + '" cy="250" r="3" fill="#1b1b1b"/></g>'; };
    var arm = function (x, k) {
      return '<g class="a' + k + '1"><circle cx="' + x + '" cy="138" r="10" fill="' + D + '"/>' + (c.armor ? '<circle cx="' + x + '" cy="136" r="15" fill="' + S + '" stroke="' + A + '" stroke-width="3"/>' : '') + '<rect x="' + (x - 8) + '" y="136" width="16" height="30" rx="8" fill="' + D + '"/><rect x="' + (x - 1.5) + '" y="141" width="3" height="19" rx="1.5" fill="' + G + '" class="led"/>' +
        '<g class="a' + k + '2"><circle cx="' + x + '" cy="164" r="8" fill="' + S + '"/><circle cx="' + x + '" cy="164" r="6" fill="none" stroke="' + A + '" stroke-width="2"/><rect x="' + (x - 7) + '" y="162" width="14" height="28" rx="7" fill="' + S + '"/>' +
        '<rect x="' + (x - 8) + '" y="188" width="16" height="14" rx="6" fill="' + D + '"/><rect x="' + (x - 7) + '" y="200" width="4" height="9" rx="2" fill="' + D + '"/><rect x="' + (x - 2) + '" y="201" width="4" height="10" rx="2" fill="' + D + '"/><rect x="' + (x + 3) + '" y="200" width="4" height="9" rx="2" fill="' + D + '"/><rect x="' + (x + (k === "L" ? -11 : 7)) + '" y="190" width="5" height="9" rx="2.5" fill="' + D + '"/><circle cx="' + x + '" cy="193" r="3" fill="' + A + '"/>' + (k === "R" ? tool(x) + (c.armor ? SIGN(x) : "") : "") + "</g></g>";
    };
    var leg = function (x, k) {
      var fx = k === "L" ? x - 20 : x - 14;
      return '<g class="l' + k + '1"><rect x="' + (x - 8) + '" y="196" width="16" height="30" rx="8" fill="' + D + '"/><rect x="' + (x - 1.5) + '" y="202" width="3" height="18" rx="1.5" fill="' + G + '" class="led"/>' +
        '<g class="l' + k + '2"><circle cx="' + x + '" cy="226" r="8" fill="' + S + '"/><circle cx="' + x + '" cy="226" r="5.5" fill="none" stroke="' + A + '" stroke-width="2"/>' + (c.armor ? '<ellipse cx="' + x + '" cy="228" rx="11" ry="9" fill="' + S + '" stroke="' + A + '" stroke-width="2.5"/>' : '') + '<rect x="' + (x - 8) + '" y="224" width="16" height="30" rx="8" fill="' + S + '"/>' +
        '<g class="l' + k + '3"><rect x="' + fx + '" y="252" width="34" height="14" rx="7" fill="' + D + '"/><rect x="' + (fx + 3) + '" y="262" width="28" height="3" rx="1.5" fill="' + G + '" opacity=".85"/><rect x="' + (k === "L" ? fx : fx + 22) + '" y="258" width="12" height="4" rx="2" fill="' + A + '"/></g></g></g>';
    };
    var faces =
      '<g class="fc fc-normal"><ellipse class="eL" cx="86" cy="74" rx="6" ry="8" fill="' + G + '"/><ellipse class="eR" cx="114" cy="74" rx="6" ry="8" fill="' + G + '"/></g>' +
      '<g class="fc fc-happy" fill="none" stroke="' + G + '" stroke-width="4.5" stroke-linecap="round"><path d="M77 80Q86 66 95 80"/><path d="M105 80Q114 66 123 80"/></g>' +
      '<g class="fc fc-surprised" fill="none" stroke="' + G + '" stroke-width="3.5"><circle cx="86" cy="74" r="9"/><circle cx="114" cy="74" r="9"/></g>' +
      '<g class="fc fc-think" stroke="' + G + '" stroke-width="4.5" stroke-linecap="round"><path d="M77 76h18" fill="none"/><ellipse cx="114" cy="74" rx="6" ry="8" fill="' + G + '" stroke="none"/><path d="M104 60l20-4" fill="none"/></g>' +
      '<g class="fc fc-sad" fill="none" stroke="' + G + '" stroke-width="4.5" stroke-linecap="round"><path d="M77 74Q86 84 95 74"/><path d="M105 74Q114 84 123 74"/></g>' +
      '<g class="fc fc-angry" stroke="' + G + '" stroke-width="4.5" stroke-linecap="round" fill="' + G + '"><path d="M74 62L96 71M126 62L104 71" fill="none"/><ellipse cx="86" cy="79" rx="5" ry="6" stroke="none"/><ellipse cx="114" cy="79" rx="5" ry="6" stroke="none"/></g>' +
      '<g class="fc fc-wink"><path d="M77 80Q86 66 95 80" fill="none" stroke="' + G + '" stroke-width="4.5" stroke-linecap="round"/><ellipse cx="114" cy="74" rx="6" ry="8" fill="' + G + '"/></g>';
    return '<svg class="abx" viewBox="0 0 200 310" xmlns="http://www.w3.org/2000/svg" data-pose="idle" data-face="normal" style="filter:drop-shadow(0 6px 7px rgba(0,0,0,.35)) drop-shadow(0 0 5px ' + G + '55)">' +
      '<defs><linearGradient id="' + u + 's" x1="0" y1="0" x2="1" y2="1">' + sg + '</linearGradient>' +
      '<linearGradient id="' + u + 'd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c.d1 + '"/><stop offset="1" stop-color="' + c.d2 + '"/></linearGradient><clipPath id="' + u + 'c"><ellipse cx="100" cy="72" rx="40" ry="33"/></clipPath></defs>' +
      '<ellipse class="sh" cx="100" cy="288" rx="46" ry="6" fill="#000" opacity=".25"/>' +
      '<g class="bd">' + leg(86, "L") + leg(114, "R") +
      '<g class="fl"><path d="M76 266Q86 304 96 266Z" fill="#ffae2b"/><path d="M80 266Q86 290 92 266Z" fill="#fff3b0"/><path d="M104 266Q114 304 124 266Z" fill="#ffae2b"/><path d="M108 266Q114 290 120 266Z" fill="#fff3b0"/></g>' +
      '<rect x="92" y="114" width="16" height="12" rx="4" fill="' + D + '"/>' +
      '<g class="tor"><rect x="66" y="122" width="68" height="70" rx="22" fill="' + S + '"/><path d="M80 126L100 160L120 126Z" fill="' + D + '" opacity=".92"/>' +
      (c.armor ? '<path d="M72 128H128L120 178H80Z" fill="' + S + '" stroke="' + A + '" stroke-width="3" stroke-linejoin="round"/><path d="M100 132V174" stroke="' + A + '" stroke-width="3"/>' : '') + '<circle cx="100" cy="148" r="15" fill="' + D + '"/><circle class="rng" cx="100" cy="148" r="11.5" fill="none" stroke="' + G + '" stroke-width="2" stroke-dasharray="4 5"/><circle class="core" cx="100" cy="148" r="6" fill="' + G + '"/><path d="M78 166h10M112 166h10M78 172h10M112 172h10" stroke="' + D + '" stroke-width="2" stroke-linecap="round" opacity=".5"/><rect x="82" y="170" width="36" height="4" rx="2" fill="' + A + '"/><rect x="74" y="186" width="52" height="16" rx="8" fill="' + D + '"/><rect x="82" y="192" width="36" height="3" rx="1.5" fill="' + A + '"/></g>' +
      arm(64, "L") + arm(136, "R") +
      '<g class="hd"><rect x="97" y="14" width="6" height="10" rx="3" fill="' + D + '"/><circle class="ant" cx="100" cy="12" r="4.5" fill="' + A + '"/>' +
      '<ellipse cx="100" cy="68" rx="54" ry="50" fill="' + S + '"/><ellipse cx="76" cy="40" rx="26" ry="12" fill="#fff" opacity=".28" transform="rotate(-22 76 40)"/><path d="M100 20V32M62 40Q72 34 82 31M138 40Q128 34 118 31" fill="none" stroke="' + D + '" stroke-width="2" opacity=".35"/>' + (c.armor ? '<path d="M100 22C78 -10 122 -10 100 22Z" fill="' + A + '"/><path d="M48 62Q100 22 152 62" fill="none" stroke="' + A + '" stroke-width="5"/>' : '') +
      '<circle cx="47" cy="72" r="13" fill="' + D + '"/><circle cx="47" cy="72" r="6" fill="' + S + '"/><circle class="led" cx="47" cy="72" r="2.6" fill="' + G + '"/><circle cx="153" cy="72" r="13" fill="' + D + '"/><circle cx="153" cy="72" r="6" fill="' + S + '"/><circle class="led" cx="153" cy="72" r="2.6" fill="' + G + '"/>' +
      '<ellipse cx="100" cy="72" rx="40" ry="33" fill="#07080b"/><ellipse cx="100" cy="72" rx="40" ry="33" fill="none" stroke="' + G + '" stroke-opacity=".55" stroke-width="2"/><g clip-path="url(#' + u + 'c)"><rect class="scan" x="56" y="38" width="9" height="68" fill="' + G + '" opacity=".16"/></g><ellipse cx="86" cy="56" rx="16" ry="7" fill="#fff" opacity=".13" transform="rotate(-20 86 56)"/>' + faces + "</g></g></svg>";
  }

  /* ---------- CSS ---------- */
  var css = [
    ".abw{position:fixed;z-index:99997;pointer-events:none;left:0;top:0}",
    ".abi{pointer-events:auto;cursor:pointer;transform-origin:50% 90%}",
    ".abx{overflow:visible;display:block;width:100%;height:auto}.abx *{transform-box:view-box}",
    ".abx .hd{transform-origin:100px 118px}.abx .aL1{transform-origin:64px 138px}.abx .aL2{transform-origin:64px 164px}.abx .aR1{transform-origin:136px 138px}.abx .aR2{transform-origin:136px 164px}",
    ".abx .lL1{transform-origin:86px 198px}.abx .lL2{transform-origin:86px 226px}.abx .lL3{transform-origin:86px 254px}.abx .lR1{transform-origin:114px 198px}.abx .lR2{transform-origin:114px 226px}.abx .lR3{transform-origin:114px 254px}",
    ".abx .eL{transform-origin:86px 74px}.abx .eR{transform-origin:114px 74px}.abx .fl{transform-origin:100px 266px;opacity:0}.abx .tool{opacity:0}",
    ".abx .fc{opacity:0}.abx[data-face=normal] .fc-normal,.abx[data-face=happy] .fc-happy,.abx[data-face=surprised] .fc-surprised,.abx[data-face=think] .fc-think,.abx[data-face=sad] .fc-sad,.abx[data-face=wink] .fc-wink,.abx[data-face=angry] .fc-angry{opacity:1}",
    ".abx .scan{animation:ascan 3.4s linear infinite}@keyframes ascan{from{transform:translateX(0)}to{transform:translateX(86px)}}.abx .rng{transform-origin:100px 148px;animation:arot 7s linear infinite}@keyframes arot{to{transform:rotate(360deg)}}.abx .ant,.abx .led{animation:acore 1.4s ease-in-out infinite}",
    ".abx .eL,.abx .eR{animation:ablk 4.2s infinite}.abx .core{animation:acore 1.6s ease-in-out infinite}",
    ".abx .bd{animation:abob 2.4s ease-in-out infinite}.abx .aL1{animation:asL 3s ease-in-out infinite}.abx .aR1{animation:asR 3s ease-in-out infinite}.abx .hd{animation:ahd 4s ease-in-out infinite}",
    "@keyframes ablk{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}@keyframes acore{50%{opacity:.35}}@keyframes abob{50%{transform:translateY(-3px)}}",
    "@keyframes asL{50%{transform:rotate(5deg)}}@keyframes asR{50%{transform:rotate(-5deg)}}@keyframes ahd{25%{transform:rotate(3deg)}75%{transform:rotate(-3deg)}}",
    /* wave */
    ".abx[data-pose=wave] .aR1{animation:awv1 1s ease-in-out infinite}.abx[data-pose=wave] .aR2{animation:awv2 .5s ease-in-out infinite alternate}",
    "@keyframes awv1{0%,100%{transform:rotate(-148deg)}50%{transform:rotate(-158deg)}}@keyframes awv2{from{transform:rotate(-32deg)}to{transform:rotate(32deg)}}",
    /* happy */
    ".abx[data-pose=happy] .bd{animation:ajmp .55s ease-in-out infinite}.abx[data-pose=happy] .aL1{animation:ahL .55s ease-in-out infinite}.abx[data-pose=happy] .aR1{animation:ahR .55s ease-in-out infinite}",
    ".abx[data-pose=happy] .lL1,.abx[data-pose=happy] .lR1{animation:ahl .55s ease-in-out infinite}.abx[data-pose=happy] .hd{animation:ahd .55s ease-in-out infinite}",
    "@keyframes ajmp{50%{transform:translateY(-20px)}}@keyframes ahL{0%,100%{transform:rotate(140deg)}50%{transform:rotate(165deg)}}@keyframes ahR{0%,100%{transform:rotate(-140deg)}50%{transform:rotate(-165deg)}}@keyframes ahl{50%{transform:rotate(10deg)}}",
    /* walk */
    ".abx[data-pose=walk] .bd{animation:abobw .36s ease-in-out infinite}.abx[data-pose=walk] .lL1{animation:awlk .72s ease-in-out infinite}.abx[data-pose=walk] .lR1{animation:awlk .72s ease-in-out infinite -.36s}",
    ".abx[data-pose=walk] .lL2{animation:awk2 .72s ease-in-out infinite}.abx[data-pose=walk] .lR2{animation:awk2 .72s ease-in-out infinite -.36s}",
    ".abx[data-pose=walk] .aL1{animation:awa .72s ease-in-out infinite}.abx[data-pose=walk] .aR1{animation:awa .72s ease-in-out infinite -.36s}",
    "@keyframes abobw{50%{transform:translateY(-5px)}}@keyframes awlk{0%,100%{transform:translateY(0) rotate(-9deg)}50%{transform:translateY(-10px) rotate(9deg)}}@keyframes awk2{0%,100%{transform:rotate(0)}50%{transform:rotate(-24deg)}}@keyframes awa{0%,100%{transform:rotate(-24deg)}50%{transform:rotate(24deg)}}",
    /* clean */
    ".abx[data-pose=clean] .tool{opacity:1}.abx[data-pose=clean] .aR1{transform:rotate(-105deg);animation:none}.abx[data-pose=clean] .aR2{animation:acl .45s ease-in-out infinite alternate}",
    ".abx[data-pose=clean] .aL1{transform:rotate(24deg);animation:none}.abx[data-pose=clean] .aL2{transform:rotate(-65deg)}.abx[data-pose=clean] .bd{animation:acbd .9s ease-in-out infinite}.abx[data-pose=clean] .hd{animation:achd .9s ease-in-out infinite}",
    "@keyframes acl{from{transform:rotate(-40deg)}to{transform:rotate(40deg)}}@keyframes acbd{0%,100%{transform:translateX(-4px)}50%{transform:translateX(4px)}}@keyframes achd{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}",
    /* fly */
    ".abx[data-pose=fly] .fl{opacity:1;animation:afl .1s ease-in-out infinite alternate}.abx[data-pose=fly] .sh{opacity:0}.abx[data-pose=fly] .bd{animation:afy 1s ease-in-out infinite}",
    ".abx[data-pose=fly] .aL1{transform:rotate(28deg);animation:none}.abx[data-pose=fly] .aR1{transform:rotate(-28deg);animation:none}.abx[data-pose=fly] .lL1{transform:rotate(7deg)}.abx[data-pose=fly] .lR1{transform:rotate(-7deg)}.abx[data-pose=fly] .lL2,.abx[data-pose=fly] .lR2{transform:rotate(-10deg)}",
    "@keyframes afl{from{transform:scaleY(.8)}to{transform:scaleY(1.35)}}@keyframes afy{50%{transform:translateY(-8px)}}",
    /* think / present / sad / surprised */
    ".abx[data-pose=think] .aR1{transform:rotate(-40deg);animation:none}.abx[data-pose=think] .aR2{transform:rotate(-135deg)}.abx[data-pose=think] .hd{animation:ath 1.8s ease-in-out infinite}@keyframes ath{50%{transform:rotate(-9deg)}0%,100%{transform:rotate(-3deg)}}",
    ".abx[data-pose=present] .aL1{transform:rotate(58deg);animation:none}.abx[data-pose=present] .aR1{transform:rotate(-58deg);animation:none}.abx[data-pose=present] .aL2{animation:apL 1.2s ease-in-out infinite alternate}.abx[data-pose=present] .aR2{animation:apR 1.2s ease-in-out infinite alternate}",
    "@keyframes apL{from{transform:rotate(10deg)}to{transform:rotate(40deg)}}@keyframes apR{from{transform:rotate(-10deg)}to{transform:rotate(-40deg)}}",
    ".abx[data-pose=sad] .hd{transform:rotate(7deg) translateY(5px);animation:none}.abx[data-pose=sad] .aL1,.abx[data-pose=sad] .aR1{animation:none}.abx[data-pose=sad] .bd{animation:none;transform:translateY(3px)}",
    ".abx[data-pose=surprised] .bd{animation:asu .4s ease-out 1 both}.abx[data-pose=surprised] .aL1{transform:rotate(80deg);animation:none}.abx[data-pose=surprised] .aR1{transform:rotate(-80deg);animation:none}.abx[data-pose=surprised] .aL2{transform:rotate(45deg)}.abx[data-pose=surprised] .aR2{transform:rotate(-45deg)}@keyframes asu{from{transform:translateY(0)}40%{transform:translateY(-14px)}to{transform:translateY(0)}}",
    ".abx .sign,.abx .sgp{opacity:0}.abx[data-pose=warn] .sign,.abx[data-pose=warn] .sgp{opacity:1}",
    ".abx[data-pose=warn] .aR1{transform:rotate(-165deg);animation:none}.abx[data-pose=warn] .aR2{animation:awn .22s ease-in-out infinite alternate}.abx[data-pose=warn] .aL1{transform:rotate(24deg);animation:none}.abx[data-pose=warn] .aL2{transform:rotate(-65deg)}",
    ".abx[data-pose=warn] .hd{animation:ano .55s ease-in-out infinite}.abx[data-pose=warn] .lL1{transform:rotate(8deg)}.abx[data-pose=warn] .lR1{transform:rotate(-8deg)}@keyframes awn{from{transform:rotate(-8deg)}to{transform:rotate(8deg)}}@keyframes ano{25%{transform:rotate(-10deg)}75%{transform:rotate(10deg)}}",
    ".abb.warn{border:3px solid #ffc400}.abflash{position:fixed;inset:0;z-index:99995;pointer-events:none;background:radial-gradient(circle,rgba(255,196,0,.35),transparent 65%);animation:afls .8s ease-out forwards}@keyframes afls{from{opacity:1}to{opacity:0}}",
    /* الفقاعة */
    ".abb{position:absolute;left:50%;bottom:100%;margin-bottom:2px;width:240px;max-width:78vw;transform:translateX(calc(-50% + var(--dx,0px)));background:#fff;color:#111;border-radius:16px;padding:11px 13px;font-size:14px;line-height:1.7;box-shadow:0 8px 26px #0005;pointer-events:auto;text-align:start}",
    ".abb.below{bottom:auto;top:100%;margin:2px 0 0}[data-theme=dark] .abb{background:#2f2f2f;color:#fff}",
    ".abb .abc{position:absolute;top:-11px;inset-inline-start:-6px;width:26px;height:26px;border-radius:50%;border:0;background:#d3122a;color:#fff;font-size:17px;line-height:1;cursor:pointer}",
    ".abb .abs{display:block;margin-top:6px;border:0;background:none;color:#888;font:inherit;font-size:11px;text-decoration:underline;cursor:pointer;padding:0}",
    ".abb .abq{display:flex;gap:6px;margin-top:8px}.abb .abq input{flex:1;min-width:0;border:1px solid #ccc;border-radius:10px;padding:7px 9px;font:inherit;font-size:13px;background:#f6f4f4;color:#111}[data-theme=dark] .abb .abq input{background:#1f1f1f;color:#fff;border-color:#555}",
    ".abb .abq button,.abb .aba{border:0;border-radius:10px;background:var(--grad,#d3122a);color:#fff;padding:7px 11px;font:inherit;font-size:13px;cursor:pointer}.abb .aba{margin-top:8px}",
    ".abspk{position:fixed;z-index:99998;pointer-events:none;animation:aspk .9s ease-out forwards}@keyframes aspk{from{transform:scale(.2) rotate(0);opacity:1}to{transform:translateY(-26px) scale(1.2) rotate(120deg);opacity:0}}",
    ".abshine{position:fixed;inset:0;z-index:99996;pointer-events:none;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.5) 50%,transparent 65%);transform:translateX(-100%);animation:ashn 1.3s ease-in-out forwards}@keyframes ashn{to{transform:translateX(100%)}}",
    ".ab-ask{position:fixed;inset:0;background:#0009;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px}",
    ".ab-card{background:var(--card,#fff);color:var(--text,#111);border-radius:20px;max-width:360px;width:100%;padding:20px;text-align:center;box-shadow:0 20px 60px #0007}",
    ".ab-card .abp{width:96px;margin:0 auto 6px}.ab-card p{margin:6px 0 14px;line-height:1.7}.ab-card .row{display:flex;gap:8px}.ab-card .row button{flex:1;padding:11px;border-radius:12px;border:0;cursor:pointer;font:inherit;font-weight:700}",
    ".ab-yes{background:var(--grad,#d3122a);color:#fff}.ab-no{background:var(--light,#eee);color:inherit}",
    "#abCall{position:fixed;right:14px;bottom:92px;width:46px;height:46px;border-radius:50%;border:0;background:#111;color:#fff;z-index:99990;cursor:pointer;box-shadow:0 6px 18px #0006;display:flex;align-items:center;justify-content:center}#abCall:hover{background:#d3122a}"
  ].join("\n");
  var st = document.createElement("style"); st.id = "ab-css"; st.textContent = css; document.head.appendChild(st);

  /* ---------- اللغة والنصوص ---------- */
  var LG = function () { try { return (typeof L !== "undefined" && L) || "ar"; } catch (e) { return "ar"; } };
  var TX = {
    ar: { gm: "صباح الخير", ge: "مساء الخير", hi: function (w) { return w + "! أنا روبوت الطيب. أفهمك وأساعدك في أي حاجة بالموقع."; }, help: "اسألني عن أي منتج أو عرض، أو اطلب مني أفتح لك صفحة.", ph: "اكتب سؤالك هنا...", think: "ثانية أفكر...", err: "مش قادر أرد دلوقتي، جرّب بعد قليل.",
      cl1: "أهلاً! دقيقة وأنظّف لك الموقع.", cl2: "انظف انظف بافضل الشكل انا المساعد بدون هوان", cl3: "خلصت! الموقع بقى يلمع.", btn: function (l) { return "أنا واقف فوق زر «" + l + "». اضغط عليه لو محتاجه."; }, btn2: "تحب أشرح لك أي حاجة تانية؟",
      squad: function (w) { return w + "! أنا وأصحابي جينا نساعدك. اسألني أي حاجة."; }, bye: "سلام! هرجع لك بعد شوية.", ask: "اسمح لروبوت الطيب يخرج فوق الموقع ليساعدك ويشرح لك؟", yes: "موافق", no: "ليس الآن", stop: "إيقاف الظهور", call: "نادِ الروبوت", welcome: function (n) { return "أهلاً بيك يا " + n + " في عيلة الطيب! كلنا في خدمتك."; }, warn: function (r, n, s) { return "لا! ده مخالف لقواعد المجتمع: " + r + ". تحذير " + n + " من 3." + (s ? " تم إيقاف النشر 24 ساعة." : ""); } },
    en: { gm: "Good morning", ge: "Good evening", hi: function (w) { return w + "! I'm Eltaeb's robot. I understand you and can help with anything on the site."; }, help: "Ask me about any product or offer, or tell me to open a page for you.", ph: "Type your question...", think: "Let me think...", err: "I can't answer right now, try again soon.",
      cl1: "Hi! One minute while I clean the site.", cl2: "Cleaning and polishing...", cl3: "Done! The site is sparkling.", btn: function (l) { return "I'm standing on the “" + l + "” button. Press it if you need it."; }, btn2: "Want me to explain anything else?",
      squad: function (w) { return w + "! My friends and I came to help. Ask me anything."; }, bye: "Bye! I'll be back soon.", ask: "Let Eltaeb's robot pop out over the site to help and guide you?", yes: "Allow", no: "Not now", stop: "Stop appearing", call: "Call the robot", welcome: function (n) { return "Welcome to the Eltaeb family, " + n + "! We are all here for you."; }, warn: function (r, n, s) { return "No! That breaks the community rules: " + r + ". Warning " + n + " of 3." + (s ? " Posting paused for 24 hours." : ""); } },
    fr: { gm: "Bonjour", ge: "Bonsoir", hi: function (w) { return w + " ! Je suis le robot d'Eltaeb. Je peux vous aider sur tout le site."; }, help: "Posez-moi une question sur un produit ou une offre, ou demandez-moi d'ouvrir une page.", ph: "Votre question...", think: "Je réfléchis...", err: "Je ne peux pas répondre maintenant.",
      cl1: "Bonjour ! Une minute, je nettoie le site.", cl2: "Je nettoie et je fais briller...", cl3: "Terminé ! Le site brille.", btn: function (l) { return "Je suis sur le bouton « " + l + " ». Cliquez si besoin."; }, btn2: "Voulez-vous une autre explication ?",
      squad: function (w) { return w + " ! Mes amis et moi venons vous aider."; }, bye: "Au revoir ! Je reviens bientôt.", ask: "Autoriser le robot d'Eltaeb à sortir au-dessus du site pour vous aider ?", yes: "Autoriser", no: "Pas maintenant", stop: "Ne plus apparaître", call: "Appeler le robot", welcome: function (n) { return "Bienvenue dans la famille Eltaeb, " + n + " !"; }, warn: function (r, n, s) { return "Non ! Cela enfreint les règles : " + r + ". Avertissement " + n + " sur 3." + (s ? " Publication suspendue 24 h." : ""); } },
    es: { gm: "Buenos días", ge: "Buenas tardes", hi: function (w) { return w + "! Soy el robot de Eltaeb. Te ayudo con todo en el sitio."; }, help: "Pregúntame por un producto u oferta, o pídeme abrir una página.", ph: "Escribe tu pregunta...", think: "Déjame pensar...", err: "No puedo responder ahora.",
      cl1: "¡Hola! Un minuto mientras limpio el sitio.", cl2: "Limpiando y puliendo...", cl3: "¡Listo! El sitio brilla.", btn: function (l) { return "Estoy sobre el botón «" + l + "». Púlsalo si lo necesitas."; }, btn2: "¿Te explico algo más?",
      squad: function (w) { return w + "! Mis amigos y yo venimos a ayudarte."; }, bye: "¡Adiós! Vuelvo pronto.", ask: "¿Permitir que el robot de Eltaeb salga sobre el sitio para ayudarte?", yes: "Permitir", no: "Ahora no", stop: "No volver a aparecer", call: "Llamar al robot", welcome: function (n) { return "¡Bienvenido a la familia Eltaeb, " + n + "!"; }, warn: function (r, n, s) { return "¡No! Esto rompe las reglas: " + r + ". Aviso " + n + " de 3." + (s ? " Publicación pausada 24 h." : ""); } }
  };
  var tx = function () { return TX[LG()] || TX.ar; };
  var word = function () { var h; try { h = +new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Cairo" }).format(new Date()); } catch (e) { h = new Date().getHours(); } return h >= 4 && h < 12 ? tx().gm : tx().ge; };
  var logged = function () { try { return !!(typeof SESS === "function" && SESS()); } catch (e) { return false; } };

  /* ---------- الروبوت ---------- */
  var Active = [], D = { run: false, token: 0, count: 0, timer: null, main: null, last: "" }, ABORT = {};
  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  function Bot(sch, W) {
    this.W = W; this.H = W * 310 / 200; this.x = -999; this.y = -999; this.dir = 1; this.tilt = 0; this.busy = false; this.last = 0; this.bub = null; this.typing = null;
    var el = document.createElement("div"); el.className = "abw"; el.style.width = W + "px";
    el.innerHTML = '<div class="abi">' + svg(SCH[sch]) + "</div>"; document.body.appendChild(el);
    this.el = el; this.inner = el.firstChild; this.sv = el.querySelector("svg"); Active.push(this);
    var me = this; this.inner.onclick = function () { if (me === D.main) openAsk(me); };
  }
  Bot.prototype = {
    pose: function (p) { this.sv.setAttribute("data-pose", p); },
    face: function (f) { this.sv.setAttribute("data-face", f); },
    xf: function () { this.inner.style.transform = "scaleX(" + this.dir + ") rotate(" + this.tilt * this.dir + "deg)"; },
    place: function (x, y) {
      this.x = x; this.y = y; this.el.style.left = x + "px"; this.el.style.top = y + "px";
      var bb = this.bub; if (bb) { var cx = x + this.W / 2, hw = bb.offsetWidth / 2, dx = Math.max(8 - (cx - hw), 0) - Math.max(cx + hw - innerWidth + 8, 0); bb.style.setProperty("--dx", dx + "px"); bb.classList.toggle("below", y - bb.offsetHeight < 8); }
    },
    hush: function () { clearInterval(this.typing); if (this.bub) { this.bub.remove(); this.bub = null; } },
    say: function (text, o) {
      o = o || {}; var me = this; this.hush(); var T = tx();
      var bb = document.createElement("div"); bb.className = "abb"; bb.dir = LG() === "ar" ? "rtl" : "ltr";
      var span = document.createElement("span"); bb.appendChild(span);
      var x = document.createElement("button"); x.className = "abc"; x.type = "button"; x.setAttribute("aria-label", "close"); x.innerHTML = "&times;"; x.onclick = function () { dismiss(); }; bb.appendChild(x);
      this.el.appendChild(bb); this.bub = bb; this.place(this.x, this.y); this.last = Date.now();
      var i = 0; this.typing = setInterval(function () {
        i += 2; span.textContent = text.slice(0, i); if (me.bub !== bb) return clearInterval(me.typing);
        if (i >= text.length) { clearInterval(me.typing);
          if (o.act) { var a = document.createElement("button"); a.className = "aba"; a.type = "button"; a.textContent = o.act.t; a.onclick = o.act.f; bb.appendChild(a); }
          if (o.ask) askRow(me, bb);
          if (o.stop) { var s = document.createElement("button"); s.className = "abs"; s.type = "button"; s.textContent = T.stop; s.onclick = function () { try { localStorage.setItem("rbAllow", "0"); } catch (e) {} dismiss(); }; bb.appendChild(s); }
          me.place(me.x, me.y); }
      }, 26);
    },
    remove: function () { this.hush(); this.el.remove(); var i = Active.indexOf(this); if (i > -1) Active.splice(i, 1); if (D.main === this) D.main = null; }
  };

  function go(b, x, y, ms, arc) {
    return new Promise(function (res) {
      var x0 = b.x, y0 = b.y, cx = (x0 + x) / 2, cy = Math.min(y0, y) - (arc || 0), t0 = performance.now(), px = x0;
      (function f(n) {
        var t = Math.min(1, (n - t0) / ms), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, m = 1 - e;
        var nx = m * m * x0 + 2 * m * e * cx + e * e * x, ny = m * m * y0 + 2 * m * e * cy + e * e * y;
        b.tilt = arc ? clamp((nx - px) * 1.5, -24, 24) : 0; px = nx; b.xf(); b.place(nx, ny);
        if (t < 1) requestAnimationFrame(f); else { b.tilt = 0; b.xf(); res(); }
      })(t0);
    });
  }
  function wait(ms, tok) { return new Promise(function (res, rej) { var t0 = Date.now(); (function f() { if (tok !== D.token) return rej(ABORT); if (Date.now() - t0 >= ms) return res(); setTimeout(f, 120); })(); }); }
  async function hold(ms, tok, b) { var end = Date.now() + ms; while (Date.now() < end) { await wait(150, tok); if (b && (b.busy || Date.now() - b.last < 9000)) end = Math.max(end, Date.now() + 1500); } }
  var bw = function (n) { return innerWidth < 600 ? (n > 1 ? 70 : 92) : (n > 1 ? 96 : 118); };
  var gy = function (b) { return innerHeight - (innerWidth < 600 ? 100 : 86) - b.H * .858; };
  function sparkle(x, y) { var s = document.createElement("div"); s.className = "abspk"; s.style.left = x + "px"; s.style.top = y + "px"; s.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#fff" stroke="#ffc933" stroke-width="1"/></svg>'; document.body.appendChild(s); setTimeout(function () { s.remove(); }, 900); }
  function shine() { var s = document.createElement("div"); s.className = "abshine"; document.body.appendChild(s); setTimeout(function () { s.remove(); }, 1400); }
  async function exit(b, i) {
    b.hush(); b.pose("fly"); b.face("happy"); b.dir = 1; b.xf();
    var right = Math.random() < .5, tx_ = right ? innerWidth + b.W + 60 : -b.W - 60;
    await go(b, tx_, -b.H - 80, 1500 + (i || 0) * 180, 140 + (i || 0) * 30); b.remove();
  }
  async function enterFly(b, i, x, y) {
    var fromLeft = Math.random() < .5; b.pose("fly"); b.face("happy"); b.place(fromLeft ? -b.W - 60 : innerWidth + 60, -b.H - 80);
    await go(b, x, y, 1500 + (i || 0) * 120, 120); b.pose("idle");
  }

  /* ---------- الذكاء الاصطناعي ---------- */
  function pages() { var s = {}; [].forEach.call(document.querySelectorAll('a[href^="#"]'), function (a) { var h = a.getAttribute("href").slice(1); if (h && /^[a-z0-9_-]{2,24}$/i.test(h)) s[h] = 1; }); return Object.keys(s).slice(0, 24); }
  function authH() { try { var s = JSON.parse(localStorage.getItem("tses") || "null"); return s && s.token ? { authorization: "Bearer " + s.token } : {}; } catch (e) { return {}; } }
  async function askAI(q) {
    var pg = pages(), lang = LG();
    var sys = "أنت روبوت صغير ظريف يخرج فوق موقع الطيب (أجهزة كهربائية وتكييفات) لمساعدة الزائر. صفحته الحالية: " + (location.hash || "#home") + ". المستخدم " + (logged() ? "مسجّل دخول" : "غير مسجّل") + ". أجب بجملة أو جملتين فقط وبلغة الموقع (" + lang + "). أعد JSON فقط بدون أي نص قبله أو بعده وبدون ``` بهذا الشكل: {\"say\":\"ردك\",\"emotion\":\"happy|think|surprised|sad|wink|normal\",\"go\":\"\"}. اجعل go اسماً واحداً من هذه الصفحات فقط إن طلب المستخدم الانتقال إليها وإلا اتركه فارغاً: " + pg.join(", ");
    try {
      var r = await fetch("/api/chat", { method: "POST", headers: Object.assign({ "content-type": "application/json" }, authH()), body: JSON.stringify({ message: q, lang: lang, system: sys, messages: [{ role: "user", content: q }] }) });
      var j = await r.json(); if (!r.ok || j.error) return { say: j.error || tx().err, emotion: "sad" };
      var t = String(j.reply || "").replace(/```json|```/g, "").trim(), o;
      try { o = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch (e) { o = { say: t, emotion: "normal" }; }
      o.say = String(o.say || t).slice(0, 400); o.pages = pg; return o;
    } catch (e) { return { say: tx().err, emotion: "sad" }; }
  }
  var EMO = { happy: "happy", think: "think", surprised: "surprised", sad: "sad", wink: "wave", normal: "present" };
  function askRow(b, bb) {
    var row = document.createElement("div"); row.className = "abq"; var inp = document.createElement("input"), btn = document.createElement("button");
    inp.placeholder = tx().ph; inp.maxLength = 300; btn.type = "button"; btn.innerHTML = "&rarr;"; row.appendChild(inp); row.appendChild(btn); bb.appendChild(row);
    var send = function () { var q = inp.value.trim(); if (q) submit(b, q); };
    btn.onclick = send; inp.onkeydown = function (e) { if (e.key === "Enter") send(); };
    inp.onfocus = function () { b.busy = true; }; inp.onblur = function () { b.busy = !!inp.value; };
    b.place(b.x, b.y); return inp;
  }
  function openAsk(b) { b.last = Date.now(); b.pose("present"); b.face("happy"); b.say(tx().help, { ask: true }); setTimeout(function () { var i = b.bub && b.bub.querySelector("input"); if (i) i.focus(); }, 900); }
  async function submit(b, q) {
    b.busy = true; b.pose("think"); b.face("think"); b.say(tx().think); b.last = Date.now();
    var o = await askAI(q); b.busy = false; b.last = Date.now();
    var e = o.emotion || "normal"; b.face(["happy", "think", "surprised", "sad", "wink", "normal"].indexOf(e) > -1 ? e : "normal"); b.pose(EMO[e] || "present");
    b.say(o.say, { ask: true });
    if (o.go && o.pages && o.pages.indexOf(o.go) > -1) setTimeout(function () { location.hash = o.go; }, 900);
  }

  /* ---------- المشاهد ---------- */
  var SC = {};
  SC.greet = async function (tok, o) {
    var T = tx(), b = new Bot("silver", bw(1)); D.main = b; var y = gy(b); b.dir = -1; b.xf(); b.place(innerWidth + 20, y); b.pose("walk");
    await go(b, innerWidth - b.W - 22, y, 2400, 0); b.dir = 1; b.xf();
    b.pose("wave"); b.face("happy"); b.say(T.hi(word())); await wait(3600, tok);
    b.pose("present"); b.say(T.help, { ask: true, stop: true }); if (o.ask) openAsk(b);
    await hold(9000, tok, b);
    b.pose("wave"); b.face("happy"); b.say(T.bye); await wait(2000, tok); await exit(b, 0);
  };
  SC.clean = async function (tok) {
    var T = tx(), b = new Bot("silver", bw(1)); D.main = b; var y = gy(b); b.dir = 1; b.xf(); b.place(-b.W - 20, y); b.pose("walk");
    await go(b, innerWidth * .3, y, 2200, 0); b.pose("wave"); b.face("happy"); b.say(T.cl1); await wait(2600, tok);
    b.pose("clean"); b.face("happy"); b.say(T.cl2);
    var iv = setInterval(function () { sparkle(b.x + b.W * rand(.55, 1.05), b.y + b.H * rand(.1, .5)); }, 160);
    try {
      var xs = [.75, .2, .6, .35]; for (var i = 0; i < xs.length; i++) { shine(); b.dir = (innerWidth * xs[i] > b.x) ? 1 : -1; b.xf(); await go(b, innerWidth * xs[i] - b.W / 2, y, 1500, 0); await wait(100, tok); }
    } finally { clearInterval(iv); }
    b.dir = 1; b.xf(); b.pose("happy"); b.face("happy"); b.say(T.cl3); await wait(2600, tok); await exit(b, 0);
  };
  function pickBtn(minTop) {
    var c = [].slice.call(document.querySelectorAll("button,.btn,a.btn,[role=button]")).filter(function (e) {
      if (e.closest(".abw,.ab-ask,#md,#abCall")) return false;
      var r = e.getBoundingClientRect(), cs = getComputedStyle(e), t = (e.getAttribute("aria-label") || e.innerText || "").trim();
      return r.width > 50 && r.width < 320 && r.height > 26 && r.top > minTop && r.bottom < innerHeight - 70 && r.left > 6 && r.right < innerWidth - 6 && cs.visibility !== "hidden" && cs.display !== "none" && t.length > 1;
    });
    return c.length ? c[Math.floor(Math.random() * c.length)] : null;
  }
  SC.button = async function (tok, o) {
    var b0 = bw(1), t = pickBtn(b0 * 1.55 * .86 + 30); if (!t) return SC.greet(tok, o);
    var T = tx(), b = new Bot("silver", b0); D.main = b; var label = (t.getAttribute("aria-label") || t.innerText).trim().split("\n")[0].slice(0, 28);
    var tgt = function () { var r = t.getBoundingClientRect(); return [r.left + r.width / 2 - b.W / 2, r.top - b.H * .858 + 4]; };
    var p = tgt(); await enterFly(b, 0, p[0], p[1]);
    var stop = false; (function f() { if (stop || !b.el.isConnected) return; var q = tgt(); b.place(q[0], q[1]); requestAnimationFrame(f); })();
    try {
      b.pose("present"); b.face("happy"); b.say(T.btn(label)); await wait(4800, tok);
      b.pose("happy"); await wait(1100, tok); b.pose("wave"); b.say(T.btn2, { ask: true }); await hold(5000, tok, b);
    } finally { stop = true; }
    await exit(b, 0);
  };
  SC.squad = async function (tok, o) {
    o = o || {};
    var T = tx(), W = bw(4), kinds = ["silver", "red", "black", "split"], bots = kinds.map(function (k) { return new Bot(k, W); }); D.main = bots[0];
    var y = gy(bots[0]), gap = W * 1.04, cx = innerWidth / 2 - W / 2;
    await Promise.all(bots.map(function (b, i) { return new Promise(function (r) { setTimeout(function () { enterFly(b, i, cx + (i - 1.5) * gap, y).then(r); }, i * 260); }); }));
    var poses = ["wave", "happy", "clean", "present"], faces = ["happy", "happy", "wink", "surprised"];
    bots.forEach(function (b, i) { b.pose(poses[i]); b.face(faces[i]); });
    bots[0].say(o.welcome ? T.welcome(o.name || "") : T.squad(word()), { ask: !o.welcome });
    var cf = o.welcome ? setInterval(function () { sparkle(rand(20, innerWidth - 20), rand(innerHeight * .25, innerHeight * .8)); }, 90) : 0;
    try { await wait(4200, tok); } finally { clearInterval(cf); }
    for (var r = 0; r < 3; r++) { bots.forEach(function (b, i) { b.pose(poses[(i + r + 1) % 4]); }); await wait(1500, tok); }
    bots.forEach(function (b) { b.pose("wave"); b.face("happy"); }); bots[0].say(T.bye); await wait(2000, tok);
    await Promise.all(bots.map(function (b, i) { return new Promise(function (r) { setTimeout(function () { exit(b, i).then(r); }, i * 200); }); }));
  };
  SC.enforce = async function (tok, o) {
    var T = tx(), b = new Bot("armor", Math.round(bw(1) * 1.12)); D.main = b; var y = gy(b);
    b.face("angry"); b.pose("fly"); b.place(innerWidth / 2 - b.W / 2, -b.H - 60);
    await go(b, innerWidth / 2 - b.W / 2, y, 900, 70);
    var f = document.createElement("div"); f.className = "abflash"; document.body.appendChild(f); setTimeout(function () { f.remove(); }, 900);
    b.pose("warn"); b.say(T.warn(o.reason || "", o.strikes || 1, !!o.suspended)); if (b.bub) b.bub.classList.add("warn");
    await wait(7000, tok); await exit(b, 0);
  };
  var NAMES = ["greet", "clean", "button", "squad"], WEIGHT = { greet: 3, clean: 3, button: 3, squad: 2 };
  function pick() { var pool = []; NAMES.forEach(function (n) { if (n !== D.last) for (var i = 0; i < WEIGHT[n]; i++) pool.push(n); }); return pool[Math.floor(Math.random() * pool.length)]; }

  /* ---------- التحكم ---------- */
  var allowed = function () { try { return localStorage.getItem("rbAllow") === "1"; } catch (e) { return false; } };
  function userBusy() { var a = document.activeElement, m = document.getElementById("md"); return (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && !a.closest(".abw")) || (m && m.style.display !== "none" && m.offsetParent !== null) || !!document.querySelector(".ab-ask"); }
  function sched(first) {
    clearTimeout(D.timer); if (!allowed() || D.count >= 10 || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    D.timer = setTimeout(function () { if (document.hidden || D.run || userBusy()) return sched(20000); play(pick()); }, first || rand(80000, 150000));
  }
  function play(name, o) {
    if (D.run) return; D.run = true; var tok = ++D.token; D.count++; D.last = name;
    SC[name](tok, o || {}).catch(function (e) { if (e !== ABORT) console.warn("robot:", e); })
      .then(function () { var rest = Active.slice(); return Promise.all(rest.map(function (b, i) { return exit(b, i); })); })
      .then(function () { D.run = false; sched(); });
  }
  function dismiss() { D.token++; }
  function enforce(o) { var n = 0; (function t() { if (D.run) { dismiss(); if (++n < 45) return setTimeout(t, 150); } play("enforce", o || {}); })(); }
  function consent() {
    if (document.querySelector(".ab-ask")) return; var T = tx(), o = document.createElement("div"); o.className = "ab-ask";
    o.innerHTML = '<div class="ab-card"><div class="abp">' + svg(SCH.silver) + '</div><p></p><div class="row"><button class="ab-yes" type="button"></button><button class="ab-no" type="button"></button></div></div>';
    o.querySelector("p").textContent = T.ask; o.querySelector(".ab-yes").textContent = T.yes; o.querySelector(".ab-no").textContent = T.no;
    o.querySelector(".ab-yes").onclick = function () { try { localStorage.setItem("rbAllow", "1"); } catch (e) {} o.remove(); play("squad"); };
    o.querySelector(".ab-no").onclick = function () { try { sessionStorage.setItem("rbNo", "1"); } catch (e) {} o.remove(); };
    document.body.appendChild(o);
  }
  function maybeAsk() {
    try { if (allowed()) { if (D.count === 0 && !D.run) setTimeout(function () { if (!D.run) play("greet", { ask: true }); }, 1200); return; } if (sessionStorage.getItem("rbNo") || sessionStorage.getItem("rbAsked")) return; sessionStorage.setItem("rbAsked", "1"); } catch (e) {}
    consent();
  }
  function callBtn() {
    var b = document.createElement("button"); b.id = "abCall"; b.type = "button"; b.title = b.ariaLabel = tx().call;
    b.innerHTML = "<svg width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='4' y='7' width='16' height='12' rx='4'/><path d='M12 3v4M9 13h.01M15 13h.01M2 12v3M22 12v3'/></svg>";
    b.onclick = function () { if (!allowed()) { try { sessionStorage.removeItem("rbNo"); } catch (e) {} return consent(); } if (D.run) { if (D.main) openAsk(D.main); } else play("greet", { ask: true }); };
    document.body.appendChild(b);
  }
  window.AltaRobot = { enforce: enforce, play: play, dismiss: dismiss, ask: maybeAsk, state: D };
  function init() {
    callBtn();
    try { var _aiS = window.aiS; if (typeof _aiS === "function") window.aiS = function () { maybeAsk(); return _aiS.apply(this, arguments); }; } catch (e) {}
    var onHash = function () { if ((location.hash || "").replace("#", "") === "ai") setTimeout(maybeAsk, 1200); }; onHash(); addEventListener("hashchange", onHash);
    if (allowed()) sched(rand(20000, 40000));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
