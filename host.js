// Satta7 web host (รอบ 82 · รอบ 88 แถบเครดิตในหัวเมนู · รอบ 92 ปุ่มอัปเดตแอป · รอบ 98 ShareSheet แชร์สรุป) · ให้ satta7.js รุ่นเดียวกับ iPhone ทำงานบนเบราว์เซอร์ Android / PWA โดยไม่แก้ไฟล์แอป
// จำลองสภาพแวดล้อมเว็บแอป 6 อย่าง: FileManager (→ localStorage) · WebView (→ iframe) · Alert (→ กล่อง HTML) · Script · Timer · ShareSheet (→ navigator.share / คัดลอก · รอบ 98)
// ส่วนที่แตะ DOM อยู่ใน adapter (ฝั่งเบราว์เซอร์อยู่ท้ายไฟล์) · ชุดตรวจ host_test.js ใช้ adapter จำลองใน Node
(function (G) {
  "use strict";
  const KEY = "s7fs:", DKEY = "s7dir:";

  // ---------- ลิงก์กลับของแต่ละหน้า (ปุ่มย้อนกลับของ Android) ----------
  // ใช้ปุ่มหลักของแถบล่าง (class "bb pri") ก่อน: up · xup · back · ถ้าไม่มี ใช้ xup/back/cancel ตัวแรกในหน้า
  function backTarget(html) {
    const s = String(html || "");
    const m = /<a class="bb pri" href="(satta7:\/\/(?:up|xup|back|cancel)[^"]*)"/.exec(s)
      || /href="(satta7:\/\/(?:xup|back|cancel)[^"]*)"/.exec(s);
    return m ? m[1].replace(/&amp;/g, "&") : null;
  }
  // หน้าแบบฟอร์มสั่งบันทึกด้วย location.href="satta7://…" · iframe เปิดสคีมนี้ไม่ได้ จึงเปลี่ยนเป็นตัวรับของ host
  function rewritePage(html) {
    return String(html).replace(/location\.href\s*=\s*(?=["'`]satta7:\/\/)/g, "__s7loc=");
  }

  // ---------- ๒ ธ.ค. ๒๕๖๙ แจ้งรุ่นใหม่อัตโนมัติแบบ Yam7 · กดอัปเดต = ล้างแคช คุกกี้ ข้อมูลแอป · เก็บไว้แค่ดวง ----------
  const F_PROF = "/Documents/satta7/profiles.json", F_ST = "/Documents/satta7/state.json";
  function keysOf(st) {
    if (typeof st.keys === "function") return [...st.keys()];
    const out = []; if (typeof st.length === "number" && typeof st.key === "function") for (let i = 0; i < st.length; i++) out.push(st.key(i));
    return out;
  }
  // ลบข้อมูลแอปใน localStorage ทุกคีย์ ยกเว้น profiles.json (ดวงทั้งหมด) · state.json เหลือแค่ curId (ดวงที่เปิดอยู่)
  // แตะเฉพาะคีย์ s7fs:/s7dir: ของ Satta7 ไม่กระทบแอปอื่นที่อยู่โดเมนเดียวกัน (เช่น Yam7)
  function keepOnlyCharts(st) {
    let cur = null; try { cur = (JSON.parse(st.getItem(KEY + F_ST) || "{}") || {}).curId || null; } catch (e) {}
    const gone = keysOf(st).filter(k => k && (k.indexOf(KEY) === 0 || k.indexOf(DKEY) === 0) && k !== KEY + F_PROF);
    gone.forEach(k => st.removeItem(k));
    if (st.getItem(KEY + F_PROF) !== null) st.setItem(DKEY + "/Documents/satta7", "1");
    if (cur) st.setItem(KEY + F_ST, JSON.stringify({ curId: cur }));
    return gone.length;
  }
  // อ่านเลขรุ่นจากไฟล์แอป satta7.js (const BUILD_AT = "…" อยู่ช่วงต้นไฟล์) หรือ version.json ({"build": ISO}) · คืน null ถ้าไฟล์ผิด (เช่นหน้า 404)
  function parseVer(t) {
    const x = String(t || "");
    const m = /const BUILD_AT = "([^"]+)"/.exec(x); if (m && !isNaN(Date.parse(m[1]))) return { build: m[1], note: "" };
    try { const j = JSON.parse(x); if (j && typeof j.build === "string" && !isNaN(Date.parse(j.build))) return { build: j.build, note: typeof j.note === "string" ? j.note : "" }; } catch (e) {}
    return null;
  }
  const buildNewer = (b, cur) => !!(b && cur && Date.parse(b) > Date.parse(cur));
  // ตรวจรุ่นใหม่ 1 ครั้ง จากไฟล์แอป satta7.js บนเว็บ (อัปโหลดไฟล์แอปไฟล์เดียวก็แจ้งได้ แบบ Yam7)
  // E = { cur(): BUILD_AT ที่ใช้อยู่, get(url): ข้อความ, show(info), hidden: Set ของ build ที่กดปิด, last, every }
  // ต่อเน็ตไม่ได้หรือไฟล์ผิด = เงียบ · ไม่ตรวจถี่กว่า E.every (ยกเว้น force)
  async function checkUpdate(E, force) {
    const now = E.now ? E.now() : Date.now();
    if (!force && E.last && now - E.last < (E.every || 0)) return null;
    E.last = now;
    const cur = E.cur && E.cur(); if (!cur) return null;
    let r = null; try { r = parseVer(await E.get("satta7.js?t=" + now.toString(36))); } catch (e) { return null; }
    if (!r || !buildNewer(r.build, cur) || (E.hidden && E.hidden.has(r.build))) return null;
    if (E.show) E.show(r);
    return r;
  }

  // รอบ 25 · ๔ ธ.ค. ๒๕๖๙ เต็มจอบนไอคอนหน้าโฮม: iframe srcdoc ไม่ได้ env(safe-area-inset-*) ของหน้าจอจริงเสมอไป
  // host วัดค่าจากหน้านอกแล้วส่งเป็น --s7sat/--s7sar/--s7sab/--s7sal · แอปใช้ max(env(…), var(--s7sa…)) จึงไม่ซ้อนกันสองเท่า
  function withInsets(html, ins) {
    const v = ins || {}, px = n => (Math.max(0, Math.round(+n || 0))) + "px";
    const css = `<style id="s7sa">:root{--s7sat:${px(v.t)};--s7sar:${px(v.r)};--s7sab:${px(v.b)};--s7sal:${px(v.l)}}</style>`;
    const h = String(html || "");
    if (/<style id="s7sa">/.test(h)) return h.replace(/<style id="s7sa">[^<]*<\/style>/, css);
    return /<head[^>]*>/i.test(h) ? h.replace(/<head[^>]*>/i, m => m + css) : css + h;
  }
  function createHost(A) {   // A = adapter: store · render(html) · evalPage(code) · dialog({title,message,actions,cancel}) · onBoot
    const st = A.store;
    // ---------- FileManager ----------
    const fmObj = {
      documentsDirectory: () => "/Documents",
      joinPath: (a, b) => String(a).replace(/\/+$/, "") + "/" + String(b).replace(/^\/+/, ""),
      fileExists: p => st.getItem(KEY + p) !== null || st.getItem(DKEY + p) !== null,
      isDirectory: p => st.getItem(DKEY + p) !== null,
      createDirectory: p => { st.setItem(DKEY + p, "1"); },
      readString: p => { const v = st.getItem(KEY + p); return v === null ? null : v; },
      writeString: (p, s) => { st.setItem(KEY + p, String(s)); },
      copy: (a, b) => { const v = st.getItem(KEY + a); if (v !== null) st.setItem(KEY + b, v); },
      remove: p => { st.removeItem(KEY + p); st.removeItem(DKEY + p); },
    };
    const FileManager = { local: () => fmObj, iCloud: () => fmObj };
    // ---------- Timer / Script ----------
    const Timer = { schedule: (ms, repeat, fn) => { const id = repeat ? setInterval(fn, ms) : setTimeout(fn, ms); return { invalidate: () => (repeat ? clearInterval(id) : clearTimeout(id)) }; } };
    const Script = { complete: () => {}, name: () => "Satta7" };
    // ---------- Alert ----------
    // แอปเรียง addAction ก่อน addCancelAction · present() คืนเลขปุ่ม (0, 1, …) · ปุ่มยกเลิกคืน -1
    // เมนู "🔮 …" ต่อท้ายด้วยปุ่มของ host (ส่งออก/นำเข้าดวง · รอบ 92 อัปเดตแอป) · แอปได้ -1 จึงไม่ทำอะไร
    class Alert {
      constructor() { this.title = ""; this.message = ""; this._a = []; this._c = null; }
      addAction(t) { this._a.push(String(t)); }
      addDestructiveAction(t) { this._a.push(String(t)); }
      addCancelAction(t) { this._c = String(t); }
      async present() {
        const extra = /^🔮/.test(this.title) ? HOST_MENU.map(x => x.label) : [];
        bump(); const i = await A.dialog({ title: this.title, message: this.message, actions: this._a.concat(extra), cancel: this._c });
        if (i >= this._a.length) { await HOST_MENU[i - this._a.length].run(); return -1; }
        return i;
      }
      presentAlert() { return this.present(); }
      presentSheet() { return this.present(); }
    }
    // ---------- ShareSheet (รอบ 98 ข้อตัดสิน 144-2) ----------
    // แอปส่งอาร์เรย์ข้อความ · adapter.share(text) คืน "shared" | "copied" | "shown" | "cancel"
    const ShareSheet = { present: async items => {
      const t = (items || []).map(x => String(x)).join("\n"), r = A.share ? await A.share(t) : "none"; bump();
      return { completed: r === "shared" || r === "copied", activity_type: r }; } };
    // ---------- WebView ----------
    let CUR = null, HTML = "", SEQ = 0, waiters = [];
    const bump = () => { SEQ++; const w = waiters; waiters = []; w.forEach(f => f()); };
    // รอหน้าถัดไปหรือกล่องข้อความ (สูงสุด ms) · ใช้กับปุ่มย้อนกลับและชุดตรวจ
    const waitNext = ms => new Promise(res => { const s0 = SEQ; let t = null; const f = () => { if (t) clearTimeout(t); res(SEQ !== s0); }; waiters.push(f); t = setTimeout(() => { waiters = waiters.filter(x => x !== f); res(false); }, ms); });
    class WebView {
      constructor() { this.shouldAllowRequest = null; CUR = this; }
      async loadHTML(html) { HTML = rewritePage(html); await A.render(HTML); bump(); }
      async evaluateJavaScript(code) { return A.evalPage(String(code)); }
      async present() { return new Promise(() => {}); }   // แอปเปิดค้างจนผู้ใช้ปิดแท็บ
    }
    // ---------- นำทาง ----------
    let busy = Promise.resolve();
    const AI_KEY = "s7_ai_cfg_v1";
    const AI_PROVIDERS = {
      groq:   { label: "Groq (ฟรี ~200K tok/วัน)", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", style: "openai" },
      openai: { label: "OpenAI (ChatGPT API)", url: "https://api.openai.com/openai/v1/chat/completions", model: "gpt-4o-mini", style: "openai" },
      gemini: { label: "Google Gemini API", url: "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", model: "gemini-2.0-flash", style: "gemini" },
      claude: { label: "Anthropic Claude API", url: "https://api.anthropic.com/v1/messages", model: "claude-3-5-haiku-latest", style: "anthropic" },
      custom: { label: "Custom OpenAI-Compatible (OpenRouter / DeepSeek / อื่นๆ)", url: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-4o-mini", style: "openai" }
    };
    function getAiCfg() {
      try {
        const raw = fmObj.readString("/Documents/satta7/ai_cfg.json") || st.getItem(AI_KEY) || "{}";
        const o = JSON.parse(raw);
        return { provider: o.provider || "groq", apiKey: (o.apiKey || "").trim(), model: (o.model || "").trim(), customUrl: (o.customUrl || "").trim() };
      } catch (e) { return { provider: "groq", apiKey: "", model: "", customUrl: "" }; }
    }
    function setAiCfg(cfg) { try { st.setItem(AI_KEY, JSON.stringify(cfg)); } catch (e) {} }
    function clearAiCfg() { try { st.removeItem(AI_KEY); } catch (e) {} }
    async function invokeAiSummary(dom, mode) {
      const cfg = getAiCfg();
      if (!cfg.apiKey) {
        const ans = await A.dialog({
          title: "⚠️ ไม่มี API Key — ไม่สามารถใช้งานโหมด AI ได้",
          message: "คุณยังไม่ได้ตั้งค่า API Key จึงไม่สามารถเรียกโหมดทำนายด้วย AI ได้ในขณะนี้\n\n• สามารถอ่านคำพยากรณ์ 4 จังหวะแบบ Zero-AI ในหน้าแอปได้ฟรีทันที\n• หรือกดปุ่มด้านล่างเพื่อใส่ API Key (รองรับ Groq ฟรี, OpenAI, Gemini, Claude และค่ายอื่นๆ)",
          actions: ["⚙️ ไปตั้งค่าแอปพลิเคชัน"],
          cancel: "ปิด"
        });
        if (ans === 0) nav("satta7://settings");
        return { ok: false, reason: "no_api_key" };
      }
      const bundle = (typeof G !== "undefined" && G.__S7V6_LAST) ? G.__S7V6_LAST : null;
      const entry = bundle && bundle.byDom ? (bundle.byDom[dom] || bundle.byDom["การงาน–ธุรกิจ"]) : null;
      if (!entry) {
        await A.dialog({ title: "ไม่พบข้อมูลดวง", message: "กรุณาเปิดผังดวงก่อนกดปุ่มทำนายด้วย AI", actions: ["ตกลง"], cancel: null });
        return { ok: false, reason: "no_chart" };
      }
      if (!A.callAi) return { ok: false, reason: "no_adapter" };
      return await A.callAi(cfg, AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.groq, dom, entry.systemPrompt, entry.userPrompt);
    }
    function nav(url) {   // ลิงก์ satta7:// ทุกตัวในหน้า และปุ่มย้อนกลับ
      const u = String(url || "");
      if (u.indexOf("satta7://ai?") === 0) {
        const qs = new URLSearchParams(u.slice(u.indexOf("?") + 1));
        invokeAiSummary(qs.get("dom") || "การงาน–ธุรกิจ", qs.get("mode") || "domain");
        return true;
      }
      if (u.indexOf("satta7://aiprompt?") === 0) {
        const qs = new URLSearchParams(u.slice(u.indexOf("?") + 1));
        const dom = qs.get("dom") || "การงาน–ธุรกิจ";
        const bundle = (typeof G !== "undefined" && G.__S7V6_LAST) ? G.__S7V6_LAST : null;
        const entry = bundle && bundle.byDom ? (bundle.byDom[dom] || bundle.byDom["การงาน–ธุรกิจ"]) : null;
        if (entry && A.share) A.share(entry.systemPrompt + "\n\n---\n" + entry.userPrompt);
        return true;
      }
      if (!CUR || typeof CUR.shouldAllowRequest !== "function" || u.indexOf("satta7://") !== 0) return false;
      CUR.shouldAllowRequest({ url: u });
      return true;
    }
    const back = () => { const t = backTarget(HTML); return t ? nav(t) : false; };
    // ---------- ส่งออก / นำเข้าดวง ----------
    const P = "/Documents/satta7/profiles.json", S = "/Documents/satta7/state.json";
    function exportData() {
      const pr = fmObj.readString(P), sv = fmObj.readString(S);
      return JSON.stringify({ app: "satta7", kind: "profiles", at: new Date().toISOString(), profiles: pr ? JSON.parse(pr) : [], state: sv ? JSON.parse(sv) : {} }, null, 1);
    }
    function importData(text) {   // รับไฟล์ส่งออกของ host หรือ profiles.json จาก iPhone (อาร์เรย์) · รวมตาม id ของใหม่ทับของเดิม
      let o; try { o = JSON.parse(String(text || "").trim()); } catch (e) { return { ok: false, msg: "อ่านข้อมูลไม่ได้ (ไม่ใช่ JSON)" }; }
      const L = Array.isArray(o) ? o : (o && Array.isArray(o.profiles) ? o.profiles : null);
      if (!L) return { ok: false, msg: "ไม่พบรายการดวงในข้อมูลนี้" };
      const good = L.filter(p => p && typeof p === "object" && typeof p.iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.iso));
      if (!good.length) return { ok: false, msg: "ไม่มีดวงที่อ่านได้ (ต้องมีวันเกิดแบบ ปปปป-ดด-วว)" };
      let old = []; try { old = JSON.parse(fmObj.readString(P) || "[]"); } catch (e) { old = []; }
      const ids = new Set(good.map(p => p.id)), merged = good.concat(old.filter(p => !ids.has(p.id)));
      if (!fmObj.isDirectory("/Documents/satta7")) fmObj.createDirectory("/Documents/satta7");
      fmObj.writeString(P, JSON.stringify(merged.slice(0, 30)));
      let sv = {}; try { sv = JSON.parse(fmObj.readString(S) || "{}"); } catch (e) { sv = {}; }
      if (!merged.some(p => p.id === sv.curId)) { sv.curId = merged[0].id; fmObj.writeString(S, JSON.stringify(sv)); }
      return { ok: true, n: good.length, total: Math.min(merged.length, 30), cut: merged.length > 30 };
    }
    const HOST_MENU = [
      { label: "⚙️ ตั้งค่า AI API (รองรับทุกค่าย)", run: async () => { if (A.openAiSettings) await A.openAiSettings(getAiCfg, setAiCfg, clearAiCfg, AI_PROVIDERS); } },
      // รอบ 25: พิมพ์/บันทึก PDF ทั้งหน้า (ไม่ใช่แค่ส่วนที่เห็นบนจอ) · adapter ขยาย iframe ให้สูงเท่าเนื้อหาก่อนสั่งพิมพ์
      { label: "📄 บันทึกหน้านี้เป็น PDF (ทั้งหน้า)", run: async () => { if (A.print) await A.print(); } },
      { label: "⇪ ส่งออกดวงที่บันทึกไว้", run: async () => { await A.exportFile("satta7_profiles.json", exportData()); } },
      { label: "⇩ นำเข้าดวง (ไฟล์สำรอง JSON)", run: async () => {
          const t = await A.askImport(); if (t == null) return;
          const r = importData(t);
          await A.dialog({ title: r.ok ? "นำเข้าแล้ว" : "นำเข้าไม่ได้", message: r.ok ? `นำเข้า ${r.n} ดวง · รวมทั้งหมด ${r.total} ดวง${r.cut ? " (เก็บได้สูงสุด ๓๐ ดวง)" : ""}` : r.msg, actions: ["ตกลง"], cancel: null });
          if (r.ok) A.reload(); } },
      // รอบ 92 ข้อ 122 · ๒ ธ.ค. ๒๕๖๙: ล้างแคช คุกกี้ และข้อมูลแอป เก็บไว้แค่ดวง แล้วโหลดรุ่นล่าสุด · run(true) = ไม่ถาม (ปุ่มอัปเดตบนแถบลอย)
      { label: "🔄 อัปเดตแอป (ล้างแคช · ดวงไม่หาย)", run: async (now) => {
          if (now !== true) {
            const i = await A.dialog({ title: "อัปเดตแอป", message: "ล้างแคช คุกกี้ และข้อมูลแอปที่เบราว์เซอร์เก็บไว้ แล้วโหลดรุ่นล่าสุดจากเว็บ\nเก็บไว้แค่ดวงที่บันทึกไว้ · ธีมและขนาดตัวอักษรกลับเป็นค่าเริ่มต้น · ต้องต่อเน็ตอยู่", actions: ["🔄 อัปเดตเลย"], cancel: "ยกเลิก" });
            if (i !== 0) return;
          }
          keepOnlyCharts(st);
          if (A.refresh) await A.refresh(); else A.reload(); } },
    ];
    return { globals: { FileManager, Timer, Script, Alert, WebView, ShareSheet }, nav, back, waitNext, html: () => HTML, exportData, importData, getAiCfg, setAiCfg, clearAiCfg, invokeAiSummary, _menu: HOST_MENU };
  }

  const API = { withInsets, createHost, backTarget, rewritePage, keepOnlyCharts, parseVer, buildNewer, checkUpdate };
  if (typeof module !== "undefined" && module.exports && typeof window === "undefined") { module.exports = API; return; }

  // ================= adapter ฝั่งเบราว์เซอร์ =================
  const D = G.document, frame = D.getElementById("app");
  let store; try { G.localStorage.setItem("s7t", "1"); G.localStorage.removeItem("s7t"); store = G.localStorage; }
  catch (e) { const m = {}; store = { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; G.__S7_NOSTORE = true; }
  function el(tag, attrs, kids) { const e = D.createElement(tag); Object.assign(e, attrs || {}); (kids || []).forEach(k => e.appendChild(typeof k === "string" ? D.createTextNode(k) : k)); return e; }
  let closeDlg = null;
  // รอบ 88 (ข้อตัดสิน 115): หัวเมนู 🔮 มีบรรทัด "✦ สร้างและพัฒนาโดย ✦" ตามด้วยชื่อ → วาดเป็นแถบเครดิตเด่นในกล่องเมนูเว็บแอป
  const DEV_MK = "\n\n✦ สร้างและพัฒนาโดย ✦\n";
  function dlgMsg(box, m) {
    const k = m.indexOf(DEV_MK);
    if (k < 0) { box.appendChild(el("div", { className: "dm" }, [m])); return; }
    const top = m.slice(0, k).trim(), name = m.slice(k + DEV_MK.length).trim();
    if (top) box.appendChild(el("div", { className: "dm" }, [top]));
    const lab = el("div", { className: "dcr-l" }, ["✦ สร้างและพัฒนาโดย ✦"]), nm = el("div", { className: "dcr-n" }, [name]), cr = el("div", { className: "dcr" }, [lab, nm]);
    box.appendChild(cr);
  }
  function dialog(o) {
    return new Promise(res => {
      const box = el("div", { className: "dlg" }), wrap = el("div", { className: "dlgw" }, [box]);
      const done = i => { wrap.remove(); closeDlg = null; res(i); };
      if (o.title) box.appendChild(el("div", { className: "dt" }, [o.title]));
      if (o.message) dlgMsg(box, String(o.message));
      const isAppMenu = Array.isArray(o.actions) && o.actions.length === 9 && String(o.title || "").indexOf("Satta7") >= 0;
      if (isAppMenu) {
        const mkGrp = (label, gridCls, items) => {
          const g = el("div", { className: "dgrp" }, [el("div", { className: "dgl" }, [label])]);
          const row = el("div", { className: gridCls });
          items.forEach(([idx, ic, txt]) => {
            const btn = el("button", { className: "db", onclick: () => done(idx) },
              gridCls === "dg3" ? [el("span", { className: "di" }, [ic]), el("span", {}, [txt])] : [ic + " " + txt]);
            row.appendChild(btn);
          });
          g.appendChild(row);
          box.appendChild(g);
        };
        mkGrp("ดวงชะตา", "dg3", [[0, "📜", "ดวงที่บันทึก"], [1, "➕", "เพิ่มดวงใหม่"], [2, "✎", "แก้ดวงนี้"]]);
        mkGrp("การตั้งค่าและข้อมูล", "dg2", [[3, "🔤", "ขนาดตัวอักษร"], [4, "ℹ️", "เกี่ยวกับและโหมด"]]);
        mkGrp("เอกสารและสำรองข้อมูล", "dg2", [[5, "📄", "บันทึกเป็น PDF"], [6, "⇧", "ส่งออกดวง"], [7, "⇩", "นำเข้าดวง"], [8, "🔄", "อัปเดตแอป"]]);
      } else {
        o.actions.forEach((t, i) => box.appendChild(el("button", { className: "db", onclick: () => done(i) }, [t])));
      }
      if (o.cancel) box.appendChild(el("button", { className: "db dc", onclick: () => done(-1) }, [o.cancel]));
      wrap.addEventListener("click", e => { if (e.target === wrap && o.cancel) done(-1); });
      closeDlg = () => done(-1);
      D.body.appendChild(wrap);
    });
  }
  function askImport() {
    return new Promise(res => {
      const ta = el("textarea", { className: "dta", placeholder: "วางข้อความไฟล์สำรองดวง (JSON) ที่นี่" });
      const fi = el("input", { type: "file", accept: ".json,.txt,application/json,text/plain", style: "display:none" });
      const box = el("div", { className: "dlg" }), wrap = el("div", { className: "dlgw" }, [box]);
      const done = v => { wrap.remove(); closeDlg = null; res(v); };
      fi.onchange = () => { const f = fi.files && fi.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => done(String(r.result || "")); r.readAsText(f); };
      [el("div", { className: "dt" }, ["นำเข้าดวง"]), el("div", { className: "dm" }, ["วางข้อความ หรือเลือกไฟล์ .json · ดวงที่ id ซ้ำจะถูกแทนด้วยของใหม่"]), ta,
        el("button", { className: "db", onclick: () => done(ta.value) }, ["นำเข้าข้อความที่วาง"]),
        el("button", { className: "db", onclick: () => fi.click() }, ["เลือกไฟล์…"]), fi,
        el("button", { className: "db dc", onclick: () => done(null) }, ["ยกเลิก"])].forEach(k => box.appendChild(k));
      closeDlg = () => done(null); D.body.appendChild(wrap);
    });
  }
  // รอบ 92 ข้อ 122: ยกเลิก service worker · ลบแคช satta7-web-* · ดึงไฟล์แอปใหม่ข้ามแคชเบราว์เซอร์ · โหลดใหม่ (localStorage คงเดิม)
  // ๒ ธ.ค. ๒๕๖๙: ยกเลิกเฉพาะ service worker ของโฟลเดอร์ Satta7 (ไม่แตะของ Yam7 ที่อยู่โดเมนเดียวกัน) · ลบคุกกี้ที่หน้านี้เห็น · ล้าง sessionStorage
  function clearCookies() {
    try {
      const parts = G.location.pathname.split("/"), paths = [];
      for (let i = parts.length; i > 0; i--) paths.push(parts.slice(0, i).join("/") || "/");
      String(D.cookie || "").split(";").map(c => c.split("=")[0].trim()).filter(Boolean).forEach(n => {
        paths.concat(["/"]).forEach(p => { D.cookie = n + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=" + p; });
      });
    } catch (e) {}
    try { G.sessionStorage && G.sessionStorage.clear(); } catch (e) {}
  }
  async function refreshApp() {
    clearCookies();
    try { const sw = G.navigator.serviceWorker, here = new URL("./", G.location.href).href;
      if (sw && sw.getRegistrations) { const rs = await sw.getRegistrations(); await Promise.all(rs.filter(r => !r.scope || r.scope.indexOf(here) === 0).map(r => r.unregister())); } } catch (e) {}
    try { if (G.caches) { const ks = await G.caches.keys(); await Promise.all(ks.filter(k => /^satta7-web/.test(k)).map(k => G.caches.delete(k))); } } catch (e) {}
    try { await Promise.all(["./", "index.html", "host.js", "satta7.js", "kb_core.json", "kb_lakna.json", "kb_intha.json", "kb_delta7.json", "sw.js"].map(f => G.fetch(f, { cache: "reload" }).catch(() => null))); } catch (e) {}
    try { const u = new URL(G.location.href); u.searchParams.set("u", Date.now().toString(36)); G.location.replace(u.toString()); } catch (e) { G.location.reload(); }
  }
  async function exportFile(name, text) {
    try { const f = new File([text], name, { type: "application/json" });
      if (G.navigator.canShare && G.navigator.canShare({ files: [f] })) { await G.navigator.share({ files: [f], title: name }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name }); D.body.appendChild(a); a.click(); a.remove();
  }
  // รอบ 98: แชร์ข้อความ · เมนูแชร์ของเครื่องก่อน · ไม่มีให้คัดลอก · คัดลอกไม่ได้ให้แสดงข้อความ
  async function share(text) {
    try { if (G.navigator.share) { await G.navigator.share({ text }); return "shared"; } } catch (e) { if (e && e.name === "AbortError") return "cancel"; }
    try { if (G.navigator.clipboard && G.navigator.clipboard.writeText) { await G.navigator.clipboard.writeText(text);
      await dialog({ title: "คัดลอกสรุปแล้ว", message: text, actions: [], cancel: "ปิด" }); return "copied"; } } catch (e) {}
    await dialog({ title: "สรุปดวงสัตตเลข", message: text + "\n\n(เบราว์เซอร์นี้แชร์ไม่ได้ · กดค้างที่ข้อความเพื่อคัดลอก)", actions: [], cancel: "ปิด" }); return "shown";
  }
  let pageWin = null;
  // วัด safe area ของหน้าจอจริงจากหน้านอก (หน้านอกเต็มจอ viewport-fit=cover)
  const probe = el("div", { id: "s7sap" }); D.body.appendChild(probe);
  function insets() {
    try { const c = G.getComputedStyle(probe); return { t: parseFloat(c.paddingTop), r: parseFloat(c.paddingRight), b: parseFloat(c.paddingBottom), l: parseFloat(c.paddingLeft) }; }
    catch (e) { return { t: 0, r: 0, b: 0, l: 0 }; }
  }
  function pushInsets() {
    try { if (!pageWin) return; const v = insets(), r = pageWin.document.documentElement.style;
      r.setProperty("--s7sat", v.t + "px"); r.setProperty("--s7sar", v.r + "px"); r.setProperty("--s7sab", v.b + "px"); r.setProperty("--s7sal", v.l + "px"); } catch (e) {}
  }
  // แถบใต้นาฬิกา/แบตเตอรี่: ไล่สีจากพื้นหลังของแอป → โปร่ง · ธีมสว่างใช้แถบเข้มบาง ๆ ให้ตัวหนังสือขาวของ iPhone ยังอ่านได้
  const sb = el("div", { id: "s7sb" }); D.body.appendChild(sb);
  function syncBar() {
    try { const b = pageWin.document.body, cs = pageWin.getComputedStyle(b), lt = /light/.test(cs.colorScheme || "");
      D.documentElement.classList.toggle("s7lt", lt);
      // รอบ 27: ถ้า iOS วาดแถบนาฬิกาแยกไว้ (หน้าเว็บเริ่มใต้นาฬิกา · safe area บน = 0) ไม่ต้องมีแถบไล่สี
      sb.style.display = insets().t > 0 ? "" : "none";
      D.documentElement.classList.remove("s7t-light", "s7t-dark");
      const bg = (cs.getPropertyValue("--bg1") || "").trim(); if (!bg) return;
      D.documentElement.style.setProperty("--s7bg", bg);
      // รอบ 26: แถบนาฬิกาของ iPhone ใช้สี theme-color ตามโหมดระบบ (media) ไม่รู้ว่าแอปสลับ ☀/🌙 เอง
      // → ตั้ง theme-color ให้ตรงพื้นหลังของแอปทุกครั้งที่เปลี่ยนหน้า · iOS เลือกตัวหนังสือนาฬิกาเข้ม/ขาวตามความสว่างของสีนี้
      D.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.removeAttribute("media"); if (m.getAttribute("content") !== bg) m.setAttribute("content", bg); });
      D.documentElement.style.background = bg; D.body.style.background = bg; } catch (e) {}
  }
  // รอบ 32: เปิดจากไอคอนแบบเต็มจอ (black-translucent) iOS ให้ 100dvh / innerHeight สั้นกว่าจอจริงเท่าแถบนาฬิกา
  // → iframe จบก่อนขอบล่าง เห็นพื้นหลังหน้านอกเป็นแถบว่างใต้เมนู · วัดความสูงจอจริงแล้วตั้งให้ iframe เอง
  let printingH = false;
  function fitFrame() {
    try {
      if (printingH) return;
      const sc = G.screen || {}, iw = G.innerWidth || 0, ih = G.innerHeight || 0;
      const portrait = ih >= iw, full = portrait ? Math.max(sc.width || 0, sc.height || 0) : Math.min(sc.width || 0, sc.height || 0);
      // รอบ 135: จำกัดการยืดความสูง iframe เฉพาะ iOS standalone (black-translucent) เท่านั้น
      // บน Android (เช่น Samsung A17) display-mode:standalone มีแถบนำทางด้านล่างของระบบ ถ้าจับยืดเป็น screen.height จะดันเมนูล่างหลุดขอบจอ
      const iosStandalone = G.navigator.standalone === true;
      const gap = full - ih;
      frame.style.height = iosStandalone && gap > 0 && gap <= 80 ? full + "px" : "";
    } catch (e) {}
  }
  fitFrame();
  G.addEventListener("resize", () => { fitFrame(); pushInsets(); });
  G.addEventListener("orientationchange", () => { setTimeout(() => { fitFrame(); pushInsets(); }, 300); });
  // พิมพ์ทั้งหน้า: iframe ปกติสูงเท่าจอและเลื่อนอยู่ข้างใน → เบราว์เซอร์พิมพ์ได้แค่หน้าจอเดียว
  // จึงขยาย iframe ให้สูงเท่าเนื้อหา ปล่อยหน้านอกให้ยาวตาม แล้วค่อยสั่ง print · พิมพ์เสร็จคืนสภาพและตำแหน่งเลื่อนเดิม
  let printing = null;
  async function printPage() {
    if (!pageWin || printing) return;
    if (typeof G.print !== "function") { await dialog({ title: "พิมพ์ไม่ได้", message: "เบราว์เซอร์นี้ไม่มีคำสั่งพิมพ์ · ลองเปิดแอปใน Safari แล้วใช้ปุ่มแชร์ → พิมพ์", actions: [], cancel: "ปิด" }); return; }
    const w = pageWin, doc = w.document, y = w.scrollY || w.pageYOffset || 0, root = D.documentElement;
    printingH = true;
    const openedForPrint = [];
    try { doc.querySelectorAll("details.mc-print-open:not([open])").forEach(d => { d.open = true; openedForPrint.push(d); }); } catch (e) {}
    doc.documentElement.classList.add("s7print"); root.classList.add("s7print");
    w.scrollTo(0, 0);
    await new Promise(r => setTimeout(r, 50));
    const h = Math.max(doc.documentElement.scrollHeight, doc.body ? doc.body.scrollHeight : 0);
    frame.style.height = h + "px";
    await new Promise(r => setTimeout(r, 120));
    let done = false;
    const offs = [];
    const fin = () => { if (done) return; done = true; G.removeEventListener("afterprint", fin); offs.forEach(f => { try { f(); } catch (e) {} });
      openedForPrint.forEach(d => { try { d.open = false; } catch (e) {} });
      frame.style.height = ""; printingH = false; fitFrame(); root.classList.remove("s7print"); doc.documentElement.classList.remove("s7print"); G.scrollTo(0, 0);
      setTimeout(() => { try { w.scrollTo(0, y); } catch (e) {} pushInsets(); }, 60); printing = null; };
    printing = fin;
    G.addEventListener("afterprint", fin);
    try { G.print(); } catch (e) { fin(); return; }
    // บางเบราว์เซอร์ print() คืนทันทีและไม่ส่ง afterprint · คืนสภาพเมื่อผู้ใช้แตะจอครั้งถัดไป
    // รอบ 35: แตะจอหลังพิมพ์จะลงที่หน้าใน iframe ไม่ใช่หน้านอก → ฟังทั้งสองหน้า (รวม afterprint ของ iframe)
    setTimeout(() => { if (done) return;
      [D, doc].forEach(t => ["pointerdown", "touchstart"].forEach(ev => { t.addEventListener(ev, fin, true); offs.push(() => t.removeEventListener(ev, fin, true)); }));
      try { w.addEventListener("afterprint", fin); offs.push(() => w.removeEventListener("afterprint", fin)); } catch (e) {}
    }, 800);
  }
  function render(html) {
    html = withInsets(html, insets());
    return new Promise(res => {
      frame.onload = () => {
        pageWin = frame.contentWindow;
        try {
          Object.defineProperty(pageWin, "__s7loc", { configurable: true, set: u => { setTimeout(() => go(u), 0); }, get: () => "" });
          pageWin.addEventListener("click", e => {   // รอให้สคริปต์ของหน้าทำงานก่อน (bubble) · ถ้าหน้าสั่ง preventDefault ไม่ไปต่อ
            if (e.defaultPrevented) return;
            const el = e.target && e.target.nodeType === 3 ? e.target.parentElement : e.target;
            const a = el && el.closest ? el.closest("a[href]") : null;
            if (!a) { const s = el && el.closest ? el.closest(".s7d.src-inline > .s7s") : null; if (s && s.parentElement) s.parentElement.classList.toggle("s7o"); return; }
            const h = a.getAttribute("href") || "";
            if (h.indexOf("satta7://") === 0) { e.preventDefault(); setTimeout(() => go(h), 0); }
            else if (/^https?:/i.test(h)) { e.preventDefault(); G.open(h, "_blank", "noopener"); }
          });
        } catch (e) {}
        syncBar();
        res();
      };
      frame.srcdoc = html;
    });
  }
  function evalPage(code) { try { return pageWin ? pageWin.eval(code) : 0; } catch (e) { return 0; } }
  async function openAiSettings(getCfg, setCfg, clearCfg, providers) {
    const cur = getCfg();
    return new Promise(res => {
      const ov = el("div", { className: "s7ov", style: "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;" });
      const box = el("div", { style: "background:#fff;color:#111;max-width:460px;width:100%;border-radius:16px;padding:18px;font-family:system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35);" });
      const sel = el("select", { style: "width:100%;padding:8px;margin:6px 0 10px;border:1px solid #cbd5e1;border-radius:8px;" });
      Object.keys(providers).forEach(k => { const o = el("option", { value: k }, [providers[k].label]); if (k === cur.provider) o.selected = true; sel.appendChild(o); });
      const inpKey = el("input", { type: "password", value: cur.apiKey, placeholder: "วาง API Key (gsk_..., sk-..., AIza..., sk-ant-...)", style: "width:100%;padding:8px;margin:6px 0 10px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;" });
      const inpMod = el("input", { type: "text", value: cur.model || providers[cur.provider].model, placeholder: "ชื่อ Model", style: "width:100%;padding:8px;margin:6px 0 10px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;" });
      const inpUrl = el("input", { type: "text", value: cur.customUrl || "", placeholder: "Custom Endpoint URL (เฉพาะค่าย Custom)", style: "width:100%;padding:8px;margin:6px 0 12px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;" });
      sel.onchange = () => { inpMod.value = providers[sel.value].model; };
      const done = () => { ov.remove(); res(); };
      const btnSave = el("button", { style: "padding:9px 14px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;", onclick: () => { setCfg({ provider: sel.value, apiKey: inpKey.value.trim(), model: inpMod.value.trim(), customUrl: inpUrl.value.trim() }); done(); } }, ["บันทึก Key ลงเครื่อง"]);
      const btnDel = el("button", { style: "padding:9px 12px;border:0;border-radius:8px;background:#fee2e2;color:#b91c1c;font-weight:600;cursor:pointer;", onclick: () => { clearCfg(); done(); } }, ["ลบ Key"]);
      const btnCancel = el("button", { style: "padding:9px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#334155;cursor:pointer;", onclick: done }, ["ปิด"]);
      box.append(
        el("h3", { style: "margin:0 0 6px;font-size:1.05rem;" }, ["⚙️ ตั้งค่า AI API (รองรับทุกค่าย · เก็บเฉพาะในเครื่อง)"]),
        el("div", { style: "font-size:.82rem;color:#475569;margin-bottom:10px;" }, ["คีย์จะเก็บใน localStorage ของเบราว์เซอร์คุณเท่านั้น ไม่ส่งผ่านเซิร์ฟเวอร์กลาง"]),
        el("label", { style: "font-size:.82rem;font-weight:600;" }, ["เลือกค่าย AI"]), sel,
        el("label", { style: "font-size:.82rem;font-weight:600;" }, ["API Key"]), inpKey,
        el("label", { style: "font-size:.82rem;font-weight:600;" }, ["ชื่อ Model (ปรับเปลี่ยนได้)"]), inpMod,
        el("label", { style: "font-size:.82rem;font-weight:600;" }, ["Custom Endpoint URL (ไม่บังคับ)"]), inpUrl,
        el("div", { style: "display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;" }, [btnDel, btnCancel, btnSave])
      );
      ov.appendChild(box); D.body.appendChild(ov);
    });
  }
  async function callAi(cfg, spec, dom, sysPrompt, usrPrompt) {
    const ov = el("div", { style: "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;" });
    const box = el("div", { style: "background:#fff;color:#111;max-width:600px;width:100%;max-height:85vh;overflow:auto;border-radius:16px;padding:18px;font-family:system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35);" });
    const bodyEl = el("div", { style: "white-space:pre-wrap;font-size:.92rem;line-height:1.6;margin:10px 0;" }, [`กำลังเรียก AI (${spec.label}) สรุปคำทำนายเรื่อง ${dom}...`]);
    const btnClose = el("button", { style: "padding:8px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;cursor:pointer;", onclick: () => ov.remove() }, ["ปิด"]);
    const btnCopy = el("button", { style: "padding:8px 14px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;", onclick: () => { share(bodyEl.textContent); } }, ["📋 คัดลอกคำทำนาย"]);
    box.append(el("h3", { style: "margin:0;font-size:1.05rem;" }, [`🔮 คำทำนายสรุปโดย AI — ${dom}`]), bodyEl, el("div", { style: "display:flex;gap:8px;justify-content:flex-end;" }, [btnCopy, btnClose]));
    ov.appendChild(box); D.body.appendChild(ov);
    try {
      const model = cfg.model || spec.model;
      let resp, text = "";
      if (spec.style === "gemini") {
        const url = spec.url.replace("{model}", encodeURIComponent(model)) + `?key=${encodeURIComponent(cfg.apiKey)}`;
        resp = await G.fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sysPrompt }] }, contents: [{ role: "user", parts: [{ text: usrPrompt }] }] }) });
        if (resp.status === 429) { bodyEl.textContent = "⚠️ โควตา AI เต็มชั่วคราว (HTTP 429) — กรุณารอ ~30 วินาทีแล้วลองใหม่ หรืออ่านโหมด Zero-AI ด้านหลังได้ทันที"; return { ok: false, status: 429 }; }
        const data = await resp.json();
        text = data.candidates?.[0]?.content?.parts?.[0]?.text || JSON.stringify(data).slice(0, 300);
      } else if (spec.style === "anthropic") {
        resp = await G.fetch(spec.url, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify({ model, max_tokens: 900, system: sysPrompt, messages: [{ role: "user", content: usrPrompt }] }) });
        if (resp.status === 429) { bodyEl.textContent = "⚠️ โควตา AI เต็มชั่วคราว (HTTP 429) — กรุณารอสักครู่แล้วลองใหม่"; return { ok: false, status: 429 }; }
        const data = await resp.json();
        text = data.content?.[0]?.text || JSON.stringify(data).slice(0, 300);
      } else {
        const url = (cfg.provider === "custom" && cfg.customUrl) ? cfg.customUrl : spec.url;
        resp = await G.fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${cfg.apiKey}` }, body: JSON.stringify({ model, temperature: 0.4, max_tokens: 900, messages: [{ role: "system", content: sysPrompt }, { role: "user", content: usrPrompt }] }) });
        if (resp.status === 429) { bodyEl.textContent = "⚠️ โควตา AI เต็มชั่วคราว (HTTP 429) — กรุณารอ ~30 วินาทีแล้วลองใหม่ หรืออ่านโหมด Zero-AI ได้ทันที"; return { ok: false, status: 429 }; }
        const data = await resp.json();
        text = data.choices?.[0]?.message?.content || JSON.stringify(data).slice(0, 300);
      }
      bodyEl.textContent = text;
      return { ok: true };
    } catch (err) {
      bodyEl.textContent = `⚠️ เรียก AI ไม่สำเร็จ (${err.message}) — ตรวจสอบ API Key หรืออินเทอร์เน็ต แล้วลองใหม่อีกครั้ง`;
      return { ok: false, error: err.message };
    }
  }
  const H = createHost({ store, render, evalPage, dialog, askImport, exportFile, share, print: printPage, refresh: refreshApp, openAiSettings, callAi, reload: () => G.location.reload() });
  // ปุ่มย้อนกลับ: เก็บสถานะประวัติไว้หนึ่งช่องเสมอ · กดย้อน → ปุ่มกลับของหน้า · ถ้าหน้าไม่เปลี่ยน (หน้าแรก) ปล่อยให้ออกจากแอป
  function go(u) { H.nav(u); }
  G.history.replaceState({ s7: 0 }, ""); G.history.pushState({ s7: 1 }, "");
  G.addEventListener("popstate", async () => {
    if (closeDlg) { closeDlg(); G.history.pushState({ s7: 1 }, ""); return; }
    const before = H.html(), w = H.waitNext(8000);
    if (!H.back()) { G.history.back(); return; }
    await w;
    if (H.html() === before) G.history.back(); else G.history.pushState({ s7: 1 }, "");
  });
  Object.assign(G, H.globals);
  G.S7HOST = H;
  if (G.__S7_NOSTORE) G.addEventListener("load", () => dialog({ title: "บันทึกดวงไม่ได้", message: "เบราว์เซอร์นี้ไม่ให้เก็บข้อมูล (เช่นโหมดไม่ระบุตัวตน) ดวงที่บันทึกจะหายเมื่อปิดหน้า", actions: ["ตกลง"], cancel: null }));
  // ๒ ธ.ค. ๒๕๖๙ แถบลอย "มีรุ่นใหม่ของแอป · อัปเดต" แบบ Yam7 · อ่าน BUILD_AT จาก satta7.js บนเว็บ · ตรวจตอนเปิดแอป ตอนกลับมาที่แอป และทุก ๓๐ นาที
  const UPD = { every: 10 * 60e3, hidden: new Set(), last: 0,
    cur: () => { if (G.S7_BUILD_AT) return G.S7_BUILD_AT; try { return (0, G.eval)("typeof BUILD_AT !== 'undefined' ? BUILD_AT : ''"); } catch (e) { return ""; } },
    // ขอแค่ ๓๒ KB แรกของ satta7.js (BUILD_AT อยู่ราวไบต์ ๑๔,๐๐๐) · เซิร์ฟเวอร์ที่ไม่รองรับ Range จะส่งทั้งไฟล์มา ก็ยังอ่านได้
    get: async u => { const r = await G.fetch(u, { cache: "no-store", headers: { Range: "bytes=0-32767" } }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.text(); },
    show: r => {
      if (D.getElementById("s7upd")) return;
      const css = el("style", {}, ["#s7upd{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 86px);transform:translateX(-50%);z-index:50;display:flex;align-items:center;gap:12px;max-width:calc(100% - 24px);padding:10px 10px 10px 18px;border-radius:18px;background:#e9edf7;color:#141a2b;box-shadow:0 6px 24px rgba(0,0,0,.35);font-weight:600;font-size:var(--fs4,15.5px);line-height:1.3;font-family:-apple-system,'Thonburi','Sarabun',sans-serif}#s7upd button{border:0;border-radius:12px;font-weight:700;font-size:var(--fs4,15.5px);line-height:1;font-family:inherit;cursor:pointer}#s7upd .go{background:#141a2b;color:#fff;padding:11px 16px}#s7upd .x{background:transparent;color:#55607a;padding:8px 6px;font-size:var(--fs2,18px)}@media (prefers-reduced-motion:no-preference){#s7upd{animation:s7u .25s ease}@keyframes s7u{from{opacity:0;transform:translate(-50%,12px)}}}"]);
      const go = el("button", { className: "go", onclick: async () => { go.disabled = true; go.textContent = "กำลังอัปเดต…"; const it = H._menu.find(x => /อัปเดตแอป/.test(x.label)); if (it) await it.run(true); else await refreshApp(); } }, ["อัปเดต"]);
      const x = el("button", { className: "x", title: "ไว้ทีหลัง", onclick: () => { UPD.hidden.add(r.build); bar.remove(); } }, ["✕"]);
      const bar = el("div", { id: "s7upd", role: "status" }, [el("span", {}, ["มีรุ่นใหม่ของแอป"]), go, x]);
      if (!D.getElementById("s7updcss")) { css.id = "s7updcss"; D.head.appendChild(css); }
      D.body.appendChild(bar);
    } };
  if (/^https?:$/.test(G.location.protocol)) {
    G.addEventListener("load", () => { setTimeout(() => checkUpdate(UPD, true), 1500); });
    D.addEventListener("visibilitychange", () => { if (D.visibilityState === "visible") checkUpdate(UPD); });
    setInterval(() => checkUpdate(UPD), 30 * 60e3);
  }
  if ("serviceWorker" in G.navigator && /^https?:$/.test(G.location.protocol)) G.addEventListener("load", () => { G.navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {}); });
})(typeof window !== "undefined" ? window : globalThis);
