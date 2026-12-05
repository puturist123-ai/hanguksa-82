/* ── v7 GH 배포판 잠금 해제 ──────────────────────────────────────
   data_enc.js 의 window.__HK_ENC__ (AES-256-GCM, PBKDF2-SHA256) 을
   비밀번호로 풀어 window.HK.exam81 / window.HK.m1 을 채운 뒤
   앱 본체(window.__HK_APP__)를 한 번만 실행한다.
   비밀번호 자체는 이 파일에도, 저장소 어디에도 없다. */
(function () {
  "use strict";

  var KEY_STORE = "hk_pin_v1";
  var enc = window.__HK_ENC__;
  var lock = document.getElementById("hklock");
  var card = document.getElementById("hklock-card");
  var msg = document.getElementById("hklock-msg");
  var slots = document.getElementById("hklock-slots");
  var pin = document.getElementById("hklock-pin");
  var pad = document.getElementById("hklock-pad");
  var go = document.getElementById("hklock-go");
  var busyEl = document.getElementById("hklock-busy");

  var busy = false, unlocked = false, started = false, errTimer = 0;

  window.__HK_STATE__ = { locked: true, unlocked: false, error: null, autoTried: false };

  function b64d(s) {
    var bin = atob(s), u = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  function subtleOK() {
    return !!(window.crypto && window.crypto.subtle && window.crypto.subtle.importKey);
  }

  function deriveKey(pass) {
    return window.crypto.subtle
      .importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return window.crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: b64d(enc.salt), iterations: enc.iter || 100000, hash: "SHA-256" },
          base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
        );
      });
  }

  function setMsg(text, isErr) {
    msg.textContent = text;
    msg.className = "hklock-msg" + (isErr ? " hk-err" : "");
  }

  function slotEls() { return slots.querySelectorAll("i"); }

  function paint() {
    var v = pin.value || "";
    var kids = slotEls(), i;
    for (i = 0; i < kids.length; i++) {
      kids[i].className = (i < v.length ? "on" : "") + (i === v.length && !busy ? " cur" : "");
    }
    go.disabled = v.length !== 4 || busy;
  }

  function setBusy(on, text) {
    busy = on;
    if (busyEl) {
      busyEl.hidden = !on;
      if (on && text) busyEl.textContent = text;
    }
    if (pin) pin.disabled = on;
    if (pad) pad.setAttribute("aria-busy", on ? "true" : "false");
    paint();
  }

  function reject(text) {
    clearTimeout(errTimer);
    setBusy(false);
    setMsg(text || "비밀번호가 맞지 않습니다", true);
    card.classList.add("hk-shake");
    pin.value = "";
    paint();
    Array.prototype.forEach.call(slotEls(), function (s) { s.className = "bad"; });
    setTimeout(function () { card.classList.remove("hk-shake"); }, 380);
    errTimer = setTimeout(function () {
      if (unlocked) return;
      paint();
      setMsg("비밀번호 4자리를 입력해 주세요", false);
    }, 1300);
    setTimeout(function () { try { pin.focus(); } catch (e) {} }, 30);
  }

  function startApp() {
    if (started) return;
    started = true;
    unlocked = true;
    window.__HK_STATE__.locked = false;
    window.__HK_STATE__.unlocked = true;
    window.__HK_STATE__.error = null;
    if (lock) {
      lock.classList.add("hk-out");
      setTimeout(function () { lock.hidden = true; }, 240);
    }
    try { document.documentElement.classList.add("hk-open"); } catch (e) {}
    if (typeof window.__HK_APP__ === "function") {
      try { window.__HK_APP__(); } catch (e) {
        /* 앱 쪽 오류는 그대로 콘솔로 — 잠금 화면이 가리지 않게 */
        setTimeout(function () { throw e; }, 0);
      }
    }
  }

  function tryPass(pass, opts) {
    opts = opts || {};
    var saved = !!opts.fromSaved;
    if (busy || unlocked) return;
    if (!subtleOK()) {
      setBusy(false);
      setMsg("이 브라우저에서는 잠금을 열 수 없습니다. Safari·Chrome 최신 버전으로 열어 address 를 확인해 주세요.", true);
      return;
    }
    setBusy(true, saved ? "여는 중…" : "비밀번호 확인 중…");
    setMsg(saved ? "저장된 비밀번호로 여는 중…" : "비밀번호 확인 중…", false);
    window.__HK_STATE__.error = null;

    deriveKey(pass)
      .then(function (key) {
        return window.crypto.subtle.decrypt(
          { name: "AES-GCM", iv: b64d(enc.iv) }, key, b64d(enc.ct)
        );
      })
      .then(function (buf) {
        var obj = JSON.parse(new TextDecoder("utf-8").decode(new Uint8Array(buf)));
        if (!obj || !obj.exam81 || !obj.custom1) throw new Error("bad payload");
        window.HK = window.HK || {};
        window.HK.exam81 = obj.exam81;
        window.HK.m1 = obj.custom1;
        window.EXAM81 = obj.exam81;   /* data_exam81.js 가 만들던 이름과 동일 계열 */
        window.CUSTOM1 = obj.custom1;
        try { localStorage.setItem(KEY_STORE, pass); } catch (e) {}
        startApp();
      })
      .catch(function () {
        window.__HK_STATE__.error = saved ? "saved-pin-failed" : "wrong-pin";
        if (saved) {
          try { localStorage.removeItem(KEY_STORE); } catch (e) {}
          reject("저장된 비밀번호가 맞지 않습니다. 다시 입력해 주세요");
        } else {
          reject("비밀번호가 맞지 않습니다");
        }
      });
  }

  function submit() {
    var v = (pin.value || "").replace(/\D/g, "").slice(0, 4);
    pin.value = v;
    if (v.length !== 4) { paint(); return; }
    tryPass(v);
  }

  /* ── 입력 연결 ─────────────────────────────── */
  pin.addEventListener("input", function () {
    pin.value = (pin.value || "").replace(/\D/g, "").slice(0, 4);
    clearTimeout(errTimer);
    if (!busy) { setMsg("비밀번호 4자리를 입력해 주세요", false); paint(); }
    if (pin.value.length === 4) setTimeout(submit, 90);
  });
  pin.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") { ev.preventDefault(); submit(); }
  });

  pad.addEventListener("click", function (ev) {
    var t = ev.target;
    while (t && t !== pad && !(t.getAttribute && t.getAttribute("data-k"))) t = t.parentNode;
    if (!t || t === pad || busy) return;
    var k = t.getAttribute("data-k");
    if (k === "del") pin.value = pin.value.slice(0, -1);
    else if (pin.value.length < 4) pin.value += k;
    clearTimeout(errTimer);
    setMsg("비밀번호 4자리를 입력해 주세요", false);
    paint();
    if (pin.value.length === 4) setTimeout(submit, 90);
    else { try { pin.focus({ preventScroll: true }); } catch (e) {} }
  });

  go.addEventListener("click", function () { submit(); });

  slots.addEventListener("click", function () { try { pin.focus({ preventScroll: true }); } catch (e) {} });

  /* ── 시작: 저장된 비밀번호가 있으면 자동으로 열어 본다 ── */
  if (!enc || !enc.ct) {
    setBusy(false);
    setMsg("학습 데이터를 불러오지 못했습니다. 새로고침해 주세요.", true);
    return;
  }
  paint();
  var saved = null;
  try { saved = localStorage.getItem(KEY_STORE); } catch (e) {}
  if (saved && /^\d{4}$/.test(saved)) {
    window.__HK_STATE__.autoTried = true;
    tryPass(saved, { fromSaved: true });
  } else {
    setTimeout(function () { try { pin.focus({ preventScroll: true }); } catch (e) {} }, 120);
  }
})();
