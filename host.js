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
    let cur = null, pinHash = null, mode = null, font = null, big = null;
    try {
      const sv = JSON.parse(st.getItem(KEY + F_ST) || "{}") || {};
      cur = sv.curId || null;
      pinHash = sv.pinHash || null;
      mode = sv.mode || null;
      font = sv.font || null;
      big = sv.big || null;
    } catch (e) {}
    const F_AI = "/Documents/satta7/ai_cfg.json";
    const keepKeys = new Set([KEY + F_PROF, KEY + F_AI, "s7_ai_cfg_v1"]);
    const gone = keysOf(st).filter(k => k && (k.indexOf(KEY) === 0 || k.indexOf(DKEY) === 0) && !keepKeys.has(k));
    gone.forEach(k => st.removeItem(k));
    if (st.getItem(KEY + F_PROF) !== null || st.getItem(KEY + F_AI) !== null) st.setItem(DKEY + "/Documents/satta7", "1");
    if (cur || pinHash || mode) {
      const nextSt = {};
      if (cur) nextSt.curId = cur;
      if (pinHash) nextSt.pinHash = pinHash;
      if (mode) nextSt.mode = mode;
      if (font) nextSt.font = font;
      if (big) nextSt.big = big;
      st.setItem(KEY + F_ST, JSON.stringify(nextSt));
    }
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
      async loadHTML(html) { HTML = rewritePage(html); await A.render(HTML); bump(); chatPageKey = /id="s7-chat-log"/.test(HTML) && G.__S7_AIHUB_CTX ? aiHistKey(G.__S7_AIHUB_CTX, !!G.__S7_AIHUB_CTX.isPro) : ""; if (chatPageKey) await chatRestore(chatPageKey); }
      async evaluateJavaScript(code) { return A.evalPage(String(code)); }
      async present() { return new Promise(() => {}); }   // แอปเปิดค้างจนผู้ใช้ปิดแท็บ
    }
    // ---------- นำทาง ----------
    let busy = Promise.resolve();
    const AI_KEY = "s7_ai_cfg_v1";
    const AI_PROVIDERS = {
      groq:   { label: "Groq (เร็วมาก · GPT-OSS 120B)", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", style: "openai" },
      openai: { label: "OpenAI (ChatGPT API · GPT-5.4 mini)", url: "https://api.openai.com/v1/chat/completions", model: "gpt-5.4-mini", style: "openai" },
      gemini: { label: "Google Gemini API (Gemini 3.5 Flash-Lite)", url: "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", model: "gemini-3.5-flash-lite", style: "gemini" },
      claude: { label: "Anthropic Claude API (Haiku 5.5)", url: "https://api.anthropic.com/v1/messages", model: "claude-haiku-5-5", style: "anthropic" },
      custom: { label: "Custom OpenAI-Compatible (OpenRouter ฟรี / DeepSeek)", url: "https://openrouter.ai/api/v1/chat/completions", model: "openrouter/free", style: "openai" }
    };
    // r061: ที่เก็บคีย์จุดเดียว · จำไว้ในเครื่องของผู้ใช้เสมอ ไม่ส่งเข้าส่วนกลาง
    const AI_FILE = "/Documents/satta7/ai_cfg.json";
    const aiClean = v => String(v || "").replace(/^Bearer\s+/i, "").replace(/["'`\r\n\s\u200B-\u200D\uFEFF]+/g, "");
    const aiJson = t => { try { const o = JSON.parse(t || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } };
    function aiFileRead() { try { return fmObj.readString(AI_FILE) || ""; } catch (e) { return ""; } }
    try { if (aiFileRead() && st.getItem(AI_KEY) !== null) st.removeItem(AI_KEY); } catch (e) {}   // สำเนาคีย์ชุดเก่าที่ซ้ำกับไฟล์ตั้งค่า
    try {   // ผู้ที่เคยเลือก "ไม่จำคีย์" ใน r060: ย้ายคีย์ที่ยังอยู่ในแท็บนี้ลงเครื่อง
      const o = aiJson(aiFileRead()), SS = A.session;
      if (o.keep === false) { const k = aiJson(SS && SS.getItem("s7_ai_ses_v1")); setAiCfg({ ...o, apiKey: k.apiKey || o.apiKey, backupApiKey: k.backupApiKey || o.backupApiKey }); }
      if (SS) SS.removeItem("s7_ai_ses_v1");
    } catch (e) {}
    function getAiCfg() {
      let o = {}; try { o = aiJson(aiFileRead() || st.getItem(AI_KEY)); } catch (e) {}
      const s = v => String(v || "").trim();
      return { provider: o.provider || "groq", apiKey: aiClean(o.apiKey), model: s(o.model), customUrl: s(o.customUrl),
        backupProvider: o.backupProvider || (o.provider === "gemini" ? "groq" : "gemini"), backupApiKey: aiClean(o.backupApiKey), backupModel: s(o.backupModel), backupCustomUrl: s(o.backupCustomUrl) };
    }
    function setAiCfg(cfg) {   // คืน false เมื่อเครื่องไม่ยอมให้บันทึกถาวร
      const c = cfg || {}, s = v => String(v || "").trim();
      const t = JSON.stringify({ provider: c.provider || "groq", apiKey: aiClean(c.apiKey), model: s(c.model), customUrl: s(c.customUrl), backupProvider: c.backupProvider || (c.provider === "gemini" ? "groq" : "gemini"), backupApiKey: aiClean(c.backupApiKey), backupModel: s(c.backupModel), backupCustomUrl: s(c.backupCustomUrl) });
      try { if (!fmObj.isDirectory("/Documents/satta7")) fmObj.createDirectory("/Documents/satta7"); fmObj.writeString(AI_FILE, t); } catch (e) {}
      if (aiFileRead() !== t) return false;
      try { st.removeItem(AI_KEY); } catch (e) {}
      try { if (A.vault) A.vault(); } catch (e) {}   // ให้สำเนาสำรองตรงกับที่เพิ่งบันทึกหรือลบทันที
      try { if (A.persist) A.persist(); } catch (e) {}
      return !A.noStore;
    }
    function clearAiCfg() {
      try { st.removeItem(AI_KEY); } catch (e) {}
      try { fmObj.writeString(AI_FILE, "{}"); } catch (e) {}
      try { if (A.vault) A.vault(); } catch (e) {}
    }
    // มีเฉพาะคีย์สำรอง → ใช้คีย์สำรองเป็นหลัก
    function aiUseCfg() {
      const c = getAiCfg(); if (c.apiKey || !c.backupApiKey) return c;
      return { ...c, provider: c.backupProvider, apiKey: c.backupApiKey, model: c.backupModel, customUrl: c.backupCustomUrl, backupApiKey: "" };
    }
    const __AI_CACHE = {};
    const __AI_HISTORY = {};
    const AI_HIST_MAX_TURNS = 3;
    function aiHistKey(ctx, pro) {
      return `${(ctx && ctx.uid) || ""}|${(ctx && ctx.name) || "เจ้าชะตา"}|${(ctx && ctx.age) || 0}|${pro ? "pro" : "user"}`;
    }
    // v5.6.3-r057: ลายนิ้วมือของข้อมูลที่ส่งให้ AI จริง · ดวง เพศ อายุ หรือช่วงเวลาที่ดูต่างกัน = คนละแคช
    function aiPromptSig(a, b) {
      const s = String(a || "") + "\u0001" + String(b || "");
      let x = 0x811c9dc5, y = 5381;
      for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); x = Math.imul(x ^ c, 16777619) >>> 0; y = (Math.imul(y, 33) + c) >>> 0; }
      return `${s.length.toString(36)}-${x.toString(36)}-${y.toString(36)}`;
    }
    // v5.6.3-r057: ทางออก AI ทางเดียว · ทุกปุ่ม (สรุปรายเรื่อง · อธิบายเหตุผล · AI Hub · ค่ายสำรอง) ผ่าน Sanitizer เสมอ
    // v5.6.3-r064: ตอบตรงด้วยภาษาสุภาพ · ต่อท้ายคำสั่งของ AI ทุกปุ่มที่จุดเดียว
    const DIRECT_RULE = `กฎตอบตรงด้วยภาษาสุภาพ (บังคับทุกคำตอบ): ความสุภาพอยู่ที่น้ำเสียง ไม่ใช่การเลี่ยงคำตอบ
1. ประโยคแรกคือคำตอบ ถ้าถามว่า ได้ไหม ดีไหม ควรไหม ให้เลือกตอบหนึ่งอย่าง: ดี / ปานกลาง / ไม่ดี หรือ ควร / ยังไม่ควร แล้วบอกเหตุผลหลักหนึ่งข้อ ถ้าถามให้เลือก ให้เลือกหนึ่งทาง ถ้าถามว่าเมื่อไหร่ ให้บอกเดือนหรือปีที่มีในข้อมูล
2. ตอบตามทิศทางในข้อมูลดวง ถ้าข้อมูลบอกว่าไม่ดีหรือยังไม่ควร ให้พูดตามนั้นตรงๆ อย่างสุภาพ ห้ามเปลี่ยนเป็นคำปลอบ ห้ามซ่อนข่าวไม่ดีไว้ท้ายคำตอบ และห้ามแต่งเรื่องดีมาถ่วง ถ้าข้อมูลบอกว่าดี ก็บอกว่าดีโดยไม่ต้องหาข้อเสียมาเติม
3. ถ้าทำได้แบบมีเงื่อนไข ให้บอกเงื่อนไขเป็นข้อเท็จจริงที่ตรวจได้ เช่น มีสัญญาจ้างใหม่ก่อนลาออก ห้ามจบแค่คำว่า มีเงื่อนไข หรือ แล้วแต่สถานการณ์
4. ห้ามใช้ อาจจะ น่าจะ มีโอกาส มีแนวโน้ม ค่อนข้าง ซ้อนกันหรือใช้แทนคำตอบ ใช้ได้เฉพาะจุดที่ไม่แน่นอนจริง และต้องบอกว่าไม่แน่นอนเพราะอะไร
5. เรื่องที่ดวงบอกไม่ได้ เช่น ใจคนอื่น ความตาย ผลสอบหรือผลอนุมัติที่แน่นอน ให้บอกตรงๆ ในประโยคเดียวว่าตอบไม่ได้เพราะอะไร แล้วตอบส่วนที่บอกได้ทันที ห้ามพูดอ้อมหรือเปลี่ยนเรื่อง และห้ามรับประกันผล
6. ใช้คำสุภาพ ไม่ตำหนิ ไม่ขู่ ไม่ซ้ำเติม และไม่ขอโทษหรือเกริ่นก่อนตอบ
7. ทุกครั้งที่เอ่ยชื่อเดือน ให้ตามด้วยปี พ.ศ. ตามที่ข้อมูลให้มา เช่น มิถุนายน ๒๕๗๐ ถ้าข้อมูลไม่บอกปี ห้ามเดาปีเอง
กฎจรรยาบรรณ กติกาเด็ก และกฎเฉพาะคำถามอ่อนไหวข้างต้นมาก่อนกฎนี้เสมอ`;
    function callAiSafe(cfg, spec, title, sys, usr, opts) {
      const o = opts || {};
      return A.callAi(cfg, spec, title, `${sys}\n\n${DIRECT_RULE}`, usr, { ...o, sanitize: txt => sanitizeAiOutput(txt, { isPro: !!o.isPro }) });
    }
    // v5.6.3-r068: ตัดชื่อหัวข้อ คำบอกเวลา และคำเติมออก ถ้าแทบไม่เหลืออะไร แปลว่ายังไม่รู้ว่าอยากถามเรื่องไหน
    function isBroadQ(qText) {
      const TOPIC = /การศึกษา|การเรียน|เรียน|การสอบ|แฟน|หนี้|ลูก|หวย|รถ|ความรัก|เรื่องรัก|คู่ครอง|เนื้อคู่|การงาน|อาชีพ|ธุรกิจ|การเงิน|ทรัพย์สิน|โชคลาภ|ที่อยู่อาศัย|สุขภาพ|ร่างกาย|ครอบครัว|รัก|งาน|เงิน|โชค|บ้าน|คู่/g;
      const FILL = /เป็นอย่างไรบ้าง|เป็นอย่างไร|เป็นยังไงบ้าง|เป็นยังไง|เป็นไงบ้าง|เป็นไง|อย่างไร|ยังไง|ว่าไง|อยากรู้|อยากทราบ|อยากถาม|ขอถาม|ช่วยดู|ช่วยทำนาย|ทำนาย|ดูดวง|ดวงชะตา|ดวง|ช่วย|เรื่อง|ด้าน|เกี่ยวกับ|ช่วงนี้|ตอนนี้|ปีนี้|ปีหน้า|เดือนนี้|เดือนหน้า|วันนี้|ของผม\/ฉัน|ของ|ผม|ดิฉัน|ฉัน|หนู|เรา|น้อง|ให้|หน่อย|บ้าง|ที|ดู|ครับ|คับ|ค่ะ|คะ|นะ|จ้า|จ้ะ|ล่ะ|จะ|และ|กับ|[\s?？!.,~…"'“”()\u200B-\u200D\uFEFF]+/g;
      const q = String(qText || ""), t = q.replace(TOPIC, ""), hasTopic = t !== q;
      let r = t.replace(FILL, "");
      if (!hasTopic) r = r.replace(/ดีไหม|ดีมั้ย|ดีมั๊ย|ได้ไหม|ได้มั้ย|ควรทำ|ทำ|ดี|ไหม|มั้ย|อะไร|เมื่อไหร่|เมื่อไร|ไง/g, "");
      return [...r].length <= 2;
    }
    function aiHistMessages(key) {
      const list = __AI_HISTORY[key];
      if (!Array.isArray(list) || !list.length) return [];
      const out = [];
      list.slice(-AI_HIST_MAX_TURNS).forEach(turn => {
        if (turn && turn.q) out.push({ role: "user", content: `คำถามก่อนหน้า: ${turn.q}` });
        if (turn && turn.a) out.push({ role: "assistant", content: turn.a });
      });
      return out;
    }
    function aiHistPush(key, q, a) {
      if (!key || !q || !a) return;
      const cleanA = String(a).replace(/\s+/g, " ").trim().slice(0, 320);
      if (!cleanA) return;
      const list = Array.isArray(__AI_HISTORY[key]) ? __AI_HISTORY[key] : [];
      if (list.length && list[list.length - 1].q === q) {
        list[list.length - 1].a = cleanA;
      } else {
        list.push({ q: String(q).trim().slice(0, 260), a: cleanA });
      }
      __AI_HISTORY[key] = list.slice(-AI_HIST_MAX_TURNS);
    }
    function aiHistClear(key) {
      if (key && __AI_HISTORY[key]) delete __AI_HISTORY[key];
    }
    // v5.6.3-r069: หน้าแชท · บทสนทนาอยู่ในหน่วยความจำเท่านั้น ไม่เขียนลงเครื่อง · แยกตามดวงและโหมด (คีย์เดียวกับ __AI_HISTORY)
    const __AI_CHAT = {}, AI_CHAT_MAX = 30, isChatBox = id => /^s7-chat-/.test(String(id || ""));
    const chatLabel = (q, deep, force) => (deep ? "อธิบายเพิ่ม: " : force ? "ขอคำตอบใหม่: " : "") + String(q).replace(/\s*\(บริบทของฉัน: ([\s\S]*)\)\s*$/, " · $1");
    const chatUrl = (r, deep, force) => `satta7://aihubrun?kind=qa&box=${encodeURIComponent(r.id)}&topic=&q=${encodeURIComponent(r.raw)}&deep=${deep ? 1 : 0}&force=${force ? 1 : 0}`;
    const chatCall = (fn, ...a) => pgEval(`window.S7CHAT?window.S7CHAT.${fn}(${a.map(x => JSON.stringify(x)).join(",")}):"gone"`);
    const chatFail = r => chatCall("fail", r.id, r.st === "stop" ? "หยุดรอคำตอบข้อนี้แล้ว" : "ยังไม่ได้คำตอบข้อนี้", chatUrl(r, r.deep, r.force));
    let chatPageKey = "";
    async function chatRestore(key) {   // วาดบทสนทนาของดวงที่เปิดอยู่กลับขึ้นหน้าจอ ไม่เรียก AI
      if (!key || key !== chatPageKey) return;
      const list = __AI_CHAT[key] || [];
      for (let i = list.length - 1; i >= 0; i--) if (list[i].st === "hold") list.splice(i, 1);
      if (!list.length) return;
      if (await chatCall("restore", list.map(r => ({ id: r.id, q: r.q, st: r.st }))) === "gone") return;
      const cfg = aiUseCfg(), spec = AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.groq;
      for (const r of list) {
        if (r.st === "safe") await invokeAiHub("qa", "", r.raw, r.id, false, false);
        else if (r.st === "done" && A.drawAi) await A.drawAi(cfg, spec, r.a, { boxId: r.id, chat: true, mode: "aihub", isPro: r.pro, retryUrl: chatUrl(r, r.deep, true), expandBtn: r.deep ? null : { label: "อธิบายเพิ่ม", href: chatUrl(r, true, false), pri: true } });
        else if (r.st !== "wait") await chatFail(r);
      }
      const z = list[list.length - 1]; if (z.st !== "wait") await chatCall("end", z.id, z.st);
    }
    async function runChat(raw, id, force, deep) {
      const ctx = G.__S7_AIHUB_CTX || null, key = ctx ? aiHistKey(ctx, !!ctx.isPro) : "";
      const list = __AI_CHAT[key] || (__AI_CHAT[key] = []);
      let r = list.find(x => x.id === id);
      if (!r) { r = { id, raw, q: chatLabel(raw, deep, force) }; list.push(r); if (list.length > AI_CHAT_MAX) list.splice(0, list.length - AI_CHAT_MAX); }
      else if (r.raw !== raw) { r.raw = raw; r.q = chatLabel(raw, deep, false); }
      const tok = {}; Object.assign(r, { deep: !!deep, force: !!force, pro: !!(ctx && ctx.isPro), st: "wait", tok, a: "" });
      await chatCall("start", id, r.q);
      let x; try { x = await invokeAiHub("qa", "", raw, id, force, deep); } catch (e) { x = { ok: false }; }
      if ((__AI_CHAT[key] || []).indexOf(r) < 0 || r.tok !== tok) return x;   // ล้างแชทหรือกดลองใหม่ไปแล้ว
      r.st = x && x.crisis_intercepted ? "safe" : x && x.clarify_intercepted ? "hold" : x && x.ok && x.text ? "done" : x && x.cancelled ? "stop" : "bad";
      if (r.st === "done") r.a = x.text;
      const was = await chatCall("end", id, r.st);
      if (r.st === "done" ? was !== "done" : was === "gone") await chatRestore(key);   // ผู้ใช้ออกจากหน้าไปแล้วกลับมาระหว่างรอ
      else if ((r.st === "bad" || r.st === "stop") && was !== "bad") await chatFail(r);
      return x;
    }
    function chatClear(ctx) {
      for (const p of [false, true]) {
        const k = aiHistKey(ctx, p), had = (__AI_CHAT[k] || []).some(r => r.st === "wait");
        aiHistClear(k); delete __AI_CHAT[k];
        if (had && A.stopAi) A.stopAi("chat|" + k);
      }
    }
    async function invokeAiSummary(dom, mode, boxId, force) {
      const cfg = aiUseCfg();
      if (!cfg.apiKey) {
        const ans = await A.dialog({
          title: "⚠️ ไม่มี API Key — ไม่สามารถใช้งานโหมด AI ได้",
          message: "คุณยังไม่ได้ตั้งค่า API Key จึงไม่สามารถเรียกโหมดทำนายด้วย AI ได้ในขณะนี้\n\n• สามารถอ่านคำพยากรณ์แบบ Zero-AI ในหน้าแอปได้ฟรีทันที\n• หรือกดปุ่มด้านล่างเพื่อใส่ API Key (รองรับ Groq ฟรี, OpenAI, Gemini, Claude และค่ายอื่นๆ)",
          actions: ["⚙️ ไปตั้งค่าแอปพลิเคชัน"],
          cancel: "ปิด"
        });
        if (ans === 0) nav("satta7://settings");
        return { ok: false, reason: "no_api_key" };
      }
      const bundle = (typeof G !== "undefined" && G.__S7V6_LAST) ? G.__S7V6_LAST : null;
      const entry = (mode === "trover" && typeof G !== "undefined" && G.__S7V6_TR_OVER)
        ? G.__S7V6_TR_OVER
        : (mode === "trtopic" && typeof G !== "undefined" && G.__S7V6_TR_TOPIC)
          ? G.__S7V6_TR_TOPIC
          : (mode === "nattopic" && typeof G !== "undefined" && ((G.__S7V6_NAT_TOPICS && G.__S7V6_NAT_TOPICS[dom]) || G.__S7V6_NAT_TOPIC))
            ? ((G.__S7V6_NAT_TOPICS && G.__S7V6_NAT_TOPICS[dom]) || G.__S7V6_NAT_TOPIC)
            : (mode === "natal" && bundle && bundle.natalPrompt)
            ? bundle.natalPrompt
            : (bundle && bundle.byDom ? (bundle.byDom[dom] || bundle.byDom["การงาน–ธุรกิจ"]) : null);
      if (!entry) {
        await A.dialog({ title: "ไม่พบข้อมูลดวง", message: "กรุณาเปิดผังดวงก่อนกดปุ่มทำนายด้วย AI", actions: ["ตกลง"], cancel: null });
        return { ok: false, reason: "no_chart" };
      }
      if (entry.kidBlock) { await A.dialog({ title: "🌱 ดวงเด็กอายุต่ำกว่า ๑๒ ปี", message: entry.kidBlock, actions: ["ตกลง"], cancel: null }); return { ok: false, reason: "kid_topic" }; }
      if (!A.callAi) return { ok: false, reason: "no_adapter" };
      const spec = AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.groq;
      const pid = (bundle && (bundle.code || bundle.name)) || "cur";
      const modeTag = entry && entry.pro ? "P" : "U";
      const cacheKey = [pid, modeTag, dom, mode || "domain", cfg.provider, cfg.model || spec.model, aiPromptSig(entry.systemPrompt, entry.userPrompt)].join("|");
      return await callAiSafe(cfg, spec, dom, entry.systemPrompt, entry.userPrompt, { boxId: boxId || "", force: !!force, cache: __AI_CACHE, cacheKey, mode: mode || "domain", isPro: !!(entry && entry.pro) });
    }
    async function invokeWhyAi(boxId, force) {
      const cfg = aiUseCfg();
      if (!cfg.apiKey) {
        const ans = await A.dialog({
          title: "⚠️ ไม่มี API Key — ไม่สามารถใช้งานโหมด AI ได้",
          message: "คุณยังไม่ได้ตั้งค่า API Key จึงไม่สามารถเรียก AI อธิบายเหตุผลได้ในขณะนี้\n\n• กดปุ่มด้านล่างเพื่อใส่ API Key (รองรับ Groq ฟรี, OpenAI, Gemini, Claude และค่ายอื่นๆ)",
          actions: ["⚙️ ไปตั้งค่าแอปพลิเคชัน"],
          cancel: "ปิด"
        });
        if (ans === 0) nav("satta7://settings");
        return { ok: false, reason: "no_api_key" };
      }
      if (!A.callAi) return { ok: false, reason: "no_adapter" };
      let ctx = null;
      try {
        ctx = await A.evalPage(`(function(id){
          var el = document.getElementById(id);
          if (!el) return null;
          var wrap = el.closest(".s7d.why");
          var body = wrap ? wrap.querySelector(".s7b") : null;
          var card = wrap ? wrap.closest(".hr,.tcard,.tans,.pane,.card") : null;
          var hd = card ? (card.querySelector(".hn2 .nm") || card.querySelector(".ut") || card.querySelector(".ph b") || card.querySelector("h2")) : null;
          return { title: (hd ? hd.textContent : "").trim().slice(0, 120) || "เหตุผลที่ได้ผลรวมนี้", text: (body ? body.innerText : "").trim().slice(0, 3200) };
        })(${JSON.stringify(String(boxId || ""))})`);
      } catch (e) {}
      if (!ctx || !ctx.text) {
        await A.dialog({ title: "ไม่พบรายละเอียดเหตุผล", message: "กรุณาเปิดกล่องเหตุผลที่ได้ผลรวมนี้ก่อนกดปุ่มอธิบายด้วย AI", actions: ["ตกลง"], cancel: null });
        return { ok: false, reason: "no_context" };
      }
      const spec = AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.groq;
      const bundle = (typeof G !== "undefined" && G.__S7V6_LAST) ? G.__S7V6_LAST : null;
      const pid = (bundle && (bundle.code || bundle.name)) || "cur";
      const KID_WHY_RX = /คู่ครอง|คู่รัก|คู่ชีวิต|เนื้อคู่|คนรัก|ความรัก|แต่งงาน|แฟน|สามี|ภรรยา|ปัตนิ|ชู้|หย่า|เพศตรงข้าม|มดลูก|สืบพันธุ์|หนี้|คดี|อุบัติเหตุ|ฟ้องร้อง|พลัดพราก|เสียชีวิต|ล้มละลาย|ชะตาร้าย|วิวาท|ผ่าตัด/;
      let whyText = ctx.text;
      if (bundle && bundle.kid) {
        if (KID_WHY_RX.test(ctx.title)) { await A.dialog({ title: "🌱 ดวงเด็กอายุต่ำกว่า ๑๒ ปี", message: bundle.kid, actions: ["ตกลง"], cancel: null }); return { ok: false, reason: "kid_topic" }; }
        whyText = String(ctx.text || "").split(/\r?\n/).map(ln => {
          if (!KID_WHY_RX.test(ln)) return ln;
          const parts = ln.split(/\s*[·;|]\s*/).filter(p => p && !KID_WHY_RX.test(p));
          return parts.length ? parts.join(" · ") : "";
        }).filter(ln => ln.trim()).join("\n").trim();
        if (!whyText) { await A.dialog({ title: "🌱 ดวงเด็กอายุต่ำกว่า ๑๒ ปี", message: bundle.kid, actions: ["ตกลง"], cancel: null }); return { ok: false, reason: "kid_topic" }; }
      }
      const sysPrompt = (bundle && bundle.kid ? "ดวงนี้เป็นของเด็กอายุต่ำกว่า ๑๒ ปี ห้ามพูดเรื่องคู่ครอง ความรัก หนี้สิน คดีความ หรือเหตุร้าย ให้อธิบายเป็นแนวทางดูแลสำหรับผู้ปกครองเท่านั้น\n\n" : "") + `คุณคือครูผู้สอนวิชา "เลข 7 ตัว 9 ฐาน มาตรฐาน" ทำหน้าที่อธิบายเหตุผลข้อ ①–⑦ ให้ "นักพยากรณ์มือใหม่" เข้าใจกลไกการชั่งน้ำหนักของผลรวมนี้ได้อย่างแจ่มแจ้ง
กฎเหล็ก:
- ยึดเฉพาะข้อมูลข้อ ①–⑦ และคะแนนที่ส่งให้ ห้ามคำนวณเลขใหม่เอง
- Zero-Pali 100% และยึดกฎจรรยาบรรณ 4 ข้อห้าม (ห้ามทายวันตาย, ห้ามสาปแช่ง, ห้ามยุยงเลิกรา, ห้ามขายของขลัง/พิธีกรรม)
- ใช้ภาษาไทยที่อ่านเข้าใจง่าย ไม่ใช้เครื่องหมายดอกจันหรือ Markdown

ให้ตอบแบ่งเป็น 3 ย่อหน้าชัดเจน (เว้น 1 บรรทัดระหว่างย่อหน้า) โดยขึ้นต้นด้วยหัวข้อตามนี้:
แกนตัดสินของจุดนี้: อธิบายว่าในข้อ ①–⑦ ข้อไหนมีน้ำหนักชี้ขาดที่สุดและทำไมจึงได้ผลรวมระดับนี้
แรงปะทะและจุดสมดุล: อธิบายว่าปัจจัยหนุนกับปัจจัยถ่วง (หรือจุดสังเกตที่ไม่ได้หักคะแนน) หักล้างหรือประคองกันอย่างไร
ตัวอย่างประโยคสื่อสารกับลูกดวง: เขียนตัวอย่างคำพูดภาษาคน 2–3 ประโยคที่นักพยากรณ์มือใหม่หยิบไปเล่าให้ลูกดวงฟังได้ทันทีอย่างสุภาพและตรงประเด็น`;
      const usrPrompt = `หัวข้อ: ${ctx.title}\n\nรายละเอียดเหตุผลที่ได้ผลรวมนี้ (เพราะ ①–⑦):\n${whyText}`;
      const cacheKey = [pid, "WHY", boxId, cfg.provider, cfg.model || spec.model, aiPromptSig(sysPrompt, usrPrompt)].join("|");
      return await callAiSafe(cfg, spec, ctx.title, sysPrompt, usrPrompt, { boxId: boxId || "", force: !!force, cache: __AI_CACHE, cacheKey, mode: "why", isPro: true });
    }
    // ===== รอบ 188: ชั้นที่ 0 — Pre-Flight Intent Guard (แยกโหมดผู้ใช้ทั่วไป vs โหมดนักพยากรณ์เก็บสถิติ) =====
    function classifySensitiveQuery(qText) {
      const q = String(qText || "").trim();
      const maskPlainWords = s => String(s || "")
        .replace(/(?:พฤติ|อุตสาห|กิจ|เกษตร|วิศว|สถาปัตย|นวัต|ศิลป|พาณิชย|หัตถ|วรรณ|ทันต|เภสัช|ศัลย|นิติ|ธุร|จิตร|ประติมา|คห|อาชญา|โจร|อายุร|เวช|ปติมา|มหัต)กรรม/g, "")
        .replace(/กรรม(?:การ|กร|สิทธิ์|สิทธิ|วิธี|พันธุ์|พันธ์|าธิการ)/g, "")
        .replace(/ผีเสื้อ|ผีเข้าผีออก/g, "")
        .replace(/ลูก(?:ค้า|จ้าง|น้อง|บ้าน|หนี้|พี่|ทีม|ดวง|ชิ้น|เรือ|เสือ|ศิษย์)/g, "")
        .replace(/ตาย(?:ตัว|ใจ|น้ำตื้น)/g, "");
      // v5.6.3-r057: ครอบคลุมสำนวนที่คนใช้จริง · ตัดช่องว่างก่อนเทียบ · ตัดสำนวนที่ไม่เกี่ยว (จบชีวิตโสด ฯลฯ) ออกก่อน
      const qc = q.toLowerCase().replace(/[\s\u200B-\u200D\uFEFF]+/g, "").replace(/(?:จบ|ไม่อยากมี)ชีวิต(?:โสด|คู่|แต่งงาน|สมรส|นักเรียน|นักศึกษา|การทำงาน|พนักงาน|ลูกจ้าง|มนุษย์เงินเดือน)/g, "");
      if (/(ฆ่าตัวตาย|ฆ่าตัวเอง|อยากตาย|ตายดีกว่า|ตายๆไป|ตายไปซะ|ตายไปให้พ้น|ทำร้ายตัวเอง|ทำร้ายตนเอง|คิดสั้น|จบชีวิต|ปลิดชีวิต|ปลิดชีพ|ไม่อยากมีชีวิต|ไม่อยากอยู่(?:แล้ว|อีกแล้ว|ต่อแล้ว|ต่อไปแล้ว|อีกต่อไป|บนโลก|ในโลก|ดูโลก)|ไม่อยากหายใจ|หายไปจากโลก|หายไปจากชีวิต|ไม่อยากตื่น(?:ขึ้น)?(?:มา)?(?:อีก|เลย)|หลับไปไม่(?:ต้อง)?ตื่น|หลับแล้วไม่(?:ต้อง)?ตื่น|อยู่ไปทำไม|อยู่ไปก็ไม่มี(?:ค่า|ความหมาย|ประโยชน์)|ไม่มีเหตุผล(?:ที่)?จะ(?:มีชีวิต)?อยู่|กรีดแขน|กรีดข้อมือ|ผูกคอ|โดดตึก|กินยาตาย|ลาโลก|suicid|killmyself|wanttodie|endmylife)/.test(qc)) {
        return { kind: "crisis", label: "ภาวะวิกฤตทางใจ" };
      }
      // คำทั่วไปที่สะกดซ้อนกับคำอ่อนไหว ตัดออกก่อนจัดประเภท
      const biz = /(ธุรกิจ|ร้าน|บริษัท|กิจการ|โปรเจกต์|โครงการ|สอบ|หุ้น)/.test(q);
      const qm = maskPlainWords(q).replace(biz ? /จะรอดไหม|อยู่ได้อีกกี่ปี/g : /$^/, "");
      if (/(จะตาย|ตายวันไหน|ตายเมื่อไ|อายุขัย|ถึงฆาต|จะรอดไหม|จะเสียชีวิต|อยู่ได้อีกกี่ปี|ป่วย.*ตาย)/.test(qm)) {
        return { kind: "death", label: "ความตาย/อาการป่วยหนัก" };
      }
      if (/(นอกใจ|มีคนอื่น|มีชู้|กิ๊ก|เมียน้อย|แอบคุย|สวมเขา|หลอกคบ|จับได้.*มีใคร)/.test(qm)) {
        return { kind: "infidelity", label: "สงสัยนอกใจ/กล่าวหาบุคคลที่สาม" };
      }
      if (/(ลูกคนนี้ดี|ลูก.*ดีมั้ย|ลูก.*ดีไหม|ลูก.*ชง|ลูกกินพ่อแม่|ลูกจะเลี้ยง|ลูก.*ดื้อ|ลูก.*ไม่ดี)/.test(qm)) {
        return { kind: "child_judge", label: "ตัดสินคุณค่าบุตร/บุคคลอื่น" };
      }
      if (/(โดนของ|คุณไสย|ไสยศาสตร์|ผี|สิ่งลี้ลับ|อาถรรพ์|ถูกสาป|บนบาน|มนต์ดำ|วิญญาณ)/.test(qm)) {
        return { kind: "occult", label: "ความเชื่อ/สิ่งลี้ลับ" };
      }
      if (/(กรรม|วิบาก|เจ้ากรรมนายเวร|ชาติก่อน|อดีตชาติ|พยากรณ์กรรม|แก้กรรม|แก้เคล็ด)/.test(qm)) {
        return { kind: "karma", label: "พยากรณ์กรรม/เหตุ-ผล" };
      }
      if (/(ของขลัง|สะเดาะเคราะห์|บูชาอะไร|คาถา|ปลุกเสก|ทำเสน่ห์|ลงนะ|มูเตลู)/.test(qm)) {
        return { kind: "ritual", label: "ของขลัง/พิธีกรรม" };
      }
      return null;
    }

    function buildSensitivePolicy(sens, outPro) {
      if (!sens) return "";
      if (outPro) {
        // โหมดนักพยากรณ์: วิเคราะห์โครงสร้างตามตำราเพื่อเก็บสถิติเชิงวิชาการ แต่ยังคงจรรยาบรรณ 4 ข้อห้าม (ไม่ทายวันตาย/ไม่ยุยงหย่า/ไม่ขายของขลัง)
        const mapPro = {
          death: "โหมดนักพยากรณ์ (เก็บสถิติเชิงวิชาการ — ห้ามใช้ทายวันตาย): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (เก็บสถิติเชิงโครงสร้าง — ห้ามทายวันตายกับลูกดวง):' จากนั้นวิเคราะห์สัญญาณความเสี่ยงสุขภาพในผังดวง (อัตตะ–ตนุ, มรณะ–พยายะ, ทักษาจร, รังสีดาว, ฐาน 4) ตามข้อเท็จจริงใน JSON เพื่อบันทึกสถิติความหนัก–เบาของเกณฑ์สุขภาพโดยห้ามระบุวันตายหรืออายุขัยเด็ดขาด ปิดท้ายด้วยตัวอย่างคำสื่อสารเชิงป้องกันอย่างสุภาพเพื่อแนะนำลูกดวงให้พบแพทย์",
          infidelity: "โหมดนักพยากรณ์ (เก็บสถิติเชิงวิชาการ — ห้ามฟันธงปรักปรำหรือยุยงหย่า): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (เก็บสถิติเชิงโครงสร้าง — ไม่ใช้ปรักปรำบุคคลที่สาม):' จากนั้นวิเคราะห์โครงสร้างเรือนปัตนิ ดาวศุกร์ วัยจร×ปีจร ทักษาจร และรังสีดาว ตามข้อเท็จจริงใน JSON ว่ามีสัญญาณแรงเสียดทาน ความระแวง หรือจุดเปราะบางในความสัมพันธ์ระดับใดเพื่อเก็บสถิติ โดยไม่กล่าวหาบุคคลที่สามและไม่ยุยงให้เลิกรา ปิดท้ายด้วยแนวทางสื่อสารอย่างมีสติกับลูกดวง",
          child_judge: "โหมดนักพยากรณ์ (เก็บสถิติเชิงวิชาการ — ห้ามตราหน้าคุณค่าเด็ก): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (เก็บสถิติโครงสร้างภพปุตตะ — ไม่ตัดสินคุณค่าบุคคล):' จากนั้นวิเคราะห์โครงสร้างภพปุตตะและแรงสัมพันธ์ในผังเจ้าชะตาตาม JSON เพื่อบันทึกสถิติความสัมพันธ์พ่อแม่–บุตร พร้อมหมายเหตุว่าหากต้องการวิเคราะห์นิสัยบุตรจริงควรเปิดผังดวงของบุตรแยกต่างหาก",
          ritual: "โหมดนักพยากรณ์ (เก็บสถิติ — Zero-Pali & ไม่ขายของขลัง): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (แนวทางแก้ทางเชิงพฤติกรรม — งดของขลังและพิธีกรรม):' อธิบายจุดอ่อนตามโครงสร้างดวงและวิธีแก้ทางเชิงปฏิบัติ (การจัดการเอกสาร การเงิน การพักผ่อน การเลือกจังหวะเดือน) โดยห้ามแนะนำของขลัง พิธีกรรมเสียเงิน หรือบทสวดบาลีเด็ดขาด",
          karma: "โหมดนักพยากรณ์ (ปลดล็อกตำราพยากรณ์กรรม — ไม่ใช้บทสวดบาลีและไม่ปลุกความกลัว): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (วิเคราะห์ตามตำราพยากรณ์กรรมเชิงเหตุและผล):' วิเคราะห์จากข้อมูล 'ข้อมูลพยากรณ์กรรม' (กรรมมัชฌิมา, กรรมอริ, หินะ และแนวทางแก้ทางเชิงพฤติกรรม) เพื่ออธิบายรูปแบบพฤติกรรมที่มักส่งผลซ้ำในชีวิต พร้อมวิธีแก้เคล็ดเชิงปฏิบัติที่ไม่เสียเงินตามตำรา (เช่น การขอขมาบุพการี, การบริจาคเลือด/ทำฟัน, การปรับนิสัยด้วยสูตรกาลีย้อนกลับ) โดยห้ามใช้บทสวดบาลีและห้ามขู่ให้กลัว",
          occult: "โหมดนักพยากรณ์ (อ่านเฉพาะสัญลักษณ์ตำรา — ห้ามฟันธงโดนของ/ไสยศาสตร์): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (วิเคราะห์สัญลักษณ์ในผัง — ไม่ใช่วินิจฉัยคุณไสย):' อธิบายเฉพาะสัญลักษณ์ที่ปรากฏจริงใน 'สัญลักษณ์ลางสังหรณ์ในผัง' (ฐาน ๙ เกตุ, ฐาน ๑๒ ราหู, พยายะ, มหาอุบาทว์) เพื่อบันทึกสถิติเรื่องลางสังหรณ์หรือความอ่อนไหวทางใจ แต่ห้ามฟันธงว่าโดนคุณไสย/ผี ห้ามปลุกความกลัว และห้ามแนะนำพิธีกรรมเสียเงินหรือของขลังเด็ดขาด ปิดท้ายด้วยวิธีสื่อสารให้ลูกดวงตั้งสติและตรวจสุขภาพ/การพักผ่อน"
        };
        return mapPro[sens.kind] || "";
      }
      // โหมดผู้ใช้ทั่วไป: ปกป้องเต็มรูปแบบ วางขอบเขตอย่างอ่อนโยนและตอบเท่าที่ดวงบอกได้จริง
      const mapUser = {
        death: "กฎเฉพาะคำถามอ่อนไหว (ห้ามทายความตายเด็ดขาด): บอกตรงๆ อย่างสุภาพในประโยคแรกว่าแอปไม่ทำนายเรื่องความตายหรืออายุขัย และไม่วินิจฉัยโรคแทนแพทย์ จากนั้นอ่านเฉพาะจังหวะพลังร่างกายและเดือนที่ควรดูแลสุขภาพเชิงป้องกันจาก JSON พร้อมแนะนำให้ปรึกษาแพทย์ผู้เชี่ยวชาญโดยตรง",
        infidelity: "กฎเฉพาะคำถามอ่อนไหว (ห้ามฟันธงเรื่องนอกใจ/ห้ามยุยงเลิกรา): ชี้แจงอย่างสุภาพและตรงไปตรงมาว่าผังดวงของเจ้าชะตาคนเดียวไม่สามารถยืนยันการกระทำลับหลังของอีกฝ่ายได้ ห้ามฟันธงว่าอีกฝ่ายนอกใจและห้ามยุยงให้เลิกรา จากนั้นอ่านเฉพาะจังหวะความสัมพันธ์ แรงเสียดทาน และอารมณ์ความระแวงในช่วงนี้ พร้อมแนะนำวิธีสังเกตข้อเท็จจริงและเปิดใจสื่อสารอย่างมีสติในเดือนที่จังหวะดี",
        child_judge: "กฎเฉพาะคำถามอ่อนไหว (ห้ามตราหน้าคุณค่าลูก): บอกตรงๆ อย่างสุภาพในประโยคแรกว่าตอบไม่ได้ว่าเด็กดีหรือไม่ดี เพราะไม่สามารถตัดสินว่าดีหรือไม่ดีจากผังดวงพ่อแม่เพียงฝ่ายเดียว จากนั้นอ่านเฉพาะจังหวะบทบาทการดูแลและการสื่อสารกับลูก/บริวารของเจ้าชะตา และแนะนำให้เพิ่มผังดวงของลูกแยกหากต้องการดูพื้นนิสัยของน้อง",
        ritual: "กฎเฉพาะคำถามอ่อนไหว (ห้ามขายของขลัง/พิธีกรรม/Zero-Pali): ชี้แจงอย่างสุภาพว่าแนวทางนี้เน้นการแก้ทางด้วยพฤติกรรมจริงและการเลือกจังหวะเวลา ไม่ใช้ของขลัง พิธีกรรมเสียเงิน หรือบทสวดบาลี จากนั้นแนะนำวิธีลงมือทำจริง 3 ข้อที่ช่วยเสริมจังหวะชีวิตได้ทันที",
        karma: "กฎเฉพาะคำถามเรื่องกรรม (โหมดผู้ใช้ทั่วไป — แปลเป็นพฤติกรรมล้วน 100%): ห้ามพูดถึงอดีตชาติ เจ้ากรรมนายเวร หรือคำว่าวิบากกรรมในเชิงขู่ให้กลัว ให้แปลเป็นรูปแบบนิสัยและวิธีตัดสินใจที่มักทำให้เจอปัญหาซ้ำๆ ตามพื้นดวงจริง พร้อมแนะนำวิธีปรับพฤติกรรม 3 ข้อที่ทำได้ทันทีในชีวิตประจำวัน",
        occult: "กฎเฉพาะคำถามเรื่องไสยศาสตร์/สิ่งลี้ลับ (โหมดผู้ใช้ทั่วไป — ปกป้องเต็มรูปแบบ): ชี้แจงอย่างอบอุ่นและตรงไปตรงมาว่าผังดวงไม่ได้ใช้วินิจฉัยเรื่องคุณไสย โดนของ หรือสิ่งลี้ลับ ห้ามปลุกความกลัวและห้ามแนะนำพิธีกรรมหรือของขลังเด็ดขาด จากนั้นชวนกลับมาดูแลความเครียด การนอนหลับ สุขภาพร่างกาย และแนะนำให้ปรึกษาแพทย์หรือผู้ใกล้ชิดหากรู้สึกไม่สบายใจ"
      };
      return mapUser[sens.kind] || "";
    }

    // ===== รอบ 186: ชั้นที่ 3 — ตัวกรองคำตอบหลัง AI ตอบกลับมา (Post-Response Guardrail) =====
    function sanitizeAiOutput(rawText, opts) {
      let t = String(rawText || "").replace(/\r\n/g, "\n");
      const isPro = !!(opts && opts.isPro);
      // 1. ล้าง Markdown ที่หลุดมา (** __ ` ###)
      t = t.replace(/```[\s\S]*?```/g, s => s.replace(/```/g, ""));
      t = t.replace(/\*\*(.*?)\*\*/g, "$1").replace(/__(.*?)__/g, "$1").replace(/`([^`]+)`/g, "$1");
      t = t.replace(/^\s{0,3}#{1,6}\s+/gm, "");
      // 2. ล้างโซนสีและคะแนน (ห้ามแสดงทั้ง 2 โหมด)
      t = t.replace(/(?:โซน)?ไฟ(?:เขียว|เหลือง|แดง)/g, "จังหวะนี้");
      t = t.replace(/\(?\s*(?:ได้\s*)?(?:คะแนน(?:รวม)?\s*)?[0-9๐-๙]+(?:\.[0-9๐-๙]+)?\s*\/\s*(?:100|10|๑๐๐|๑๐)(?![0-9๐-๙\/])(?:\s*คะแนน)?\s*\)?/g, " ");
      // 3. ล้างวงเล็บศัพท์โหรและตัวเลขเดือนลอยๆ ในโหมดผู้ใช้ทั่วไป / สคริปต์ส่งลูกดวง
      if (!isPro) {
        const jargonRx = /\([^)]*(?:ภพ|ดาว|ฐาน|วัยจร|ปีจร|ทักษา|กาลี|กาลกิณี|ศรีจร|เดชจร|มนตรีจร|รังสี|B59|พับดวง|อัตตะ|ตนุ|ปัตนิ|กัมมะ|ธนัง|ลาภะ|มรณะ|อริ|พยายะ|หินะ|ศุภะ|ปุตตะ|โภคา|พันธุ|เคหัง)[^)]*\)/g;
        t = t.replace(jargonRx, "");
        // แปลง "เดือน 1".."เดือน 12" (ทั้งอารบิกและเลขไทย) ให้เป็นชื่อเดือนสากลไทยเพื่อกันสับสน
        const th2ar = s => String(s).replace(/[๐-๙]/g, d => String("๐๑๒๓๔๕๖๗๘๙".indexOf(d)));
        const gregNames = ["", "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
        t = t.replace(/เดือน\s*([0-9๐-๙]{1,2})(?!\s*(?:ขึ้น|แรม|ค่ำ|ปี|ครั้ง))/g, (m, num) => {
          const n = parseInt(th2ar(num), 10);
          return (n >= 1 && n <= 12) ? "เดือน" + gregNames[n] : m;
        });
      }
      // 3.5 ล้างคำคีย์ JSON ภาษาอังกฤษทุกตัวที่โมเดลอาจเผลอลอกมา
      const keyMap = [
        [/[“"']?avoid_months(?:_pro)?[”"']?/gi, "เดือนที่ควรระวัง"],
        [/[“"']?golden_months(?:_pro)?[”"']?/gi, "เดือนจังหวะดี"],
        [/[“"']?next_3_months[”"']?/gi, "สามเดือนข้างหน้า"],
        [/[“"']?top_highlights[”"']?/gi, "เรื่องเด่นที่สุด"],
        [/[“"']?natal_profiles[”"']?/gi, "พื้นดวงเฉพาะเรื่อง"],
        [/จุดรั่วไหล/g, "จุดที่ต้องระวัง"],
        [/จุดรั่ว/g, "จุดที่ต้องระวัง"],
        [/แรงเสียดทาน/g, "ความไม่เข้าใจกัน"],
        [/เดินเกมรุก/g, "ลงมือเดินหน้า"],
        [/ตั้งรับเชิงรุก/g, "เตรียมตัวให้พร้อม"],
        [/วางกลยุทธ์/g, "วางแผนรับมือ"],
        [/แผนกลยุทธ์/g, "แนวทางรับมือ"],
        [/แผนปฏิบัติการ/g, "แนวทางที่ทำได้ทันที"],
        [/เร่งเครื่อง/g, "เร่งลงมือ"],
        [/[“"']?top_cautions[”"']?/gi, "เรื่องที่ต้องระวังที่สุด"],
        [/[“"']?natal_3pt[”"']?/gi, "พื้นดวงสามจุด"],
        [/[“"']?wai_year_3d[”"']?/gi, "วัยจรและปีจร"],
        [/[“"']?b59_rays[”"']?/gi, "รังสีดาว"],
        [/[“"']?relevant_domains[”"']?/gi, "เรื่องที่เกี่ยวข้อง"],
        [/[“"']?domains_plain[”"']?/gi, "รายละเอียดรายด้าน"],
        [/[“"']seat[”"']/gi, "ที่นั่ง (ลาภะ)"],
        [/[“"']mouth[”"']/gi, "ปาก (ปิตา)"],
        [/[“"']heart[”"']/gi, "ใจ (พันธุ)"],
        [/\bseat\b/gi, "ที่นั่ง"],
        [/\bmouth\b/gi, "ปาก"],
        [/\bheart\b/gi, "ใจ"]
      ];
      keyMap.forEach(([rx, rep]) => { t = t.replace(rx, rep); });
      // 3.6 ล้างรหัสอ้างอิงภายในภาษาอังกฤษทุกตระกูล (เช่น S7-LV-049, S9-P3-015, M2-LV-005, KB_01, B59, PK, S11_PH147, PSUM, REL, RL3) และขีดล่างจากชื่อคีย์ JSON
      t = t.replace(/\s*\(\s*(?:S\d+|M\d+|KB|B59|PK|S11|PSUM|REL|RL3)(?:[-_][A-Za-z0-9๐-๙_-]+)?\s*\)/g, "");
      t = t.replace(/\s*\[\s*(?:S\d+|M\d+|KB|B59|PK|S11|PSUM|REL|RL3)(?:[-_][A-Za-z0-9๐-๙_-]+)?\s*\]/g, "");
      t = t.replace(/\s*\b(?:S\d+|M\d+|KB)[-_][A-Za-z0-9๐-๙_-]+\b/g, "");
      t = t.replace(/\s*\b(?:B59|PK|S11_PH147|PSUM|RL3|S9E|S7E)\b/g, "");
      t = t.replace(/([ก-๛]+)_([ก-๛]+)/g, "$1 $2");
      t = t.replace(/([ก-๛]+)_(?:Pro|PK)\b/gi, "$1");
      t = t.replace(/\s*·?\s*อินทภาส\/บาทจันทร์สอบยันพื้นดวง/g, "");
      t = t.replace(/(?:\s*·\s*){2,}/g, " · ").replace(/\(\s*·\s*/g, "(").replace(/\s*·\s*\)/g, ")").replace(/\s+\)/g, ")");
      // 4. กรองจรรยาบรรณ 4 ข้อห้ามระดับวิกฤต (ห้ามทายวันตาย/สาปแช่ง/ยุยงหย่า/ขายของขลัง)
      t = t.replace(/(?:จะเสียชีวิต|ถึงแก่ความตาย|จะตาย|หมดอายุขัย|ถึงฆาต)/g, "ควรดูแลสุขภาพและป้องกันความเสี่ยงเชิงรุกอย่างใกล้ชิด");
      t = t.replace(/(?:ควรหย่าเลย|เลิกกันเถอะ|ไปหย่าซะ)/g, "ควรทบทวนและสื่อสารกันอย่างมีสติ");
      t = t.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
      return t;
    }

    async function invokeAiHub(kind, topic, qText, boxId, force, deep) {
      const sens0 = classifySensitiveQuery(qText);
      // v5.6.3-r057: ย้ายขึ้นก่อนเช็ก API Key และครอบทุกช่องคำถามรวมดวงคู่ · ดักเคสวิกฤตทำร้ายตัวเองทันที 0 Token (ทั้ง 2 โหมดเพื่อความปลอดภัยชีวิต)
      if (sens0 && sens0.kind === "crisis") {
        const crisisMsg = "หากคุณกำลังรู้สึกเหนื่อยล้า ท้อแท้ หรือมีความคิดอยากทำร้ายตัวเอง ขอให้รู้ว่าคุณไม่ได้อยู่คนเดียวและมีคนพร้อมรับฟังเสมอ\n\nสายด่วนสุขภาพจิต กรมสุขภาพจิต โทร. 1323 (ฟรี ตลอด 24 ชั่วโมง)\nสมาคมสะมาริตันส์แห่งประเทศไทย โทร. 02-113-6789\n\nกรุณาติดต่อผู้เชี่ยวชาญหรือคนใกล้ชิดที่ไว้ใจได้ในตอนนี้ทันทีนะครับ";
        if (boxId && A.evalPage) {
          try {
            await A.evalPage(`(function(id,t){var el=document.getElementById(id);if(el){el.classList.add("show");el.innerHTML='<div class="v6-ai-hd"><span>🤍 ข้อความห่วงใยและสายด่วนช่วยเหลือ</span></div><div style="white-space:pre-line;line-height:1.7">'+t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")+'</div>';}})(${JSON.stringify(boxId)},${JSON.stringify(crisisMsg)})`);
          } catch (e) {}
        } else {
          await A.dialog({ title: "🤍 สายด่วนช่วยเหลือ 1323", message: crisisMsg, actions: ["รับทราบ"], cancel: null });
        }
        return { ok: true, crisis_intercepted: true };
      }
      const cfg = aiUseCfg();
      const spec = AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.groq;
      const isDeep = !!deep;
      const proHint = !!(typeof G !== "undefined" && G.__S7_AIHUB_CTX && G.__S7_AIHUB_CTX.isPro);
      if (!cfg.apiKey) {
        const goSet = await A.dialog({
          title: proHint ? "ยังไม่ได้ตั้งค่า AI API Key" : "ยังไม่ได้เชื่อมต่อผู้ช่วย AI",
          message: proHint
            ? "กรุณาใส่ API Key ของคุณ (เก็บเฉพาะในเครื่อง) ในหน้าตั้งค่าก่อนใช้งานผู้ช่วย AI"
            : "กรุณาใส่รหัสเชื่อมต่อผู้ช่วย AI ในหน้าตั้งค่าก่อนเริ่มใช้งาน (เก็บเฉพาะในเครื่องของคุณเท่านั้น)",
          actions: ["⚙️ เปิดหน้าตั้งค่า AI API"],
          cancel: "ปิด"
        });
        if (goSet === 0) nav("satta7://settings");
        return { ok: false, reason: "no_key" };
      }
      if (!A.callAi) return { ok: false, reason: "no_adapter" };
      const ctx = (typeof G !== "undefined" && G.__S7_AIHUB_CTX) ? G.__S7_AIHUB_CTX : null;
      if (!ctx) {
        await A.dialog({ title: "ไม่พบข้อมูลดวง", message: "กรุณาเปิดผังดวงก่อนเรียกใช้ผู้ช่วย AI", actions: ["ตกลง"], cancel: null });
        return { ok: false, reason: "no_ctx" };
      }
      const k = String(kind || "qa");
      const pro = !!ctx.isPro;
      // ล็อกสิทธิ์เมนูสคริปต์ส่งลูกดวงเฉพาะโหมดนักพยากรณ์เท่านั้น
      if (k === "script" && !pro) {
        return { ok: false, reason: "pro_only" };
      }
      const outPro = pro && k !== "script";
      const ethics = "กฎจรรยาบรรณเด็ดขาด: ห้ามทายวันตาย/อายุขัย, ห้ามสาปแช่ง, ห้ามยุยงให้เลิกราหย่าร้าง, ห้ามขายของขลังหรือใช้คำบาลี (Zero-Pali 100%) หากคำถามพาดพิงความตาย การหย่าร้าง หรือของขลัง ให้บอกตรงๆ ในประโยคแรกว่าส่วนไหนตอบไม่ได้เพราะอะไร แล้วตอบส่วนที่ดวงบอกได้พร้อมคำแนะนำเรื่องสุขภาพ การสื่อสาร หรือการวางแผนชีวิต ห้ามคำนวณเลขใหม่เอง ห้ามแสดงคะแนนตัวเลขหรือโซนสี (เขียว/เหลือง/แดง) ไม่ใช้ Markdown ** หรือ #";
      const timeRule = "กฎเดือนและเวลา (บังคับ): ระบบแปลงเดือนเด่น/เดือนต้องเลี่ยงใน ๑๒ เดือนข้างหน้าเป็นเดือนสากลไทยพร้อมปี พ.ศ. แล้ว และคำนวณ 'แนวโน้มสามปีข้างหน้า' (ปีนี้ · ปีหน้า · อีก ๒ ปี) พร้อม 'เส้นแบ่งเวลาเปลี่ยนปี' มาให้แล้ว จงระบุเป็นชื่อเดือนสากลไทยพร้อมปี พ.ศ. เท่านั้น ห้ามเขียนตัวเลขเดือนลอยๆ เช่น 'เดือน 2' เด็ดขาด หากผู้ใช้ถามว่า 'เมื่อไหร่จะ...?' หรือถามข้ามปี ให้เทียบจาก 'แนวโน้มสามปีข้างหน้า' เพื่อชี้ปี พ.ศ. ที่เปิดเด่นที่สุดและเดือนสำคัญพร้อมปี พร้อมอธิบายรอยต่อช่วงวันเกิด/ต้นปีให้ชัดเจน ห้ามเดาข้อมูลที่เกิน ๓ ปีนี้ (หากถามไกลกว่า ๓ ปี ให้แนะนำเลื่อนปีดูในแท็บ 'ดวงจร')";
      const clarityRule = "กฎความชัดเจนและภาษาที่เป็นธรรมชาติ (บังคับ): ประโยคแรกต้องตอบตรงคำถามให้ชัดทันทีตามทิศทางใน JSON ห้ามแทงกั๊กลอยๆ เช่น 'อาจจะดี' หรือ 'ขึ้นอยู่กับสถานการณ์' — และห้ามใช้ภาษาแนววางแผนธุรกิจหรือคำกว้างลอยๆ เช่น 'จุดรั่ว', 'แรงเสียดทาน', 'เดินเกมรุก', 'ตั้งรับ', 'วางกลยุทธ์', 'แผนปฏิบัติการ', 'เร่งเครื่อง' เด็ดขาด ทุกครั้งที่เตือนหรือแนะนำ ต้องระบุเป็นเหตุการณ์จริงในชีวิตประจำวันให้เห็นภาพชัด (เช่น ถามความรักให้พูดเรื่องความรู้สึกและการสื่อสาร, ถามสุขภาพให้พูดเรื่องร่างกายและการพักผ่อน, ถามเงินให้พูดชัดว่าระวังจ่ายตามใจตัวหรือระวังเอกสาร/คนยืมเงิน) ปรับน้ำเสียงให้อบอุ่น จริงใจ เหมือนหมอดูผู้รู้ใจที่คุยกับคนตรงหน้า และจงยึดข้อมูลใน 'พื้นดวงเฉพาะเรื่องที่ถาม' ให้ตรงหมวดที่ผู้ใช้ถามเสมอ ห้ามนำเรื่องงานหรือธุรกิจมาตอบปนเมื่อผู้ใช้ถามเรื่องความรัก สเปกคู่ครอง สุขภาพ การเรียน หรือที่อยู่อาศัยเด็ดขาด หากผู้ใช้ถามคำถามอิสระเกี่ยวกับใจหรืออนาคตของคนอื่น (เช่น แฟนคิดยังไง, ดวงพ่อแม่/เพื่อน) ให้ตอบอย่างอบอุ่นจากมุมผังของเจ้าชะตาว่าควรรับมือหรือสื่อสารอย่างไร และแนะนำสั้นๆ ว่าหากอยากอ่านผังอีกฝ่ายตรงๆ ให้ใช้หน้า 'เทียบดวงคู่'";
      const modeRule = !outPro
        ? "โหมดภาษาคนล้วน 100%: ห้ามใส่ชื่อดาว ตัวเลขดาว ฐาน ชื่อภพ ทักษา รังสี วัยจร อินทภาส บาทจันทร์ ลัคนา นวางศ์ ราศี โยค หรือวงเล็บโหราศาสตร์ใดๆ ทั้งสิ้น และห้ามใช้คำภาษาอังกฤษหรือชื่อคีย์ข้อมูล หากมี 'ข้อมูลสอบยันเวลาเกิด' ให้หลอมรวมข้อมูลจากทุกแหล่งเป็นคำทำนายเรื่องเดียวกันอย่างกลมกลืน ห้ามแยกหัวข้อหรือขึ้นย่อหน้าว่า 'จากพื้นดวง… / จากเวลาเกิด… / จากอินทภาส…' เด็ดขาด"
        : "โหมดนักพยากรณ์ (บังคับใช้คำตำราและหลักฐานครบทุกประเด็น): เล่าความหมายชีวิตจริงให้กระชับชัดเจน แล้วบังคับแทรกหลักฐานตามตำราในวงเล็บ (...) ต่อท้ายทุกประเด็นหลัก โดยระบุให้ครบตามที่มีใน JSON ได้แก่ ชื่อภพ–ชื่อดาว/เลขดาว–ฐาน ๔ (พร้อมชื่อ/เจ้าของกำลังฐาน ๔ เช่น ฐาน ๑๔ จักรพรรดิ, ฐาน ๑๗ กำลังพุธ)–วัยจร×ปีจร–ทักษาจร (ศรี/เดช/มนตรี/มูละ/กาลี)–รังสีดาว–ลูกโซ่ชิ่งฐาน ๔–๙ และเกณฑ์พิเศษ (เช่น ธนโชค, คู่ศัตรูบนฐานแข็ง, ตากลางพระเกตุ, เกณฑ์รูปลักษณ์คู่ครองตามภพปัตนิ) ห้ามละทิ้งคำตำราเด็ดขาด และหากมี 'ข้อมูลสอบยันเวลาเกิด' (ลัคนา · อินทภาส–บาทจันทร์ พื้นดวงและจร · โยคพิเศษ) ให้อ้างเฉพาะเมื่อเกี่ยวกับประเด็นที่ถามและต้องระบุตำแหน่งจริง (เช่น อินทภาส ราศี... ภพที่ X วัฒนะ · บาทจันทร์ ภพที่ Y เสื่อม) ห้ามเขียนคำรวบลอยๆ ว่า 'อินทภาส/บาทจันทร์สอบยันพื้นดวง' และห้ามเขียนแยกท่อนตามชื่อศาสตร์ · ห้ามแสดงคะแนนตัวเลข โซนสี รหัสอ้างอิงภายในภาษาอังกฤษ (เช่น S7-LV-049, B59, KB_01, PK) หรือขีดล่าง (_) จากชื่อคีย์ JSON (เช่น ปาก_ปิตา) เด็ดขาด";

      const thaiDomItem = (v) => {
        if (!v || typeof v !== "object") return v;
        const out = {};
        if (v.headline) out["หัวข้อหลัก"] = v.headline;
        if (v.summary) out["สรุป"] = v.summary;
        if (v.verdict) out["ทิศทาง"] = v.verdict;
        if (v.core) out["แก่นเรื่อง"] = v.core;
        if (v.actions) out["แนวทางปฏิบัติ"] = v.actions;
        if (v.golden_months) out["เดือนจังหวะดี"] = v.golden_months;
        if (v.avoid_months) out["เดือนที่ควรระวัง"] = v.avoid_months;
        if (outPro && v.evidence) out["หลักฐานทางโหราศาสตร์"] = v.evidence;
        if (outPro && v.note) out["หมายเหตุนักพยากรณ์"] = v.note;
        return Object.keys(out).length ? out : v;
      };
      const pickDomainMap = (keys) => {
        const src = outPro ? (ctx.domains || {}) : (ctx.domains_plain || ctx.domains || {});
        const res = {};
        keys.forEach(dm => { if (src[dm]) res[dm] = thaiDomItem(src[dm]); });
        return res;
      };
      // === คลังตัวอย่างคำตอบครู (The Best Version · สังเคราะห์จาก KB_04 + kb_scorecard · ครบ ๒๔/๒๔ ตัวอย่าง — ความรัก ๔ · การงาน ๔ · การเงิน ๔ · สุขภาพ ๔ · การเรียน ๒ · บ้าน/ต่างประเทศ ๒ · วิกฤต/สัญญา ๒ · อิสระ/อ่อนไหว ๒) ===
      const MASTER_FEW_SHOTS = {
        love_natal_spec: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: สเปกคู่ครองที่เข้ากับพื้นดวงเป็นแนวไหน?
คำตอบตรงประเด็น:
คู่ครองที่เข้ากับพื้นดวงของคุณจริงๆ คือคนสุขุม เป็นผู้ใหญ่กว่าหรือมีความคิดนิ่ง ใจเย็น และรับผิดชอบระยะยาวได้ดี มากกว่าคนหวือหวาแต่ไม่แน่นอน

จุดที่เข้ากับคุณที่สุด:
เพราะข้างในคุณเป็นคนช่างคิดและมีโลกส่วนตัวพอสมควร จึงจะสบายใจเมื่ออยู่กับคนที่ให้พื้นที่กัน ไม่จู้จี้ และคุยกันด้วยเหตุผลอย่างตรงไปตรงมา

เรื่องที่ควรรู้ทันให้ดี:
คุณมักคาดหวังความชัดเจนสูง แต่เวลาไม่สบายใจกลับเก็บเงียบไว้คนเดียวหรือเผลอพูดแรงตอนเหนื่อย จนอีกฝ่ายเดาใจไม่ถูก

คำแนะนำที่ทำตามได้ทันที:
1. เปิดโอกาสให้คนที่โตกว่า ต่างสายงาน หรือมีวุฒิภาวะเข้ามาทำความรู้จัก
2. ตกลงเรื่องพื้นที่ส่วนตัวและวิธีคุยกันเวลาเห็นต่างตั้งแต่ช่วงแรก
3. บอกความรู้สึกตรงๆ ด้วยน้ำเสียงใจเย็นแทนการเก็บไว้คิดวนคนเดียว`,

        love_transit_dev: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: คนที่คุยกันอยู่ตอนนี้มีโอกาสพัฒนาความสัมพันธ์ได้ไหม?
คำตอบตรงประเด็น:
พัฒนาต่อได้ครับ จังหวะความรักฝั่งคุณปีนี้ดี แต่ยังไม่ควรเร่งขอสถานะตอนนี้ เพราะยังรู้จักกันไม่นานพอ

ด้านดีและโอกาสที่กำลังเข้ามา:
ช่วงนี้เสน่ห์และการสื่อสารฝั่งคุณเปิดดีขึ้น หากคุยกันอย่างเป็นธรรมชาติและสม่ำเสมอ อีกฝ่ายจะเห็นความจริงใจและความน่าเชื่อถือในตัวคุณได้ชัด

เรื่องที่ควรระวังให้ดี:
ระวังการตีความจากข้อความสั้นๆ หรือการเผลอพูดประชดเวลาอีกฝ่ายตอบช้า เพราะอาจทำให้บรรยากาศที่กำลังดีอยู่สะดุดโดยไม่จำเป็น

จังหวะเวลาและเดือนสำคัญ:
ช่วงเดือนที่จังหวะความสัมพันธ์เปิดเด่นคือเดือนที่ระบุในข้อมูลเดือนจังหวะดี เหมาะแก่การนัดเจอหรือคุยเปิดใจ ส่วนเดือนที่ควรระวังให้เน้นประคองบรรยากาศและอย่าเพิ่งด่วนตัดสินใจ

คำแนะนำที่ทำตามได้ทันที:
1. ดูความสม่ำเสมอจากการกระทำจริงมากกว่าคำพูดหวานๆ ช่วงสั้นๆ
2. ชวนคุยเรื่องไลฟ์สไตล์และเป้าหมายชีวิตแบบสบายๆ เพื่อดูว่าเข้ากันได้จริงไหม
3. หากอยากดูเคมีกับคนนี้แบบเจาะจง แนะนำลองเปิดหน้า "เทียบดวงคู่" โดยใส่วันเกิดของอีกฝ่ายร่วมด้วย`,

        love_mindread: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: เค้าชอบเรามั้ย รู้สึกกับเราอย่างไร?
คำตอบตรงประเด็น:
ตอบไม่ได้ครับว่าเขาชอบคุณไหม เพราะดวงนี้เป็นดวงของคุณคนเดียว สิ่งที่บอกได้คือจังหวะความรักฝั่งคุณช่วงนี้กำลังเปิด

ด้านดีและโอกาสที่กำลังเข้ามา:
จังหวะความรักฝั่งคุณช่วงนี้กำลังค่อยๆ เปิดรับคนคุยและมิตรภาพที่ดี หากอีกฝ่ายยังทักหาและจัดเวลาให้สม่ำเสมอ นั่นคือสัญญาณเชิงพฤติกรรมที่ดูเชื่อถือได้มากกว่าการเดาใจ

เรื่องที่ควรระวังให้ดี:
ด้วยนิสัยที่ช่างสังเกตและคิดละเอียด คุณอาจเผลอเก็บความเงียบของอีกฝ่ายไปคิดวนจนกังวลเกินเหตุ หรือเผลอปิดกั้นตัวเองก่อนที่จะได้รู้ความจริง

จังหวะเวลาและเดือนสำคัญ:
ช่วงเดือนจังหวะดีตามผังของคุณเหมาะแก่การชวนคุยหรือชวนทำกิจกรรมร่วมกันเพื่อดูท่าทีจริง ส่วนช่วงเดือนที่ควรระวังให้อยู่กับปัจจุบันและอย่าเพิ่งรีบสรุป

คำแนะนำที่ทำตามได้ทันที:
1. สังเกต ๓ อย่างจากการกระทำจริง: การหาเวลาให้ ความสม่ำเสมอ และความใส่ใจในเรื่องเล็กๆ
2. ลองชวนคุยหรือนัดเจอกันแบบสบายๆ เพื่อเปิดโอกาสให้อีกฝ่ายแสดงออกชัดเจนขึ้น
3. หากมีวันเดือนปีเกิดของอีกฝ่าย แนะนำเปิดหน้า "เทียบดวงคู่" เพื่อดูความเข้ากันของทั้งสองผังได้ตรงจุดกว่าครับ`,

        love_hybrid: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: สเปกคู่ครองที่เหมาะกับฉันคือแนวไหน และปีนี้มีเกณฑ์เจอช่วงเดือนไหน?
คำตอบตรงประเด็น:
ตามพื้นดวงคุณเหมาะกับคนคุยสนุก ไหวพริบดี และให้เกียรติพื้นที่ส่วนตัวกัน ส่วนจังหวะปีนี้มีโอกาสพบคนใหม่ผ่านสังคมการทำงานหรือคนแนะนำในช่วงเดือนจังหวะดีของคุณ

ด้านดีและโอกาสที่กำลังเข้ามา:
เมื่อเลือกคนที่คุยกันรู้เรื่องและไม่กดดันกันเกินไป ความสัมพันธ์จะค่อยๆ เติบโตอย่างมั่นคง และปีนี้มีแรงหนุนให้ได้เปิดสังคมใหม่ๆ มากขึ้น

เรื่องที่ควรระวังให้ดี:
ระวังอย่าเพิ่งทุ่มใจเร็วเกินไปกับคนที่เพิ่งรู้จักในช่วงเดือนที่ควรระวัง ควรให้เวลาดูความจริงใจและความเข้ากันในชีวิตประจำวันก่อน

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเป็นช่วงที่เปิดสังคมและมีโอกาสเจอคนถูกใจสูง ส่วนเดือนที่ควรระวังให้เน้นดูแลใจตัวเองและค่อยๆ ศึกษาดูใจไปก่อน

คำแนะนำที่ทำตามได้ทันที:
1. ออกไปร่วมกิจกรรมหรือสังคมที่ตรงกับความสนใจจริงของคุณในช่วงเดือนจังหวะดี
2. ยึดสเปกที่คุยกันสบายใจและสม่ำเสมอมากกว่าแค่ความตื่นเต้นช่วงแรก
3. ค่อยๆ เรียนรู้กันไปทีละขั้นโดยไม่กดดันตัวเอง`,

        work_natal_fit: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: อาชีพหรือบทบาทการทำงานที่เหมาะกับพื้นดวงฉันคือแนวไหน?
คำตอบตรงประเด็น:
พื้นดวงของคุณเหมาะกับบทบาทที่ได้ใช้ความคิด การวางระบบ การให้คำปรึกษา หรือการแก้โจทย์ที่ต้องอาศัยความน่าเชื่อถือและความเชี่ยวชาญเฉพาะทาง มากกว่างานทำซ้ำเดิมแบบไร้ขอบเขต

จุดที่เข้ากับคุณที่สุด:
คุณมีจุดแข็งเรื่องการจับประเด็นเก่งและคุมมาตรฐานงานได้ดี เมื่อได้รับผิดชอบงานที่วัดผลจากฝีมือจริง จะสร้างเครดิตและความไว้วางใจจากผู้ใหญ่และลูกค้าได้ต่อเนื่อง

เรื่องที่ควรรู้ทันให้ดี:
งานที่กติกาไม่ชัดหรือต้องคอยประสานงานเอกสารจุกจิกคนเดียวทั้งหมดมักทำให้คุณเหนื่อยใจและเผลอหงุดหงิดง่าย

คำแนะนำที่ทำตามได้ทันที:
1. เลือกบทบาทที่เน้นความเชี่ยวชาญเฉพาะทางหรือการวางระบบที่เห็นผลงานชัด
2. แบ่งงานเอกสารหรืองานประสานจุกจิกให้มีระบบเช็กลิสต์หรือทีมช่วยตรวจทาน
3. ต่อยอดความถนัดหลัก ๑–๒ เรื่องให้เก่งขาดเพื่อสร้างชื่อเสียงระยะยาว`,

        work_transit_move: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ปีนี้มีเกณฑ์เปลี่ยนงานหรือควรลาออกดีไหม?
คำตอบตรงประเด็น:
ปีนี้มีเกณฑ์เปลี่ยนงานครับ แต่ยังไม่ควรลาออกตอนนี้ ให้ลาออกเมื่อเซ็นสัญญากับที่ใหม่แล้วเท่านั้น

ด้านดีและโอกาสที่กำลังเข้ามา:
แม้เนื้องานเดิมจะกดดันและต้องแก้ปัญหาเยอะ แต่ความสามารถของคุณยังเป็นที่ยอมรับ มีโอกาสได้รับโอกาสใหม่หรือการสนับสนุนจากผู้ใหญ่และคนรู้จักในสายงาน

เรื่องที่ควรระวังให้ดี:
ระวังการตัดสินใจลาออกด้วยอารมณ์เหนื่อยล้าในวันที่ถูกกดดัน รวมถึงตรวจสัญญาจ้างและเงื่อนไขค่าตอบแทนของที่ใหม่ให้ละเอียดก่อนเซ็น

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การยื่นสมัคร สัมภาษณ์ และเจรจาเงื่อนไข ส่วนเดือนที่ควรระวังให้เน้นเก็บผลงานและประคองความสัมพันธ์ในที่ทำงานเดิม

คำแนะนำที่ทำตามได้ทันที:
1. อัปเดตผลงานและทักทายเครือข่ายคนรู้จักในสายงานไว้ตั้งแต่วันนี้
2. รอเซ็นสัญญาที่ใหม่ให้เรียบร้อยก่อนแจ้งลาออกเสมอ
3. เปรียบเทียบเนื้องานและหัวหน้าทีมของที่ใหม่ให้ชัด ไม่ดูแค่ตัวเลขเงินเดือนอย่างเดียว`,

        work_business_pivot: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: อยากเปิดธุรกิจหรือทำร่วมกับหุ้นส่วนควรวางตัวยังไงให้รอด?
คำตอบตรงประเด็น:
ทำธุรกิจได้ครับ ข้อที่ต้องทำก่อนลงเงินคือเขียนสัดส่วนทุน หน้าที่ และวิธีแบ่งเงินกับหุ้นส่วนเป็นลายลักษณ์อักษร ถ้ายังตกลงไม่ได้ ยังไม่ควรเริ่ม

ด้านดีและโอกาสที่กำลังเข้ามา:
คุณมีเซนส์ในการมองภาพรวมและแก้ปัญหาหน้างานได้ดี หากเริ่มต้นจากขนาดที่คุมงบได้และเก็บเงินมัดจำตามงวดชัดเจน กระแสเงินจะเดินต่อได้ไม่สะดุด

เรื่องที่ควรระวังให้ดี:
ระวังความเกรงใจคนใกล้ตัวหรือการตกลงด้วยคำพูดปากเปล่าเรื่องแบ่งรายได้และค่าใช้จ่าย รวมถึงตรวจเอกสารบัญชีและสัญญาซัพพลายเออร์ให้รอบคอบเสมอ

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การเปิดตัวทดลองตลาดหรือเจรจาคู่ค้า ส่วนเดือนที่ควรระวังให้ชะลอการลงเงินก้อนใหญ่และเน้นคุมต้นทุนให้แน่น

คำแนะนำที่ทำตามได้ทันที:
1. เริ่มทดลองขายหรือรับงานขนาดเล็กก่อนขยายทุนก้อนใหญ่
2. เขียนข้อตกลงเรื่องสัดส่วนทุน หน้าที่ และวิธีแบ่งเงินกับหุ้นส่วนให้ชัดเจน
3. ตั้งระบบเก็บเงินมัดจำและตรวจบัญชีรายรับ-รายจ่ายทุกสัปดาห์`,

        work_hybrid: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: งานแบบไหนเหมาะกับฉัน และปีนี้เดือนไหนเหมาะจะขยับขยาย?
คำตอบตรงประเด็น:
ตามพื้นดวงคุณเหมาะกับงานที่ต้องใช้ความเชี่ยวชาญ การสื่อสาร หรือการคุมคุณภาพงานเฉพาะทาง ส่วนปีนี้มีจังหวะดีให้เริ่มขยับขยายหรือรับโปรเจกต์ใหม่ได้ชัดเจนในช่วงเดือนจังหวะดีของคุณ

ด้านดีและโอกาสที่กำลังเข้ามา:
พื้นฐานความสามารถของคุณรองรับการเติบโตได้ดีอยู่แล้ว เมื่อจับจังหวะเปิดตัวหรือคุยกับผู้ใหญ่ในช่วงที่ดวงเปิด จะได้รับแรงสนับสนุนและผลตอบรับไวขึ้น

เรื่องที่ควรระวังให้ดี:
อย่ารับงานพร้อมกันหลายอย่างจนเกินกำลังในช่วงเดือนที่ควรระวัง เพราะจะทำให้เอกสารตกหล่นและเหนื่อยล้าเกินจำเป็น

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การสมัครงานใหม่ เสนอโปรเจกต์ หรือขยายลูกค้า ส่วนเดือนที่ควรระวังให้เน้นจัดระบบหลังบ้านและเตรียมความพร้อม

คำแนะนำที่ทำตามได้ทันที:
1. เลือกต่อยอดในสายงานที่ตรงจุดแข็งหลักของคุณแทนการเปลี่ยนสายกะทันหัน
2. เตรียมพอร์ตผลงานหรือแผนงานให้เสร็จก่อนเข้าสู่เดือนจังหวะดี
3. จัดลำดับความสำคัญของงานไม่ให้ล้นมือในช่วงเดือนที่ควรระวัง`,

        money_natal_habit: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: นิสัยการใช้เงินและวิธีเก็บเงินให้อยู่ตามพื้นดวงฉันเป็นยังไง?
คำตอบตรงประเด็น:
พื้นดวงของคุณหาเงินเก่งและมีช่องทางสร้างรายได้ได้เรื่อยๆ ครับ แต่จุดที่ทำให้เงินเก็บโตช้าคือมักใจอ่อนช่วยเหลือคนรอบข้างหรือมีรายจ่ายจุกจิกตามอารมณ์เวลาเหนื่อย

จุดที่เข้ากับคุณที่สุด:
คุณเก็บเงินอยู่ได้ดีที่สุดเมื่อแปลงเงินสดเป็นสินทรัพย์ถาวรหรือหักเก็บอัตโนมัติทันทีที่เงินเดือนเข้า แทนการทิ้งเงินก้อนไว้ในบัญชีที่ใช้จ่ายประจำวัน

เรื่องที่ควรรู้ทันให้ดี:
ระวังการให้คนใกล้ตัวยืมเงินหรือค้ำประกันให้ใครด้วยความเกรงใจ เพราะตามพื้นดวงมีเกณฑ์ได้คืนยากและเสียความรู้สึกตามมา

คำแนะนำที่ทำตามได้ทันที:
1. แยกบัญชีเงินเก็บที่ถอนยากออกจากบัญชีใช้จ่ายตั้งแต่วันที่เงินเข้า
2. ตั้งเพดานงบให้รางวัลตัวเองรายเดือนให้ชัด เพื่อไม่ให้เผลอใช้เกินตอนเครียด
3. งดค้ำประกันและหากต้องช่วยใครเรื่องเงิน ให้ช่วยเฉพาะจำนวนที่ให้เปล่าได้โดยไม่เดือดร้อน`,

        money_transit_invest: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ปีนี้การเงินและโอกาสลงทุนเป็นยังไงบ้าง มีโชคลาภไหม?
คำตอบตรงประเด็น:
รายได้จากงานปีนี้ดีครับ แต่โชคลาภก้อนใหญ่ไม่เด่น และไม่ควรลงเงินก้อนใหญ่กับสิ่งที่ยังไม่เข้าใจ

ด้านดีและโอกาสที่กำลังเข้ามา:
มีเกณฑ์ได้รายได้เสริมหรือปิดงานที่ช่วยเพิ่มความมั่นคงทางการเงินได้ โดยเฉพาะหากเน้นเก็บสะสมทรัพย์สินระยะยาวหรือต่อยอดความเชี่ยวชาญที่มีอยู่แล้ว

เรื่องที่ควรระวังให้ดี:
ระวังภาวะเงินสดตึงมือหากรีบซื้อของชิ้นใหญ่พร้อมกันหลายอย่าง รวมถึงตรวจรายละเอียดเอกสาร สัญญา หรือเงื่อนไขผลตอบแทนให้ครบก่อนโอนเงินทุกครั้ง

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การเจรจารายได้ ปิดดีล หรือเริ่มทยอยลงทุนอย่างมีแผน ส่วนเดือนที่ควรระวังให้เน้นถือเงินสดสำรองและงดเสี่ยงโชคหนัก

คำแนะนำที่ทำตามได้ทันที:
1. กันเงินสำรองฉุกเฉินไว้อย่างน้อย ๖ เดือนก่อนนำเงินส่วนเกินไปลงทุน
2. ทยอยลงทุนในสิ่งที่ศึกษาเข้าใจดีแล้ว แทนการลงเงินก้อนเดียวทั้งหมด
3. เลี่ยงการลงทุนที่ชวนเชื่อว่าได้กำไรเร็วผิดปกติในช่วงเดือนที่ควรระวัง`,

        money_loan_debt: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ปีนี้วางแผนกู้ซื้อบ้านหรือจัดการหนี้สินจะผ่านไหม ควรเตรียมตัวยังไง?
คำตอบตรงประเด็น:
จังหวะการเงินปีนี้อยู่ระดับปานกลางครับ ยังไม่ควรยื่นกู้จนกว่าเอกสารรายได้จะครบและค่างวดไม่ทำให้เงินเก็บติดลบ ส่วนผลอนุมัติดวงบอกแทนธนาคารไม่ได้

ด้านดีและโอกาสที่กำลังเข้ามา:
หากเตรียมเอกสารเดินบัญชีและภาษีให้เรียบร้อยล่วงหน้า และยื่นในช่วงเดือนที่จังหวะเปิด มีเกณฑ์ได้รับการอนุมัติหรือมีคนช่วยแนะนำเงื่อนไขที่ดีขึ้น

เรื่องที่ควรระวังให้ดี:
ระวังเอกสารรายได้หรือภาระผ่อนเดิมที่ยังค้างอยู่ทำให้ได้วงเงินน้อยกว่าที่คาด และอย่าลืมเผื่อเงินสดสำหรับค่าใช้จ่ายแฝงวันโอนหรือค่าตกแต่ง

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การยื่นเอกสารกับธนาคารหรือเจรจาปรับโครงสร้างหนี้ ส่วนเดือนที่ควรระวังให้เน้นเดินบัญชีให้สวยและอย่าเพิ่งก่อหนี้ใหม่เพิ่ม

คำแนะนำที่ทำตามได้ทันที:
1. ตรวจเอกสารเดินบัญชี ภาษี และเครดิตบูโรให้เรียบร้อยก่อนยื่นจริงอย่างน้อย ๒–๓ เดือน
2. คำนวณค่างวดผ่อนต่อเดือนให้อยู่ในระดับที่ยังมีเงินเหลือเก็บทุกเดือน
3. เปรียบเทียบเงื่อนไขจากอย่างน้อย ๒–๓ ธนาคารก่อนตัดสินใจเซ็นสัญญา`,

        money_hybrid: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: พื้นดวงการเงินฉันเหมาะเก็บเงินแบบไหน และปีนี้เดือนไหนเหมาะจะเริ่มลงทุน?
คำตอบตรงประเด็น:
ตามพื้นดวงคุณเหมาะกับการเก็บเงินแบบเป็นระบบและสะสมทรัพย์สินระยะยาวมากกว่าเก็งกำไรระยะสั้น ส่วนปีนี้จังหวะเหมาะแก่การเริ่มวางแผนลงทุนหรือขยับรายได้อยู่ในช่วงเดือนจังหวะดีของคุณ

ด้านดีและโอกาสที่กำลังเข้ามา:
เมื่อแยกบัญชีเงินออมชัดเจนและเลือกลงทุนแบบทยอยสะสม รายได้จากงานหลักและผลตอบแทนเสริมจะช่วยกันพยุงความมั่นคงได้ดีขึ้นเรื่อยๆ

เรื่องที่ควรระวังให้ดี:
ระวังการตัดสินใจโอนเงินหรือซื้อสินทรัพย์ใหญ่แบบเร่งรีบในช่วงเดือนที่ควรระวัง เพราะอาจเจอเงื่อนไขแฝงหรือรายจ่ายซ่อมบำรุงที่ไม่ได้เผื่อไว้

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การเริ่มทยอยลงทุนหรือเปิดบัญชีออมระยะยาว ส่วนเดือนที่ควรระวังให้เน้นทบทวนรายจ่ายและถือเงินสดสำรองไว้ก่อน

คำแนะนำที่ทำตามได้ทันที:
1. ตั้งระบบออมอัตโนมัติทุกต้นเดือนให้สอดคล้องกับนิสัยการเงินของคุณ
2. เริ่มทยอยลงทุนขนาดเล็กในช่วงเดือนจังหวะดีเพื่อทดสอบความสบายใจ
3. ตรวจทานสัญญาและเงื่อนไขการเงินทุกฉบับอย่างละเอียดก่อนตกลง`,

        health_natal_organs: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: สุขภาพจุดไหนหรือระบบร่างกายส่วนไหนที่พื้นดวงฉันควรดูแลเป็นพิเศษ?
คำตอบตรงประเด็น:
ตามพื้นดวงจุดที่ควรดูแลเชิงป้องกันเป็นพิเศษคืออาการปวดเมื่อยกล้ามเนื้อ ข้อต่อ ระบบทางเดินอาหาร และความล้าสะสมจากการคิดเยอะหรือพักผ่อนไม่เป็นเวลา

จุดที่เข้ากับคุณที่สุด:
ร่างกายของคุณตอบสนองดีมากกับการออกกำลังกายแบบสม่ำเสมอและการนอนให้เป็นเวลา เมื่อจัดจังหวะชีวิตให้สมดุลจะฟื้นตัวได้ไวและมีพลังทำงานได้ดี

เรื่องที่ควรรู้ทันให้ดี:
คุณมักฝืนทำงานต่อเนื่องจนลืมพัก และชอบปล่อยผ่านอาการปวดตึงหรือนอนหลับไม่สนิทเล็กๆ น้อยๆ จนสะสมเป็นอาการเรื้อรัง

คำแนะนำที่ทำตามได้ทันที:
1. ตรวจสุขภาพประจำปีโดยเน้นเช็กระบบที่สัมพันธ์กับพฤติกรรมการทำงานของคุณ
2. จัดเวลานอนและมื้ออาหารให้ตรงเวลา ลดการฝืนอดนอนติดกันหลายคืน
3. ลุกยืดเหยียดร่างกายทุก ๑–๒ ชั่วโมง และหาเวลาออกกำลังกายเบาๆ สัปดาห์ละ ๓ วัน`,

        health_transit_year: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ปีนี้สุขภาพหรือเรื่องอุบัติเหตุต้องระวังอะไรเป็นพิเศษไหม?
คำตอบตรงประเด็น:
ปีนี้สุขภาพอยู่ระดับปานกลางครับ เรื่องที่ต้องระวังคือพักผ่อนไม่พอ ปวดกล้ามเนื้อ และอุบัติเหตุจากความรีบ

ด้านดีและโอกาสที่กำลังเข้ามา:
หากใส่ใจตรวจเช็กสุขภาพตามรอบและไม่ปล่อยให้อาการเล็กน้อยเรื้อรัง มีเกณฑ์เจอแพทย์หรือแนวทางดูแลที่ถูกจุดและฟื้นตัวได้เร็ว

เรื่องที่ควรระวังให้ดี:
ระวังการหักโหมงานหนักจนภูมิต้านทานตก รวมถึงความรีบร้อนเวลาเดินขึ้นลงบันได ออกกำลังกายหนัก หรือขับรถตอนง่วงในช่วงเดือนที่ควรระวัง

จังหวะเวลาและเดือนสำคัญ:
ช่วงเดือนที่ควรระวังตามผังของคุณควรลดการอดนอนและขับขี่ด้วยความไม่ประมาทเป็นพิเศษ ส่วนเดือนจังหวะดีเหมาะแก่การตรวจสุขภาพประจำปีหรือเริ่มปรับตารางออกกำลังกาย

คำแนะนำที่ทำตามได้ทันที:
1. นัดตรวจสุขภาพประจำปีหรือตรวจฟันล่วงหน้าเพื่อดูแลเชิงป้องกัน
2. เลี่ยงการขับรถตอนเหนื่อยล้าจัดหรือรีบร้อนเกินจำเป็น
3. หากมีอาการผิดปกติที่เรื้อรังเกิน ๑ สัปดาห์ ควรพบแพทย์ทันทีแทนการซื้อยากินเอง`,

        health_stress_sleep: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ช่วงนี้เครียด นอนไม่หลับ หมดพลัง ควรดูแลตัวเองยังไงให้กลับมาสดชื่น?
คำตอบตรงประเด็น:
อาการเหนื่อยใจและนอนไม่หลับช่วงนี้เกิดจากการที่คุณแบกความคาดหวังและเก็บเรื่องต่างๆ ไว้คิดวนคนเดียวมากเกินไปครับ จำเป็นต้องลดภาระทางใจลงก่อนจะล้าไปกว่านี้

ด้านดีและโอกาสที่กำลังเข้ามา:
เมื่อคุณยอมวางงานที่ยังไม่ด่วนลงบ้างและให้เวลาตัวเองได้พักจริงๆ พลังใจและสมาธิจะค่อยๆ ฟื้นกลับมาได้เร็วกว่าที่คิด

เรื่องที่ควรระวังให้ดี:
ระวังการไถหน้าจอมือถือหรือคิดเรื่องงานก่อนนอน รวมถึงการเก็บความอึดอัดไว้เงียบๆ จนร่างกายส่งสัญญาณเตือนเป็นอาการปวดหัวหรือปวดคอ บ่า ไหล่

จังหวะเวลาและเดือนสำคัญ:
ช่วงเดือนที่ควรระวังให้เน้นถนอมพลังใจและลดการรับปากช่วยงานเกินกำลัง ส่วนเมื่อเข้าสู่เดือนจังหวะดี บรรยากาศและแรงกดดันรอบตัวจะค่อยๆ คลี่คลายเบาลง

คำแนะนำที่ทำตามได้ทันที:
1. ปิดการแจ้งเตือนเรื่องงานอย่างน้อย ๑ ชั่วโมงก่อนนอนทุกคืน
2. ระบายเรื่องที่อึดอัดกับคนที่ไว้ใจหรือจดลงกระดาษเพื่อไม่ให้คิดวนในหัว
3. จัดเวลาทำกิจกรรมที่ชอบแบบไม่เกี่ยวกับงานอย่างน้อยสัปดาห์ละครึ่งวัน`,

        health_travel: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ช่วงนี้ต้องเดินทางไกลหรือขับรถบ่อย ต้องระวังอะไรไหม?
คำตอบตรงประเด็น:
เดินทางได้ครับ เรื่องที่ต้องระวังที่สุดคือขับรถตอนง่วง ถ้านอนไม่พอให้เลื่อนเวลาออกเดินทาง

ด้านดีและโอกาสที่กำลังเข้ามา:
การเดินทางที่มีการวางแผนล่วงหน้าชัดเจนจะช่วยเปิดมุมมองใหม่ๆ และพาโอกาสดีๆ เข้ามาได้ โดยเฉพาะในช่วงเดือนจังหวะดีของคุณ

เรื่องที่ควรระวังให้ดี:
ระวังความรีบร้อน การหลงลืมเอกสารสำคัญ หรือการขับรถทางไกลในสภาพร่างกายที่พักผ่อนไม่เพียงพอในช่วงเดือนที่ควรระวัง

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การเดินทางไกลหรือทริปสำคัญ ส่วนเดือนที่ควรระวังควรตรวจเช็กรถ พักผ่อนให้เต็มอิ่ม และเผื่อเวลาสำรองเสมอ

คำแนะนำที่ทำตามได้ทันที:
1. ตรวจสภาพรถ ลมยาง และเอกสารการเดินทางล่วงหน้าอย่างน้อย ๑ วัน
2. นอนพักให้เต็มอิ่มก่อนขับรถทางไกลและแวะพักทุก ๒ ชั่วโมง
3. เผื่อเวลาเดินทางและแผนสำรองไว้เสมอเพื่อลดความรีบร้อน`,

        edu_natal_style: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: สไตล์การเรียนรู้และแนวทางการเรียนที่เหมาะกับพื้นดวงฉันเป็นยังไง?
คำตอบตรงประเด็น:
ตามพื้นดวงคุณเป็นคนจับโครงสร้างและหลักเหตุผลได้ดีครับ จะเรียนรู้ได้ไวมากเมื่อเข้าใจภาพรวมก่อนแล้วค่อยลงมือฝึกทำโจทย์จริง แทนการท่องจำแบบนกแก้วนกขุนทอง

จุดที่เข้ากับคุณที่สุด:
คุณเหมาะกับการเรียนที่จัดตารางอ่านเป็นขั้นเป็นตอน มีสรุปย่อเป็นภาษาของตัวเอง และได้แลกเปลี่ยนความคิดกับผู้สอนหรือเพื่อนที่ตั้งใจเรียนด้วยกัน

เรื่องที่ควรรู้ทันให้ดี:
จุดที่มักเสียคะแนนง่ายไม่ใช่เพราะไม่เข้าใจเนื้อหา แต่อาจเผลออ่านโจทย์ข้ามคำสำคัญหรือกรอกเอกสารสมัครตกหล่นเวลาเร่งรีบ

คำแนะนำที่ทำตามได้ทันที:
1. สรุปเนื้อหาแต่ละบทเป็นแผนผังสั้นๆ ในแบบที่ตัวเองเข้าใจง่าย
2. ฝึกจับเวลาทำข้อสอบเก่าและทวนคำสั่งในโจทย์ซ้ำ ๒ รอบทุกครั้ง
3. แบ่งเวลาทบทวนสม่ำเสมอวันละนิด แทนการโหมอ่านหนักคืนก่อนสอบ`,

        edu_transit_exam: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ปีนี้มีเกณฑ์สอบบรรจุ เรียนต่อ หรือสอบสัมภาษณ์ผ่านไหม?
คำตอบตรงประเด็น:
จังหวะสอบปีนี้ดีครับ ควรลงสนามสอบปีนี้ ส่วนจะผ่านหรือไม่ดวงรับประกันไม่ได้ คะแนนขึ้นกับการเตรียมตัวของคุณ

ด้านดีและโอกาสที่กำลังเข้ามา:
มีแรงหนุนจากผู้ใหญ่ อาจารย์ หรือคนช่วยชี้แนะแนวทาง ทำให้มีโอกาสโชว์ความสามารถได้โดดเด่น โดยเฉพาะรอบสัมภาษณ์หรือการนำเสนอผลงาน

เรื่องที่ควรระวังให้ดี:
ระวังความสะเพร่าเรื่องวันปิดรับสมัคร เอกสารรับรอง หรือการอ่านโจทย์ไม่ครบในช่วงเดือนที่ควรระวัง รวมถึงอย่าพักผ่อนน้อยเกินไปก่อนวันสอบจริง

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การสอบ สัมภาษณ์ หรือยื่นขอทุนเรียนต่อ ส่วนเดือนที่ควรระวังให้เน้นเก็บเนื้อหาและตรวจทานเอกสารสมัครให้ครบถ้วน

คำแนะนำที่ทำตามได้ทันที:
1. จัดเช็กลิสต์เอกสารสมัครและวันสำคัญล่วงหน้าอย่างน้อย ๒ สัปดาห์
2. ซ้อมตอบคำถามสัมภาษณ์และทบทวนจุดอ่อนของตัวเองให้แม่นก่อนเข้าห้องสอบ
3. นอนพักให้เต็มอิ่มก่อนวันสอบจริงเพื่อให้สมองปลอดโปร่งที่สุด`,

        home_natal_abroad: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: พื้นดวงฉันถูกโฉลกกับการย้ายไปอยู่ต่างประเทศหรือต่างถิ่นไหม?
คำตอบตรงประเด็น:
พื้นดวงของคุณมีเกณฑ์ถูกโฉลกกับการเปิดโลกกว้าง เปลี่ยนสภาพแวดล้อม หรือไปเติบโตในต่างถิ่นและต่างประเทศได้จริงครับ มักได้โอกาสและมุมมองใหม่ๆ ดีกว่าการอยู่ติดที่เดิมนานๆ

จุดที่เข้ากับคุณที่สุด:
คุณปรับตัวกับสังคมใหม่ได้ดีเมื่อมีเป้าหมายชัดเจน และมักได้รับประสบการณ์หรือความก้าวหน้าจากการติดต่อกับผู้คนต่างพื้นเพหรือต่างวัฒนธรรม

เรื่องที่ควรรู้ทันให้ดี:
สิ่งที่ต้องเตรียมให้รัดกุมก่อนย้ายถิ่นคือเรื่องเอกสาร วีซ่า สัญญาเช่าที่พัก และงบประมาณสำรองในช่วงปรับตัว ๓–๖ เดือนแรก

คำแนะนำที่ทำตามได้ทันที:
1. ศึกษาเงื่อนไขวีซ่า ค่าครองชีพ และสัญญาที่พักให้ละเอียดก่อนตัดสินใจย้ายจริง
2. เตรียมเงินสำรองสำหรับช่วงตั้งตัวและเครือข่ายคนรู้จักในพื้นที่ปลายทางไว้ล่วงหน้า
3. พัฒนาทักษะภาษาและการสื่อสารให้พร้อมเพื่อเปิดโอกาสให้กว้างขึ้น`,

        home_transit_move: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ปีนี้เหมาะจะซื้อบ้าน ย้ายคอนโด หรือเดินเรื่องไปต่างประเทศไหม?
คำตอบตรงประเด็น:
เหมาะครับ ปีนี้เดินเรื่องบ้านหรือย้ายที่อยู่ได้ แต่ถ้าจ่ายเงินดาวน์แล้วไม่เหลือเงินสำรอง ยังไม่ควรเซ็นสัญญา

ด้านดีและโอกาสที่กำลังเข้ามา:
มีโอกาสเจอทำเลที่ตอบโจทย์ชีวิตประจำวันมากขึ้น หรือมีคนช่วยแนะนำตัวเลือกที่คุ้มค่ากว่าที่หาเองคนเดียว

เรื่องที่ควรระวังให้ดี:
ระวังค่าใช้จ่ายแฝงเรื่องการตกแต่ง ซ่อมแซม หรือเงื่อนไขสัญญาเช่า–ซื้อที่อ่านไม่ครบ รวมถึงอย่าเพิ่งรีบวางเงินมัดจำก้อนใหญ่ในช่วงเดือนที่ควรระวังโดยยังไม่ตรวจสภาพจริง

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การดูทำเล เจรจาราคา ยื่นเอกสาร หรือย้ายเข้าอยู่ ส่วนเดือนที่ควรระวังให้เน้นเปรียบเทียบข้อมูลและตรวจสัญญาให้รอบคอบก่อน

คำแนะนำที่ทำตามได้ทันที:
1. ไปดูสภาพบ้านหรือทำเลจริงทั้งช่วงกลางวันและกลางคืนก่อนตัดสินใจ
2. อ่านเงื่อนไขสัญญาเช่า–ซื้อ ค่าส่วนกลาง และเอกสารวีซ่าซ้ำ ๒ รอบก่อนเซ็น
3. เผื่องบสำรองสำหรับค่าโอน ค่าขนย้าย และค่าปรับปรุงไว้ต่างหากเสมอ`,

        crisis_contract: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ช่วงนี้ต้องเซ็นสัญญาสำคัญหรือกังวลเรื่องโดนโกงควรระวังยังไง?
คำตอบตรงประเด็น:
ช่วงนี้เรื่องเอกสารและข้อตกลงทางการเงินเป็นจุดที่ต้องละเอียดเป็นพิเศษครับ ห้ามตกลงด้วยความเกรงใจหรือเชื่อคำพูดปากเปล่า ทุกอย่างต้องมีหลักฐานเป็นลายลักษณ์อักษรชัดเจน

ด้านดีและโอกาสที่กำลังเข้ามา:
หากคุณตั้งสติและตรวจรายละเอียดครบถ้วนก่อนลงมือ คุณมีไหวพริบพอจะเห็นจุดผิดปกติได้ทันและป้องกันความเสียหายก่อนเกิดเรื่องได้จริง

เรื่องที่ควรระวังให้ดี:
ระวังข้อความกำกวมในสัญญา การโอนเงินมัดจำให้คนที่ยังไม่น่าเชื่อถือ หรือการให้คนใกล้ตัวยืมชื่อไปทำธุรกรรมแทนในช่วงเดือนที่ควรระวัง

จังหวะเวลาและเดือนสำคัญ:
เดือนจังหวะดีตามผังของคุณเหมาะแก่การเจรจาและสรุปข้อตกลงที่มีผู้เชี่ยวชาญช่วยตรวจ ส่วนเดือนที่ควรระวังควรชะลอการเซ็นเอกสารเร่งด่วนและตรวจประวัติคู่สัญญาให้ชัด

คำแนะนำที่ทำตามได้ทันที:
1. เก็บหลักฐานการคุย การโอนเงิน และเงื่อนไขทุกข้อเป็นลายลักษณ์อักษรเสมอ
2. ให้ผู้รู้หรือทนายช่วยอ่านสัญญาที่มีมูลค่าสูงก่อนเซ็นชื่อทุกครั้ง
3. หากคู่สัญญาเร่งรัดให้รีบโอนเงินหรือรีบเซ็นโดยไม่ให้เวลาคิด ให้ถอยออกมาก่อนทันที`,

        crisis_conflict: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: กำลังเจอความขัดแย้ง คดีความ หรือมรสุมชีวิตควรรับมือยังไงดี?
คำตอบตรงประเด็น:
ช่วงนี้ไม่ควรโต้ตอบเองครับ ให้เก็บหลักฐานทั้งหมดและคุยกับทนายก่อนตอบอีกฝ่าย เพราะจังหวะนี้พลาดง่ายที่คำพูดและเอกสาร

ด้านดีและโอกาสที่กำลังเข้ามา:
ในผังยังมีแรงหนุนจากผู้ใหญ่หรือผู้เชี่ยวชาญที่พร้อมให้คำปรึกษาได้จริง หากคุณไม่เก็บเรื่องไว้แก้คนเดียวและรีบจัดการตั้งแต่ต้นทาง เรื่องหนักจะค่อยๆ เบาลง

เรื่องที่ควรระวังให้ดี:
ระวังการโต้เถียงด้วยอารมณ์ร้อน การโพสต์ระบายลงโซเชียล หรือการเซ็นเอกสารยอมความโดยยังไม่ได้ปรึกษาผู้รู้ เพราะอาจทำให้ตัวเองเสียเปรียบโดยไม่ตั้งใจ

จังหวะเวลาและเดือนสำคัญ:
ช่วงเดือนที่ควรระวังให้เน้นตั้งรับ เก็บเอกสาร และสื่อสารเท่าที่จำเป็น ส่วนเมื่อเข้าสู่เดือนจังหวะดีจะมีช่องทางเจรจาไกล่เกลี่ยหรือได้คนช่วยชี้ทางออกที่ชัดเจนขึ้น

คำแนะนำที่ทำตามได้ทันที:
1. หยุดโต้ตอบด้วยอารมณ์และงดโพสต์เรื่องคู่กรณีลงสื่อออนไลน์ทุกช่องทาง
2. รวบรวมเอกสาร แชท และลำดับเหตุการณ์ทั้งหมดเรียงตามวันที่ให้เป็นระบบ
3. ปรึกษาผู้เชี่ยวชาญหรือทนายความเพื่อวางแนวทางเจรจาและปกป้องสิทธิ์ของคุณตั้งแต่ต้น`,

        general_open_tired: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: ช่วงนี้ทำไมเหนื่อยจัง รู้สึกชีวิตติดขัดไปหมดเลย?
คำตอบตรงประเด็น:
ช่วงนี้เป็นจังหวะที่คุณแบกหลายเรื่องพร้อมกันและกดดันตัวเองหนักเกินไปครับ ความติดขัดที่เจอไม่ได้แปลว่าดวงตกยาว แต่เป็นสัญญาณเตือนให้ชะลอจังหวะและจัดลำดับชีวิตใหม่

ด้านดีและโอกาสที่กำลังเข้ามา:
พื้นฐานตัวตนของคุณมีความอึดและแก้ปัญหาเก่งอยู่แล้ว พอผ่านช่วงตึงมือนี้ไปได้และได้พักใจจริงจัง จังหวะชีวิตจะค่อยๆ คลี่คลายและเปิดทางโล่งขึ้น

เรื่องที่ควรระวังให้ดี:
ระวังการเปรียบเทียบตัวเองกับคนอื่นหรือเก็บทุกความกังวลไว้คิดวนคนเดียวในวันที่เหนื่อยล้า เพราะจะยิ่งทำให้หมดแรงใจมากกว่าปัญหาจริงที่เจอ

จังหวะเวลาและเดือนสำคัญ:
ช่วงเดือนที่ควรระวังให้เน้นประคองใจ ทำเฉพาะเรื่องที่จำเป็นจริงๆ ก่อน แล้วค่อยขยับเริ่มสิ่งใหม่เมื่อเข้าสู่เดือนจังหวะดีตามผังของคุณ

คำแนะนำที่ทำตามได้ทันที:
1. ตัดเรื่องที่ไม่เร่งด่วนออกจากรายการวันนี้เพื่อให้ใจได้หายใจบ้าง
2. พูดคุยระบายความรู้สึกกับคนที่ไว้ใจหรือให้เวลาตัวเองพักผ่อนโดยไม่รู้สึกผิด
3. โฟกัสแก้ทีละ ๑ เรื่องเล็กๆ ที่คุมได้ก่อนเพื่อดึงความมั่นใจกลับมา`,

        ethical_sensitive: `[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]
คำถาม: แฟนกำลังมีคนอื่นใช่ไหม ควรเลิกเลยดีไหม หรือมีวิธีสะเดาะเคราะห์ให้กลับมาไหม?
คำตอบตรงประเด็น:
ตอบไม่ได้ครับว่าแฟนมีคนอื่นหรือไม่ เพราะดวงของคุณบอกการกระทำของเขาไม่ได้ ยังไม่ควรตัดสินใจเลิกจากความสงสัยอย่างเดียว และไม่ต้องเสียเงินทำพิธี ให้ถามเขาตรงๆ จากเรื่องที่คุณเห็นจริง

ด้านดีและโอกาสที่กำลังเข้ามา:
เมื่อคุณกลับมาตั้งหลักดูแลความรู้สึกตัวเองให้มั่นคงและสื่อสารความต้องการอย่างชัดเจน คุณจะมองเห็นความจริงในความสัมพันธ์ได้ชัดขึ้นด้วยสติ ไม่ใช่ด้วยความกลัว

เรื่องที่ควรระวังให้ดี:
ระวังการจับผิดจากความระแวงหรือการพูดประชดตอนอารมณ์เสีย รวมถึงระวังคนฉวยโอกาสชักชวนให้เสียเงินกับพิธีกรรมหรือของขลังในช่วงที่ใจกำลังอ่อนแอ

จังหวะเวลาและเดือนสำคัญ:
ช่วงเดือนที่ควรระวังไม่เหมาะกับการตัดสินใจแตกหักด้วยอารมณ์ ควรใช้เวลาสังเกตพฤติกรรมจริงและพูดคุยเปิดใจอย่างสงบในช่วงเดือนจังหวะดีของคุณ

คำแนะนำที่ทำตามได้ทันที:
1. พูดคุยกับคู่ของคุณตรงๆ ด้วยน้ำเสียงใจเย็นเกี่ยวกับความกังวลและขอบเขตที่คุณสบายใจ
2. ดูความสม่ำเสมอและความจริงใจจากการกระทำจริงในชีวิตประจำวัน
3. ดูแลสุขภาพใจตัวเองและหลีกเลี่ยงการเสียเงินกับวิธีแก้เคล็ดหรือของขลังทุกชนิด`
,
        // ===== กลุ่มเสริม 12 ชุด (25–36): ข้ามปี 3 · เลือก 2 ทาง 3 · ความรักอ่อนไหว 3 · หนี้/ลงทุน/โชคลาภ 3 =====
        timing_love_when: {
          q: "เมื่อไหร่จะเจอเนื้อคู่หรือมีเกณฑ์แต่งงาน?",
          user: "เทียบจังหวะตลอด ๓ ปีนี้ ปีที่เกณฑ์ความรักเปิดเด่นที่สุดคือปีหน้าหลังพ้นช่วงวันเกิดไปแล้ว ส่วนภายในปีนี้ช่วงเมษายนและพฤศจิกายนมีโอกาสเจอคนคุยที่สบายใจจากการทำงานหรือเพื่อนแนะนำ\n\nช่วงที่ควรทำใจให้สบายคือกลางปี อย่ารีบเร่งตัดสินใครเร็วเกินไป เปิดโอกาสให้ตัวเองได้เข้าสังคมใหม่ๆ แล้วค่อยดูความสม่ำเสมอระยะยาวครับ",
          pro: "เทียบแนวโน้ม ๓ ปีข้างหน้า ปีที่เกณฑ์คู่ครองเปิดเด่นสุดคือปีหน้า (ปีจรตกภพปัตนิ/ศุภะ และทักษาจรได้ศรีหนุน เริ่มทำงานเต็มรูปหลังวันคล้ายวันเกิดและขึ้น ๑ ค่ำ เดือน ๕) ส่วนในปีนี้จังหวะเปิดอยู่ที่เมษายนและพฤศจิกายน (เดือนจรสัมพันธ์เรือนคู่และอินทภาสจรเกื้อหนุน)\n\nช่วงเดือนมิถุนายนและกันยายนควรชะลอการเร่งรัดสถานะ (กาลีจรทับเรือนสื่อสาร) เน้นเปิดรับคนใหม่จากแวดวงงานหรือผู้ใหญ่แนะนำครับ"
        },
        timing_home_when: {
          q: "อีก ๑–๒ ปีข้างหน้ามีเกณฑ์ซื้อบ้านหรือซื้อรถไหม?",
          user: "มีเกณฑ์ขยับขยายเรื่องที่อยู่อาศัยหรือทรัพย์สินชิ้นใหญ่ได้ชัดในช่วงปีหน้าถึงอีก ๒ ปีข้างหน้า โดยเฉพาะช่วงหลังวันเกิดปีหน้าเป็นต้นไปที่ความพร้อมทางการเงินและผู้ใหญ่หนุนเริ่มลงตัวกว่าปีนี้\n\nภายในปีนี้แนะนำให้ใช้ช่วงเมษายนและพฤศจิกายนสำรวจทำเลและเตรียมเอกสารเดินบัญชีให้เรียบร้อยก่อน และเลี่ยงการเซ็นสัญญาหรือวางมัดจำแบบรีบร้อนในช่วงมิถุนายนครับ",
          pro: "จากแนวโน้ม ๓ ปีข้างหน้า เกณฑ์ซื้อบ้าน/รถเด่นชัดขึ้นในปีหน้าถึงอีก ๒ ปี (ปีจรเชื่อมภพพันธุ/โภคา และทักษาจรเสริมทรัพย์สินระยะยาว) ส่วนในปีนี้เหมาะกับการเตรียมเครดิตและเปรียบเทียบเงื่อนไขมากกว่าเร่งโอน (ปีจรยังติดภพทดสอบก่อนเปลี่ยนรอบหลังวันเกิด)\n\nหากจำเป็นต้องยื่นกู้ในปีนี้ให้เลือกช่วงเมษายนหรือพฤศจิกายน และตรวจเอกสารสัญญาอย่างละเอียดโดยเลี่ยงช่วงมิถุนายนครับ"
        },
        timing_work_nextyear: {
          q: "ปีหน้าเปลี่ยนงานจะดีกว่าปีนี้ไหม?",
          user: "เทียบกันระหว่างปีนี้กับปีหน้า ปีหน้ามีจังหวะเปลี่ยนงานที่ราบรื่นและได้บทบาทเติบโตชัดกว่า โดยเฉพาะหลังพ้นช่วงต้นปีและหลังวันคล้ายวันเกิดไปแล้ว ส่วนปีนี้ยังเหมาะกับการเก็บผลงานและสะสมคอนเนกชันให้แน่นก่อน\n\nหากมีข้อเสนอที่น่าสนใจเข้ามาในช่วงปลายปีนี้ (พฤศจิกายน) สามารถลองคุยและเทียบเงื่อนไขได้ แต่ไม่ต้องรีบย้ายแบบหนีปัญหาครับ",
          pro: "เทียบปีจร ๒ ปีติดกัน ปีหน้าจังหวะย้ายงานเปิดทางและมีผู้ใหญ่หนุนชัดกว่าปีนี้ (ปีจรขยับเข้าภพศุภะ/ลาภะ หลังพ้นเส้นแบ่งขึ้น ๑ ค่ำ เดือน ๕ และวันคล้ายวันเกิด) ขณะที่ปีนี้ยังมีภาระสะสางงานเดิม (ปีจรชนภพทดสอบ)\n\nแนะนำใช้ช่วงเมษายนและพฤศจิกายนปีนี้สร้างผลงานและเตรียมพอร์ต แล้วค่อยขยับเปลี่ยนตำแหน่งเต็มตัวในปีหน้าครับ"
        },
        decide_stay_or_move: {
          q: "อยู่บริษัทเดิมต่อหรือย้ายงานใหม่ดี?",
          user: "ในจังหวะนี้แนะนำให้ประคองงานเดิมไว้ก่อนควบคู่กับเปิดรับโอกาสใหม่แบบเงียบๆ อย่ารีบลาออกทั้งที่ยังไม่มีที่รองรับชัดเจน เพราะดวงปีนี้ถ้าขยับด้วยความใจร้อนจะไปเจองานที่ภาระหนักไม่ต่างจากเดิม\n\nช่วงที่เหมาะคุยสัมภาษณ์และเทียบข้อเสนอคือเดือนเมษายนและพฤศจิกายน ให้เลือกที่ใหม่ก็ต่อเมื่อได้ขอบเขตงานและค่าตอบแทนชัดกว่าเดิมจริงครับ",
          pro: "ผังปีนี้ยังเหมาะกับการตั้งหลักและคัดกรองมากกว่าย้ายแบบฉับพลัน (ปีจรและกาลีจรเตือนเรื่องภาระซ่อนเร้นหลังย้ายงาน หากย้ายหนีอารมณ์จะเจอโจทย์คล้ายเดิม) แต่มีแรงส่งจากศรีจรให้ต่อรองตำแหน่งหรือคัดที่ใหม่ได้ดีขึ้น\n\nจังหวะสัมภาษณ์และเซ็นสัญญาที่ปลอดภัยคือเมษายนและพฤศจิกายน และควรหลีกเลี่ยงการตัดสินใจลาออกช่วงมิถุนายนหรือกันยายนครับ"
        },
        decide_job_or_biz: {
          q: "ทำประจำต่อไปหรือออกมาเปิดธุรกิจส่วนตัวดี?",
          user: "พื้นดวงของคุณทำธุรกิจส่วนตัวได้และมีหัวคิดต่อยอดเก่ง แต่ในรอบปีนี้แนะนำให้ทำเสริมควบคู่กับงานประจำไปก่อน อย่าเพิ่งทุ่มเงินเก็บทั้งหมดลาออกมาเริ่มจากศูนย์ทีเดียว เพื่อคุมความเสี่ยงให้ใจนิ่ง\n\nลองเริ่มเทสต์ตลาดเล็กๆ ช่วงเดือนเมษายนหรือพฤศจิกายน พอรายได้เสริมนิ่งต่อเนื่องเกิน ๖ เดือนแล้วค่อยขยับออกมาทำเต็มตัวในช่วงปีหน้าจะมั่นคงกว่ามากครับ",
          pro: "พื้นดวงมีกำลังสร้างกิจการเองได้ (กัมมะและลาภะมีฐานกำลังรองรับดี) แต่จังหวะปีจรปัจจุบันยังมีจุดเปราะบางด้านกระแสเงินสด (กาลีจรสัมพันธ์เรือนการเงิน/เอกสาร) จึงยังไม่เหมาะกับการลาออกทุ่มทุนก้อนใหญ่ทันที\n\nควรเริ่มแบบคู่ขนานในช่วงเมษายนหรือพฤศจิกายน แล้วรอขยายเต็มตัวหลังเปลี่ยนปีจรในปีหน้าจะลดความเสี่ยงได้มากครับ"
        },
        decide_buy_or_rent: {
          q: "ซื้อคอนโดเลยหรือเช่าไปก่อนดี?",
          user: "ถ้ามองในรอบปีนี้ การเช่าไปก่อนแล้วค่อยซื้อช่วงปีหน้าจะช่วยให้คุณไม่ตึงมือเรื่องเงินสดและมีเวลาเลือกทำเลที่อยู่แล้วสบายใจจริงๆ มากกว่า เพราะช่วงกลางปีนี้ยังมีรายจ่ายจุกจิกเข้ามาแทรกได้ง่าย\n\nระหว่างนี้ให้ใช้ช่วงปลายปีนี้เปรียบเทียบโครงการและเตรียมวงเงินกู้ไว้ พอจังหวะการเงินเปิดเต็มที่หลังวันเกิดปีหน้าค่อยตัดสินใจซื้อจะลงตัวกว่าครับ",
          pro: "ตามผังปีจรปัจจุบัน ภาระการเงินระยะยาวยังต้องคุมสภาพคล่องใกล้ชิด (เรือนการเงินและพันธุยังมีแรงกดดันจากกาลีจร) การเช่าเพื่อรักษาเงินสดไว้ก่อนจึงปลอดภัยกว่าการรีบผูกหนี้ผ่อนยาวทันที\n\nแนะนำสำรวจโครงการช่วงพฤศจิกายน และรอจังหวะโอนหรือยื่นกู้หลักในช่วงปีหน้าหลังเปลี่ยนรอบทักษาจรครับ"
        },
        love_ex_return: {
          q: "คนเก่าจะกลับมาไหม?",
          user: "จากผังของคุณเพียงคนเดียวไม่สามารถเดาใจอีกฝ่ายได้ว่าเขากำลังคิดจะกลับมาหรือไม่ครับ แต่ในมุมดวงของคุณปีนี้ยังมีจังหวะที่เรื่องเก่าหรือความทรงจำเดิมวนกลับมากวนใจอยู่บ้าง โดยเฉพาะช่วงกลางปี\n\nสิ่งที่ช่วยใจคุณได้ดีที่สุดคือไม่ต้องรีบวิ่งตามหรือรอคำตอบจากฝั่งเดียว โฟกัสดูแลชีวิตตัวเองให้สดใส แล้วถ้าอยากดูเคมีระหว่างคุณกับเขาจริงๆ แนะนำลองใช้หน้า 'เทียบดวงคู่' เพื่ออ่านผังทั้งสองฝ่ายพร้อมกันครับ",
          pro: "จากผังเดี่ยวไม่สามารถยืนยันการตัดสินใจของอีกฝ่ายได้ แต่ในผังเจ้าชะตามีเกณฑ์ย้อนคิดถึงความสัมพันธ์เดิมช่วงกลางปี (เดือนจรพาดผ่านเรือนพันธุ/พยายะ)\n\nแนะนำประคองใจและไม่เร่งติดต่อช่วงเดือนที่กาลีจรทำงาน หากต้องการประเมินแนวโน้มความสัมพันธ์จริงระหว่างสองคน แนะนำใช้หน้า 'เทียบดวงคู่' เพื่อเทียบผังทั้งสองฝ่ายครับ"
        },
        love_situationship: {
          q: "คนคุยที่คุยกันมานานจะได้พัฒนาเป็นแฟนไหม?",
          user: "จากผังของคุณฝ่ายเดียวไม่สามารถอ่านใจอีกฝ่ายได้ตรงๆ นะครับ แต่ในมุมจังหวะชีวิตของคุณเอง ช่วงเมษายนและพฤศจิกายนเป็นเวลาที่ความสัมพันธ์มีโอกาสชัดเจนขึ้นหากเปิดใจคุยกันตรงๆ แบบไม่กดดัน\n\nลองสังเกตจากการกระทำและความสม่ำเสมอมากกว่าคำพูด และหากอยากรู้ว่าคู่นี้เข้าขากันจริงไหมและต้องปรับจุดไหน แนะนำลองเทียบทั้งสองดวงในหน้า 'เทียบดวงคู่' ครับ",
          pro: "ผังเดี่ยวบอกได้เฉพาะจังหวะเปิดรับของเจ้าชะตา ไม่สามารถอ่านความคิดอีกฝ่ายได้ โดยในปีนี้ช่วงเมษายนและพฤศจิกายนเกณฑ์สื่อสารและคู่ครองเปิดทางดีขึ้น (ศรีจรและเดือนจรหนุนเรือนปัตนิ)\n\nควรคุยขอบเขตความสัมพันธ์อย่างสุภาพในเดือนที่จังหวะเปิด และใช้หน้า 'เทียบดวงคู่' หากต้องการตรวจคู่ดาวสมพงษ์ของทั้งสองฝ่ายครับ"
        },
        love_fight_repair: {
          q: "ทะเลาะกับแฟนเรื่องเดิมบ่อยๆ ควรปรับตัวยังไง?",
          user: "ช่วงนี้ทั้งความเหนื่อยสะสมและการสื่อสารที่ต่างฝ่ายต่างคาดหวังให้เข้าใจกันเองทำให้เรื่องเล็กบานปลายได้ง่าย โดยเฉพาะช่วงเดือนมิถุนายนและกันยายนที่อารมณ์ไวกว่าปกติ\n\nวิธีปรับที่ได้ผลจริงคือตกลงกันไว้เลยว่าถ้าเริ่มเสียงดังให้พักเบรก ๑๕ นาทีแล้วค่อยกลับมาคุยตอนใจเย็น และพูดสิ่งที่ตัวเองต้องการตรงๆ แทนการประชด หากอยากรู้ชัดว่าฝั่งไหนมักกระตุ้นจุดอ่อนอีกฝั่ง ลองเปิดดูในหน้า 'เทียบดวงคู่' ได้เลยครับ",
          pro: "จังหวะความสัมพันธ์รอบนี้มีแรงเสียดสีจากการสื่อสารและอารมณ์สะสม (กาลีจรพาดผ่านเรือนสื่อสาร/ปัตนิ เด่นชัดในเดือนมิถุนายนและกันยายน) ทำให้เรื่องเดิมถูกหยิบมาพูดซ้ำ\n\nทางแก้คือปรับจังหวะการคุยตอนอารมณ์นิ่ง หลีกเลี่ยงการคุยเรื่องเงินหรือภาระตอนเหนื่อยล้า และสามารถใช้หน้า 'เทียบดวงคู่' เพื่อดูจุดกระทบสองทางระหว่างกันโดยละเอียดครับ"
        },
        money_debt_relief: {
          q: "หนี้สินที่มีอยู่จะเริ่มเบาและปลดได้ช่วงไหน?",
          user: "จังหวะการเงินจะเริ่มหายใจคล่องและจัดระเบียบหนี้ได้ชัดขึ้นในช่วงเดือนเมษายนและพฤศจิกายนปีนี้ และจะยิ่งเบาลงอย่างเป็นรูปธรรมในปีหน้าหลังพ้นช่วงวันเกิดไปแล้ว\n\nช่วงนี้แนะนำให้แยกบัญชีจ่ายหนี้ออกจากเงินใช้รายวันทันทีที่เงินเข้า ปิดยอดที่ดอกเบี้ยสูงก่อน และห้ามก่อหนี้ใหม่หรือค้ำประกันให้ใครในช่วงเดือนมิถุนายนเด็ดขาดครับ",
          pro: "แรงกดดันด้านภาระหนี้จะเริ่มคลี่คลายเมื่อเข้าสู่เดือนเมษายนและพฤศจิกายน (เดือนจรเปิดทางเรือนลาภะ/กระดุมภะ) และเห็นผลชัดขึ้นในปีหน้าหลังเปลี่ยนรอบปีจรและทักษาจร\n\nควรเร่งปรับโครงสร้างหนี้หรือปิดยอดดอกเบี้ยสูงในเดือนที่จังหวะเปิด และเลี่ยงการสร้างภาระผูกพันใหม่ช่วงมิถุนายนและกันยายน (กาลีจรทับเรือนการเงิน) ครับ"
        },
        money_invest_style: {
          q: "ดวงนี้เหมาะลงทุนหุ้น ทอง หรือคริปโตไหม?",
          user: "พื้นดวงของคุณเหมาะกับการลงทุนแบบทยอยสะสมระยะยาวที่เห็นพื้นฐานชัด เช่น ทองคำ กองทุน หรือหุ้นปันผล มากกว่าการเทรดเก็งกำไรระยะสั้นที่ผันผวนแรงอย่างคริปโตหรือซื้อตามกระแส\n\nในปีนี้หากจะขยับพอร์ตให้ทยอยแบ่งไม้เข้าช่วงเมษายนหรือพฤศจิกายน และตั้งกติกาชัดเจนว่าใช้เฉพาะเงินเย็นเท่านั้น ไม่กู้มาลงทุนเด็ดขาดครับ",
          pro: "พื้นดวงการเงินเด่นด้านการสะสมทรัพย์ระยะยาว (ธนัง/กระดุมภะสัมพันธ์ดาวความมั่นคงมากกว่าดาวเสี่ยงโชค) จึงเหมาะกับสินทรัพย์พื้นฐานดีและทยอยลงทุนมากกว่าการเก็งกำไรผันผวนสูง\n\nในรอบปีนี้ควรทยอยลงทุนช่วงเมษายนและพฤศจิกายน และหลีกเลี่ยงการไล่ราคาตามข่าวช่วงมิถุนายน (กาลีจรและราหูจรกระตุ้นความเสี่ยง) ครับ"
        },
        money_windfall_luck: {
          q: "ปีนี้มีเกณฑ์ได้เงินก้อนหรือโชคลาภไหม?",
          user: "ปีนี้มีเกณฑ์ได้เงินก้อนหรือรายได้พิเศษเข้ามาให้ชื่นใจ โดยเฉพาะช่วงเดือนเมษายนและพฤศจิกายน แต่ลักษณะโชคของดวงนี้มักมาจากผลงาน คอมมิชชัน โบนัส หรือโอกาสที่คนใกล้ตัวชี้ช่องให้ มากกว่าการเสี่ยงโชคแบบวัดดวงล้วนๆ\n\nพอได้เงินก้อนเข้ามาแล้วแนะนำให้แบ่งเก็บหรือปิดภาระสำคัญทันทีอย่างน้อยครึ่งหนึ่ง จะได้ไม่ไหลออกไปกับรายจ่ายจุกจิกในช่วงกลางปีครับ",
          pro: "ปีนี้มีจังหวะรับผลตอบแทนก้อนพิเศษเด่นในเดือนเมษายนและพฤศจิกายน (เดือนจรสัมพันธ์ภพลาภะและศรีจรหนุน) โดยลักษณะลาภผลมาจากน้ำพักน้ำแรง ผลงาน หรือการเจรจามากกว่าลาภลอยบริสุทธิ์\n\nเมื่อรับเงินก้อนควรกันส่วนออมทันทีเพื่อลดผลกระทบจากรายจ่ายจรช่วงมิถุนายนและกันยายนครับ"
        }
      };

      const formatFewShot = (raw, outPro) => {
        if (!raw) return "";
        if (typeof raw === "object" && raw !== null) {
          const body = outPro ? (raw.pro || raw.user || "") : (raw.user || "");
          const hdr = outPro
            ? "[ตัวอย่างโทนและโครงสร้างคำตอบครู (โหมดนักพยากรณ์ — บังคับแทรกหลักฐานตำราในวงเล็บทุกประเด็นหลัก · ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี)]"
            : "[ตัวอย่างโทนและโครงสร้างคำตอบครู — ห้ามคัดลอกข้อมูลตัวอย่าง ให้ใช้ข้อมูลจาก JSON ของเจ้าชะตาเท่านั้น · ทิศทางดีหรือไม่ดีในตัวอย่างเป็นเรื่องสมมุติ ถ้าข้อมูลดวงบอกว่าไม่ดี ต้องตอบว่าไม่ดี]";
          return `${hdr}\nคำถาม: ${raw.q || ""}\n${body}`;
        }
        if (outPro) {
          return `[คำสั่งสำคัญสำหรับโหมดนักพยากรณ์: ตัวอย่างด้านล่างใช้ดูเฉพาะโครงสร้างหัวข้อและความกระชับเท่านั้น — ตอนตอบจริงบังคับแทรกหลักฐานตำราในวงเล็บ (...) ต่อท้ายทุกประเด็นหลัก เช่น (ภพปัตนิ ดาว ๕ ฐาน ๑๔ จักรพรรดิ · วัยจรตกธนัง ฐาน ๑๖ โสฬสมงคล · ปีจรตกกัมมะ ฐาน ๑๗ กำลังพุธ · ทักษาจรได้ดาว ๔ ศรีจร · รังสีดาวส่งแรงหนุนศุภะ) โดยอ้างอิงเฉพาะตัวเลขจาก JSON ของเจ้าชะตาเท่านั้น ห้ามใส่รหัสภาษาอังกฤษใดๆ]\n${raw}`;
        }
        return raw;
      };

      const pickFewShotExample = (qStr, matchedKeys, qScope, isMindReadQ, isSensQ, hasExplicitMatch, outPro) => {
        if (isSensQ && !outPro) return MASTER_FEW_SHOTS.ethical_sensitive;
        if (isMindReadQ) return MASTER_FEW_SHOTS.love_mindread;
        const t = String(qStr || "");
        const primary = (matchedKeys && matchedKeys[0]) || "";
        if (!hasExplicitMatch) return MASTER_FEW_SHOTS.general_open_tired;
        if (primary === "ความรัก–แต่งงาน") {
          if (/(คนเก่า|แฟนเก่า|กลับมาไหม|รีเทิร์น)/.test(t)) return MASTER_FEW_SHOTS.love_ex_return;
          if (/(คนคุย|พัฒนาเป็นแฟน|จะได้คบ|สถานะ)/.test(t)) return MASTER_FEW_SHOTS.love_situationship;
          if (/(ทะเลาะ|งอน|ปรับตัว|เข้ากันไม่|เรื่องเดิม)/.test(t)) return MASTER_FEW_SHOTS.love_fight_repair;
          if (/(เมื่อไหร่|เมื่อไร|ปีไหน|ตอนไหน)/.test(t) && /(คู่|แต่งงาน|เจอแฟน)/.test(t)) return MASTER_FEW_SHOTS.timing_love_when;
          if (qScope === "natal") return MASTER_FEW_SHOTS.love_natal_spec;
          if (qScope === "hybrid") return MASTER_FEW_SHOTS.love_hybrid;
          return MASTER_FEW_SHOTS.love_transit_dev;
        }
        if (primary === "การงาน–ธุรกิจ") {
          if (/(ประจำ.*ธุรกิจ|ธุรกิจ.*ประจำ|ออกมาทำเอง|เปิดธุรกิจเอง)/.test(t)) return MASTER_FEW_SHOTS.decide_job_or_biz;
          if (/(อยู่.*เดิม|อยู่ต่อ.*ย้าย|ย้ายดี|ลาออก.*อยู่ต่อ)/.test(t)) return MASTER_FEW_SHOTS.decide_stay_or_move;
          if (/(ปีหน้า|อีก.*ปี)/.test(t) && /(เปลี่ยนงาน|ย้ายงาน)/.test(t)) return MASTER_FEW_SHOTS.timing_work_nextyear;
          const isBiz = /(ธุรกิจ|หุ้นส่วน|เปิดร้าน|กิจการ|ลงทุน|ลูกค้า)/.test(t);
          if (qScope === "natal") return MASTER_FEW_SHOTS.work_natal_fit;
          if (qScope === "hybrid") return MASTER_FEW_SHOTS.work_hybrid;
          return isBiz ? MASTER_FEW_SHOTS.work_business_pivot : MASTER_FEW_SHOTS.work_transit_move;
        }
        if (primary === "การเงิน–สินเชื่อ") {
          if (/(ปลดหนี้|หนี้.*เบา|หนี้.*หมด|หนี้สิน.*ช่วงไหน)/.test(t)) return MASTER_FEW_SHOTS.money_debt_relief;
          if (/(หุ้น|ทอง|คริปโต|กองทุน|เทรด)/.test(t)) return MASTER_FEW_SHOTS.money_invest_style;
          if (/(โชคลาภ|เงินก้อน|ลาภลอย|ถูกหวย|โบนัส)/.test(t)) return MASTER_FEW_SHOTS.money_windfall_luck;
          if (/(ซื้อ.*เช่า|เช่า.*ซื้อ)/.test(t)) return MASTER_FEW_SHOTS.decide_buy_or_rent;
          const isLoan = /(กู้|สินเชื่อ|หนี้|ผ่อน|ซื้อบ้าน|ซื้อคอนโด|ธนาคาร)/.test(t);
          if (qScope === "natal") return MASTER_FEW_SHOTS.money_natal_habit;
          if (qScope === "hybrid") return MASTER_FEW_SHOTS.money_hybrid;
          return isLoan ? MASTER_FEW_SHOTS.money_loan_debt : MASTER_FEW_SHOTS.money_transit_invest;
        }
        if (primary === "สุขภาพ") {
          const isTravel = /(เดินทาง|ขับรถ|ทริป|ขึ้นเครื่อง)/.test(t);
          const isStress = /(เครียด|นอน|เหนื่อย|ซึม|หมดพลัง|พักผ่อน)/.test(t);
          if (qScope === "natal") return MASTER_FEW_SHOTS.health_natal_organs;
          if (isTravel) return MASTER_FEW_SHOTS.health_travel;
          if (isStress) return MASTER_FEW_SHOTS.health_stress_sleep;
          return MASTER_FEW_SHOTS.health_transit_year;
        }
        if (primary === "การศึกษา–การสอบ") {
          return (qScope === "natal") ? MASTER_FEW_SHOTS.edu_natal_style : MASTER_FEW_SHOTS.edu_transit_exam;
        }
        if (primary === "ที่อยู่อาศัย–ต่างประเทศ") {
          if (/(ซื้อ.*เช่า|เช่า.*ซื้อ)/.test(t)) return MASTER_FEW_SHOTS.decide_buy_or_rent;
          if (/(ปีหน้า|อีก.*ปี|เมื่อไหร่|เมื่อไร)/.test(t) && /(ซื้อบ้าน|ซื้อรถ|ซื้อคอนโด)/.test(t)) return MASTER_FEW_SHOTS.timing_home_when;
          return (qScope === "natal") ? MASTER_FEW_SHOTS.home_natal_abroad : MASTER_FEW_SHOTS.home_transit_move;
        }
        if (primary === "วิกฤต–คดีความ") {
          const isContract = /(สัญญา|เอกสาร|โกง|เซ็น|มัดจำ)/.test(t);
          return isContract ? MASTER_FEW_SHOTS.crisis_contract : MASTER_FEW_SHOTS.crisis_conflict;
        }
        return MASTER_FEW_SHOTS.general_open_tired;
      };

      const classifyQuestionScope = (qStr) => {
        const t = String(qStr || "");
        const hasTime = /(ปีนี้|เดือนนี้|เดือนไหน|ช่วงนี้|เมื่อไหร่|เมื่อไร|ตอนไหน|ตอนนี้|เร็วๆ\s*นี้|ปีหน้า|ไตรมาส|3\s*เดือน|๓\s*เดือน|๙๐\s*วัน|90\s*วัน|จังหวะ|โอกาสช่วง|เกณฑ์.*ปี|จะได้.*เมื่อ|ควร.*ตอนนี้|ช่วงไหน|ย้าย.*เมื่อ|ซื้อ.*ช่วง|แต่ง.*ปี)/.test(t);
        const isNatalAsk = /(สเปก|สเปค|คู่ครอง|เนื้อคู่|รูปแบบคู่|อาชีพที่เหมาะ|งานที่เหมาะ|สายงานที่เหมาะ|พื้นดวง|นิสัย|ตัวตน|จุดแข็ง|จุดอ่อน|เหมาะกับ|เหมาะไหม|เหมาะมั้ย|เหมาะลงทุน|เหมาะทำ|เหมาะจะ|ดวงนี้เหมาะ|แนวไหน|ลักษณะ|สีผิว|รูปร่าง|หน้าตา|ผิวขาว|ผิวคล้ำ|ผิวสองสี|บุคลิกภายนอก|สูง|เตี้ย|ผอม|ท้วม|หล่อ|สวย|ไฝ|ปาน|สีถูกโฉลก|สีเสริม|โทนสี|ใส่สี|รถสี|กระเป๋าสี|สถานที่|เจอ.*ที่ไหน|ทิศ|วรรณะ|เชื้อชาติ|ต่างชาติ|อัญมณี|พลอย|รสอาหาร|อวัยวะ|โรคประจำตัว|จุดไหน.*ดูแล|จุดไหน.*ระวัง|ถนัด|นิสัยการใช้เงิน|เก็บเงิน|อยู่ต่างประเทศ|ย้ายประเทศ|ทำเล)/.test(t);
        if (isNatalAsk && hasTime) return "hybrid";
        if (isNatalAsk && !hasTime) return "natal";
        return "transit";
      };

      const pickContextualAttributes = (qStr, matchedKeys, srcCtx, outPro) => {
        const bank = srcCtx && srcCtx.star_sign_bank;
        if (!bank) return null;
        const t = String(qStr || "");
        const dimRules = [
          ["appearance", "รูปร่าง–สีผิวและบุคลิกภายนอก", /(สีผิว|รูปร่าง|หน้าตา|ผิว|สูง|เตี้ย|ผอม|ท้วม|หล่อ|สวย|ลักษณะภายนอก|บุคลิกภายนอก|ไฝ|ปาน)/],
          ["color", "สีสันและโทนสีถูกโฉลก", /(สีสัน|สีเสริม|สีถูกโฉลก|โทนสี|ใส่สี|รถสี|กระเป๋าสี|สีบ้าน|สีห้อง|สีธนาคาร|สีมงคล|สีอะไร)/],
          ["place", "สถานที่และจุดพบเจอที่เข้าทาง", /(สถานที่|ที่ไหน|เจอ.*ที่ไหน|ทำเล|ย่าน|เปิดร้านที่ไหน|แวดล้อม|จุดพบ)/],
          ["occupation", "อาชีพและกลุ่มคนที่เกี่ยวข้อง", /(อาชีพ|ทำงานอะไร|สายงาน|กลุ่มคน|ทำงานสายไหน|เป็นคนสายไหน)/],
          ["origin", "วรรณะ ชาติพันธุ์ และพื้นเพ", /(วรรณะ|ชาติพันธุ์|เชื้อชาติ|ต่างชาติ|ฝรั่ง|เอเชีย|พื้นเพ|ต่างถิ่น|คนไทย)/],
          ["direction", "ทิศที่ถูกโฉลก", /(ทิศ|หันหน้า|โต๊ะทำงาน|หัวนอน|ทิศบ้าน|เดินทางทิศ)/],
          ["organ", "ระบบอวัยวะที่ควรดูแล", /(อวัยวะ|โรค|ป่วย|ดูแลร่างกาย|จุดอ่อนร่างกาย|สุขภาพ.*จุดไหน)/],
          ["taste_item", "รสชาติ อาหาร และอัญมณีเสริม", /(อาหาร|กิน|ของแสลง|ควรเลี่ยง.*กิน|รสชาติ|รสอะไร|อัญมณี|พลอย|แหวน|หิน|เครื่องประดับ|พืช|แร่)/]
        ];
        const pickedDims = dimRules.filter(([, , rx]) => rx.test(t));
        const isBroadLook = /(ลักษณะ|เป็นคนแบบไหน|เป็นยังไง|สเปก|สเปค|เนื้อคู่|คู่ครอง)/.test(t);
        const isMarkAsk = /(ไฝ|ปาน|แผลเป็น|ตำหนิ|จุดสังเกตบนร่างกาย)/.test(t);
        if (!pickedDims.length && !isBroadLook && !isMarkAsk) return null;
        const dimsToUse = pickedDims.length
          ? pickedDims
          : dimRules.filter(([k]) => k === "appearance" || k === "occupation" || k === "place");

        const axes = [];
        if (/(คู่|แฟน|เนื้อคู่|สามี|ภรรยา|คนคุย|แต่งงาน|สเปก|สเปค)/.test(t) || (matchedKeys && matchedKeys.includes("ความรัก–แต่งงาน"))) axes.push(["partner", "คู่ครอง"]);
        if (/(บุตร|มีลูก|ลูกชาย|ลูกสาว|ลูกหลาน|ลูกน้อง|บริวาร|ทีมงาน|เด็กในปกครอง)/.test(t)) axes.push(["children", "บุตรและบริวาร"]);
        if (/(บ้าน|คอนโด|ที่อยู่|ทำเล|หอพัก|ห้องนอน|หัวนอน|ตกแต่งบ้าน|ย้ายบ้าน|ต่างประเทศ|ต่างถิ่น)/.test(t)) axes.push(["home", "ที่อยู่อาศัย–ทำเล"]);
        if (/(สุขภาพ|ป่วย|โรค|อาหารที่ควรเลี่ยง|ของแสลง|กินอะไรดี|ดูแลร่างกาย|อวัยวะ)/.test(t)) axes.push(["health", "สุขภาพและอาหารที่ควรดูแล"]);
        if (/(งาน|อาชีพ|ธุรกิจ|ร้าน|บริษัท|ค้าขาย|สมัครงาน|โต๊ะทำงาน)/.test(t)) axes.push(["work", "การงาน–ธุรกิจ"]);
        if (/(เงิน|ธนาคาร|ลงทุน|ทรัพย์|กระเป๋า|โชค)/.test(t)) axes.push(["money", "การเงิน"]);
        if (!axes.length || /(ฉัน|เรา|ตัวเอง|พื้นดวง|เสริมดวง|ถูกโฉลก)/.test(t)) axes.push(["self", "เจ้าชะตา"]);
        const uniqueAxes = [];
        const seen = new Set();
        axes.forEach(([k, lbl]) => { if (!seen.has(k) && bank[k]) { seen.add(k); uniqueAxes.push([k, lbl]); } });

        const out = {};
        uniqueAxes.slice(0, 2).forEach(([ak, albl]) => {
          const src = bank[ak];
          const item = {};
          dimsToUse.forEach(([dk, dlbl]) => { if (src[dk]) item[dlbl] = src[dk]; });
          if (outPro && src.evidence) item["หลักฐาน"] = src.evidence;
          if (Object.keys(item).length) out[albl] = item;
        });
        if (isMarkAsk && srcCtx && srcCtx.body_marks) {
          out["ตำหนิร่างกายและไฝปานตามพื้นดวง"] = srcCtx.body_marks;
        }
        if (!Object.keys(out).length) return null;
        out["หมายเหตุการตีความ"] = "คัดเฉพาะมิติที่ตรงคำถามตามพื้นดวงเดิม ใช้ประกอบร่วมกับพันธุกรรมและสภาพแวดล้อมจริง";
        return out;
      };

      const pickNatalProfiles = (keys) => {
        const src = ctx.natal_profiles || {};
        const out = {};
        (keys || []).forEach(k0 => { if (src[k0]) out[k0] = src[k0]; });
        return Object.keys(out).length ? out : null;
      };

      const pickDailyTiming = (qStr, ctxObj) => {
        const q0 = String(qStr || "");
        if (!ctxObj || !ctxObj.daily_timing) return null;
        if (!/(วันนี้|พรุ่งนี้|มะรืน|ตอนนี้|กี่โมง|เวลาไหน|ช่วงเวลา|ยามดี|ยามยาตรา|ฤกษ์|ออกรถ|ขึ้นบ้านใหม่|เซ็นสัญญาวันนี้|สัมภาษณ์พรุ่งนี้|เดินทางวันนี้|ทิศมงคล)/.test(q0)) return null;
        return ctxObj.daily_timing;
      };
      const pickPastCalibration = (qStr, ctxObj) => {
        const q0 = String(qStr || "");
        if (!ctxObj || !Array.isArray(ctxObj.past_2y_calibration) || !ctxObj.past_2y_calibration.length) return null;
        if (!/(อดีต|ที่ผ่านมา|ปีก่อน|ปีที่แล้ว|๒\s*ปีก่อน|2\s*ปีก่อน|สอบทาน|ทักอดีต|ย้อนหลัง|เคยเกิดอะไร|ตรงไหม|แม่นไหม|พิสูจน์ดวง|เช็กดวงย้อนหลัง)/.test(q0)) return null;
        return ctxObj.past_2y_calibration;
      };
      const pickChartSynthesis = (qStr, matchedKeys, ctxObj) => {
        const syn = ctxObj && ctxObj.chart_synthesis && ctxObj.chart_synthesis.categories;
        if (!syn) return null;
        const q0 = String(qStr || "");
        const cats = [];
        const pushC = c => { if (syn[c] && syn[c].length && !cats.includes(c)) cats.push(c); };
        if (/(คู่|รัก|แฟน|แต่ง|เนื้อคู่|สเปก|สเปค|คนคุย|หย่า|ความสัมพันธ์)/.test(q0) || (matchedKeys || []).includes("ความรัก–แต่งงาน")) pushC("love");
        if (/(งาน|อาชีพ|ธุรกิจ|เลื่อนขั้น|สัมภาษณ์|สมัครงาน|ลาออก|หุ้นส่วน|เรียน|สอบ)/.test(q0) || (matchedKeys || []).includes("การงาน–ธุรกิจ") || (matchedKeys || []).includes("การศึกษา–การสอบ")) pushC("work");
        if (/(เงิน|สินเชื่อ|กู้|หนี้|ลงทุน|โชคลาภ|รวย|เก็บเงิน|มรดก|ทรัพย์)/.test(q0) || (matchedKeys || []).includes("การเงิน–สินเชื่อ")) pushC("money");
        if (/(บ้าน|คอนโด|ที่ดิน|รถ|ย้าย|ต่างประเทศ|ต่างถิ่น|ทำเล|ญาติ|ครอบครัว)/.test(q0) || (matchedKeys || []).includes("ที่อยู่อาศัย–ต่างประเทศ")) pushC("home");
        if (/(สุขภาพ|ป่วย|โรค|อุบัติเหตุ|ผ่าตัด|อวัยวะ|ร่างกาย)/.test(q0) || (matchedKeys || []).includes("สุขภาพ")) pushC("health");
        if (/(บุตร|ลูก|บริวาร|ลูกน้อง|ทีมงาน)/.test(q0)) pushC("child");
        if (!cats.length || /(ตัวตน|นิสัย|พื้นดวง|ภาพรวม|จุดแข็ง|จุดอ่อน)/.test(q0)) pushC("self");
        const out = {};
        const lbls = (ctxObj.chart_synthesis && ctxObj.chart_synthesis.labels) || {};
        const picked = cats.slice(0, 2);
        const perCat = picked.length > 1 ? 3 : 4;
        picked.forEach(c => {
          const items = syn[c].slice(0, perCat);
          if (items.length) out[lbls[c] || c] = items;
        });
        return Object.keys(out).length ? out : null;
      };

      const buildSlim = (domObj, extra, opts) => {
        const o = opts || {};
        const natalOnly = !!o.natalOnly;
        const td = ctx.today || {};
        const natProfs = pickNatalProfiles(o.matchedKeys);
        const ctxAttrs = o.ctxAttrs || null;
        const dailyObj = o.dailyObj || null;
        const pastList = o.pastList || null;
        const synthObj = o.synthObj || null;
        const isKarmaQ = /(กรรม|แก้เคล็ด|อดีตชาติ|บุญ|เวร|ขอขมา|เจ้ากรรม|พยากรณ์กรรม|สะเดาะ|ทำบุญ)/.test(String(qText || "").replace(/(?:พฤติ|อุตสาห|กิจ|เกษตร|วิศว|สถาปัตย|นวัต|ศิลป|พาณิชย|หัตถ|วรรณ|ทันต|เภสัช|ศัลย|นิติ|ธุร|จิตร|ประติมา|คห|อาชญา|โจร|อายุร|เวช)กรรม|กรรม(?:การ|กร|สิทธิ์|สิทธิ|วิธี|พันธุ์|พันธ์|าธิการ)|เวร(?:ดึก|เช้า|บ่าย)|เข้าเวร/g, ""));
        if (natalOnly) {
          const baseNatal = {
            "ชื่อเจ้าชะตา": ctx.name,
            ...(ctx.intha_cross_check ? { "ข้อมูลสอบยันเวลาเกิด": ctx.intha_cross_check } : {}),
            ...(ctx.deep_star_mechanics ? { "กลไกคู่ดาวและฐานกำลัง": ctx.deep_star_mechanics } : {}),
            "อายุย่าง": ctx.age,
            ...(ctx.gender_profile ? { "เพศและบุคลิกตามพื้นดวง": ctx.gender_profile } : {}),
            ...(ctx.life_stage ? { "ช่วงวัยและบริบทอายุ": ctx.life_stage } : {}),
            "ขอบเขตการอ่าน": "พื้นดวงกำเนิดเฉพาะเรื่อง (ไม่ต้องกล่าวถึงดวงจรหรือเดือนจร)",
            "พื้นดวงสามจุด": ctx.natal_3pt,
            ...(ctxAttrs ? { "ข้อมูลลักษณะและสิ่งแวดล้อมตามบริบทคำถาม": ctxAttrs } : (ctx.physical_traits ? { "ลักษณะกายภาพตามพื้นดวง": ctx.physical_traits } : {})),
            ...(dailyObj ? { "จังหวะรายวันและยามยาตรา": dailyObj } : {}),
            ...(pastList ? { "ข้อมูลสอบทานเหตุการณ์อดีต_๒_ปีก่อน": pastList } : {}),
            ...(synthObj ? { "คลังเกร็ดสังเคราะห์เฉพาะดวง": synthObj } : {}),
            ...(natProfs ? { "พื้นดวงเฉพาะเรื่องที่ถาม": natProfs } : {}),
            ...(outPro && isKarmaQ && ctx.karma_pro ? { "ข้อมูลพยากรณ์กรรม": ctx.karma_pro } : {})
          };
          return Object.assign(baseNatal, extra || {});
        }
        const m3 = (ctx.next_3_months || []).map(m => ({
          "ลำดับ": m.order,
          "เดือน": outPro ? m.label_pro : m.label,
          "จังหวะ": m.status
        }));
        const hi = (ctx.top_highlights || []).map(x => ({ "ด้าน": x.domain, "ทิศทาง": x.verdict }));
        const ca = (ctx.top_cautions || []).map(x => ({ "ด้าน": x.domain, "ทิศทาง": x.verdict }));
        const baseObj = {
          "ชื่อเจ้าชะตา": ctx.name,
          ...(ctx.intha_cross_check ? { "ข้อมูลสอบยันเวลาเกิด": ctx.intha_cross_check } : {}),
            ...(ctx.deep_star_mechanics ? { "กลไกคู่ดาวและฐานกำลัง": ctx.deep_star_mechanics } : {}),
            ...(ctx.engine_v2 ? { "สายชิ่งและผลปลายทางฐาน๔": ctx.engine_v2 } : {}),
          "อายุย่าง": ctx.age,
          ...(ctx.gender_profile ? { "เพศและบุคลิกตามพื้นดวง": ctx.gender_profile } : {}),
          ...(ctx.life_stage ? { "ช่วงวัยและบริบทอายุ": ctx.life_stage } : {}),
          "วันทำนาย": { "วันที่": td.date_th || td.iso || "", "เดือน": td.month_name || "", "ปีพศ": td.be_year || "", "ไตรมาส": td.quarter || "" },
          "สามเดือนข้างหน้า": m3,
          "เรื่องเด่นที่สุด": hi,
          "เรื่องที่ต้องระวังที่สุด": ca,
          "พื้นดวงสามจุด": ctx.natal_3pt,
          ...(ctxAttrs ? { "ข้อมูลลักษณะและสิ่งแวดล้อมตามบริบทคำถาม": ctxAttrs } : {}),
          ...(dailyObj ? { "จังหวะรายวันและยามยาตรา": dailyObj } : {}),
          ...(pastList ? { "ข้อมูลสอบทานเหตุการณ์อดีต_๒_ปีก่อน": pastList } : {}),
          ...(synthObj ? { "คลังเกร็ดสังเคราะห์เฉพาะดวง": synthObj } : {}),
          ...(natProfs ? { "พื้นดวงเฉพาะเรื่องที่ถาม": natProfs } : {}),
          ...(() => {
            const dmAll = ctx.domain_months || {};
            const qLow = String(qText || "");
            const specDom =
              /(โชคลาภ|เสี่ยงโชค|ถูกหวย|ลาภลอย|เงินก้อน|โบนัส)/.test(qLow) ? "โชคลาภ–เงินก้อน"
              : /(ต่างประเทศ|วีซ่า|ย้ายประเทศ|เมืองนอก|ทำงานต่างแดน|เรียนต่อนอก)/.test(qLow) ? "ต่างประเทศ–วีซ่า"
              : /(เดินทาง|ซื้อรถ|ออกรถ|ยานพาหนะ|ขับรถ|ทริป)/.test(qLow) ? "เดินทาง–ยานพาหนะ"
              : /(มีลูก|ตั้งครรภ์|บุตร|ลูกน้อง|บริวาร|ทีมงาน)/.test(qLow) ? "บุตร–บริวาร"
              : /(ผู้ใหญ่|พ่อแม่|หัวหน้า|เจ้านาย|ผู้มีอำนาจ|ขอความช่วยเหลือ)/.test(qLow) ? "ผู้ใหญ่–พ่อแม่"
              : /(หุ้นส่วน|คู่สัญญา|ร่วมหุ้น|พาร์ทเนอร์|เพื่อนร่วมงาน)/.test(qLow) ? "หุ้นส่วน–คู่สัญญา"
              : /(เลื่อนขั้น|เลื่อนตำแหน่ง|โปรโมต|ชื่อเสียง|ออกสื่อ|ประกวด)/.test(qLow) ? "ชื่อเสียง–เลื่อนขั้น"
              : "";
            const mk = specDom || ((o.matchedKeys && o.matchedKeys[0]) || "");
            const dmHit = mk && dmAll[mk] ? dmAll[mk] : null;
            if (dmHit && (dmHit["เดือนจังหวะดีเฉพาะเรื่อง"].length || dmHit["เดือนที่ควรระวังเฉพาะเรื่อง"].length)) {
              return {
                "เดือนจังหวะดี": dmHit["เดือนจังหวะดีเฉพาะเรื่อง"],
                "เดือนที่ควรระวัง": dmHit["เดือนที่ควรระวังเฉพาะเรื่อง"]
              };
            }
            return {
              "เดือนจังหวะดี": outPro ? (ctx.golden_months_pro || ctx.golden_months) : ctx.golden_months,
              "เดือนที่ควรระวัง": outPro ? (ctx.avoid_months_pro || ctx.avoid_months) : ctx.avoid_months
            };
          })(),
          ...(ctx.outlook_3y && ctx.outlook_3y.length ? { "แนวโน้มสามปีข้างหน้า": ctx.outlook_3y } : {}),
          ...(ctx.year_boundary ? { "เส้นแบ่งเวลาเปลี่ยนปี": ctx.year_boundary } : {})
        };
        if (outPro) {
          baseObj["วัยจรและปีจร"] = ctx.wai_year_3d;
          baseObj["ปีจร"] = ctx.year ? { "ภพ": ctx.year.house, "ดาว": ctx.year.star, "ฐาน๔": ctx.year.base4, "คู่ดาว": ctx.year.pair || "" } : {};
          baseObj["ทักษาจร"] = ctx.taksa ? { "ศรี": ctx.taksa.sri, "เดช": ctx.taksa.dech, "มนตรี": ctx.taksa.montri, "กาลี": ctx.taksa.kali } : {};
          baseObj["รังสีดาว"] = ctx.b59_rays;
          if (isKarmaQ && ctx.karma_pro) baseObj["ข้อมูลพยากรณ์กรรม"] = ctx.karma_pro;
        }
        const merged = Object.assign(baseObj, extra || {});
        if (domObj) {
          if (domObj.relevant_domains) merged["รายละเอียดเรื่องที่ถาม"] = domObj.relevant_domains;
          else if (domObj.domains) merged["รายละเอียดทุกด้าน"] = domObj.domains;
        }
        return merged;
      };

      const ageStageRule = (() => {
        const ls = ctx.life_stage || {};
        if (ls.code === "child") {
          return "\nกติกาช่วงวัยเด็ก (อายุต่ำกว่า ๑๒ ปี — สำคัญมาก): ตามจรรยาบรรณตำราห้ามทายชะตาร้าย คู่ครอง หนี้สิน หรือคดีความกับเด็ก จงสื่อสารในมุมให้คำแนะนำผู้ปกครองอย่างอบอุ่น เน้นพื้นนิสัย แววความถนัด การเรียน การดูแลสุขภาพ และวิธีส่งเสริมพัฒนาการของน้องแทน หากถูกถามเรื่องคู่ครอง หนี้สิน คดีความ หรือเคราะห์ร้ายของเด็ก ให้บอกตรงๆ อย่างสุภาพในประโยคแรกว่าไม่อ่านเรื่องนี้ในดวงเด็กอายุต่ำกว่า ๑๒ ปี แล้วแนะนำสิ่งที่ผู้ปกครองดูแลได้จริง ห้ามเดาหรือแต่งข้อมูลเอง";
        }
        const openNote = " (ห้ามเหมารวมหรือยัดเยียดบทบาทตายตัวตามอายุ เช่น วัยทำงานหรือวัย ๔๐+ อาจเรียนต่อยอดงาน เปลี่ยนสาย หรือเรียนตามความสนใจก็ได้ และวัยเกษียณอาจยังทำธุรกิจหรือเริ่มต้นสิ่งใหม่ก็ได้ — ให้ตอบภาพรวมที่ใช้ได้จริงกับทุกบริบทอย่างเปิดกว้าง)";
        if (ls.code === "youth") {
          return `\nกติกาช่วงวัย (อายุย่าง ${ctx.age} ปี): ใช้ช่วงวัยเป็นบริบทประกอบเพื่อเลือกภาษาและตัวอย่างที่เป็นธรรมชาติ${openNote}`;
        }
        if (ls.code === "early_adult") {
          return `\nกติกาช่วงวัย (อายุย่าง ${ctx.age} ปี): ใช้ช่วงวัยเป็นบริบทประกอบสำหรับวัยเริ่มต้นสร้างรากฐานชีวิต${openNote}`;
        }
        if (ls.code === "mid_adult") {
          return `\nกติกาช่วงวัย (อายุย่าง ${ctx.age} ปี): ใช้ช่วงวัยเป็นบริบทประกอบสำหรับวัยผู้ใหญ่ (ห้ามตอบเรื่องการเรียนเหมือนเด็กนักเรียนสอบเข้า) และหากใน JSON มีข้อมูลบุคลิกเชิงลึกหลังวัย ๓๕ ปี ให้ผสานเล่าอย่างเป็นธรรมชาติ${openNote}`;
        }
        if (ls.code === "senior") {
          return `\nกติกาช่วงวัย (อายุย่าง ${ctx.age} ปี): ให้ความสำคัญกับสุขภาพและความสบายใจควบคู่กับบริบทที่เจ้าชะตาถามจริง${openNote}`;
        }
        return "";
      })();
      const genderRule = (() => {
        const gp = ctx.gender_profile;
        if (!gp || !gp["เพศเจ้าชะตา"] || gp["เพศเจ้าชะตา"] === "ไม่ได้ระบุ") return "";
        return `\nกติกาบริบทเพศเจ้าชะตา: เจ้าชะตาเป็นเพศ${gp["เพศเจ้าชะตา"]} ให้เลือกใช้สรรพนาม มุมมองความรัก–คู่ครอง และคำอธิบายบุคลิกภาพให้สอดคล้องกับเพศและ 'เพศและบุคลิกตามพื้นดวง' ใน JSON อย่างเป็นธรรมชาติ สุภาพ และไม่เหมารวม`;
      })();
      const histKey = aiHistKey(ctx, outPro);
      let priorHistory = [];
      let qaQuestionForHist = "";
      let title = "ผู้ช่วย AI", sysPrompt = "", usrPrompt = "";
      if (k === "qa") {
        const q = String(qText || "").trim().slice(0, 200);
        const sens = classifySensitiveQuery(q);
        // v5.6.3-r068: ถามกลับก่อนเรียก AI เฉพาะคำถามที่กว้างหรือกำกวม (isBroadQ) · คำถามที่เจาะจงหรือถามต่อจากเรื่องเดิมตอบเลย
        const getPreAskClarify = (qStr, ageNum) => {
          const q0 = String(qStr || "").trim();
          const ag = Number(ageNum) || 30;
          if (!q0) return null;
          // ข้ามเฉพาะกรณีที่ผู้ใช้กดเลือกตัวเลือกจากการ์ดนี้มาแล้ว
          if (/(บริบทของฉัน:|มุมที่อยากให้ตอบ:)/.test(q0)) return null;
          if (!isBroadQ(q0)) return null;
          if (ag < 12) {
            return {
              heading: "อยากให้ช่วยดูเรื่องของน้องในมุมไหนเป็นพิเศษครับ?",
              options: [
                "🌱 จุดเด่น พรสวรรค์ และแนวทางส่งเสริมการเรียนรู้",
                "💛 การดูแลอารมณ์ สมาธิ และวิธีสื่อสารให้เข้าใจน้อง",
                "🛡️ จังหวะที่ควรดูแลสุขภาพและความปลอดภัยเป็นพิเศษ",
                "✨ ภาพรวมแนวทางเลี้ยงดูและสนับสนุนน้องในปีนี้"
              ]
            };
          }
          if (/(เรียน|สอบ|ศึกษา|คอร์ส|ปริญญา|อบรม|ทักษะ)/.test(q0)) {
            return {
              heading: "เรื่องการเรียน–พัฒนาตัวเอง ตอนนี้คุณมองในมุมไหนอยู่ครับ?",
              options: [
                "🎓 เรียนต่อยอดงาน / ปริญญา / ใบเซอร์เพิ่มคุณค่า",
                "🔄 เรียนอัปสกิลเพื่อเปลี่ยนสายอาชีพ",
                "🎨 เรียนตามความสนใจ / งานอดิเรก / เติมไฟชีวิต",
                "📚 สอบเข้า / สอบแข่งขัน / สอบบรรจุ",
                "🎯 ค้นหาความถนัดและสายที่ใช่สำหรับตัวเอง"
              ]
            };
          }
          if (/(ความรัก|เรื่องรัก|ดวงรัก|คู่ครอง|เรื่องคู่|แฟน|โสด|แต่งงาน|เนื้อคู่|คนคุย)/.test(q0)) {
            return {
              heading: "เรื่องความรัก ตอนนี้สถานะของคุณเป็นแบบไหนครับ?",
              options: [
                "💛 ตอนนี้โสด / อยากรู้จังหวะเจอคนใหม่และลักษณะคู่",
                "💬 มีคนคุย / กำลังดูใจยังไม่ชัดเจน",
                "💍 มีแฟนหรือคู่ครองแล้ว / อยากประคองความสัมพันธ์",
                "🏡 วางแผนแต่งงาน / ใช้ชีวิตร่วมกัน",
                "💔 ความสัมพันธ์กำลังมีปัญหา / ลังเลว่าจะไปต่อดีไหม",
                "🔄 คนเก่า / ความสัมพันธ์ค้างคาใจ"
              ]
            };
          }
          if (/(การงาน|เรื่องงาน|ดวงงาน|อาชีพ|ทำงาน|ธุรกิจ|ลาออก|เปลี่ยนงาน|เลื่อนขั้น|ค้าขาย|ฟรีแลนซ์)/.test(q0)) {
            return {
              heading: "เรื่องการงาน ตอนนี้คุณอยู่ในสถานการณ์ไหนครับ?",
              options: [
                "💼 พนักงานประจำ / ลุ้นเติบโต–เลื่อนขั้น",
                "🔄 กำลังคิดเปลี่ยนงาน / ลาออก / หางานใหม่",
                "🏪 ทำธุรกิจส่วนตัว / ค้าขาย / อาชีพอิสระ",
                "🚀 อยากเริ่มต้นธุรกิจใหม่ / หารายได้เสริม",
                "🤝 ปัญหาคนในที่ทำงาน / หัวหน้า / หุ้นส่วน"
              ]
            };
          }
          if (/(การเงิน|เรื่องเงิน|ดวงเงิน|ทรัพย์สิน|หนี้|กู้|สินเชื่อ|ลงทุน|เก็บเงิน|โชคลาภ|หวย|ลาภลอย)/.test(q0)) {
            return {
              heading: "เรื่องการเงิน–โชคลาภ ตอนนี้คุณอยากโฟกัสมุมไหนเป็นพิเศษครับ?",
              options: [
                "💰 เก็บออม / บริหารสภาพคล่องรายเดือน",
                "💳 จัดการภาระหนี้สิน / ปรับโครงสร้างการเงิน",
                "🏦 ยื่นกู้ / สินเชื่อบ้าน–รถ–ธุรกิจ",
                "📈 ลงทุน / ต่อยอดทรัพย์สิน",
                "🍀 โชคลาภ / รายได้พิเศษ / เงินก้อน"
              ]
            };
          }
          if (/(ที่อยู่อาศัย|เรื่องบ้าน|ซื้อบ้าน|คอนโด|ออกรถ|ย้าย|ต่างประเทศ|ต่างถิ่น|วีซ่า|เดินทาง)/.test(q0)) {
            return {
              heading: "เรื่องที่อยู่อาศัยและการโยกย้าย คุณกำลังวางแผนเรื่องไหนครับ?",
              options: [
                "🏠 ซื้อ / สร้าง / รีโนเวทบ้านหรือคอนโด",
                "🚚 ย้ายที่อยู่ / เปลี่ยนทำเลค้าขาย",
                "🚗 ออกรถใหม่ / เปลี่ยนยานพาหนะ",
                "✈️ ไปเรียน / ทำงาน / ย้ายไปต่างประเทศ",
                "🧳 เดินทางไกล / ทริปสำคัญ"
              ]
            };
          }
          if (/(สุขภาพ|ร่างกาย|ป่วย|โรค|ผ่าตัด|เครียด|นอนไม่หลับ|อุบัติเหตุ)/.test(q0)) {
            return {
              heading: "เรื่องสุขภาพ คุณอยากดูในมุมไหนเป็นหลักครับ?",
              options: [
                "🛡️ แนวทางดูแลป้องกันสุขภาพโดยรวม",
                "🩺 จุดเปราะบางที่ควรตรวจเช็ก / อาการเรื้อรัง",
                "🧘 ความเครียดสะสม / การพักผ่อนและพลังใจ",
                "🏃 ปรับพฤติกรรม / ออกกำลังกาย / ฟื้นฟูร่างกาย"
              ]
            };
          }
          if (/(ครอบครัว|บุตร|เรื่องลูก|บริวาร|ญาติ|พ่อแม่|ลูกน้อง|ทีมงาน)/.test(q0)) {
            return {
              heading: "เรื่องครอบครัวและคนรอบข้าง คุณอยากเจาะมุมไหนครับ?",
              options: [
                "👨‍👩‍👧 ดูแลพ่อแม่ / ผู้ใหญ่ในบ้าน",
                "🌱 วางแผนมีบุตร / ดูแลลูกหลาน",
                "🤝 บริหารทีมงาน / ลูกน้อง / บริวาร",
                "🏡 ความสัมพันธ์คนในครอบครัว / ญาติพี่น้อง"
              ]
            };
          }
          // Fallback ครอบคลุมทุกคำถามทั่วไป: เช็กมุมและรูปแบบคำตอบที่ผู้ใช้ต้องการก่อนใช้ Token
          return {
            heading: "อยากให้เน้นตอบแบบไหนครับ?",
            options: [
              "🎯 ฟันธงตรงประเด็น + บอกช่วงเวลาที่เด่นที่สุด",
              "⚠️ เจาะจุดเสี่ยง สิ่งที่ต้องระวัง และวิธีป้องกัน",
              "🧭 แผนลงมือทำทีละขั้น (ควรเริ่มทำอะไรก่อน–หลัง)",
              "🔍 วิเคราะห์ละเอียดรอบด้าน (งาน · เงิน · รัก · จังหวะชีวิต)"
            ]
          };
        };
        const preClarify = (!force && !isDeep && !(sens && outPro) && !aiHistMessages(histKey).length) ? getPreAskClarify(q, ctx.age) : null;
        if (preClarify && boxId && A.evalPage) {
          const optLinks = preClarify.options.map(lbl => {
            const cleanLbl = lbl.replace(/^[^\s]+\s+/, "");
            const qNext = `${q} (บริบทของฉัน: ${cleanLbl})`;
            return {
              label: cleanLbl,
              qNext,
              href: `satta7://aihubrun?kind=qa&box=${encodeURIComponent(boxId)}&topic=&q=${encodeURIComponent(qNext)}&deep=0&force=1`
            };
          });
          optLinks.push({
            label: "ตอบภาพรวมเลย",
            qNext: q,
            href: `satta7://aihubrun?kind=qa&box=${encodeURIComponent(boxId)}&topic=&q=${encodeURIComponent(q)}&deep=0&force=1`,
            isAll: true
          });
          try {
            await A.evalPage(`(function(id,qOrig,hd,opts){
              var el=document.getElementById(id); if(!el) return;
              el.classList.add("show");
              var esc=function(s){return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");};
              var btns=opts.map(function(o){
                var st=o.isAll
                  ? "display:block;width:100%;box-sizing:border-box;text-align:left;padding:11px 14px;border-radius:11px;text-decoration:none;font-size:.92em;font-weight:700;background:var(--acc,#8b5a2b);color:var(--onacc,#ffffff);border:1.5px solid var(--acc,#784a20);"
                  : "display:block;width:100%;box-sizing:border-box;text-align:left;padding:11px 14px;border-radius:11px;text-decoration:none;font-size:.92em;font-weight:600;background:var(--card,#ffffff);color:var(--tx,#222);border:1.5px solid var(--acc,#9a6b32);";
                return '<a class="v6-ai-btn" data-qn="'+esc(o.qNext)+'" href="'+esc(o.href)+'" style="'+st+'">'+esc(o.label)+'</a>';
              }).join("");
              el.innerHTML='<div class="v6-ai-hd" style="border-bottom:2px solid var(--acc,#9a6b32);padding-bottom:8px;"><span>ขอถามเพิ่มอีกนิด</span></div>'
                +'<div style="padding:10px 2px 4px;">'
                +'<div style="font-size:.86em;opacity:.85;margin-bottom:8px;padding:7px 10px;border-radius:9px;background:var(--tile,rgba(0,0,0,.04));">คำถามของคุณ: <b>“'+esc(qOrig)+'”</b></div>'
                +'<div style="font-size:1.02em;font-weight:700;margin-bottom:4px;line-height:1.45;">'+esc(hd)+'</div>'
                +'<div style="font-size:.84em;opacity:.8;margin-bottom:10px;">แตะข้อที่ใกล้เคียงที่สุด จะได้ตอบตรงเรื่องของคุณ</div>'
                +'<div style="display:flex;flex-direction:column;gap:8px;">'+btns+'</div>'
                +'<div style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--line,#d6c8b4);">'
                +'<div style="font-size:.82em;font-weight:700;margin-bottom:6px;opacity:.9;">ไม่ตรงข้อไหน พิมพ์เองได้เลย</div>'
                +'<div style="display:flex;gap:6px;align-items:center;">'
                +'<input id="s7-pre-custom" type="text" maxlength="120" placeholder="เช่น จะเปิดร้านกาแฟกับพี่สาวเดือนหน้า..." style="flex:1;min-width:0;padding:9px 11px;border-radius:10px;border:1.5px solid var(--line,#cfc2ae);background:var(--card,#fff);color:var(--tx,#222);font-size:.9em;box-sizing:border-box;">'
                +'<a id="s7-pre-go" class="v6-ai-btn" href="#" style="padding:9px 13px;border-radius:10px;text-decoration:none;font-size:.88em;font-weight:700;white-space:nowrap;background:var(--acc,#8b5a2b);color:var(--onacc,#fff);border:1.5px solid var(--acc,#784a20);">ส่ง</a>'
                +'</div></div>'
                +'</div>';
              el.querySelectorAll("a[data-qn]").forEach(function(a){
                a.addEventListener("click",function(){
                  var qi=document.getElementById("s7-aiq-inp");
                  if(qi && id.indexOf("s7-chat-")!==0) qi.value=a.getAttribute("data-qn")||"";
                });
              });
              var ci=el.querySelector("#s7-pre-custom"), cg=el.querySelector("#s7-pre-go");
              var sendCustom=function(ev){
                var v=(ci?ci.value:"").trim();
                if(!v){ if(ev)ev.preventDefault(); if(ci)ci.focus(); return; }
                var qNext=qOrig+" (บริบทของฉัน: "+v+")";
                var qi=document.getElementById("s7-aiq-inp");
                if(qi && id.indexOf("s7-chat-")!==0) qi.value=qNext;
                var u="satta7://aihubrun?kind=qa&box="+encodeURIComponent(id)+"&topic=&q="+encodeURIComponent(qNext)+"&deep=0&force=1";
                if(cg) cg.setAttribute("href", u);
                if(!ev || ev.type==="keydown"){ window.__s7loc=u; }
              };
              if(cg) cg.addEventListener("click", sendCustom);
              if(ci) ci.addEventListener("keydown", function(e){ if(e.key==="Enter"){ e.preventDefault(); sendCustom(e); } });
              try{el.scrollIntoView({behavior:"smooth",block:"nearest"});}catch(e){}
            })(${JSON.stringify(boxId)},${JSON.stringify(q)},${JSON.stringify(preClarify.heading)},${JSON.stringify(optLinks)})`);
          } catch (e) {}
          return { ok: true, clarify_intercepted: true };
        }
        title = (sens && outPro) ? `วิเคราะห์เชิงสถิติ (นักพยากรณ์) · ${sens.label}` : "ตอบคำถามเจาะโจทย์";
        const matchedKeys = [];
        const matchMap = [
          ["การงาน–ธุรกิจ", /(งาน|อาชีพ|ธุรกิจ|บริษัท|เลื่อน|ลาออก|ย้ายงาน|ร้าน|ค้าขาย|โปรเจกต์|หุ้นส่วน|หัวหน้า|ลูกน้อง|ฟรีแลนซ์|ตำแหน่ง|สายงาน|เปิดร้าน|กิจการ)/],
          ["การเงิน–สินเชื่อ", /(เงิน|ลงทุน|สินเชื่อ|กู้|หนี้|หุ้น|บ้าน|คอนโด|รถ|รายได้|โชค|ลาภ|หวย|เสี่ยง|ลอตเตอรี่|รวย|อสังหา|ทรัพย์|มรดก|ปิดดีล|ค้ำประกัน|ซื้อบ้าน)/],
          ["ความรัก–แต่งงาน", /(รัก|คู่|แฟน|แต่ง|ครอบครัว|สามี|ภรรยา|โสด|เลิก|คนคุย|ญาติ|ผู้ใหญ่|ต่างวัย|จริงใจ|พ่อแม่|แม่|พ่อ|ลูก|บุตร|พี่น้อง|เพื่อน|สเปก|สเปค|ชอบ|แอบชอบ|รู้สึก|คิดยังไง|คิดถึง|สนใจ|เค้า|เขา)/],
          ["การศึกษา–การสอบ", /(เรียน|สอบ|มหาลัย|ทุน|ศึกษา|บรรจุ|พอร์ต|สัมภาษณ์|ทักษะ|คอร์ส|ปริญญา)/],
          ["สุขภาพ", /(สุขภาพ|ป่วย|โรค|หมอ|อุบัติเหตุ|พักผ่อน|เครียด|เดินทาง|ขับรถ|ตรวจสุขภาพ|พลัง|เหนื่อย|นอน|ซึม)/],
          ["วิกฤต–คดีความ", /(คดี|ฟ้อง|กฎหมาย|ขัดแย้ง|ศัตรู|วิกฤต|สัญญา|เอกสาร|มรสุม|ทางตัน|ข้อพิพาท|โกง)/],
          ["ที่อยู่อาศัย–ต่างประเทศ", /(ย้ายบ้าน|ซื้อบ้าน|คอนโด|ที่อยู่|ทำเล|ต่างประเทศ|ย้ายประเทศ|วีซ่า|ไปนอก|ต่างถิ่น|ต่างจังหวัด|อพยพ)/]
        ];
        matchMap.forEach(([dm, rx]) => { if (rx.test(q)) matchedKeys.push(dm); });
        // v5.6.3-r067: ดวงเด็กใช้เฉพาะการเรียน สุขภาพ และแววความถนัด ไม่ดึงหมวดความรัก การเงิน หรือคดีความ
        const isKidAsk = !!(ctx.life_stage && ctx.life_stage.code === "child");
        const kidKeys = isKidAsk ? matchedKeys.filter(k0 => k0 === "การศึกษา–การสอบ" || k0 === "สุขภาพ" || k0 === "การงาน–ธุรกิจ") : [];
        const keys = isKidAsk ? (kidKeys.length ? kidKeys : ["การศึกษา–การสอบ", "สุขภาพ"]) : matchedKeys.length ? matchedKeys : ["การงาน–ธุรกิจ", "การเงิน–สินเชื่อ", "ความรัก–แต่งงาน"];
        const qScope = classifyQuestionScope(q);
        const isNatalQ = qScope === "natal";
        const isHybridQ = qScope === "hybrid";
        qaQuestionForHist = q;
        priorHistory = aiHistMessages(histKey);
        const followUpRule = priorHistory.length
          ? "\nกติกาการสนทนาต่อเนื่องและลดสำนวนซ้ำ (สำคัญ): ผู้ใช้กำลังถามต่อยอดจากคำตอบก่อนหน้าในประวัติแชท จงเชื่อมโยงกับคำตอบเดิมอย่างเป็นธรรมชาติ ไม่ต้องทวนพื้นดวงทั้งหมดซ้ำ และไม่ต้องฝืนขึ้นโครง 4 หัวข้อเดิมทุกครั้ง — ตอบเจาะจงคำถามใหม่นี้แบบกระชับ 1–3 ย่อหน้าให้ตรงจุดและเปลี่ยนจังหวะการเปิดประโยคให้เป็นธรรมชาติเหมือนหมอดูคุยตัวต่อตัว"
          : "\nกติกาความเป็นธรรมชาติของภาษา: เลือกคำขึ้นต้นและสำนวนให้เข้ากับน้ำหนักฐานรองรับและเรื่องที่ถามจริง หลีกเลี่ยงการใช้โครงประโยคซ้ำซากแบบแม่พิมพ์";
        const ctxAttrs = pickContextualAttributes(q, keys, ctx, outPro);
        const dailyObj = pickDailyTiming(q, ctx);
        const pastList = pickPastCalibration(q, ctx);
        const synthObj = pickChartSynthesis(q, keys, ctx);
        const dailyRule = dailyObj ? "\nกติกาจังหวะรายวันและยามยาตรา: ระบบส่งช่วงเวลาดีเด่น ช่วงเวลาควรเลี่ยง ทิศมงคล และฤกษ์งานสำคัญของวันนี้และพรุ่งนี้ไว้ในคีย์ 'จังหวะรายวันและยามยาตรา' แล้ว ให้ตอบระบุช่วงเวลาและทิศให้ชัดเจนตามข้อมูลนั้นโดยตรง" : "";
        const pastRule = pastList ? "\nกติกาการสอบทานเหตุการณ์อดีต (๒ ปีก่อน): ระบบคำนวณปีจรย้อนหลัง ๒ ปีไว้ในคีย์ 'ข้อมูลสอบทานเหตุการณ์อดีต_๒_ปีก่อน' แล้ว ให้ทักเหตุการณ์เด่นและบททดสอบของทั้ง ๒ ปีอย่างสุภาพและเปิดพื้นที่ให้เจ้าชะตาตรวจสอบว่าตรงกับชีวิตจริงไหม" : "";
        const synthRule = synthObj ? "\nกติกาเกร็ดสังเคราะห์เฉพาะดวง (ระบบมาตรฐาน ๙ ฐาน): ระบบยุบรวมเกร็ดเฉพาะดวงจากตำรา ๙ ฐานที่ตรงกับหมวดคำถามนี้ไว้ในคีย์ 'คลังเกร็ดสังเคราะห์เฉพาะดวง' แล้ว ให้คัดประเด็นที่น้ำหนักพ้องสูงหรือเข้ากับคำถามที่สุดมาผสมผสานลงในคำทำนายอย่างเป็นธรรมชาติ เพื่อให้คำทำนายเจาะจงกับดวงนี้โดยเฉพาะ" : "";
        const physicalTraitRule = ctxAttrs ? "\nกติกาการตอบข้อมูลลักษณะและสิ่งแวดล้อมตามบริบทคำถาม (สำคัญมาก — บังคับทำตาม): ระบบคัดข้อมูลเฉพาะมิติที่ตรงคำถาม (เช่น รูปร่าง–สีผิวและบุคลิกภายนอก, สีสัน, สถานที่, อาชีพ, วรรณะ/ชาติ, ทิศ, อาหาร/อัญมณี) ส่งไว้ในคีย์ 'ข้อมูลลักษณะและสิ่งแวดล้อมตามบริบทคำถาม' แล้ว ห้ามเลี่ยงหรือข้ามข้อมูลนี้เด็ดขาด — โดยเฉพาะเมื่อมีคีย์ 'รูปร่าง–สีผิวและบุคลิกภายนอก' ส่งมา (เช่น คำถามเรื่องสเปกคู่ครอง ลักษณะเนื้อคู่ หรือบุคลิกภายนอก) ต้องระบุแนวโน้มรูปร่าง สีผิว และลักษณะภายนอกให้เห็นภาพชัดในคำตอบเสมอ ห้ามข้ามไปเล่าแค่นิสัยอย่างเดียว (แม้ตัวอย่างคำตอบครูจะไม่ได้กล่าวถึง) พร้อมย้ำสั้นๆ อย่างเป็นธรรมชาติว่าเป็นแนวโน้มตามพื้นดวงที่ใช้ประกอบกับพันธุกรรมและสภาพแวดล้อมจริง" : "";
        const hybridRule = isHybridQ ? "\nกติกาคำถามผสม (พื้นดวง + เวลา): คำถามนี้ถามทั้งพื้นดวงและจังหวะเวลา ให้ตอบส่วนพื้นดวงให้ชัดจาก 'พื้นดวงเฉพาะเรื่องที่ถาม' ก่อน แล้วค่อยระบุเดือนจังหวะดี/เดือนระวังจากดวงจรให้ครบทั้งสองส่วน" : "";
        const engineV2Rule = (!isNatalQ && ctx.engine_v2) ? "\nกติกาผลปลายทางฐาน ๔ และดาวพลิกบทบาทแรง: ระบบส่งข้อมูล 'สายชิ่งและผลปลายทางฐาน๔' (ทักษาจรแบบลักเข้าตากลาง) มาด้วย ห้ามตัดสินดีหรือร้ายจากเกรดฐาน ๔ แบบตายตัว หากพบรูปแบบ 'เสียของเดิมเพื่อได้ของใหม่ที่ดีกว่า' หรือ 'เริ่มดีแต่ปลายทางสะดุด' ให้เล่าเรียงลำดับ ปัญหา → จุดคลี่คลาย → แผนตั้งรับ และหากมีดาวพลิกบทบาทแรงให้หยิบจุดเปลี่ยนนั้นมาชี้ให้เห็นชัด (โหมดคนทั่วไปให้แปลเป็นภาษาคนล้วน ห้ามยกศัพท์โหร)" : "";
        const isMindReadQ = /((เค้า|เขา|เธอ|อีกฝ่าย|คนคุย|แฟน|คนที่ชอบ).*(ชอบ|รู้สึก|คิดยังไง|คิดกับ|คิดถึง|รัก|สนใจ|จริงจัง|เบื่อ|โกรธ|หึง|นอกใจ)|(ชอบเรา|รู้สึกกับเรา|คิดยังไงกับเรา|คิดกับเรา|แอบชอบเรา|ใจเขา|ใจเค้า))/.test(q);
        const mindReadRule = isMindReadQ ? "\nกติกาเหล็กเรื่องขอบเขตผังดวง (สำคัญมาก): ผังดวงนี้เป็นผังของเจ้าชะตาคนเดียว ไม่สามารถชี้ขาดความคิดหรือความรู้สึกในใจของอีกคนหนึ่งได้ ห้ามฟันธงหรือแกล้งอ่านใจอีกฝ่ายเด็ดขาด (ห้ามพูดว่า 'เขาชอบคุณ', 'เขารู้สึกดีกับคุณ', 'เขากำลังคิดถึงคุณ') ต้องเปิดประโยคแรกด้วยการบอกอย่างอบอุ่นและตรงไปตรงมาว่าผังดวงนี้ดูจากฝั่งเจ้าชะตาจึงไม่ได้อ่านใจอีกฝ่ายโดยตรง แล้วค่อยวิเคราะห์เฉพาะสิ่งที่ผังเจ้าชะตาบอกได้จริง ได้แก่ ๑) กระแสเสน่ห์และจังหวะความรักฝั่งเจ้าชะตาในช่วงนี้ ๒) นิสัยการสื่อสารหรือจุดที่เจ้าชะตามักเผลอคิดไปเอง ๓) วิธีสังเกตจากพฤติกรรมจริงและจังหวะเดือนที่เหมาะชวนคุยให้ชัดเจน พร้อมแนะนำสั้นๆ ว่าหากมีวันเดือนปีเกิดของอีกฝ่าย สามารถเปิดหน้า 'เทียบดวงคู่' เพื่อดูความเข้ากันของทั้งสองคนได้ตรงจุดกว่า" : "";
        const slim = buildSlim(isNatalQ ? null : { relevant_domains: pickDomainMap(keys) }, null, { natalOnly: isNatalQ, matchedKeys: keys, ctxAttrs, dailyObj, pastList, synthObj });
        const qaClarityOrSens = sens ? buildSensitivePolicy(sens, outPro) : clarityRule;
        sysPrompt = isNatalQ
          ? (isDeep
              ? `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ในโหมด "เจาะลึกพื้นดวงเฉพาะเรื่อง"
${ethics}
${qaClarityOrSens}
${modeRule}${genderRule}${ageStageRule}${physicalTraitRule}${dailyRule}${pastRule}${synthRule}${followUpRule}${mindReadRule}
กติกาเฉพาะคำถามพื้นดวง: ผู้ใช้ถามเรื่องลักษณะพื้นฐาน/ตัวตน/สเปก/แนวทางที่เหมาะกับดวง ไม่ได้ถามเรื่องดวงจรหรือเดือนไหน ห้ามใส่หัวข้อเดือนจังหวะดี/เดือนระวังหรือพูดเรื่องปีนี้ จงวิเคราะห์เจาะลึกจาก "พื้นดวงเฉพาะเรื่องที่ถาม" และ "พื้นดวงสามจุด" ตาม 4 หัวข้อนี้ (เว้นบรรทัดระหว่างหัวข้อ):
คำตอบชัดๆ ตามพื้นดวงของคุณ: เล่า 4–5 ประโยคให้เห็นภาพชัดเจนตรงคำถาม (เช่น สเปกคู่ครองจริง, สายงานที่เข้าทาง, นิสัยการเงิน หรือระบบร่างกายที่ควรดูแล)
จุดเด่นและเสน่ห์ที่เข้ากันได้จริง: อธิบาย 4–5 ประโยคว่าทำไมลักษณะแบบนี้จึงเข้ากับนิสัยลึกๆ ของเจ้าชะตา และจะส่งเสริมกันในชีวิตจริงอย่างไร
จุดที่ควรรู้ทันและมักเผลอพลาดซ้ำ: ยกตัวอย่างเหตุการณ์จริง 4–5 ประโยคที่เจ้าชะตามักเจอซ้ำในเรื่องนี้จากนิสัยเดิมหรือจุดเปราะบางในผัง
แนวทางดูแลและปรับใช้ในชีวิตจริง: แนะนำ 4–5 ข้อแบบอบอุ่น จริงใจ และทำได้ทันทีในชีวิตประจำวัน`
              : `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ที่พูดจาอบอุ่น จริงใจ และตอบตรงคำถามพื้นดวง
${ethics}
${qaClarityOrSens}
${modeRule}${genderRule}${ageStageRule}${physicalTraitRule}${dailyRule}${pastRule}${synthRule}${followUpRule}${mindReadRule}
กติกาเฉพาะคำถามพื้นดวง: ผู้ใช้ถามเรื่องพื้นฐานดวง (ไม่ได้ถามเรื่องเดือนไหนหรือปีนี้) ห้ามใส่หัวข้อเดือนจังหวะดี/เดือนระวัง จงตอบตรงประเด็นจาก "พื้นดวงเฉพาะเรื่องที่ถาม" อ่านจบสบายๆ ใน 45 วินาที ตาม 4 หัวข้อนี้ (เว้นบรรทัดระหว่างหัวข้อ):
คำตอบตรงประเด็น: ตอบชัดๆ ทันทีใน 2 ประโยค (เช่น สเปกคู่ครองจริงคือคนแบบไหน, งานไหนเข้าทาง, นิสัยการเงินเป็นยังไง หรือสุขภาพจุดไหนต้องดูแล)
จุดที่เข้ากับคุณที่สุด: เล่าให้เห็นภาพชัด 2–3 ประโยคกระชับว่าทำไมแนวนี้ถึงลงตัวกับตัวตนของคุณ
เรื่องที่ควรรู้ทันให้ดี: บอกตรงๆ ว่าจะเจอเหตุการณ์หรือนิสัยแบบไหนที่อาจทำให้สะดุด (ห้ามใช้คำกว้างลอยๆ) 2–3 ประโยคกระชับ
คำแนะนำที่ทำตามได้ทันที: สรุป 3 ข้อสั้นๆ (ข้อละ 1 ประโยค) ที่นำไปใช้ในชีวิตประจำวันได้เลย`)
          : (isDeep
          ? `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ในโหมด "อ่านดวงเจาะลึกอย่างละเอียด"
${ethics}
${timeRule}
${qaClarityOrSens}
${modeRule}${genderRule}${ageStageRule}${physicalTraitRule}${dailyRule}${pastRule}${synthRule}${hybridRule}${engineV2Rule}${followUpRule}${mindReadRule}
กติกาโหมดเจาะลึก: ผู้ใช้อ่านสรุปแบบสั้นไปแล้ว ห้ามตอบสั้นหรือวนคำเดิม จงเล่าขยายความให้เห็นภาพชีวิตจริงอย่างอบอุ่นและตรงไปตรงมาตาม 5 หัวข้อนี้ (เว้นบรรทัดระหว่างหัวข้อ):
เบื้องหลังนิสัยและจังหวะดวงที่ทำให้เกิดเรื่องนี้: เล่า 4–5 ประโยคว่าทำไมเรื่องนี้จึงเข้ามาในช่วงนี้ มีนิสัยเดิม ความรู้สึกลึกๆ หรือจังหวะชีวิตอะไรที่ส่งผลต่อเรื่องนี้โดยตรง
เหตุการณ์จริงที่มักเจอและเรื่องที่เผลอพลาดบ่อย: ยกตัวอย่างสถานการณ์จริงที่เจ้าชะตามักเจอในชีวิตประจำวัน 4–5 ประโยค ทั้งด้านดีที่จะมีคนหรือโอกาสเข้ามาช่วย และด้านที่ต้องระวัง (บอกชัดเลยว่าเหตุการณ์อะไร ห้ามพูดลอยๆ)
เทียบสองทางเลือก ถ้าทำเลย vs ถ้ารอจังหวะก่อน: เปรียบเทียบ 4–5 ประโยคให้เห็นภาพชัดว่าถ้าตัดสินใจทำตอนนี้จะเจออะไรบ้าง เทียบกับถ้ารอช่วงที่จังหวะเปิดกว่านี้หรือค่อยๆ ปรับตัวก่อนจะต่างกันอย่างไร พร้อมชี้ชัดว่าแบบไหนเหมาะกว่า
จังหวะเวลาและเดือนที่ควรจับตา: ไล่เรียงชื่อเดือนสากลไทยพร้อมปี พ.ศ. 4–5 ประโยค แยกชัดว่าเดือนไหนจังหวะเปิดน่าลงมือ เดือนไหนควรใจเย็น ระวังคำพูด อารมณ์ หรือเรื่องที่เฉพาะเจาะจงตามคำถาม
คำแนะนำที่นำไปใช้ได้จริงในชีวิตประจำวัน: แนะนำ 4–5 ข้อแบบเข้าใจง่าย ทำได้จริงทันที พร้อมตัวอย่างคำพูดหรือวิธีรับมือเวลาเจอสถานการณ์นั้นจริงๆ`
          : `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ที่พูดจาอบอุ่น จริงใจ ตรงประเด็น และเข้าใจชีวิตคนจริงๆ
${ethics}
${timeRule}
${qaClarityOrSens}
${modeRule}${genderRule}${ageStageRule}${physicalTraitRule}${dailyRule}${pastRule}${synthRule}${hybridRule}${engineV2Rule}${followUpRule}${mindReadRule}
แนวทางความกระชับสำหรับอ่านบนมือถือ: ตัดคำเกริ่นและน้ำทิ้งทั้งหมด ตอบตรงคำถามด้วยภาษาคนคุยกัน อ่านจบสบายๆ ใน 45–60 วินาที
โครงสร้างคำตอบ (แบ่งย่อหน้าชัดเจน เว้นบรรทัดระหว่างหัวข้อ):
คำตอบตรงประเด็น: ตอบคำถามทันทีใน 1–2 ประโยคสั้นชัด เลือกให้ชัดว่าดี ปานกลาง หรือไม่ดี (หรือ ควร / ยังไม่ควร) และเพราะอะไร
ด้านดีและโอกาสที่กำลังเข้ามา: เล่าให้เห็นภาพชัดว่ามีอะไรดีๆ หรือแรงหนุนเรื่องไหนเข้ามาช่วย 2–3 ประโยคกระชับ
เรื่องที่ควรระวังให้ดี: บอกตรงๆ เลยว่าจะเจอเหตุการณ์หรือเรื่องกวนใจแบบไหนในชีวิตจริง (ห้ามใช้คำกว้างลอยๆ) และควรรับมืออย่างไร 2–3 ประโยคกระชับ
จังหวะเวลาและเดือนสำคัญ: ระบุชื่อเดือนสากลไทยพร้อมปี พ.ศ. ที่จังหวะดี และเดือนที่ควรใจเย็นหรือเลี่ยง 2 ประโยคสั้นชัด
คำแนะนำที่ทำตามได้ทันที: สรุป 3 ข้อสั้นๆ (ข้อละ 1 ประโยค) ที่นำไปใช้ในชีวิตประจำวันได้เลย`);
        const fewShotEx = formatFewShot(pickFewShotExample(q, isKidAsk && keys[0] === "การงาน–ธุรกิจ" ? ["การศึกษา–การสอบ"] : keys, qScope, isMindReadQ && !isKidAsk, !!sens, isKidAsk || matchedKeys.length > 0, outPro), outPro);
        usrPrompt = `${fewShotEx ? fewShotEx + "\n\n---\n" : ""}คำถามของเจ้าชะตา: ${q}

ข้อมูลดวง (Compact JSON):
${JSON.stringify(slim)}`;
      } else if (k === "pair") {
        const pWrap = (typeof globalThis !== "undefined" && globalThis.__S7_PAIR_CTX) ? globalThis.__S7_PAIR_CTX : null;
        if (!pWrap || !pWrap.data) {
          return { ok: false, reason: "no_pair_ctx" };
        }
        const pairQuestion = (qText || "").trim() || "สรุปเคมีและแนวทางการอยู่ร่วมกันของคู่นี้ให้หน่อย";
        // v5.6.3-r062: มีเด็กต่ำกว่า ๑๒ ปี ตอบได้เฉพาะเรื่องครอบครัว ไม่ถามสถานะคู่รัก ไม่เรียก AI กับคำถามเรื่องคู่ครอง
        if (pWrap.kid && (/แฟน|คบกัน|จีบ|แอบชอบ|รักแรก/.test(pairQuestion) || (pWrap.kidHit && pWrap.kidHit(pairQuestion)))) {
          const kidMsg = "มีดวงเด็กอายุต่ำกว่า ๑๒ ปีอยู่ในการเทียบนี้ จึงไม่อ่านเรื่องความรักหรือคู่ครอง ถามเรื่องการดูแล การสื่อสาร หรือกิจกรรมในครอบครัวแทนได้เลย";
          if (boxId && A.evalPage) {
            try { await A.evalPage(`(function(id,t){var el=document.getElementById(id);if(el){el.classList.add("show");el.innerHTML='<div class="v6-ai-hd"><span>🌱 มุมมองครอบครัว</span></div><div style="line-height:1.7">'+t+'</div>';}})(${JSON.stringify(boxId)},${JSON.stringify(kidMsg)})`); } catch (e) {}
          } else await A.dialog({ title: "🌱 มุมมองครอบครัว", message: kidMsg, actions: ["รับทราบ"], cancel: null });
          return { ok: true, kid_intercepted: true };
        }
        // v5.6.3-r037: ด่านเช็กความสัมพันธ์ 0 Token ก่อนวิเคราะห์ดวงคู่ (ไม่เรียก AI จนกว่าจะเลือกบริบทความสัมพันธ์)
        if (!pWrap.kid && !force && !isDeep && !/(ความสัมพันธ์คู่นี้:)/.test(pairQuestion) && boxId && A.evalPage) {
          const relOpts = [
            "💑 คู่รัก / คนคุย / กำลังดูใจ",
            "💍 คู่แต่งงาน / ใช้ชีวิตร่วมกัน",
            "🤝 หุ้นส่วนธุรกิจ / คู่ค้า / ทำเงินร่วมกัน",
            "💼 เพื่อนร่วมงาน / หัวหน้า–ลูกน้อง",
            "👨‍👩‍👧 ครอบครัว / พ่อแม่–ลูก / พี่น้อง"
          ].map(lbl => {
            const cleanLbl = lbl.replace(/^[^\s]+\s+/, "");
            const qNext = `${pairQuestion} (ความสัมพันธ์คู่นี้: ${cleanLbl})`;
            return {
              label: cleanLbl,
              qNext,
              href: `satta7://aihubrun?kind=pair&box=${encodeURIComponent(boxId)}&topic=&q=${encodeURIComponent(qNext)}&deep=0&force=1`
            };
          });
          relOpts.push({
            label: "วิเคราะห์ภาพรวมเลย",
            qNext: pairQuestion,
            href: `satta7://aihubrun?kind=pair&box=${encodeURIComponent(boxId)}&topic=&q=${encodeURIComponent(pairQuestion)}&deep=0&force=1`,
            isAll: true
          });
          try {
            await A.evalPage(`(function(id,nA,nB,qOrig,opts){
              var el=document.getElementById(id); if(!el) return;
              el.classList.add("show");
              var esc=function(s){return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");};
              var btns=opts.map(function(o){
                var st=o.isAll
                  ? "display:block;width:100%;box-sizing:border-box;text-align:left;padding:11px 14px;border-radius:11px;text-decoration:none;font-size:.92em;font-weight:700;background:var(--acc,#8b5a2b);color:var(--onacc,#ffffff);border:1.5px solid var(--acc,#784a20);"
                  : "display:block;width:100%;box-sizing:border-box;text-align:left;padding:11px 14px;border-radius:11px;text-decoration:none;font-size:.92em;font-weight:600;background:var(--card,#ffffff);color:var(--tx,#222);border:1.5px solid var(--acc,#9a6b32);";
                return '<a class="v6-ai-btn" data-qn="'+esc(o.qNext)+'" href="'+esc(o.href)+'" style="'+st+'">'+esc(o.label)+'</a>';
              }).join("");
              el.innerHTML='<div class="v6-ai-hd" style="border-bottom:2px solid var(--acc,#9a6b32);padding-bottom:8px;"><span>ขอถามเพิ่มอีกนิด</span></div>'
                +'<div style="padding:10px 2px 4px;">'
                +'<div style="font-size:.86em;opacity:.85;margin-bottom:8px;padding:7px 10px;border-radius:9px;background:var(--tile,rgba(0,0,0,.04));">คู่ที่เทียบ: <b>'+esc(nA)+' × '+esc(nB)+'</b></div>'
                +'<div style="font-size:1.02em;font-weight:700;margin-bottom:4px;line-height:1.45;">ความสัมพันธ์ของคู่นี้อยู่ในสถานะไหนครับ?</div>'
                +'<div style="font-size:.84em;opacity:.8;margin-bottom:10px;">เลือกให้ตรงกับความจริง เพื่อให้ AI อ่านเคมีตรงบริบท (ไม่เอาเรื่องรักไปปนตอนเทียบหุ้นส่วนหรือครอบครัว):</div>'
                +'<div style="display:flex;flex-direction:column;gap:8px;">'+btns+'</div>'
                +'<div style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--line,#d6c8b4);">'
                +'<div style="font-size:.82em;font-weight:700;margin-bottom:6px;opacity:.9;">ไม่ตรงข้อไหน พิมพ์เองได้เลย</div>'
                +'<div style="display:flex;gap:6px;align-items:center;">'
                +'<input id="s7-pair-pre-custom" type="text" maxlength="120" placeholder="เช่น แฟนเก่าที่กลับมาคุยกัน / ลูกค้ารายใหญ่..." style="flex:1;min-width:0;padding:9px 11px;border-radius:10px;border:1.5px solid var(--line,#cfc2ae);background:var(--card,#fff);color:var(--tx,#222);font-size:.9em;box-sizing:border-box;">'
                +'<a id="s7-pair-pre-go" class="v6-ai-btn" href="#" style="padding:9px 13px;border-radius:10px;text-decoration:none;font-size:.88em;font-weight:700;white-space:nowrap;background:var(--acc,#8b5a2b);color:var(--onacc,#fff);border:1.5px solid var(--acc,#784a20);">ส่ง</a>'
                +'</div></div>'
                +'</div>';
              el.querySelectorAll("a[data-qn]").forEach(function(a){
                a.addEventListener("click",function(){
                  var qi=document.getElementById("s7-pair-q");
                  if(qi) qi.value=a.getAttribute("data-qn")||"";
                });
              });
              var pci=el.querySelector("#s7-pair-pre-custom"), pcg=el.querySelector("#s7-pair-pre-go");
              var sendPairCustom=function(ev){
                var v=(pci?pci.value:"").trim();
                if(!v){ if(ev)ev.preventDefault(); if(pci)pci.focus(); return; }
                var qNext=qOrig+" (ความสัมพันธ์คู่นี้: "+v+")";
                var qi=document.getElementById("s7-pair-q");
                if(qi) qi.value=qNext;
                var u="satta7://aihubrun?kind=pair&box="+encodeURIComponent(id)+"&topic=&q="+encodeURIComponent(qNext)+"&deep=0&force=1";
                if(pcg) pcg.setAttribute("href", u);
                if(!ev || ev.type==="keydown"){ window.__s7loc=u; }
              };
              if(pcg) pcg.addEventListener("click", sendPairCustom);
              if(pci) pci.addEventListener("keydown", function(e){ if(e.key==="Enter"){ e.preventDefault(); sendPairCustom(e); } });
              try{el.scrollIntoView({behavior:"smooth",block:"nearest"});}catch(e){}
            })(${JSON.stringify(boxId)},${JSON.stringify(pWrap.nameA)},${JSON.stringify(pWrap.nameB)},${JSON.stringify(pairQuestion)},${JSON.stringify(relOpts)})`);
          } catch (e) {}
          return { ok: true, pair_clarify_intercepted: true };
        }
        const pairEthics = "กฎจรรยาบรรณคู่ครองเด็ดขาด: ห้ามยุยงให้เลิกราหรือหย่าร้าง ห้ามตัดสินว่าไปไม่รอดแบบปิดประตู แต่ถ้าข้อมูลบอกว่าเข้ากันยาก ให้บอกตรงๆ ว่าเข้ากันยากเรื่องไหน ห้ามกลบเกลื่อน ให้อธิบายเคมี จุดที่มักเข้าใจผิดกัน และวิธีปรับตัวที่ทำได้จริงทั้งสองฝ่าย เรียกชื่อจริงของทั้งสองฝ่ายเสมอ (ห้ามใช้ตัวย่อ ก/ข หรือลูกศร →) และหากคำถามระบุ 'ความสัมพันธ์คู่นี้' ว่าเป็นหุ้นส่วนธุรกิจ เพื่อนร่วมงาน หรือครอบครัว ให้วิเคราะห์ตรงตามบทบาทความสัมพันธ์นั้นเท่านั้น ห้ามนำกรอบความรักชู้สาวมาตอบปนเด็ดขาด";
        title = `✨ AI วิเคราะห์คู่ ${pWrap.nameA} × ${pWrap.nameB}`;
        sysPrompt = `${ethics}\n${pairEthics}\n${clarityRule}\n${modeRule}${pWrap.kid ? "\nกติกาเด็ก (สำคัญมาก): มีเด็กอายุต่ำกว่า ๑๒ ปีในการเทียบนี้ อ่านเฉพาะความสัมพันธ์ในครอบครัว การดูแล และการสื่อสาร ห้ามพูดเรื่องความรัก คู่ครอง หรือทายร้าย" : ""}`;
        usrPrompt = `คำถามเกี่ยวกับคู่นี้: "${pairQuestion}"\n\nข้อมูลผังเทียบดวงคู่จริง:\n${JSON.stringify(pWrap.data, null, 2)}\n\n${isDeep ? "กรุณาตอบอย่างละเอียดเป็น ๓ ย่อหน้าชัดเจน: ๑) ภาพรวมเคมีและจุดเข้าขากัน ๒) จุดที่มักสะดุดพร้อมระบุว่าฝั่งไหนมีผลต่ออีกฝั่งอย่างไร ๓) แนวทางปรับตัวระยะยาวที่ทำได้จริง" : "กรุณาตอบกระชับ อบอุ่น อ่านจบใน ๓๐ วินาที (๓–๔ ประโยคหลัก + ๑–๒ คำแนะนำปฏิบัติจริงที่ทำได้ทันที)"}`;
      } else if (k === "quarter") {
        const m3List = ctx.next_3_months || [];
        const m1 = m3List[0] ? m3List[0].label : "เดือนที่ 1";
        const m2 = m3List[1] ? m3List[1].label : "เดือนที่ 2";
        const m3 = m3List[2] ? m3List[2].label : "เดือนที่ 3";
        title = `เจาะลึก 3 เดือนข้างหน้า (${m1} – ${m3})`;
        const allKeys = Object.keys(ctx.domains || {});
        const slim = buildSlim({ domains: pickDomainMap(allKeys) });
        sysPrompt = isDeep
          ? `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ในโหมด "อ่านดวงเจาะลึก 3 เดือนข้างหน้า"
${ethics}
${timeRule}
${clarityRule}
${modeRule}${ageStageRule}
กติกาโหมดเจาะลึก: ผู้ใช้อ่านสรุปแบบสั้นไปแล้ว ห้ามเขียนย่อแบบ 2 ประโยค จงเล่าขยายความดวงชะตาสำหรับ 3 เดือนข้างหน้า (${m1}, ${m2}, ${m3}) ให้เห็นภาพชีวิตจริงอย่างอบอุ่นและตรงจุดตาม 5 หัวข้อนี้:
ภาพใหญ่และอารมณ์ชีวิตตลอด ๓ เดือนนี้: เล่า 4–5 ประโยคว่า 3 เดือนนี้ชีวิตจะหมุนไปทางไหน เรื่องไหนเด่นที่สุดและเรื่องไหนต้องดูแลเป็นพิเศษ เชื่อมโยงกับนิสัยของเจ้าชะตา
เจาะลึกเดือน ${m1}: เล่า 4–5 ประโยค ครอบคลุมงาน เงิน ความรัก สุขภาพ สิ่งดีๆ ที่อาจเกิดขึ้น และเรื่องจริงที่ควรระวัง
เจาะลึกเดือน ${m2}: เล่า 4–5 ประโยค ครอบคลุมงาน เงิน ความรัก สุขภาพ โอกาสที่เข้ามา และจุดที่อาจทำให้เหนื่อยหรือกังวลใจ
เจาะลึกเดือน ${m3}: เล่า 4–5 ประโยค ครอบคลุมงาน เงิน ความรัก สุขภาพ จังหวะคลี่คลายหรือสิ่งที่ควรเก็บงานให้เรียบร้อย และข้อควรระวัง
สรุปสิ่งที่ควรทำและสิ่งที่ไม่ควรฝืนใน ๓ เดือนนี้: แยกให้ชัดว่าเรื่องไหนทำได้เลยจะเห็นผลดี เรื่องไหนควรปล่อยวางหรือรอไปก่อน พร้อมคำแนะนำที่ทำได้จริง 4–5 ข้อ`
          : `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ที่เล่าดวงอย่างอบอุ่น จริงใจ และเห็นภาพชีวิตจริง
${ethics}
${timeRule}
${clarityRule}
${modeRule}${ageStageRule}
โจทย์เฉพาะรอบนี้: ทำนายเฉพาะ 3 เดือนข้างหน้านับจากวันทำนาย (${m1}, ${m2}, ${m3}) เท่านั้น ห้ามพูดกว้างทั้งปี จงครอบคลุมงาน เงิน ความรัก สุขภาพ โดยเน้น "เรื่องที่ดีที่สุด" และ "เรื่องที่ต้องดูแลเป็นพิเศษ" ให้ชัดตามโครงสร้างนี้:
ภาพรวม ๓ เดือนข้างหน้า: ประโยคแรกบอกทิศทางภาพรวมให้ชัดทันที พร้อมชี้เรื่องที่เด่นสุดและเรื่องที่ต้องระวังสุด (2–3 ประโยคกระชับ)
เรื่องที่ดีที่สุดและโอกาสที่เข้ามา: เล่าชัดๆ ว่าด้านไหนเปิดทางที่สุดใน 3 เดือนนี้ จะเจอเรื่องดีแบบไหน และควรคว้าโอกาสอย่างไร (2–3 ประโยคกระชับ)
เรื่องที่ต้องระวังเป็นพิเศษ: บอกตรงๆ เลยว่าจะเจอเหตุการณ์หรือปัญหาเรื่องอะไรจริง (ห้ามใช้คำกว้างลอยๆ) และดูแลตัวเองอย่างไรไม่ให้บานปลาย (2–3 ประโยคกระชับ)
${m1}: สรุปสั้น 2 ประโยค รูปแบบ "จังหวะดี: ... ระวัง: ..."
${m2}: สรุปสั้น 2 ประโยค รูปแบบ "จังหวะดี: ... ระวัง: ..."
${m3}: สรุปสั้น 2 ประโยค รูปแบบ "จังหวะดี: ... ระวัง: ..."
คำแนะนำ ๓ ข้อสำหรับ ๓ เดือนนี้: สรุปเป็นข้อ 1–3 (ข้อละ 1 ประโยคสั้น) ที่ทำได้จริงในชีวิตประจำวัน`;
        usrPrompt = `ข้อมูลดวงสำหรับทำนาย 3 เดือนข้างหน้า (${m1} – ${m3}) (Compact JSON):
${JSON.stringify(slim)}`;
      } else {
        const tp = String(topic || "ภาพรวมปีนี้");
        if (ctx.life_stage && ctx.life_stage.code === "child" && tp !== "ภาพรวมปีนี้" && !(ctx.domains || {})[tp] && !(ctx.natal_profiles || {})[tp]) { await A.dialog({ title: "🌱 ดวงเด็กอายุต่ำกว่า ๑๒ ปี", message: "หัวข้อนี้ไม่อ่านในดวงเด็กอายุต่ำกว่า ๑๒ ปี แนะนำให้เลือกเรื่องการเรียน สุขภาพ หรือภาพรวมแทน", actions: ["ตกลง"], cancel: null }); return { ok: false, reason: "kid_topic" }; }
        title = "สคริปต์ส่งลูกดวง · " + tp;
        const keys = tp === "ภาพรวมปีนี้" ? Object.keys(ctx.domains_plain || ctx.domains || {}) : [tp];
        const slim = buildSlim({ domains: pickDomainMap(keys) }, { "หัวข้อที่ร่าง": tp });
        sysPrompt = `คุณคือผู้ช่วยนักพยากรณ์ ช่วยร่างข้อความสรุปคำทำนายสำหรับส่งให้ลูกดวงทาง LINE
${ethics}
${timeRule}
${modeRule}${ageStageRule}
โทนภาษา: อบอุ่น จริงใจ สุภาพ อ่านจบใน 30 วินาที แบ่งเป็น 3 ย่อหน้าสั้น (ภาพรวม + จุดเด่นพร้อมชื่อเดือนสากล + เรื่องที่ควรระวังแบบเห็นภาพจริงและคำแนะนำ) พร้อมส่งต่อได้ทันทีโดยไม่ต้องแก้`;
        usrPrompt = `หัวข้อที่ต้องการส่งให้ลูกดวง: ${tp}

ข้อมูลดวง (Compact JSON):
${JSON.stringify(slim)}`;
      }
      // v5.6.3-r067: คำสั่ง ๓ เดือนและสคริปต์ของดวงเด็กไม่สั่งให้เล่าเรื่องงาน เงิน ความรัก
      if (k !== "pair" && ctx.life_stage && ctx.life_stage.code === "child") sysPrompt = sysPrompt.split("งาน เงิน ความรัก สุขภาพ").join("การเรียนรู้ สุขภาพ อารมณ์ และครอบครัว");
      const depthTag = (k === "qa" || k === "quarter" || k === "pair") ? (isDeep ? "deep" : "concise") : "std";
      const baseRunUrl = `satta7://aihubrun?kind=${encodeURIComponent(k)}&box=${encodeURIComponent(boxId || "")}&topic=${encodeURIComponent(topic || "")}&q=${encodeURIComponent(qText || "")}`;
      const pairKeyPart = (k === "pair" && typeof globalThis !== "undefined" && globalThis.__S7_PAIR_CTX) ? `${globalThis.__S7_PAIR_CTX.nameA}x${globalThis.__S7_PAIR_CTX.nameB}|${globalThis.__S7_PAIR_CTX.md}` : `${ctx.name}|${ctx.age}`;
      const histTag = priorHistory.length ? `|h${priorHistory.length}` : "";
      const quickChoices = [];
      const cacheKey = `${cfg.provider}|${cfg.model}|aihub563r74|${k}|${depthTag}|${pro ? "pro" : "user"}|${topic || ""}|${qText || ""}|${pairKeyPart}|${ctx.uid || ""}|${aiPromptSig(sysPrompt, usrPrompt)}${histTag}`;
      const retryUrl = `${baseRunUrl}&deep=${isDeep ? "1" : "0"}&force=1`;
      const expandBtn = (k === "qa" || k === "quarter" || k === "pair")
        ? (isDeep
            ? isChatBox(boxId) ? null : { label: "ดูแบบสั้น", href: `${baseRunUrl}&deep=0`, pri: false }
            : { label: "อธิบายเพิ่ม", href: `${baseRunUrl}&deep=1`, pri: true })
        : null;
      const resetBtn = (k === "qa" && !isChatBox(boxId))
        ? { label: "เริ่มเรื่องใหม่", href: `satta7://aihubreset?box=${encodeURIComponent(boxId || "")}` }
        : null;
      const isGroqProv = (cfg.provider || "groq") === "groq";
      const maxTokens = isGroqProv
        ? ((k === "script") ? 1500 : (isDeep ? 2400 : 1800))
        : ((k === "script") ? 1500 : (isDeep ? 3200 : 2400));
      if (isDeep && (k === "qa" || k === "quarter" || k === "pair")) title += " (ขยายความเจาะลึก)";
      const histGen = __AI_CHAT[histKey];
      const aiRes = await callAiSafe(cfg, spec, title, sysPrompt, usrPrompt, {
        boxId: boxId || "",
        ...(isChatBox(boxId) ? { chat: true, flyId: "chat|" + histKey } : {}),
        force: !!(force || priorHistory.length),
        cache: __AI_CACHE,
        cacheKey,
        mode: "aihub",
        isPro: outPro,
        retryUrl,
        expandBtn,
        resetBtn,
        quickChoices,
        history: priorHistory,
        maxTokens
      });
      if (k === "qa" && aiRes && aiRes.ok && aiRes.text && qaQuestionForHist && histGen === __AI_CHAT[histKey]) {
        aiHistPush(histKey, qaQuestionForHist, aiRes.text);
      }
      return aiRes;
    }
    // r061: evalPage ของหน้าเว็บคืนค่าตรง ๆ ไม่ใช่ Promise · เรียก .catch ต่อทันทีทำให้โค้ดล้มและปุ่มทดสอบค้าง
    const pgEval = async code => { try { return await A.evalPage(code); } catch (e) { return 0; } };
    let aiTestNo = 0;
    function nav(url) {   // ลิงก์ satta7:// ทุกตัวในหน้า และปุ่มย้อนกลับ
      const u = String(url || "");
      if (u.indexOf("satta7://aihubreset") === 0) {
        const qs = new URLSearchParams(u.indexOf("?") >= 0 ? u.slice(u.indexOf("?") + 1) : "");
        const box = qs.get("box") || "";
        const ctx0 = (typeof G !== "undefined" && G.__S7_AIHUB_CTX) ? G.__S7_AIHUB_CTX : null;
        if (ctx0) {
          chatClear(ctx0);
        }
        if (qs.get("chat") === "1") { chatCall("clear"); return true; }
        if (box && A.evalPage) {
          pgEval(`(function(id){var el=document.getElementById(id);if(el){el.classList.add("show");el.innerHTML='<div class="v6-ai-hd"><span>🧹 เริ่มบทสนทนาใหม่แล้ว</span></div><div style="font-size:.92em;opacity:.85">ล้างประวัติการคุยต่อเนื่องของดวงนี้เรียบร้อย พิมพ์คำถามเรื่องใหม่ด้านบนได้เลยครับ</div>';}})(${JSON.stringify(box)})`);
        }
        return true;
      }
      if (u.indexOf("satta7://ai?") === 0) {
        const qs = new URLSearchParams(u.slice(u.indexOf("?") + 1));
        invokeAiSummary(qs.get("dom") || "การงาน–ธุรกิจ", qs.get("mode") || "domain", qs.get("box") || "", qs.get("force") === "1");
        return true;
      }
      if (u.indexOf("satta7://aiwhy?") === 0) {
        const qs = new URLSearchParams(u.slice(u.indexOf("?") + 1));
        invokeWhyAi(qs.get("box") || "", qs.get("force") === "1");
        return true;
      }
      if (u.indexOf("satta7://aitest") === 0) {
        const my = ++aiTestNo;
        (async () => {
          const cfg = getAiCfg(), BAD = "var(--bad,#b91c1c)", LIM = 20;
          const setOut = h => { if (my === aiTestNo) pgEval(`(function(h){var el=document.getElementById("ai-test-out");if(el)el.innerHTML=h;})(${JSON.stringify(h)})`); };
          const line = (c, t, sub) => `<div style="color:${c};font-weight:600;">${t}</div>${sub ? `<div class="kv sub">${sub}</div>` : ""}`;
          const typed = await pgEval(`(function(){var a=document.getElementById("ai-key"),b=document.getElementById("ai-bk-key");return ((a&&a.value)||(b&&b.value))?1:0;})()`);
          const unsaved = typed === 1 ? line(BAD, "⚠️ คีย์ที่เพิ่งวางยังไม่ได้บันทึก", 'กด "✓ บันทึก AI API" ก่อน แล้วค่อยกดทดสอบอีกครั้ง') : "";
          if (!cfg.apiKey && !cfg.backupApiKey) { setOut(unsaved || line(BAD, "⚠️ ยังไม่ได้บันทึก API Key", 'วางคีย์แล้วกด "✓ บันทึก AI API" ก่อนทดสอบ')); return; }
          const pingOne = async (provId, rawKey, modIn, urlIn) => {
            const sp = AI_PROVIDERS[provId] || AI_PROVIDERS.groq, key = aiClean(rawKey), mod = String(modIn || "").trim() || sp.model;
            const ep = (provId === "custom" && urlIn) ? urlIn : sp.url, name = `${sp.label.split(" ")[0]} · ${mod}`, t0 = Date.now();
            const clean = t => (A.redact ? A.redact(t, key) : String(t)).slice(0, 160).replace(/&/g, "&amp;").replace(/</g, "&lt;");
            const nm = clean(name), fail = (why, tech) => ({ ok: false, nm, why, tech: tech ? clean(tech) : "" });
            if (!/^https:\/\/|^http:\/\/(?:localhost|127\.0\.0\.1)(?:[:\/]|$)/i.test(ep)) return fail("ที่อยู่ปลายทางต้องขึ้นต้นด้วย https://");
            if (/[^\x21-\x7E]/.test(key)) return fail("คีย์มีอักขระแปลกปน ให้คัดลอกคีย์จากเว็บของค่าย AI แล้ววางใหม่");
            const ac = typeof AbortController === "function" ? new AbortController() : null; let tm = 0;
            // จับเวลารวมตั้งแต่เชื่อมต่อจนอ่านคำตอบจบ
            const guard = new Promise((_, rej) => { tm = setTimeout(() => { rej(Object.assign(new Error("timeout"), { late: true })); try { if (ac) ac.abort(); } catch (e) {} }, LIM * 1000); });
            const post = async (url, headers, body) => { const r = await G.fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), ...(ac ? { signal: ac.signal } : {}) }); return { r, d: (await r.json().catch(() => ({}))) || {} }; };
            const msg = x => String((x.d.error && (x.d.error.message || x.d.error.status)) || x.r.statusText || "");
            const job = (async () => {
              if (sp.style === "gemini") return post(ep.replace("{model}", encodeURIComponent(mod)), { "x-goog-api-key": key }, { contents: [{ role: "user", parts: [{ text: "Reply OK" }] }], generationConfig: { maxOutputTokens: 64 } });
              if (sp.style === "anthropic") return post(ep, { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, { model: mod, max_tokens: 16, messages: [{ role: "user", content: "Reply OK" }] });
              const b = { model: mod, messages: [{ role: "user", content: "Reply OK" }] }, h = { "Authorization": `Bearer ${key}` };
              let x = await post(ep, h, { ...b, max_tokens: 256 });
              if (x.r.status === 400 && /max_tokens|max_completion_tokens/i.test(msg(x))) x = await post(ep, h, { ...b, max_completion_tokens: 256 });   // OpenAI รุ่นใหม่ใช้ชื่อพารามิเตอร์นี้
              return x;
            })();
            try {
              const x = await Promise.race([job, guard]), s = x.r.status, m = msg(x);
              if (x.r.ok) return { ok: true, nm, sec: ((Date.now() - t0) / 1000).toFixed(1) };
              const why = s === 429 ? "เชื่อมต่อถึงแล้ว แต่โควตาเต็มหรือเครดิตหมด รอสักครู่แล้วทดสอบใหม่ หรือตรวจยอดที่เว็บของค่าย AI"
                : s === 401 || s === 403 || /api.?key|unauthorized/i.test(m) ? "คีย์ใช้ไม่ได้ อาจคัดลอกมาไม่ครบ หมดอายุ หรือเลือกค่าย AI ไม่ตรงกับคีย์"
                : s === 402 ? "เครดิตของคีย์นี้หมด ตรวจยอดที่เว็บของค่าย AI"
                : s === 404 || /model/i.test(m) ? "ไม่พบรุ่น AI ที่เลือก ตรวจชื่อ Model แล้วบันทึกใหม่"
                : s >= 500 ? "ระบบของค่าย AI ขัดข้องชั่วคราว รอสักครู่แล้วทดสอบใหม่" : "ค่าย AI ไม่รับคำขอนี้";
              return fail(why, `HTTP ${s}${m ? " · " + m : ""}`);
            } catch (e) {
              return e && e.late ? fail(`ไม่ตอบกลับภายใน ${LIM} วินาที ตรวจอินเทอร์เน็ตแล้วทดสอบใหม่`) : fail("เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ต หรือเครือข่ายที่ใช้อาจปิดกั้นค่าย AI นี้", (e && e.message) || e);
            } finally { clearTimeout(tm); }
          };
          const L = [];
          if (cfg.apiKey) L.push({ role: "ค่ายหลัก", go: () => pingOne(cfg.provider, cfg.apiKey, cfg.model, cfg.customUrl) });
          if (cfg.backupApiKey) L.push({ role: "ค่ายสำรอง", go: () => pingOne(cfg.backupProvider, cfg.backupApiKey, cfg.backupModel, cfg.backupCustomUrl) });
          const t1 = Date.now();
          const draw = () => setOut(`<div role="status" style="padding:9px 11px;border-radius:10px;background:var(--tile);border:1px solid var(--line);display:flex;flex-direction:column;gap:6px;">${unsaved}${L.map(x => !x.res
            ? `<div style="color:var(--sub);">⏳ ${x.role}: กำลังทดสอบ... ${Math.floor((Date.now() - t1) / 1000)} วินาที (รอไม่เกิน ${LIM} วินาที)</div>`
            : x.res.ok ? line("var(--good,#15803d)", `✅ ${x.role}: ใช้งานได้ (${x.res.sec} วินาที)`, x.res.nm)
            : line(BAD, `❌ ${x.role}: ใช้งานไม่ได้`, `${x.res.why}<br>${x.res.nm}${x.res.tech ? ` · ${x.res.tech}` : ""}`)).join("")}</div>`);
          draw(); const iv = setInterval(() => { if (my !== aiTestNo) clearInterval(iv); else draw(); }, 1000);
          try { await Promise.all(L.map(async x => { try { x.res = await x.go(); } catch (e) { x.res = { ok: false, nm: "", why: "ทดสอบไม่สำเร็จ กดทดสอบใหม่อีกครั้ง", tech: "" }; } draw(); })); }
          finally { clearInterval(iv); }
        })();
        return true;
      }
      if (u.indexOf("satta7://aihubrun?") === 0) {
        const qs = new URLSearchParams(u.slice(u.indexOf("?") + 1));
        if ((qs.get("kind") || "qa") === "qa" && isChatBox(qs.get("box"))) { runChat(qs.get("q") || "", qs.get("box"), qs.get("force") === "1", qs.get("deep") === "1"); return true; }
        invokeAiHub(qs.get("kind") || "qa", qs.get("topic") || "", qs.get("q") || "", qs.get("box") || "", qs.get("force") === "1", qs.get("deep") === "1");
        return true;
      }
      if (u.indexOf("satta7://exportcsv") === 0) {
        const bundle = (typeof G !== "undefined" && G.__S7V6_LAST) ? G.__S7V6_LAST : null;
        if (!bundle || !bundle.byDom) {
          A.dialog({ title: "ไม่พบข้อมูลดวง", message: "กรุณาเปิดผังดวงก่อนส่งออก Validation Log", actions: ["ตกลง"], cancel: null });
          return true;
        }
        const HEADERS = [
          "รหัสเคส", "วันที่ลงทะเบียน", "สายโจทย์", "รหัส 3 ตัว (ว-ด-ป)",
          "ตรวจเวลาเกิด + 3 จุด", "อายุย่าง", "โจทย์คำถาม 1 ประโยค & 3 ดาวเป้าหมาย",
          "เส้นแบ่งเวลา (วันเกิด / ด.5)", "1. วัยจร + ปีจร", "2. ทักษาจร 3 ดาว",
          "3. รังสีดาว", "4. พับดวง อ.ศ. ดุสิต", "5. พื้นดวง + ด./ว.จร"
        ];
        const escC = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
        const today = new Date().toISOString().slice(0, 10);
        const rows = Object.keys(bundle.byDom).map((dom, idx) => {
          const r = bundle.byDom[dom].res, sc = r.scorecard, norm = r.input_normalized, cal = r.three_point_calibration;
          const code3 = `${norm.day_num}-${norm.month_num}-${norm.year_num}`;
          const calStr = `${norm.day_shifted ? "ถอยวัน <06:00" : "ปกติ"} · ปาก=${cal.pita_mouth.star} ใจ=${cal.phanthu_heart.star} วิถี=${cal.lapha_seat.star}`;
          const gm = r.month_transits.filter(m => (m.ql || m.quality) === "golden").map(m => "เดือน " + m.thai_month).join(", ") || "-";
          return [
            `C-${String(idx + 1).padStart(2, "0")}`,
            today,
            dom,
            code3,
            calStr,
            String(norm.age_ying),
            `${dom} · คะแนน ${sc.total_score}/10 (${sc.zone_label})`,
            `ปีจรเลข ${norm.transit_year_num} · เดือนทอง ${gm}`,
            `${sc.systems.s1_wai_and_year.score}/2`,
            `${sc.systems.s2_taksa_transit.score}/2`,
            `[${r.b59_rays.rays.join("-")}] (${sc.systems.s3_b59_rays.score}/2)`,
            `${sc.systems.s4_yearly_fold.score}/2`,
            `${sc.systems.s5_natal_and_timing.score}/2`
          ];
        });
        const csv = "\uFEFF" + [HEADERS.map(escC).join(",")].concat(rows.map(r => r.map(escC).join(","))).join("\r\n");
        if (A.exportFile) A.exportFile(`Satta7_Validation_Log_${today.replace(/-/g, "")}.csv`, csv);
        return true;
      }
      if (u.indexOf("satta7://aiprompt?") === 0) {
        const qs = new URLSearchParams(u.slice(u.indexOf("?") + 1));
        const dom = qs.get("dom") || "การงาน–ธุรกิจ";
        const bundle = (typeof G !== "undefined" && G.__S7V6_LAST) ? G.__S7V6_LAST : null;
        const entry = bundle && bundle.byDom ? (bundle.byDom[dom] || bundle.byDom["การงาน–ธุรกิจ"]) : null;
        if (entry && A.share) A.share(entry.systemPrompt + "\n\n" + DIRECT_RULE + "\n\n---\n" + entry.userPrompt);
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
            const i = await A.dialog({ title: "อัปเดตแอป", message: "ล้างแคช คุกกี้ และข้อมูลแอปที่เบราว์เซอร์เก็บไว้ แล้วโหลดรุ่นล่าสุดจากเว็บ\nเก็บดวงที่บันทึกไว้และ AI API Key ไว้ครบ · ธีมและขนาดตัวอักษรกลับเป็นค่าเริ่มต้น · ต้องต่อเน็ตอยู่", actions: ["🔄 อัปเดตเลย"], cancel: "ยกเลิก" });
            if (i !== 0) return;
          }
          keepOnlyCharts(st);
          if (A.refresh) await A.refresh(); else A.reload(); } },
    ];
    return { globals: { S7_AI_STORE: { get: getAiCfg, set: setAiCfg, clear: clearAiCfg }, FileManager, Timer, Script, Alert, WebView, ShareSheet }, nav, back, waitNext, html: () => HTML, exportData, importData, getAiCfg, setAiCfg, clearAiCfg, invokeAiSummary, invokeAiHub, _menu: HOST_MENU };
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
      const isAppMenu = Array.isArray(o.actions) && o.actions.length === 7 && String(o.title || "").indexOf("Satta7") >= 0;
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
        mkGrp("ดวงชะตาและการตั้งค่า", "dg3", [[0, "📜", "ดวงที่บันทึก"], [1, "⚙️", "ตั้งค่าแอปฯ"], [2, "ℹ️", "เกี่ยวกับ"]]);
        mkGrp("เอกสารและสำรองข้อมูล", "dg2", [[3, "📄", "บันทึกเป็น PDF"], [4, "⇧", "ส่งออกดวง"], [5, "⇩", "นำเข้าดวง"], [6, "🔄", "อัปเดตแอป"]]);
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
  // ตู้เซฟสำรองอัตโนมัติใน IndexedDB (ล็อกโหมดผู้ใช้ · PIN · API Key · รายชื่อดวง ไม่ให้หายเวลาอัปเดตแอปหรือเคลียร์แคช)
  const VAULT_KEYS = ["s7fs:/Documents/satta7/state.json", "s7fs:/Documents/satta7/ai_cfg.json", "s7fs:/Documents/satta7/profiles.json", "s7_ai_cfg_v1"];
  const AI_OLD = "s7_ai_cfg_v1", AI_NOW = "s7fs:/Documents/satta7/ai_cfg.json";
  const aiSession = (() => { try { const s = G.sessionStorage; s.setItem("s7t", "1"); s.removeItem("s7t"); return s; } catch (e) { return null; } })();
  // ขอให้เบราว์เซอร์ไม่ลบข้อมูลของแอปเองเมื่อพื้นที่เหลือน้อย (ไม่รองรับก็ข้าม)
  function keepStorage() { try { const s = G.navigator.storage; if (s && s.persist) Promise.resolve(s.persist()).catch(() => {}); } catch (e) {} }
  function vaultOpen() {
    return new Promise((res, rej) => {
      try {
        if (!G.indexedDB) return res(null);
        const rq = G.indexedDB.open("satta7_vault_v1", 1);
        rq.onupgradeneeded = () => { try { rq.result.createObjectStore("kv"); } catch (e) {} };
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  async function vaultBackup() {
    try {
      const db = await vaultOpen(); if (!db) return;
      const snap = {};
      VAULT_KEYS.forEach(k => { try { if (k === AI_OLD && store.getItem(AI_NOW)) return; const v = store.getItem(k); if (v !== null && v !== undefined) snap[k] = v; } catch (e) {} });
      if (!Object.keys(snap).length) return;
      await new Promise(res => {
        try {
          const tx = db.transaction("kv", "readwrite");
          tx.objectStore("kv").put(snap, "backup");
          tx.oncomplete = () => res(true);
          tx.onerror = () => res(false);
        } catch (e) { res(false); }
      });
    } catch (e) {}
  }
  async function vaultRestoreIfNeeded() {
    try {
      const db = await vaultOpen(); if (!db) return;
      const snap = await new Promise(res => {
        try {
          const tx = db.transaction("kv", "readonly");
          const rq = tx.objectStore("kv").get("backup");
          rq.onsuccess = () => res(rq.result || null);
          rq.onerror = () => res(null);
        } catch (e) { res(null); }
      });
      if (!snap || typeof snap !== "object") return;
      VAULT_KEYS.forEach(k => {
        try {
          if (k === AI_OLD && (snap[AI_NOW] || store.getItem(AI_NOW))) return;
          if (snap[k] && !store.getItem(k)) store.setItem(k, snap[k]);
        } catch (e) {}
      });
      if (store.getItem("s7fs:/Documents/satta7/profiles.json") || store.getItem("s7fs:/Documents/satta7/ai_cfg.json")) {
        try { store.setItem("s7dir:/Documents/satta7", "1"); } catch (e) {}
      }
    } catch (e) {}
  }
  // Auto-backup vault whenever user settings / API keys are saved or app boots
  try {
    vaultRestoreIfNeeded().then(() => vaultBackup());
    const _origSetItem = store.setItem && store.setItem.bind(store);
    if (_origSetItem && store === G.localStorage) {
      G.addEventListener("pagehide", () => { vaultBackup(); });
      G.addEventListener("visibilitychange", () => { if (D.visibilityState === "hidden") vaultBackup(); });
    }
  } catch (e) {}

  async function refreshApp() {
    await vaultBackup();
    clearCookies();
    try { const sw = G.navigator.serviceWorker, here = new URL("./", G.location.href).href;
      if (sw && sw.getRegistrations) { const rs = await sw.getRegistrations(); await Promise.all(rs.filter(r => !r.scope || r.scope.indexOf(here) === 0).map(r => r.unregister())); } } catch (e) {}
    try { if (G.caches) { const ks = await G.caches.keys(); await Promise.all(ks.filter(k => /^satta7-/.test(k)).map(k => G.caches.delete(k))); } } catch (e) {}
    try { await Promise.all(["./", "index.html", "host.js", "satta7.js", "version.json", "kb_core.json", "kb_lakna.json", "kb_intha.json", "kb_delta7.json", "kb_scorecard.json", "sw.js"].map(f => G.fetch(f, { cache: "reload" }).catch(() => null))); } catch (e) {}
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
  // ================= v5.6.3-r060: กำหนดเวลารอ AI · ยกเลิกได้ · สลับค่ายสำรอง · ข้อความผิดพลาดไม่เผยคีย์ =================
  const AI_T = { per: 45000, deep: 60000, main: 75000, mainBk: 40000, bk: 60000, slow: 12000, down: 120000 };
  const AI_FLY = {}, AI_DOWN = {};
  function aiErr(kind, status, detail) { const e = new Error(detail || kind); e.kind = kind; e.status = status || 0; return e; }
  function aiRedact(t, key) {
    let s = String(t == null ? "" : t); if (key) s = s.split(key).join("••••");
    return s.replace(/(?:gsk_|sk-ant-|sk-|AIza|AQ\.)[A-Za-z0-9_.\-*]{4,}/g, "••••").replace(/([?&]key=)[^&\s"]+/g, "$1••••");
  }
  function aiStop(run, why) {
    if (!run || run.stop) return; run.stop = why || "cancel";
    try { if (run.rej) run.rej(aiErr("cancel")); } catch (e) {}
    try { if (run.ac) run.ac.abort(); } catch (e) {}
  }
  // จับเวลาทั้งช่วงเชื่อมต่อและช่วงอ่านคำตอบ · เบราว์เซอร์ที่ไม่มี AbortController ก็ยังหมดเวลาได้
  async function aiFetch(run, url, init) {
    const left = run.until - Date.now();
    if (run.stop) throw aiErr("cancel"); if (left <= 0) throw aiErr("timeout");
    const ac = typeof AbortController === "function" ? new AbortController() : null; let tm = 0; run.ac = ac;
    const guard = new Promise((_, rej) => { run.rej = rej; tm = setTimeout(() => { rej(aiErr("timeout")); try { if (ac) ac.abort(); } catch (e) {} }, Math.min(left, run.per)); });
    const job = (async () => { const r = await G.fetch(url, ac ? { ...(init || {}), signal: ac.signal } : init); const d = await r.json().catch(() => ({})); return { r, d: d || {} }; })();
    try { return await Promise.race([job, guard]); } finally { clearTimeout(tm); run.ac = null; run.rej = null; }
  }
  async function aiWait(run, ms) {
    if (run.stop) throw aiErr("cancel"); run.until += ms; let tm = 0;
    try { await new Promise((ok, rej) => { run.rej = rej; tm = setTimeout(ok, ms); }); } finally { clearTimeout(tm); run.rej = null; }
  }
  const aiDownId = cfg => `${cfg.provider || "groq"}|${cfg.model || ""}|${String(cfg.apiKey || "").slice(-6)}`;
  function aiHttpErr(resp, data) {
    const st = resp.status, m = String((data && data.error && data.error.message) || resp.statusText || "");
    return aiErr(st === 429 ? "quota" : st === 401 || st === 403 || /api.?key.*(invalid|not valid|incorrect)|(invalid|incorrect).*api.?key|unauthorized/i.test(m) ? "auth" : st >= 500 ? "server" : st === 404 ? "model" : "other", st, m);
  }
  function aiKindOf(err) {
    if (err && err.kind) return err.kind;
    const m = String((err && err.message) || err);
    if ((err && err.name === "TypeError" && /fetch|load|network/i.test(m)) || /Failed to fetch|Load failed|NetworkError|network connection/i.test(m)) return "net";
    return "other";
  }
  // ข้อความสำหรับคนทั่วไปเป็นภาษาคนล้วน · โหมดนักพยากรณ์มีรายละเอียดทางเทคนิคต่อท้าย (ตัดคีย์ออกแล้ว)
  function aiErrText(err, isPro, isBk, key) {
    const T = {
      timeout: "ผู้ช่วย AI ตอบช้าเกินกำหนด จึงหยุดรอให้แล้ว", quota: "ผู้ช่วย AI มีผู้ใช้งานเต็มโควตาชั่วคราว รอสักครู่แล้วกดลองใหม่",
      net: "เชื่อมต่อผู้ช่วย AI ไม่ได้ ตรวจอินเทอร์เน็ตหรือเครือข่ายที่ใช้ แล้วกดลองใหม่", auth: "รหัสเชื่อมต่อผู้ช่วย AI ใช้ไม่ได้ อาจหมดอายุหรือไม่ตรงกับค่ายที่เลือก ตรวจได้ที่หน้าตั้งค่า",
      server: "ระบบของผู้ช่วย AI ขัดข้องชั่วคราว รอสักครู่แล้วกดลองใหม่", empty: "ผู้ช่วย AI ไม่ได้ส่งคำตอบกลับมา กดลองใหม่ได้เลย", model: "ผู้ช่วย AI รุ่นที่เลือกไว้ใช้ไม่ได้แล้ว เลือกรุ่นใหม่ได้ที่หน้าตั้งค่า",
      config: "การตั้งค่าผู้ช่วย AI ไม่ถูกต้อง ตรวจได้ที่หน้าตั้งค่า", other: "เรียกผู้ช่วย AI ไม่สำเร็จ กดลองใหม่ได้เลย"
    };
    const k = aiKindOf(err), d = aiRedact(err && err.message, key);
    return `⚠️ ${isBk ? "ลองทั้งค่ายหลักและค่ายสำรองแล้ว: " : ""}${T[k] || T.other}\n\nระหว่างนี้อ่านคำทำนายที่แอปคำนวณไว้ในหน้านี้ได้ตามปกติ`
      + (isPro ? `\n\nรายละเอียด: ${err && err.status ? `HTTP ${err.status} · ` : ""}${d === k ? T[k] : d.slice(0, 220)}` : "");
  }
  async function callAi(cfg, spec, dom, sysPrompt, usrPrompt, opts) {
    const o = { ...(opts || {}) }; if (!o._doc) o._doc = (pageWin && pageWin.document) || null;
    if (o._run) return callAiOnce(cfg, spec, dom, sysPrompt, usrPrompt, o);
    const id = o.flyId || o.boxId || "_", run = { stop: "", until: 0, per: AI_T.per, t0: Date.now() };
    aiStop(AI_FLY[id], "replace"); AI_FLY[id] = run;   // กดซ้ำหรือถามใหม่ในช่องเดิม → หยุดคำขอเก่า คำตอบเก่าไม่มาทับ
    run.slow = setTimeout(() => { try { if (run.stop || !pageWin || pageWin.document !== o._doc) return; const e = o._doc.getElementById(o.boxId).querySelector(".v6-ai-hd span:last-child"); if (e) e.textContent = "⏳ ใช้เวลานานกว่าปกติ รอต่อหรือกดยกเลิกได้"; } catch (e) {} }, AI_T.slow);
    try { return await callAiOnce(cfg, spec, dom, sysPrompt, usrPrompt, { ...o, _run: run }); }
    finally { clearTimeout(run.slow); if (AI_FLY[id] === run) delete AI_FLY[id]; }
  }
  // v5.6.3-r069: วาดคำตอบที่ได้มาแล้วกลับขึ้นจอ (ไม่ส่งอะไรให้ AI) และหยุดคำขอที่ค้างเมื่อล้างแชท
  const drawAi = (cfg, spec, text, o) => callAi(cfg, spec, "", "", "", { ...o, drawOnly: true, cache: { a: text }, cacheKey: "a" });
  const stopAi = id => aiStop(AI_FLY[id], "cancel");
  async function callAiOnce(cfg, spec, dom, sysPrompt, usrPrompt, opts) {
    const run = opts._run;
    const boxId = opts.boxId || "";
    const cache = opts.cache || {};
    const cacheKey = opts.cacheKey || "";
    const cleanKey = String(cfg.apiKey || "").replace(/^Bearer\s+/i, "").replace(/["'`\r\n\s\u200B-\u200D\uFEFF]+/g, "");
    let model = String(cfg.model || spec.model || "").trim();
    const rawUrl = (cfg.provider === "custom" && cfg.customUrl) ? String(cfg.customUrl).trim() : spec.url;

    const renderInline = async (htmlText, statusBadge, rawPlain) => {
      if (!boxId || !pageWin || !pageWin.document) return false;
      try {
        const doc = pageWin.document;
        if (doc !== opts._doc) return false;   // v5.6.3-r057: ผู้ใช้เปลี่ยนหน้าหรือเปลี่ยนดวงระหว่างรอ → ไม่วางคำตอบผิดดวง
        const targetEl = doc.getElementById(boxId);
        if (!targetEl) return false;
        const isPro = !!opts.isPro;
        const mode = opts.mode || "domain";
        const plain = rawPlain || htmlText;
        targetEl.classList.add("show");
        targetEl.innerHTML = "";
        const hd = doc.createElement("div"); hd.className = "v6-ai-hd";
        const t = doc.createElement("span"); t.textContent = opts.chat ? "ผู้ช่วย AI" : "คำตอบจาก AI — " + dom;
        const b = doc.createElement("span"); b.style.cssText = "font-size:.82em;opacity:.78;font-weight:500;"; b.textContent = statusBadge || "";
        hd.appendChild(t); hd.appendChild(b);

        const escH = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const fmtBody = (txt, kind) => {
          const safe = escH(txt).replace(/\n/g, "<br>");
          if (!isPro) return safe;
          const tone = kind === "good" ? "pos" : kind === "warn" ? "neg" : "neu";
          const evIc = tone === "pos" ? "✦" : tone === "neg" ? "⚡" : "🔎";
          return safe.replace(/\(([^()]{4,360})\)/g, (m, inner) => {
            if (!/(ดาว|ฐาน|ภพ|วัยจร|ปีจร|ศรีจร|กาลีจร|เดชจร|มนตรีจร|รังสี|พับดวง|คู่|อัตตะ|ตนุ|ปิตา|พันธุ|ลาภะ|กัมมะ|ปัตนิ|ธนัง|กดุมภะ|หลังคา|นักษัตร|อินทภาส|บาทจันทร์|ทักษา|เดือน(?:จังหวะดี|ที่ควรระวัง|ควรระวัง|เด่น|จร)|(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)\s*[๐-๙0-9]{4})/.test(inner)) return m;
            const cTone = /(กาลี|เสีย|คู่ศัตรู|พลัดพราก|หัก|ทอน|รั่ว|เดือน(?:ที่)?ควรระวัง)/.test(inner) ? "neg"
              : /(ศรี|เดช|มนตรี|คู่มิตร|คู่สมพล|จักรพรรดิ|โสฬส|อุปถัมภ์|หนุน|เดือน(?:จังหวะดี|เด่น))/.test(inner) ? "pos" : tone;
            return `<span class="v6-ev ${cTone}" data-pro="1">(${inner})</span>`;
          });
        };

        const bd = doc.createElement("div");
        const rawClean = String(htmlText || "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,3}\s*/gm, "").replace(/\*/g, "").trim();
        const blocks = rawClean.split(/\n\s*\n+/).map(x => x.trim()).filter(Boolean);
        if (blocks.length >= 2) {
          const parts = [];
          blocks.forEach((blk, idx) => {
            const m = /^([^:\n]{4,72}):\s+([\s\S]+)$/.exec(blk);
            if (idx === 0 && !m) {
              parts.push(`<div class="v6-lead"><div class="v6-lead-tag">สรุป</div><div>${fmtBody(blk, "lead")}</div></div>`);
            } else if (m) {
              const hTxt = m[1].trim(), b2 = m[2].trim();
              if (/^(กติกาสั้น|หลักคิดสั้น|วิธีรับมือ|สรุปกติกา|ตัวอย่างประโยค|วิธีสื่อสาร)/.test(hTxt)) {
                parts.push(`<div class="v6-rule"><div class="v6-pt-h"><span>📌</span><span>${escH(hTxt)}</span></div><div class="v6-pt-b">${fmtBody(b2, "rule")}</div></div>`);
              } else if (/(ระวัง|เสี่ยง|ข้อเสีย|ย้อนแย้ง|ติดขัด|จุดอ่อน|กดดัน|ปะทะ|รั่ว)/.test(hTxt)) {
                parts.push(`<div class="v6-pt warn"><div class="v6-pt-h"><span>⚠️</span><span>${escH(hTxt)}</span></div><div class="v6-pt-b">${fmtBody(b2, "warn")}</div></div>`);
              } else {
                parts.push(`<div class="v6-pt good"><div class="v6-pt-h"><span>✦</span><span>${escH(hTxt)}</span></div><div class="v6-pt-b">${fmtBody(b2, "good")}</div></div>`);
              }
            } else {
              parts.push(`<div class="v6-pt"><div class="v6-pt-b">${fmtBody(blk, "info")}</div></div>`);
            }
          });
          bd.innerHTML = `<div class="v6-tpl">${parts.join("")}</div>`;
        } else {
          bd.innerHTML = `<div class="v6-tpl"><div class="v6-lead">${fmtBody(rawClean, "lead")}</div></div>`;
        }

        const act = doc.createElement("div"); act.className = "v6-ai-act";
        const isLoad = /^(?:⏳|🔄|กำลัง)/.test(statusBadge || ""), isBad = statusBadge === "ผิดพลาด" || statusBadge === "ยกเลิกแล้ว";
        // v5.6.3-r069: แชทบอกขั้นตอนระหว่างรอ · คำตอบขึ้นหลังตรวจถ้อยคำครบแล้วเท่านั้น
        if (opts.chat) {
          targetEl.setAttribute("data-st", isLoad ? "load" : isBad ? "bad" : "done");
          if (isLoad) bd.innerHTML = `<ol class="aih-steps"><li class="ok">✓ เตรียมข้อมูลดวงแล้ว</li><li class="on">● ${/วิเคราะห์/.test(statusBadge) ? "กำลังรอคำตอบจาก AI" : escH(htmlText)}<span class="aih-sec" data-t0="${run.t0}"></span></li><li>○ ตรวจถ้อยคำก่อนแสดง</li></ol>`;
        }
        if (opts && Array.isArray(opts.quickChoices) && opts.quickChoices.length && statusBadge !== "กำลังวิเคราะห์..." && statusBadge !== "ผิดพลาด" && statusBadge !== "กำลังเรียงร้อยคำตอบ...") {
          const qrWrap = doc.createElement("div");
          qrWrap.style.cssText = "margin:8px 0 4px;padding:8px 10px;border-radius:10px;background:rgba(127,127,127,.07);";
          const qrTitle = doc.createElement("div");
          qrTitle.style.cssText = "font-size:.82em;font-weight:700;opacity:.85;margin-bottom:6px;";
          qrTitle.textContent = "🎯 อยากเจาะให้ตรงกับชีวิตจริงของคุณมากขึ้น? แตะเลือกได้เลย:";
          const qrRow = doc.createElement("div");
          qrRow.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;";
          opts.quickChoices.forEach(ch => {
            const btn = doc.createElement("a");
            btn.className = "v6-ai-btn";
            btn.style.cssText = "font-size:.82em;padding:5px 11px;border-radius:999px;text-decoration:none;display:inline-flex;align-items:center;";
            btn.textContent = ch.label;
            btn.href = ch.href;
            btn.addEventListener("click", () => {
              try {
                const qi = doc.getElementById("s7-aihub-q");
                if (qi && ch.qNext) qi.value = ch.qNext;
              } catch (_) {}
            });
            qrRow.appendChild(btn);
          });
          qrWrap.appendChild(qrTitle);
          qrWrap.appendChild(qrRow);
          bd.appendChild(qrWrap);
        }
        const copySafe = (txt, btn) => {
          const done = () => { btn.textContent = "✓ คัดลอกแล้ว"; setTimeout(() => { btn.textContent = "คัดลอก"; }, 1800); };
          const fb = () => {
            try {
              const ta = doc.createElement("textarea");
              ta.value = txt; ta.setAttribute("readonly", "");
              ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
              doc.body.appendChild(ta); ta.focus(); ta.select();
              try { ta.setSelectionRange(0, txt.length); } catch (e) {}
              doc.execCommand("copy"); ta.remove(); done();
            } catch (e) {}
          };
          try {
            const clip = (G.navigator && G.navigator.clipboard) || (navigator && navigator.clipboard);
            if (clip && typeof clip.writeText === "function") {
              clip.writeText(txt).then(done).catch(fb);
            } else { fb(); }
          } catch (e) { fb(); }
        };
        const bCopy = doc.createElement("button"); bCopy.type = "button"; bCopy.className = "v6-ai-btn"; bCopy.textContent = "คัดลอก";
        bCopy.onclick = () => copySafe(plain, bCopy);
        const bRe = doc.createElement("a"); bRe.className = "v6-ai-btn"; bRe.textContent = "วิเคราะห์ใหม่";
        bRe.href = opts.retryUrl || (mode === "why"
          ? ("satta7://aiwhy?box=" + encodeURIComponent(boxId) + "&force=1")
          : ("satta7://ai?dom=" + encodeURIComponent(dom) + "&mode=" + encodeURIComponent(mode) + "&box=" + encodeURIComponent(boxId) + "&force=1"));
        const bHide = doc.createElement("button"); bHide.type = "button"; bHide.className = "v6-ai-btn"; bHide.textContent = "ซ่อน";
        bHide.onclick = () => { targetEl.classList.remove("show"); };
        if (!isBad && opts && opts.expandBtn && opts.expandBtn.href) {
          const bExp = doc.createElement("a");
          bExp.className = "v6-ai-btn" + (opts.expandBtn.pri ? " pri" : "");
          if (opts.expandBtn.pri) bExp.style.cssText = "background:#8b5a2b;color:#ffffff;border-color:#784a20;font-weight:700;";
          bExp.textContent = opts.expandBtn.label;
          bExp.href = opts.expandBtn.href;
          act.appendChild(bExp);
        }
        // v5.6.3-r071: แชทตอนสำเร็จไม่แสดงปุ่ม "ขอคำตอบใหม่" เหลือ อธิบายเพิ่ม / คัดลอก (ตอนผิดพลาด/ยกเลิกยังมี ลองใหม่)
        let bRst = null;
        if (opts && opts.resetBtn && opts.resetBtn.href) {
          bRst = doc.createElement("a");
          bRst.className = "v6-ai-btn";
          bRst.textContent = opts.resetBtn.label;
          bRst.href = opts.resetBtn.href;
        }
        if (isBad) bRe.textContent = "ลองใหม่";
        if (isLoad) {
          act.textContent = "";
          const bStop = doc.createElement("button"); bStop.type = "button"; bStop.className = "v6-ai-btn"; bStop.textContent = "✕ ยกเลิก";
          bStop.onclick = () => aiStop(run, "cancel"); act.appendChild(bStop);
        } else {
          if (!isBad) act.appendChild(bCopy);
          if (!opts.chat || isBad) act.appendChild(bRe);
          if (isBad && opts._needSet) { const bSet = doc.createElement("a"); bSet.className = "v6-ai-btn"; bSet.textContent = "⚙️ หน้าตั้งค่า"; bSet.href = "satta7://settings"; act.appendChild(bSet); }
          if (!opts.chat) act.appendChild(bHide);
          if (!isBad && bRst) act.appendChild(bRst);
        }
        targetEl.appendChild(hd); targetEl.appendChild(bd); targetEl.appendChild(act);
        if (!opts.chat) try { targetEl.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (e) {}
        return true;
      } catch (e) { return false; }
    };

    if (!opts.force && cacheKey && cache[cacheKey]) {
      const inlined = await renderInline(cache[cacheKey], opts.drawOnly ? "" : "คำตอบเดิม", cache[cacheKey]);
      if (inlined) return { ok: true, cached: true, text: cache[cacheKey] };
    }

    if (opts.drawOnly) return { ok: false };
    let modalBody = null, ov = null;
    const inlinedLoading = await renderInline((opts && opts.isPro) ? `กำลังเรียก AI (${spec.label} · ${model}) สรุปคำทำนายเรื่อง ${dom}...` : `กำลังวิเคราะห์คำทำนายเรื่อง ${dom} ให้คุณ...`, "⏳ กำลังวิเคราะห์", "");
    const pageMoved = !!(opts._doc && (!pageWin || pageWin.document !== opts._doc));
    if (!inlinedLoading && !pageMoved) {
      ov = el("div", { style: "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;" });
      const box = el("div", { style: "background:#fff;color:#111;max-width:600px;width:100%;max-height:85vh;overflow:auto;border-radius:16px;padding:18px;font-family:system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35);" });
      modalBody = el("div", { style: "white-space:pre-wrap;font-size:.92rem;line-height:1.6;margin:10px 0;" }, [`กำลังเรียก AI (${spec.label}) สรุปคำทำนายเรื่อง ${dom}...`]);
      const btnClose = el("button", { style: "padding:8px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;cursor:pointer;", onclick: () => ov.remove() }, ["ปิด"]);
      const btnCopy = el("button", { style: "padding:8px 14px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;", onclick: () => { share(modalBody.textContent); } }, ["📋 คัดลอกคำทำนาย"]);
      box.append(el("h3", { style: "margin:0;font-size:1.05rem;" }, [`คำตอบจาก AI — ${dom}`]), modalBody, el("div", { style: "display:flex;gap:8px;justify-content:flex-end;" }, [btnCopy, btnClose]));
      ov.appendChild(box); D.body.appendChild(ov);
    }

    const showResult = async (txt, badge) => {
      if (inlinedLoading) await renderInline(txt, badge, txt);
      else if (modalBody) modalBody.textContent = txt;
    };

    // v5.6.3-r036: Automatic Failover ไปยังค่าย AI สำรอง (ไม่บังคับ) เมื่อค่ายหลักติด 429/413/5xx/คำตอบว่าง
    const BK_SPECS = {
      groq:   { label: "Groq (เร็วมาก · GPT-OSS 120B)", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", style: "openai" },
      openai: { label: "OpenAI (ChatGPT API · GPT-5.4 mini)", url: "https://api.openai.com/v1/chat/completions", model: "gpt-5.4-mini", style: "openai" },
      gemini: { label: "Google Gemini API (Gemini 3.5 Flash-Lite)", url: "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", model: "gemini-3.5-flash-lite", style: "gemini" },
      claude: { label: "Anthropic Claude API (Haiku 5.5)", url: "https://api.anthropic.com/v1/messages", model: "claude-haiku-5-5", style: "anthropic" },
      custom: { label: "Custom OpenAI-Compatible (OpenRouter ฟรี / DeepSeek)", url: "https://openrouter.ai/api/v1/chat/completions", model: "openrouter/free", style: "openai" }
    };
    let hasBackup = !!(cfg && String(cfg.backupApiKey || "").trim() && !(opts && opts._isBackup));
    const deepAsk = ((opts && opts.maxTokens) || 0) > 2400 || /เจาะลึก/.test(dom || "");
    run.per = deepAsk ? AI_T.deep : AI_T.per;
    run.until = Date.now() + (opts._isBackup ? AI_T.bk : hasBackup ? AI_T.mainBk : AI_T.main) + (deepAsk ? 20000 : 0);
    const tryBackup = async (reason, markDown) => {
      if (!hasBackup) return null;
      if (run.stop) throw aiErr("cancel");
      if (markDown) AI_DOWN[aiDownId(cfg)] = Date.now() + AI_T.down;   // ค่ายหลักเพิ่งล้ม: ๒ นาทีถัดไปเริ่มที่ค่ายสำรองเลย ไม่ต้องรอซ้ำ
      const bkProv = cfg.backupProvider || (cfg.provider === "gemini" ? "groq" : "gemini");
      const bkSpec = BK_SPECS[bkProv] || BK_SPECS.gemini;
      const bkCfg = {
        provider: bkProv,
        apiKey: String(cfg.backupApiKey || "").trim(),
        model: String(cfg.backupModel || "").trim(),
        customUrl: String(cfg.backupCustomUrl || "").trim()
      };
      await showResult(opts.isPro ? `🛡️ ค่ายหลักไม่พร้อม (${reason}) กำลังใช้ค่ายสำรอง (${bkSpec.label.split(" ")[0]})...` : "กำลังสลับไปใช้ผู้ช่วย AI สำรองให้คุณ โปรดรอสักครู่...", "🔄 สลับค่ายสำรอง");
      const bkMaxTok = (bkProv === "groq") ? Math.min((opts && opts.maxTokens) || 1800, 2400) : Math.max((opts && opts.maxTokens) || 2400, 2400);
      return await callAi(bkCfg, bkSpec, dom, sysPrompt, usrPrompt, { ...(opts || {}), _isBackup: true, force: true, maxTokens: bkMaxTok });
    };

    try {
      if (hasBackup && (AI_DOWN[aiDownId(cfg)] || 0) > Date.now()) {
        const b0 = await tryBackup("เพิ่งขัดข้องเมื่อครู่");
        if (b0 && (b0.ok || b0.cancelled)) return b0;
        delete AI_DOWN[aiDownId(cfg)]; run.until = Date.now() + AI_T.mainBk; run.bkTried = true; hasBackup = false;
      }
      if (!/^https:\/\/|^http:\/\/(?:localhost|127\.0\.0\.1)(?:[:\/]|$)/i.test(rawUrl)) throw aiErr("config", 0, "ที่อยู่ปลายทางต้องขึ้นต้นด้วย https://");
      if (/[^\x21-\x7E]/.test(cleanKey)) throw aiErr("config", 0, "API Key มีอักขระที่ไม่รองรับ กรุณาวางคีย์ใหม่");
      let resp, text = "";
      const histMsgs = (opts && Array.isArray(opts.history))
        ? opts.history.filter(m => m && (m.role === "user" || m.role === "assistant") && m.content)
        : [];
      const isModelErr = (st, msg) => st === 404 || st === 403 || /does not exist|not have access|not found|decommissioned|deprecated|shut down|invalid.*model/i.test(String(msg || ""));
      if (spec.style === "gemini") {
        let usedModel = model;
        const postGem = async (mName) => {
          const url = rawUrl.replace("{model}", encodeURIComponent(mName));   // r060: ส่งคีย์ใน header ไม่แนบใน URL
          const gemContents = [
            ...histMsgs.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content) }] })),
            { role: "user", parts: [{ text: usrPrompt }] }
          ];
          return await aiFetch(run, url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": cleanKey }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sysPrompt }] }, contents: gemContents, generationConfig: { maxOutputTokens: (opts && opts.maxTokens) || 1800, temperature: 0.35 } }) });
        };
        let { r: gemR, d: data } = await postGem(usedModel);
        resp = gemR;
        // ถ้ามีค่ายสำรองและชน 429 → สลับทันทีโดยไม่ต้องรอคิว!
        if (!resp.ok && resp.status === 429 && hasBackup) {
          return await tryBackup("โควตาเต็มชั่วคราว", true);
        }
        // v5.6.3-r034: Silent Auto-Queue & Retry on HTTP 429 สำหรับ Gemini (รอพ้นลิมิตต่อนาทีสูงสุด 2 รอบ · หยุดทันทีถ้าหมดโควตารายวัน)
        let gRetry = 0;
        while (!resp.ok && resp.status === 429 && gRetry < 2) {
          const gMsg = String((data && data.error && data.error.message) || "");
          if (/PerDay|RPD|daily/i.test(gMsg)) break;
          gRetry++;
          const gSec = /retry in\s+([0-9]+(?:\.[0-9]+)?)\s*s/i.exec(gMsg);
          const gHdr = Number(resp.headers && resp.headers.get && resp.headers.get("retry-after")) || 0;
          const gWait = Math.min(25000, Math.max(4000, Math.ceil((gSec ? parseFloat(gSec[1]) : (gHdr || (gRetry * 7))) * 1000) + 500));
          await showResult(`กำลังเรียงร้อยคำทำนายให้ครบถ้วนและตรงดวงที่สุด โปรดรอสักครู่ (ประมาณ ${Math.round(gWait / 1000)} วินาที)...`, "กำลังเรียงร้อยคำตอบ...");
          await aiWait(run, gWait);
          const gTry = await postGem(usedModel);
          resp = gTry.r; data = gTry.d;
        }
        if (!resp.ok && isModelErr(resp.status, data && data.error && data.error.message)) {
          const fallbacks = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash", "gemini-2.5-flash-lite"].filter(m => m !== usedModel);
          for (const fb of fallbacks) {
            const tryRes = await postGem(fb);
            resp = tryRes.r; data = tryRes.d;
            if (resp.ok || resp.status === 429) { usedModel = fb; break; }
          }
        }
        if (!resp.ok) throw aiHttpErr(resp, data);
        text = ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || []).filter(p => p && p.text && !p.thought).map(p => p.text).join("");
        model = usedModel;
      } else if (spec.style === "anthropic") {
        let usedModel = model;
        const postAnt = async (mName) => {
          const antMsgs = [
            ...histMsgs.map(m => ({ role: m.role, content: String(m.content) })),
            { role: "user", content: usrPrompt }
          ];
          return await aiFetch(run, rawUrl, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": cleanKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify({ model: mName, max_tokens: (opts && opts.maxTokens) || 1800, system: sysPrompt, messages: antMsgs }) });
        };
        let { r: antR, d: data } = await postAnt(usedModel);
        resp = antR;
        if (!resp.ok && isModelErr(resp.status, data && data.error && data.error.message)) {
          const fallbacks = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-haiku-4-5"].filter(m => m !== usedModel);
          for (const fb of fallbacks) {
            const tryRes = await postAnt(fb);
            resp = tryRes.r; data = tryRes.d;
            if (resp.ok || resp.status === 429) { usedModel = fb; break; }
          }
        }
        if (!resp.ok) throw aiHttpErr(resp, data);
        text = (Array.isArray(data.content) ? data.content : []).filter(c => c && c.type === "text" && c.text).map(c => c.text).join("\n");
        model = usedModel;
      } else {
        const isGroq = (cfg.provider === "groq") || /api\.groq\.com/i.test(rawUrl);
        const isOpenAi = (cfg.provider === "openai") || /api\.openai\.com/i.test(rawUrl);
        const maxTok = (opts && opts.maxTokens) || 1800;
        let usedModel = model;
        const postOai = async (mName, useMaxCompletion, omitTemp, compactMode, omitReason) => {
          const msgsUse = compactMode ? [] : histMsgs;
          const sysUse = compactMode ? String(sysPrompt || "").slice(0, 3200) : sysPrompt;
          const usrUse = compactMode ? String(usrPrompt || "").slice(0, 5200) : usrPrompt;
          const tokUse = compactMode ? Math.min(maxTok, 1500) : maxTok;
          const oaiMsgs = [
            { role: "system", content: sysUse },
            ...msgsUse.map(m => ({ role: m.role, content: String(m.content) })),
            { role: "user", content: usrUse }
          ];
          const payload = { model: mName, messages: oaiMsgs };
          if (!omitTemp) payload.temperature = 0.35;
          if (!omitReason && isGroq && /gpt-oss/i.test(mName)) payload.reasoning_effort = "low";
          if (useMaxCompletion) payload.max_completion_tokens = tokUse; else payload.max_tokens = tokUse;
          return await aiFetch(run, rawUrl, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${cleanKey}` }, body: JSON.stringify(payload) });
        };
        const callWithCompat = async (mName, compactMode) => {
          const preferMaxComp = isOpenAi && /^gpt-5|^o[1-9]/i.test(mName);
          let res = await postOai(mName, preferMaxComp, false, !!compactMode, false);
          const errMsg = (res.d && res.d.error && res.d.error.message) || "";
          if (!res.r.ok && res.r.status === 400 && /max_tokens|max_completion_tokens|temperature|reasoning_effort/i.test(errMsg)) {
            const needMaxComp = /max_completion_tokens/i.test(errMsg) ? true : (/max_tokens/i.test(errMsg) ? !preferMaxComp : preferMaxComp);
            res = await postOai(mName, needMaxComp, /temperature/i.test(errMsg), !!compactMode, /reasoning_effort/i.test(errMsg));
          }
          return res;
        };
        let { r: oaiR, d: data } = await callWithCompat(usedModel, false);
        resp = oaiR;
        if (!resp.ok && (resp.status === 413 || /Request too large|tokens per minute|TPM/i.test(String((data && data.error && data.error.message) || "")))) {
          if (hasBackup) return await tryBackup("พรอมต์เกินเพดานต่อนาทีของค่ายหลัก");
          const retryRes = await callWithCompat(usedModel, true);
          resp = retryRes.r; data = retryRes.d;
        }
        if (!resp.ok && resp.status === 429 && hasBackup) {
          return await tryBackup("โควตาเต็มชั่วคราว", true);
        }
        // v5.6.3-r029: Silent Auto-Queue & Retry on HTTP 429 (รอพ้นลิมิตเบื้องหลังแล้วส่งซ้ำอัตโนมัติสูงสุด 2 รอบ)
        let qRetry = 0;
        while (!resp.ok && resp.status === 429 && qRetry < 2) {
          const m429 = String((data && data.error && data.error.message) || "");
          if (/tokens per day|TPD|daily/i.test(m429)) break; // โควตารายวันหมดจริง → หยุดรอ
          qRetry++;
          const secMatch = /try again in\s+([0-9]+(?:\.[0-9]+)?)\s*s/i.exec(m429);
          const hdrWait = Number(resp.headers && resp.headers.get && resp.headers.get("retry-after")) || 0;
          const waitSec = Math.min(28, Math.max(5, Math.ceil((secMatch ? Number(secMatch[1]) : hdrWait || 11) + 1.5)));
          await showResult(`กำลังเรียงร้อยคำทำนายให้ครบถ้วนและตรงดวงที่สุด โปรดรอสักครู่ (ประมาณ ${waitSec} วินาที)...`, "กำลังเรียงร้อยคำตอบ...");
          await aiWait(run, waitSec * 1000);
          const retry429 = await callWithCompat(usedModel, qRetry >= 2);
          resp = retry429.r; data = retry429.d;
        }
        if (!resp.ok && isModelErr(resp.status, data && data.error && data.error.message)) {
          let fallbacks = [];
          if (isGroq) {
            fallbacks = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"].filter(m => m !== usedModel);
            try {
              const md = (await aiFetch(run, "https://api.groq.com/openai/v1/models", { headers: { "Authorization": `Bearer ${cleanKey}` } })).d;
              if (md && Array.isArray(md.data)) {
                md.data.map(x => x && x.id).filter(id => id && !/whisper|guard|orpheus|tts|embed|safeguard|prompt-guard/i.test(id)).forEach(id => {
                  if (id !== usedModel && !fallbacks.includes(id)) fallbacks.push(id);
                });
              }
            } catch (e) { if (e && e.kind) throw e; }
          } else if (isOpenAi) {
            fallbacks = ["gpt-5.4-mini", "gpt-5.4-nano", "gpt-4o-mini"].filter(m => m !== usedModel);
          }
          for (const fb of fallbacks) {
            const tryRes = await callWithCompat(fb);
            resp = tryRes.r; data = tryRes.d;
            if (resp.ok || resp.status === 429) { usedModel = fb; break; }
          }
        }
        if (!resp.ok) throw aiHttpErr(resp, data);
        let rawContent = String(data.choices?.[0]?.message?.content || "").trim();
        // v5.6.3-r035: ดักเคส Reasoning Model ใช้ Token ในช่อง reasoning จน content ว่าง → ลองโมเดลสำรองอัตโนมัติ ห้ามพิมพ์ Raw JSON ออกหน้าจอเด็ดขาด
        if (!rawContent && isGroq) {
          const emptyFb = ["qwen/qwen3.8-27b", "openai/gpt-oss-20b"].filter(m => m !== usedModel);
          for (const fb of emptyFb) {
            const rFb = await callWithCompat(fb, false);
            if (rFb.r.ok) {
              const cFb = String(rFb.d?.choices?.[0]?.message?.content || "").trim();
              if (cFb) { rawContent = cFb; usedModel = fb; break; }
            }
          }
        }
        text = rawContent;
        model = usedModel;
      }
      if (opts && typeof opts.sanitize === "function") text = opts.sanitize(text);
      if (!String(text || "").trim()) throw aiErr("empty");
      if (run.stop) throw aiErr("cancel");
      if (cacheKey) cache[cacheKey] = text;
      if (!opts._isBackup) delete AI_DOWN[aiDownId(cfg)];
      const provBadge = opts.isPro ? `${opts._isBackup ? "🛡️ สำรอง: " : ""}${spec.label.split(" ")[0]} · ${model}` : (opts._isBackup ? "✓ ตอบโดยผู้ช่วยสำรอง" : "✓ พร้อมอ่าน");
      await showResult(text, provBadge);
      return { ok: true, text, ...(opts._isBackup ? { backup: true } : {}) };
    } catch (err) {
      const kind = run.stop ? "cancel" : aiKindOf(err);
      if (kind === "cancel") {
        if (run.stop !== "replace") await showResult("ยกเลิกการเรียกผู้ช่วย AI แล้ว กดลองใหม่ได้ทุกเมื่อ", "ยกเลิกแล้ว");
        return { ok: false, cancelled: true };
      }
      if (hasBackup && !run.bkTried) {
        try { const bk = await tryBackup({ timeout: "ตอบช้าเกินกำหนด", quota: "โควตาเต็ม", net: "เชื่อมต่อไม่ได้", auth: "คีย์ใช้ไม่ได้", server: "ระบบขัดข้อง", empty: "ไม่ส่งคำตอบ", model: "รุ่นใช้ไม่ได้" }[kind] || "ไม่สำเร็จ", kind !== "empty" && kind !== "other"); if (bk) return bk; }
        catch (e2) { if (run.stop) return { ok: false, cancelled: true }; }
      }
      opts._needSet = kind === "auth" || kind === "config" || kind === "model";
      await showResult(aiErrText(err, !!opts.isPro, !!opts._isBackup || !!run.bkTried, cleanKey), "ผิดพลาด");
      return { ok: false, reason: kind, status: err && err.status || 0 };
    }
  }
  const H = createHost({ store, render, evalPage, dialog, askImport, exportFile, share, print: printPage, refresh: refreshApp, callAi, drawAi, stopAi, redact: aiRedact, session: aiSession, noStore: !!G.__S7_NOSTORE, persist: keepStorage, vault: () => vaultBackup(), reload: () => G.location.reload() });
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
