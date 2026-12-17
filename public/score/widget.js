/*!
 * Stacked Score widget
 * Shows a tech partner's Stacked Score (from verified hospitality operator reviews)
 * and lets their customers leave a review that feeds it.
 * Styled with the Stacked Design System: Chunko (display, upper case), DM Sans (body),
 * Geist Mono (figures), dark purple ink on warm off-white, orange for calls to action only.
 *
 * Embed:
 *   <div class="stacked-score" data-partner="your-slug"></div>
 *   <script src="https://partners.wearestacked.io/score/widget.js" async></script>
 *
 * Options (data attributes on the div):
 *   data-partner  required. The partner's marketplace slug (wearestacked.io/partners/<slug>)
 *   data-theme    "light" (default) or "dark"
 *   data-layout   "card" (default), "compact" or "form" (just the review form, used by /review)
 *   data-preview  set on the partner dashboard preview: the form shows but can't send
 *
 * Reviews are scored 0-10 ("how likely are you to recommend"), exactly like the full
 * Intelligence review, and saved as nps_scores ratings. The card shows the Stacked Score
 * out of 5, which is that average divided by 2.
 */
(function () {
  "use strict";
  if (window.__stackedScoreLoaded) return;
  window.__stackedScoreLoaded = true;

  var script = document.currentScript;
  var ORIGIN = new URL(script && script.src ? script.src : location.href).origin; // the site that served widget.js
  var API = ORIGIN + "/api/widget";
  // On a partner's site the form runs in an iframe from our own origin, so the
  // host page can't read or change what a customer types. On our own review
  // page (or the partner dashboard preview) it renders in place.
  var SEALED = location.origin !== ORIGIN;
  var cache = {};

  // ---------- fonts ----------
  // @font-face doesn't work inside a shadow root, so declare the brand faces once on the page.
  // Family names are prefixed so they can never clash with the host site's own fonts.
  function loadFonts() {
    if (document.getElementById("stacked-score-fonts")) return;
    var f = ORIGIN + "/score/fonts/";
    var css =
      "@font-face{font-family:'SS Chunko';src:url(" + f + "chunko-bold.woff2) format('woff2');font-weight:400 900;font-display:swap}" +
      "@font-face{font-family:'SS DM Sans';src:url(" + f + "dm-sans-latin-400-normal.woff2) format('woff2');font-weight:400;font-display:swap}" +
      "@font-face{font-family:'SS DM Sans';src:url(" + f + "dm-sans-latin-500-normal.woff2) format('woff2');font-weight:500;font-display:swap}" +
      "@font-face{font-family:'SS DM Sans';src:url(" + f + "dm-sans-latin-700-normal.woff2) format('woff2');font-weight:600 800;font-display:swap}" +
      "@font-face{font-family:'SS Geist Mono';src:url(" + f + "geist-mono-latin-500-normal.woff2) format('woff2');font-weight:400 700;font-display:swap}";
    var s = document.createElement("style");
    s.id = "stacked-score-fonts";
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // "SevenRooms'" not "SevenRooms's"
  function poss(name) { return esc(name) + (/s$/i.test(name) ? "'" : "'s"); }
  function getScore(slug) {
    if (!cache[slug]) {
      cache[slug] = fetch(API + "/score?partner=" + encodeURIComponent(slug))
        .then(function (r) { return r.json(); })
        .catch(function () { return { ok: false }; });
    }
    return cache[slug];
  }
  var STAR = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z"/></svg>';
  function stars(score) {
    var out = "";
    for (var i = 1; i <= 5; i++) {
      var fill = Math.max(0, Math.min(1, score - (i - 1)));
      out += '<span class="st"><span class="st-bg">' + STAR + '</span><span class="st-fg" style="width:' + Math.round(fill * 100) + '%">' + STAR + "</span></span>";
    }
    return '<span class="stars" role="img" aria-label="' + score.toFixed(1) + ' out of 5">' + out + "</span>";
  }
  function wordmark(cls) {
    return '<img class="' + cls + '" src="' + ORIGIN + '/score/wordmark-orange.svg" alt="Stacked" width="189" height="41">';
  }

  // ---------- styles (scoped by shadow DOM) ----------
  // Tokens from the Stacked Design System (colors_and_type.css + brand prompt).
  var CSS = [
    ":host{all:initial;display:block;--purple:#38278F;--purple-deep:#2A1D6B;--canvas:#F1F0E9;--paper:#FAF8F3;--border:#E6E1D2;--orange:#FF5014;--orange-hover:#FF7A4A;--orange-press:#C34014;--lilac:#C9AFF5;--mint:#D9F2B4;--sky:#BFE3F2;--muted:#5A564F;--ring:rgba(255,80,20,.45);--dsp:'SS Chunko','Chunko','Titan One',system-ui,sans-serif;--sans:'SS DM Sans','DM Sans',system-ui,sans-serif;--mono:'SS Geist Mono','Geist Mono',ui-monospace,monospace;font-family:var(--sans);-webkit-font-smoothing:antialiased;line-height:1.45;color:var(--purple)}",
    ":host{--bg:var(--canvas);--ink:var(--purple);--sub:var(--muted);--line:var(--border);--star:var(--purple);--star-off:var(--lilac);--pill:var(--mint)}",
    ":host([data-theme=dark]){--bg:var(--purple);--ink:#FFFFFF;--sub:#D8D0F5;--line:rgba(255,255,255,.14);--star:var(--mint);--star-off:rgba(255,255,255,.22);--pill:var(--mint)}",
    "*{box-sizing:border-box}",
    "a{color:inherit}",
    "button{font:inherit;cursor:pointer}",
    ".dsp{font-family:var(--dsp);font-weight:900;text-transform:uppercase;letter-spacing:-.01em;line-height:1.02}",
    // card
    ".card{background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:28px;padding:20px 20px 16px;max-width:330px;min-width:250px}",
    ".top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:16px}",
    ".brand{display:flex;align-items:center;gap:8px;text-decoration:none;color:var(--ink)}",
    ".wm{height:20px;width:auto;display:block}",
    ".lbl{font-family:var(--sans);font-weight:700;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink)}",
    ".pill{font-family:var(--sans);font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;background:var(--pill);color:var(--purple);padding:5px 9px;border-radius:999px;white-space:nowrap}",
    ".name{font-size:14px;font-weight:500;color:var(--sub);margin:0 0 6px}",
    ".row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}",
    ".big{font-size:56px;color:var(--ink);line-height:.9}",
    ".sc{display:inline-flex;align-items:baseline;white-space:nowrap}",
    ".of{font-family:var(--mono);font-size:15px;font-weight:500;color:var(--sub);margin-left:2px}",
    ".stars{display:inline-flex;gap:3px}",
    ".st{position:relative;width:20px;height:20px;display:inline-block}",
    ".st svg{width:20px;height:20px;display:block}",
    ".st-bg svg{fill:var(--star-off)}",
    ".st-fg{position:absolute;inset:0 auto 0 0;overflow:hidden}",
    ".st-fg svg{fill:var(--star)}",
    ".count{font-size:14px;color:var(--sub);margin:10px 0 0}",
    ".count b{color:var(--ink);font-family:var(--mono);font-weight:500}",
    ".new{font-size:24px;color:var(--ink);margin:2px 0 8px}",
    ".sub{font-size:14px;color:var(--sub);margin:0}",
    ".cta{margin-top:16px;width:100%;border:0;border-radius:999px;background:var(--orange);color:var(--purple);font-family:var(--sans);font-weight:700;font-size:15px;padding:12px 16px;transition:background-color .12s cubic-bezier(.2,.8,.2,1),transform .12s cubic-bezier(.2,.8,.2,1)}",
    ".cta:hover{background:var(--orange-hover);transform:translateY(-2px)}",
    ".cta:active{background:var(--orange-press);color:#fff;transform:translateY(0)}",
    ".cta:focus-visible,.x:focus-visible,.pick label:focus-within,input:focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible{outline:3px solid var(--ring);outline-offset:2px}",
    ".foot{display:flex;justify-content:space-between;gap:8px;margin-top:12px;font-size:12px;color:var(--sub)}",
    ".foot a{text-decoration:none;font-weight:700;color:var(--ink)}.foot a:hover{text-decoration:underline}",
    // compact
    ".compact{display:inline-flex;align-items:center;gap:10px;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:999px;padding:7px 7px 7px 14px;max-width:100%;flex-wrap:wrap}",
    ".compact .wm{height:15px}",
    ".compact .num{font-family:var(--dsp);font-weight:900;font-size:20px;color:var(--ink);line-height:1}",
    ".compact .st,.compact .st svg{width:15px;height:15px}",
    ".compact .n{font-family:var(--mono);font-size:12px;color:var(--sub);white-space:nowrap}",
    ".compact .cta{width:auto;margin:0;padding:8px 14px;font-size:13px}",
    // skeleton
    ".skel{background:var(--bg);border:1px solid var(--line);border-radius:28px;max-width:330px;height:220px;opacity:.6}",
    // modal (always light, brand canvas)
    ".ov{position:fixed;inset:0;background:rgba(42,29,107,.62);display:flex;align-items:center;justify-content:center;padding:16px;z-index:2147483646;animation:fade .2s cubic-bezier(.2,.8,.2,1)}",
    "@keyframes fade{from{opacity:0}to{opacity:1}}",
    "@keyframes pop{from{transform:translateY(8px) scale(.98)}to{transform:none}}",
    "@media (prefers-reduced-motion:reduce){.ov,.dlg,.cta{animation:none!important;transition:none!important}}",
    ".dlg{background:var(--canvas);color:var(--purple);border-radius:28px;width:100%;max-width:460px;max-height:calc(100vh - 32px);overflow:auto;padding:26px 24px 22px;position:relative;animation:pop .36s cubic-bezier(.34,1.56,.64,1)}",
    ".inline .dlg{border:1px solid var(--border);max-height:none;margin:0 auto;animation:none}",
    ".x{position:absolute;top:14px;right:14px;width:36px;height:36px;border-radius:999px;border:0;background:var(--lilac);color:var(--purple);font-size:20px;line-height:1}",
    "h2{font-size:28px;margin:6px 40px 8px 0;color:var(--purple)}",
    ".lead{font-size:15px;color:var(--muted);margin:0 0 18px}",
    "fieldset{border:0;padding:0;margin:0 0 16px}",
    "legend,label.l{display:block;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px;color:var(--purple)}",
    ".opt{font-weight:500;letter-spacing:0;text-transform:none;color:var(--muted)}",
    ".pick{display:grid;grid-template-columns:repeat(11,minmax(0,1fr));gap:4px}",
    "@media (max-width:440px){.pick{grid-template-columns:repeat(6,minmax(0,1fr))}}",
    ".pick label{position:relative;cursor:pointer;border-radius:10px;display:flex;align-items:center;justify-content:center;height:44px;background:var(--paper);border:1px solid var(--border);font-family:var(--mono);font-weight:500;font-size:15px;color:var(--purple);transition:background-color .12s,color .12s}",
    ".pick input{position:absolute;opacity:0;width:1px;height:1px}",
    ".pick label:hover{background:var(--lilac)}",
    ".pick label.on{background:var(--purple);color:#fff;border-color:var(--purple)}",
    ".ends{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:6px}",
    ".tool{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--paper);border:1px solid var(--border);border-radius:14px;padding:6px 8px 6px 14px}",
    ".tool .tn{font-weight:700;font-size:16px}",
    ".chip{font-size:12px;font-weight:700;background:var(--sky);color:var(--purple);padding:4px 10px;border-radius:999px;white-space:nowrap}",
    ".chg{margin-left:auto;border:0;background:none;color:var(--purple);font-weight:700;font-size:14px;text-decoration:underline;min-height:44px;padding:0 8px}",
    ".tool select{margin:4px 0 6px;flex-basis:100%}",
    ".sug{list-style:none;margin:6px 0 0;padding:4px;background:#fff;border:1px solid var(--border);border-radius:12px;max-height:240px;overflow:auto}",
    ".sug:empty{display:none}",
    ".sug button{display:flex;width:100%;align-items:center;gap:8px;border:0;background:none;padding:8px 10px;border-radius:8px;text-align:left;color:var(--purple);font-size:15px;min-height:44px}",
    ".sug button:hover,.sug button:focus-visible{background:var(--canvas)}",
    ".sug .cat{margin-left:auto;font-size:12px;color:var(--muted);white-space:nowrap}",
    ".tick{display:flex;gap:10px;align-items:flex-start;font-size:14px;color:var(--purple);margin:4px 0 14px;cursor:pointer}",
    ".tick input{width:20px;height:20px;margin:1px 0 0;accent-color:var(--purple);flex:none}",
    ".dlg.sealed{padding:0;overflow:auto}",
    ".frame{display:block;width:100%;height:640px;border:0;background:transparent;border-radius:28px}",
    ":host([data-embed]) .inline .dlg{border:0;background:transparent;padding:22px 20px 18px}",
    ".hint{font-size:13px;color:var(--muted);margin-top:4px;min-height:18px}",
    "input[type=text],input[type=email],input[type=tel],select,textarea{width:100%;font-family:var(--sans);font-size:16px;color:var(--purple);background:var(--paper);border:1px solid var(--border);border-radius:12px;padding:11px 13px}",
    "input::placeholder,textarea::placeholder{color:#827D74}",
    "textarea{min-height:88px;resize:vertical}",
    ".f{margin-bottom:14px}",
    ".two{display:grid;grid-template-columns:1fr 1fr;gap:10px}",
    "@media (max-width:420px){.two{grid-template-columns:1fr}}",
    ".err{color:#B42318;font-size:13px;margin-top:5px}",
    ".fine{font-size:13px;color:var(--muted);margin:2px 0 16px}",
    ".hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}",
    ".dlg .cta{margin-top:2px}",
    ".dlg .cta[disabled]{opacity:.6;cursor:wait;transform:none}",
    ".ghost{display:block;text-align:center;margin-top:12px;font-size:14px;color:var(--muted);background:none;border:0;width:100%}",
    ".ok{width:56px;height:56px;border-radius:999px;background:var(--mint);display:flex;align-items:center;justify-content:center;margin-bottom:12px}",
    ".ok svg{width:28px;height:28px;stroke:var(--purple);fill:none;stroke-width:3}",
    ".next{background:var(--purple);color:#fff;border-radius:22px;padding:20px;margin-top:18px}",
    ".next h3{margin:0 0 6px;font-size:22px;color:#fff}",
    ".next p{margin:0 0 14px;font-size:14px;color:#D8D0F5}",
    ".next a{display:block;text-align:center;background:var(--orange);color:var(--purple);text-decoration:none;font-weight:700;border-radius:999px;padding:12px 16px}",
    ".next a:hover{background:var(--orange-hover)}",
    ".sig{display:flex;align-items:center;gap:8px;margin-bottom:4px}",
    ".sig .wm{height:16px}",
  ].join("\n");

  // ---------- review form ----------
  // Scored exactly like the full Intelligence review: one 0-10 "would you recommend" rating
  // per tool. The server saves each review as one nps_scores row (score, vendor, category,
  // comment, name, email, company), so the Stacked Score (average / 2, shown once a tool has
  // 2+ ratings) and the league table count it the same way as any other rating.
  var CATS = ["EPOS", "Payments", "Payments & finance", "Reservations", "Ordering & queueing", "Delivery", "Rota & workforce", "Stock & inventory", "Menu management", "Cost control", "Loyalty & marketing", "Guest WiFi", "Connectivity & IT", "Compliance & safety", "Training", "Data & analytics", "Operations", "Other"];
  var toolsP = null;
  function getTools() {
    if (!toolsP) toolsP = fetch(API + "/tools").then(function (r) { return r.json(); }).catch(function () { return []; });
    return toolsP;
  }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function dist(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // Starts-with first, then contains, then close spellings ("tavalis" finds Tevalis).
  function findTools(list, q) {
    var n = norm(q), out = [];
    if (!n) return out;
    function add(t) { if (out.indexOf(t) < 0) out.push(t); }
    list.forEach(function (t) { if (norm(t[0]).indexOf(n) === 0) add(t); });
    list.forEach(function (t) { if (norm(t[0]).indexOf(n) > 0) add(t); });
    if (n.length >= 4) list.forEach(function (t) { if (dist(n, norm(t[0])) <= (n.length >= 6 ? 2 : 1)) add(t); });
    return out.slice(0, 6);
  }

  function formHTML(p) {
    var pick = "";
    for (var i = 0; i <= 10; i++) {
      pick += '<label><input type="radio" name="score" value="' + i + '" aria-label="' + i + ' out of 10">' + i + "</label>";
    }
    return (
      '<form novalidate>' +
      '<div class="sig">' + wordmark("wm") + '<span class="lbl">Review</span></div>' +
      '<h2 class="dsp" id="ss-t">Rate <span data-tname>' + esc(p.name) + "</span></h2>" +
      '<p class="lead">Takes under a minute. Your review goes to Stacked, the independent UK hospitality tech community. ' + esc(p.name) + " never sees your details or what you write.</p>" +
      '<fieldset><legend>The tool you\'re rating</legend><div data-tool></div><div class="err" data-e="tool"></div></fieldset>' +
      '<fieldset><legend id="ss-q">How likely are you to recommend <span data-tname>' + esc(p.name) + '</span> to another operator?</legend>' +
      '<div class="pick" role="radiogroup" aria-labelledby="ss-q">' + pick + '</div>' +
      '<div class="ends"><span>0 = not at all</span><span>10 = definitely</span></div><div class="err" data-e="score"></div></fieldset>' +
      '<div class="f"><label class="l" for="ss-r">Anything to add? <span class="opt">(optional)</span></label><textarea id="ss-r" name="review" maxlength="1000" placeholder="What does it do well, and what would you change?"></textarea></div>' +
      '<div class="two"><div class="f"><label class="l" for="ss-n">Your name</label><input id="ss-n" type="text" name="name" maxlength="120" autocomplete="name"><div class="err" data-e="name"></div></div>' +
      '<div class="f"><label class="l" for="ss-p">Mobile</label><input id="ss-p" type="tel" name="phone" maxlength="20" autocomplete="tel" inputmode="tel"><div class="err" data-e="phone"></div></div></div>' +
      '<div class="f"><label class="l" for="ss-e">Email</label><input id="ss-e" type="email" name="email" maxlength="200" autocomplete="email"><div class="err" data-e="email"></div></div>' +
      '<div class="f"><label class="l" for="ss-v">Venue or business</label><input id="ss-v" type="text" name="venue" maxlength="120" autocomplete="organization"><div class="err" data-e="venue"></div></div>' +
      '<label class="tick"><input type="checkbox" name="optin"><span>Send me Stacked\'s Intelligence reports on hospitality tech. Unsubscribe any time.</span></label>' +
      '<p class="fine">We only use your details to check the review is genuine. They\'re never shared with ' + esc(p.name) + " or published.</p>" +
      '<div class="hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<div class="err" data-e="form"></div>' +
      '<button class="cta" type="submit">Send my review</button>' +
      "</form>"
    );
  }

  function thanksHTML(p, res) {
    var name = esc(res.vendor || p.name);
    return (
      '<div class="ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
      '<h2 class="dsp" id="ss-t">' + (res.duplicate ? "You've already rated " + name : "Thank you") + "</h2>" +
      '<p class="lead">' + (res.duplicate
        ? "We've got your review on file. One review per person keeps the score honest."
        : "Your review of " + name + " is with us. We check every review before it counts.") + "</p>" +
      (res.optIn ? '<p class="lead">We\'ll send you the next Stacked Intelligence report.</p>' : "")
    );
  }

  function wireForm(root, p, onDone) {
    var form = root.querySelector("form");
    var started = Date.now();
    var labels = form.querySelectorAll(".pick label");
    var toolBox = form.querySelector("[data-tool]");
    var tool = { name: p.name, cat: p.category || "", custom: !p.category }; // unknown category: ask
    var chosen = null;
    function err(k, msg) { var el = form.querySelector('[data-e="' + k + '"]'); if (el) el.textContent = msg || ""; }
    form.addEventListener("input", function (e) { var n = e.target.name; if (n === "name" || n === "phone" || n === "email" || n === "venue") err(n, ""); });

    for (var i = 0; i < labels.length; i++) {
      (function (n) {
        labels[n].querySelector("input").addEventListener("change", function () {
          chosen = n;
          for (var j = 0; j < labels.length; j++) labels[j].classList.toggle("on", j === n);
          err("score", "");
        });
      })(i);
    }

    function setName(n) {
      var spans = root.querySelectorAll("[data-tname]");
      for (var i = 0; i < spans.length; i++) spans[i].textContent = n || "this tool";
    }
    function showChosen() {
      var html = '<div class="tool"><span class="tn">' + esc(tool.name) + "</span>";
      if (!tool.custom && tool.cat) html += '<span class="chip">' + esc(tool.cat) + "</span>";
      html += '<button type="button" class="chg">Change</button>';
      if (tool.custom) {
        html += '<select name="cat" aria-label="What kind of tool is it?"><option value="">What kind of tool is it?</option>' +
          CATS.map(function (c) { return "<option" + (c === tool.cat ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + "</select>";
      }
      toolBox.innerHTML = html + "</div>";
      toolBox.querySelector(".chg").addEventListener("click", showSearch);
      var sel = toolBox.querySelector("select");
      if (sel) sel.addEventListener("change", function () { tool.cat = sel.value; err("tool", ""); });
      setName(tool.name);
    }
    function pickTool(t) {
      tool = t; err("tool", ""); showChosen();
      var b = toolBox.querySelector(tool.custom ? "select" : ".chg"); if (b) b.focus();
    }
    function showSearch() {
      toolBox.innerHTML = '<input type="text" name="toolq" placeholder="Start typing the tool’s name" autocomplete="off" aria-label="Which tool are you rating?"><ul class="sug" role="listbox"></ul>';
      var q = toolBox.querySelector("input"), ul = toolBox.querySelector(".sug");
      tool = { name: "", cat: "", custom: true };
      setName("");
      q.addEventListener("input", function () {
        var v = q.value.trim();
        getTools().then(function (list) {
          if (q.value.trim() !== v) return;
          var hits = findTools(list, v);
          var exact = hits.some(function (t) { return norm(t[0]) === norm(v); });
          ul.innerHTML = hits.map(function (t, i) {
            return '<li><button type="button" data-i="' + i + '"><b>' + esc(t[0]) + '</b><span class="cat">' + esc(t[1]) + "</span></button></li>";
          }).join("") + (v.length >= 2 && !exact ? '<li><button type="button" data-new="1">Use “' + esc(v) + '”<span class="cat">Not listed</span></button></li>' : "");
          var bs = ul.querySelectorAll("button");
          for (var k = 0; k < bs.length; k++) bs[k].addEventListener("click", function () {
            if (this.getAttribute("data-new")) pickTool({ name: v, cat: "", custom: true });
            else { var t = hits[+this.getAttribute("data-i")]; pickTool({ name: t[0], cat: t[1], custom: false }); }
          });
        });
      });
      q.focus();
    }
    showChosen();
    getTools(); // warm the list so typing feels instant

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      ["tool", "score", "name", "phone", "email", "venue", "form"].forEach(function (k) { err(k, ""); });
      var data = {
        partner: p.slug,
        vendor: tool.name,
        category: tool.cat,
        score: chosen,
        comment: form.review.value.trim(),
        name: form.querySelector("[name=name]").value.trim(),
        phone: form.phone.value.trim(),
        email: form.email.value.trim(),
        company: form.venue.value.trim(),
        opt_in: form.optin.checked,
        website: form.website.value,
        page: location.href,
        elapsed: Date.now() - started,
      };
      var bad = false;
      if (!data.vendor) { err("tool", "Pick the tool you're rating"); bad = true; }
      else if (!data.category) { err("tool", "Choose what kind of tool it is"); bad = true; }
      if (data.score === null) { err("score", "Pick a score from 0 to 10"); bad = true; }
      if (data.name.length < 2) { err("name", "Add your name"); bad = true; }
      if (data.phone.replace(/\D/g, "").length < 10) { err("phone", "Add your mobile number"); bad = true; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) { err("email", "Add a valid email"); bad = true; }
      if (data.company.length < 2) { err("venue", "Add your venue or business name"); bad = true; }
      if (!bad && p.preview) { err("form", "This is a preview, so reviews are switched off. Customers send theirs from your website or review link."); return; }
      if (bad) { var first = form.querySelector(".err:not(:empty)"); if (first && first.scrollIntoView) first.scrollIntoView({ block: "center" }); return; }

      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true; btn.textContent = "Sending…";
      fetch(API + "/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (res) {
          if (res.ok) { res.optIn = data.opt_in; res.vendor = data.vendor; return onDone(res); }
          if (res.errors) Object.keys(res.errors).forEach(function (k) { err(k, res.errors[k]); });
          else err("form", res.error || "Something went wrong. Please try again.");
          btn.disabled = false; btn.textContent = "Send my review";
        })
        .catch(function () {
          err("form", "Couldn't connect. Please try again.");
          btn.disabled = false; btn.textContent = "Send my review";
        });
    });
  }

  // ---------- modal ----------
  function openModal(shadow, p, opener) {
    var ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML = '<div class="dlg' + (SEALED ? " sealed" : "") + '" role="dialog" aria-modal="true" aria-label="Rate ' + esc(p.name) + ' on Stacked"><button class="x" type="button" aria-label="Close">×</button><div class="body">' + (SEALED ? frameHTML(p) : formHTML(p)) + "</div></div>";
    shadow.appendChild(ov);
    var prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    function close() {
      ov.remove();
      document.documentElement.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
      if (opener) opener.focus();
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    ov.querySelector(".x").addEventListener("click", close);
    var body = ov.querySelector(".body");
    if (SEALED) wireFrame(body, p);
    else wireForm(body, p, function (res) {
      body.innerHTML = thanksHTML(p, res) + '<button class="ghost" type="button">Close</button>';
      body.querySelector(".ghost").addEventListener("click", close);
      track("review_submitted", p);
    });
    var first = ov.querySelector(SEALED ? "iframe" : ".tool .chg");
    if (first) first.focus();
    track("review_opened", p);
  }

  function frameHTML(p) {
    return '<iframe class="frame" title="Rate ' + esc(p.name) + ' on Stacked" src="' + ORIGIN + "/score/review.html?embed=1&partner=" + encodeURIComponent(p.slug) + '"></iframe>';
  }
  // The iframe tells us its height (and when a review is sent); nothing else crosses.
  function wireFrame(root, p) {
    var f = root.querySelector("iframe");
    function onMsg(e) {
      if (!f.isConnected) { window.removeEventListener("message", onMsg); return; }
      if (e.origin !== ORIGIN || e.source !== f.contentWindow) return;
      var d = e.data || {};
      if (d.type === "stacked-review:height" && d.height > 0) f.style.height = Math.min(d.height, 4000) + "px";
      if (d.type === "stacked-review:sent") track("review_submitted", p);
    }
    window.addEventListener("message", onMsg);
  }
  function tellParent(msg) {
    try { if (window.parent !== window) window.parent.postMessage(msg, "*"); } catch (e) {}
  }

  function track(name, p) {
    try {
      if (window.gtag) window.gtag("event", "stacked_score_" + name, { partner: p.slug });
    } catch (e) {}
  }

  // ---------- render ----------
  function render(host) {
    var slug = (host.getAttribute("data-partner") || "").trim().toLowerCase();
    if (!slug || host.__ss) return;
    host.__ss = true;
    loadFonts();
    var theme = host.getAttribute("data-theme") === "dark" ? "dark" : "light";
    var layout = host.getAttribute("data-layout") || "card";
    var shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    host.setAttribute("data-theme", theme); // :host([data-theme]) reads it
    shadow.innerHTML = "<style>" + CSS + "</style>" + (layout === "compact" ? "" : '<div class="skel"></div>');

    getScore(slug).then(function (res) {
      if (!res || !res.ok) {
        shadow.innerHTML = ""; // not eligible or unavailable: show nothing rather than a broken badge
        host.style.display = "none";
        host.dispatchEvent(new CustomEvent("stackedscore:load", { detail: { ok: false } }));
        return;
      }
      var p = {};
      for (var k in res.partner) p[k] = res.partner[k];
      p.preview = host.hasAttribute("data-preview");
      setTimeout(function () { host.dispatchEvent(new CustomEvent("stackedscore:load", { detail: { ok: true, partner: p } })); }, 0);
      var html = "<style>" + CSS + "</style>";
      var brand = '<a class="brand" href="' + esc(p.profileUrl) + '" target="_blank" rel="noopener" aria-label="Stacked Score: see ' + esc(p.name) + ' on Stacked">' + wordmark("wm") + '<span class="lbl">Score</span></a>';

      if (layout === "form") {
        if (SEALED) {
          html += '<div class="inline"><div class="dlg sealed"><div class="body">' + frameHTML(p) + "</div></div></div>";
          shadow.innerHTML = html;
          wireFrame(shadow.querySelector(".body"), p);
          return;
        }
        html += '<div class="inline"><div class="dlg"><div class="body">' + formHTML(p) + "</div></div></div>";
        shadow.innerHTML = html;
        var body = shadow.querySelector(".body");
        wireForm(body, p, function (r) {
          body.innerHTML = thanksHTML(p, r);
          track("review_submitted", p);
          tellParent({ type: "stacked-review:sent" });
        });
        return;
      }

      if (layout === "compact") {
        html += '<div class="compact">' + brand +
          (p.showScore
            ? '<span class="num">' + p.score.toFixed(1) + "</span>" + stars(p.score) + '<span class="n">' + p.reviews + " reviews</span>"
            : '<span class="n">New on Stacked</span>') +
          '<button class="cta" type="button">Rate ' + esc(p.name) + "</button></div>";
      } else {
        html += '<div class="card">' +
          '<div class="top">' + brand + (p.approved ? '<span class="pill">Approved partner</span>' : "") + "</div>" +
          '<p class="name">' + esc(p.name) + "</p>" +
          (p.showScore
            ? '<div class="row"><span class="sc"><span class="big dsp">' + p.score.toFixed(1) + '</span><span class="of">/5</span></span>' + stars(p.score) + "</div>" +
              '<p class="count">From <b>' + p.reviews + "</b> operator reviews on Stacked</p>"
            : '<p class="new dsp">Be one of the first to rate ' + esc(p.name) + '</p><p class="sub">Scores on Stacked come from UK hospitality operators who use the tech.</p>') +
          '<button class="cta" type="button">Use ' + esc(p.name) + "? Rate it</button>" +
          '<div class="foot"><span>Independent operator ratings</span><a href="' + esc(p.profileUrl) + '" target="_blank" rel="noopener">See profile →</a></div>' +
          "</div>";
      }
      shadow.innerHTML = html;
      var btn = shadow.querySelector(".cta");
      btn.addEventListener("click", function () { openModal(shadow, p, btn); });
      track("viewed", p);
    });
  }

  function scan() {
    var nodes = document.querySelectorAll(".stacked-score[data-partner]");
    for (var i = 0; i < nodes.length; i++) render(nodes[i]);
  }
  window.StackedScore = { scan: scan, render: render };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
})();
