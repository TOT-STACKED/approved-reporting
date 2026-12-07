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
 */
(function () {
  "use strict";
  if (window.__stackedScoreLoaded) return;
  window.__stackedScoreLoaded = true;

  var script = document.currentScript;
  var ORIGIN = new URL(script && script.src ? script.src : location.href).origin; // the site that served widget.js
  var API = ORIGIN + "/api/widget";
  var ROLES = ["Owner or founder", "GM or ops", "Head office", "Frontline team", "Other"];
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
    ".pick{display:flex;gap:6px}",
    ".pick label{position:relative;cursor:pointer;border-radius:12px}",
    ".pick input{position:absolute;opacity:0;width:1px;height:1px}",
    ".pick svg{width:42px;height:42px;fill:var(--lilac);transition:fill .12s,transform .2s cubic-bezier(.34,1.56,.64,1);display:block}",
    ".pick label.on svg{fill:var(--purple)}",
    ".pick label:hover svg{transform:scale(1.1)}",
    ".hint{font-size:13px;color:var(--muted);margin-top:4px;min-height:18px}",
    "input[type=text],input[type=email],select,textarea{width:100%;font-family:var(--sans);font-size:16px;color:var(--purple);background:var(--paper);border:1px solid var(--border);border-radius:12px;padding:11px 13px}",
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
  function formHTML(p) {
    var pick = "";
    for (var i = 1; i <= 5; i++) {
      pick += '<label title="' + i + ' out of 5"><input type="radio" name="score" value="' + i + '" aria-label="' + i + ' out of 5">' + STAR + "</label>";
    }
    var roles = '<option value="">Choose one</option>' + ROLES.map(function (r) { return "<option>" + esc(r) + "</option>"; }).join("");
    return (
      '<form novalidate>' +
      '<div class="sig">' + wordmark("wm") + '<span class="lbl">Score</span></div>' +
      '<h2 class="dsp" id="ss-t">How do you rate ' + esc(p.name) + "?</h2>" +
      '<p class="lead">Your score feeds ' + poss(p.name) + " Stacked Score, the independent rating built from UK hospitality operators. It takes under a minute.</p>" +
      '<fieldset><legend>Your score</legend><div class="pick">' + pick + '</div><div class="hint" data-hint>Tap a star</div><div class="err" data-e="score"></div></fieldset>' +
      '<div class="f"><label class="l" for="ss-r">What\'s it like to use? <span class="opt">(optional)</span></label><textarea id="ss-r" name="review" maxlength="1000" placeholder="What does it do well, and what would you change?"></textarea></div>' +
      '<div class="two"><div class="f"><label class="l" for="ss-v">Venue or business</label><input id="ss-v" type="text" name="venue" maxlength="120" autocomplete="organization" required><div class="err" data-e="venue"></div></div>' +
      '<div class="f"><label class="l" for="ss-o">Your role <span class="opt">(optional)</span></label><select id="ss-o" name="role">' + roles + "</select></div></div>" +
      '<div class="f"><label class="l" for="ss-e">Work email</label><input id="ss-e" type="email" name="email" maxlength="200" autocomplete="email" required><div class="err" data-e="email"></div></div>' +
      '<p class="fine">We only use your email to check you work in hospitality. It\'s never shown to ' + esc(p.name) + " or published. Every review is checked before it counts.</p>" +
      '<div class="hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<div class="err" data-e="form"></div>' +
      '<button class="cta" type="submit">Send my review</button>' +
      "</form>"
    );
  }
  var LABELS = ["", "Poor", "Below par", "Does the job", "Good", "Excellent"];

  function thanksHTML(p, res) {
    return (
      '<div class="ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
      '<h2 class="dsp" id="ss-t">' + (res.duplicate ? "You've already rated " + esc(p.name) : "Thanks, that's in") + "</h2>" +
      '<p class="lead">' + (res.duplicate
        ? "We've got your review on file. One review per person keeps the score honest."
        : "We check every review before it counts towards " + poss(p.name) + " Stacked Score.") + "</p>" +
      '<div class="next"><h3 class="dsp">Now score your whole stack</h3>' +
      "<p>Add the rest of your tech in about 3 minutes and get a free stack score out of 100, plus a written report on your stack.</p>" +
      '<a href="' + esc(res.stackUrl || p.stackUrl) + '" target="_blank" rel="noopener">Add my stack</a></div>'
    );
  }

  function wireForm(root, p, onDone) {
    var form = root.querySelector("form");
    var started = Date.now();
    var labels = form.querySelectorAll(".pick label");
    var hint = form.querySelector("[data-hint]");
    function paint(n) {
      for (var i = 0; i < labels.length; i++) labels[i].classList.toggle("on", i < n);
    }
    var chosen = 0;
    for (var i = 0; i < labels.length; i++) {
      (function (n, lab) {
        lab.addEventListener("mouseenter", function () { paint(n); hint.textContent = LABELS[n]; });
        lab.addEventListener("mouseleave", function () { paint(chosen); hint.textContent = chosen ? LABELS[chosen] : "Tap a star"; });
        lab.querySelector("input").addEventListener("change", function () { chosen = n; paint(n); hint.textContent = LABELS[n]; });
      })(i + 1, labels[i]);
    }
    function err(k, msg) { var el = form.querySelector('[data-e="' + k + '"]'); if (el) el.textContent = msg || ""; }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      ["score", "venue", "email", "form"].forEach(function (k) { err(k, ""); });
      var data = {
        partner: p.slug,
        score: chosen,
        review: form.review.value,
        venue: form.venue.value.trim(),
        role: form.role.value,
        email: form.email.value.trim(),
        website: form.website.value,
        page: location.href,
        elapsed: Date.now() - started,
      };
      var bad = false;
      if (!data.score) { err("score", "Pick a score from 1 to 5"); bad = true; }
      if (data.venue.length < 2) { err("venue", "Add your venue or business name"); bad = true; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) { err("email", "Add a valid work email"); bad = true; }
      if (bad) return;

      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true; btn.textContent = "Sending…";
      fetch(API + "/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (res) {
          if (res.ok) return onDone(res);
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
    ov.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="ss-t"><button class="x" type="button" aria-label="Close">×</button><div class="body">' + formHTML(p) + "</div></div>";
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
    wireForm(body, p, function (res) {
      body.innerHTML = thanksHTML(p, res) + '<button class="ghost" type="button">Close</button>';
      body.querySelector(".ghost").addEventListener("click", close);
      track("review_submitted", p);
    });
    var first = ov.querySelector(".pick input");
    if (first) first.focus();
    track("review_opened", p);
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
      var p = res.partner;
      setTimeout(function () { host.dispatchEvent(new CustomEvent("stackedscore:load", { detail: { ok: true, partner: p } })); }, 0);
      var html = "<style>" + CSS + "</style>";
      var brand = '<a class="brand" href="' + esc(p.profileUrl) + '" target="_blank" rel="noopener" aria-label="Stacked Score: see ' + esc(p.name) + ' on Stacked">' + wordmark("wm") + '<span class="lbl">Score</span></a>';

      if (layout === "form") {
        html += '<div class="inline"><div class="dlg"><div class="body">' + formHTML(p) + "</div></div></div>";
        shadow.innerHTML = html;
        var body = shadow.querySelector(".body");
        wireForm(body, p, function (r) { body.innerHTML = thanksHTML(p, r); track("review_submitted", p); });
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
