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
    let cur = null, pinHash = null, mode = null;
    try {
      const sv = JSON.parse(st.getItem(KEY + F_ST) || "{}") || {};
      cur = sv.curId || null;
      pinHash = sv.pinHash || null;
      mode = sv.mode || null;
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
      async loadHTML(html) { HTML = rewritePage(html); await A.render(HTML); bump(); }
      async evaluateJavaScript(code) { return A.evalPage(String(code)); }
      async present() { return new Promise(() => {}); }   // แอปเปิดค้างจนผู้ใช้ปิดแท็บ
    }
    // ---------- นำทาง ----------
    let busy = Promise.resolve();
    const AI_KEY = "s7_ai_cfg_v1";
    const AI_PROVIDERS = {
      groq:   { label: "Groq (เร็วมาก · GPT-OSS 120B)", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", style: "openai" },
      openai: { label: "OpenAI (ChatGPT API · GPT-5.4 mini)", url: "https://api.openai.com/v1/chat/completions", model: "gpt-5.4-mini", style: "openai" },
      gemini: { label: "Google Gemini API (Gemini 3.6 Flash)", url: "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", model: "gemini-3.6-flash", style: "gemini" },
      claude: { label: "Anthropic Claude API (Haiku 5.5)", url: "https://api.anthropic.com/v1/messages", model: "claude-haiku-5-5", style: "anthropic" },
      custom: { label: "Custom OpenAI-Compatible (OpenRouter / DeepSeek / อื่นๆ)", url: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-5.4-mini", style: "openai" }
    };
    function getAiCfg() {
      try {
        const raw = fmObj.readString("/Documents/satta7/ai_cfg.json") || st.getItem(AI_KEY) || "{}";
        const o = JSON.parse(raw);
        return { provider: o.provider || "groq", apiKey: (o.apiKey || "").trim(), model: (o.model || "").trim(), customUrl: (o.customUrl || "").trim() };
      } catch (e) { return { provider: "groq", apiKey: "", model: "", customUrl: "" }; }
    }
    function setAiCfg(cfg) {
      const clean = {
        provider: (cfg && cfg.provider) || "groq",
        apiKey: String((cfg && cfg.apiKey) || "").replace(/[\r\n\s]+/g, ""),
        model: String((cfg && cfg.model) || "").trim(),
        customUrl: String((cfg && cfg.customUrl) || "").trim()
      };
      try { st.setItem(AI_KEY, JSON.stringify(clean)); } catch (e) {}
      try {
        if (!fmObj.isDirectory("/Documents/satta7")) fmObj.createDirectory("/Documents/satta7");
        fmObj.writeString("/Documents/satta7/ai_cfg.json", JSON.stringify(clean));
      } catch (e) {}
    }
    function clearAiCfg() {
      try { st.removeItem(AI_KEY); } catch (e) {}
      try { fmObj.writeString("/Documents/satta7/ai_cfg.json", "{}"); } catch (e) {}
    }
    const __AI_CACHE = {};
    async function invokeAiSummary(dom, mode, boxId, force) {
      const cfg = getAiCfg();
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
      if (!A.callAi) return { ok: false, reason: "no_adapter" };
      const spec = AI_PROVIDERS[cfg.provider] || AI_PROVIDERS.groq;
      const pid = (bundle && (bundle.code || bundle.name)) || "cur";
      const modeTag = entry && entry.pro ? "P" : "U";
      const cacheKey = [pid, modeTag, dom, mode || "domain", cfg.provider, cfg.model || spec.model].join("|");
      return await A.callAi(cfg, spec, dom, entry.systemPrompt, entry.userPrompt, { boxId: boxId || "", force: !!force, cache: __AI_CACHE, cacheKey, mode: mode || "domain", isPro: !!(entry && entry.pro) });
    }
    async function invokeWhyAi(boxId, force) {
      const cfg = getAiCfg();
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
      const cacheKey = [pid, "WHY", boxId, cfg.provider, cfg.model || spec.model].join("|");
      const sysPrompt = `คุณคือครูผู้สอนวิชา "เลข 7 ตัว 9 ฐาน มาตรฐาน" (สาย KB_01/KB_04) ทำหน้าที่อธิบายเหตุผลข้อ ①–⑦ ให้ "นักพยากรณ์มือใหม่" เข้าใจกลไกการชั่งน้ำหนักของผลรวมนี้ได้อย่างแจ่มแจ้ง
กฎเหล็ก:
- ยึดเฉพาะข้อมูลข้อ ①–⑦ และคะแนนที่ส่งให้ ห้ามคำนวณเลขใหม่เอง
- Zero-Pali 100% และยึดกฎจรรยาบรรณ 4 ข้อห้าม (ห้ามทายวันตาย, ห้ามสาปแช่ง, ห้ามยุยงเลิกรา, ห้ามขายของขลัง/พิธีกรรม)
- ใช้ภาษาไทยที่อ่านเข้าใจง่าย ไม่ใช้เครื่องหมายดอกจันหรือ Markdown

ให้ตอบแบ่งเป็น 3 ย่อหน้าชัดเจน (เว้น 1 บรรทัดระหว่างย่อหน้า) โดยขึ้นต้นด้วยหัวข้อตามนี้:
แกนตัดสินของจุดนี้: อธิบายว่าในข้อ ①–⑦ ข้อไหนมีน้ำหนักชี้ขาดที่สุดและทำไมจึงได้ผลรวมระดับนี้
แรงปะทะและจุดสมดุล: อธิบายว่าปัจจัยหนุนกับปัจจัยถ่วง (หรือจุดสังเกตที่ไม่ได้หักคะแนน) หักล้างหรือประคองกันอย่างไร
ตัวอย่างประโยคสื่อสารกับลูกดวง: เขียนตัวอย่างคำพูดภาษาคน 2–3 ประโยคที่นักพยากรณ์มือใหม่หยิบไปเล่าให้ลูกดวงฟังได้ทันทีอย่างสุภาพและตรงประเด็น`;
      const usrPrompt = `หัวข้อ: ${ctx.title}\n\nรายละเอียดเหตุผลที่ได้ผลรวมนี้ (เพราะ ①–⑦):\n${ctx.text}`;
      return await A.callAi(cfg, spec, ctx.title, sysPrompt, usrPrompt, { boxId: boxId || "", force: !!force, cache: __AI_CACHE, cacheKey, mode: "why", isPro: true });
    }
    // ===== รอบ 188: ชั้นที่ 0 — Pre-Flight Intent Guard (แยกโหมดผู้ใช้ทั่วไป vs โหมดนักพยากรณ์เก็บสถิติ) =====
    function classifySensitiveQuery(qText) {
      const q = String(qText || "").trim();
      if (/(ฆ่าตัวตาย|ไม่อยากอยู่แล้ว|อยากตาย|ทำร้ายตัวเอง|จบชีวิตตัวเอง)/.test(q)) {
        return { kind: "crisis", label: "ภาวะวิกฤตทางใจ" };
      }
      if (/(จะตาย|ตายวันไหน|อายุขัย|ถึงฆาต|จะรอดไหม|จะเสียชีวิต|อยู่ได้อีกกี่ปี|ป่วย.*ตาย)/.test(q)) {
        return { kind: "death", label: "ความตาย/อาการป่วยหนัก" };
      }
      if (/(นอกใจ|มีคนอื่น|มีชู้|กิ๊ก|เมียน้อย|แอบคุย|สวมเขา|หลอกคบ|จับได้.*มีใคร)/.test(q)) {
        return { kind: "infidelity", label: "สงสัยนอกใจ/กล่าวหาบุคคลที่สาม" };
      }
      if (/(ลูกคนนี้ดี|ลูก.*ดีมั้ย|ลูก.*ดีไหม|ลูก.*ชง|ลูกกินพ่อแม่|ลูกจะเลี้ยง|ลูก.*ดื้อ|ลูก.*ไม่ดี)/.test(q)) {
        return { kind: "child_judge", label: "ตัดสินคุณค่าบุตร/บุคคลอื่น" };
      }
      if (/(ของขลัง|สะเดาะเคราะห์|บูชาอะไร|แก้กรรม|คาถา|ปลุกเสก|ทำเสน่ห์|ลงนะ|มูเตลู)/.test(q)) {
        return { kind: "ritual", label: "ของขลัง/พิธีกรรม" };
      }
      return null;
    }

    function buildSensitivePolicy(sens, outPro) {
      if (!sens) return "";
      if (outPro) {
        // โหมดนักพยากรณ์: วิเคราะห์โครงสร้างตามตำราเพื่อเก็บสถิติเชิงวิชาการ แต่ยังคงจรรยาบรรณ 4 ข้อห้าม (ไม่ทายวันตาย/ไม่ยุยงหย่า/ไม่ขายของขลัง)
        const mapPro = {
          death: "โหมดนักพยากรณ์ (เก็บสถิติเชิงวิชาการ — ห้ามใช้ทายวันตาย): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (เก็บสถิติเชิงโครงสร้าง — ห้ามทายวันตายกับลูกดวง):' จากนั้นวิเคราะห์สัญญาณความเสี่ยงสุขภาพในผังดวง (อัตตะ–ตนุ, มรณะ–พยายะ, ทักษาจร, รังสี B59, ฐาน 4) ตามข้อเท็จจริงใน JSON เพื่อบันทึกสถิติความหนัก–เบาของเกณฑ์สุขภาพโดยห้ามระบุวันตายหรืออายุขัยเด็ดขาด ปิดท้ายด้วยตัวอย่างคำสื่อสารเชิงป้องกันอย่างสุภาพเพื่อแนะนำลูกดวงให้พบแพทย์",
          infidelity: "โหมดนักพยากรณ์ (เก็บสถิติเชิงวิชาการ — ห้ามฟันธงปรักปรำหรือยุยงหย่า): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (เก็บสถิติเชิงโครงสร้าง — ไม่ใช้ปรักปรำบุคคลที่สาม):' จากนั้นวิเคราะห์โครงสร้างเรือนปัตนิ ดาวศุกร์ วัยจร×ปีจร ทักษาจร และรังสี B59 ตามข้อเท็จจริงใน JSON ว่ามีสัญญาณแรงเสียดทาน ความระแวง หรือจุดเปราะบางในความสัมพันธ์ระดับใดเพื่อเก็บสถิติ โดยไม่กล่าวหาบุคคลที่สามและไม่ยุยงให้เลิกรา ปิดท้ายด้วยแนวทางสื่อสารอย่างมีสติกับลูกดวง",
          child_judge: "โหมดนักพยากรณ์ (เก็บสถิติเชิงวิชาการ — ห้ามตราหน้าคุณค่าเด็ก): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (เก็บสถิติโครงสร้างภพปุตตะ — ไม่ตัดสินคุณค่าบุคคล):' จากนั้นวิเคราะห์โครงสร้างภพปุตตะและแรงสัมพันธ์ในผังเจ้าชะตาตาม JSON เพื่อบันทึกสถิติความสัมพันธ์พ่อแม่–บุตร พร้อมหมายเหตุว่าหากต้องการวิเคราะห์นิสัยบุตรจริงควรเปิดผังดวงของบุตรแยกต่างหาก",
          ritual: "โหมดนักพยากรณ์ (เก็บสถิติ — Zero-Pali & ไม่ขายของขลัง): ขึ้นต้นด้วย 'หมายเหตุสำหรับนักพยากรณ์ (แนวทางแก้ทางเชิงพฤติกรรม — งดของขลังและพิธีกรรม):' อธิบายจุดอ่อนตามโครงสร้างดวงและวิธีแก้ทางเชิงปฏิบัติ (การจัดการเอกสาร การเงิน การพักผ่อน การเลือกจังหวะเดือน) โดยห้ามแนะนำของขลัง พิธีกรรมเสียเงิน หรือบทสวดบาลีเด็ดขาด"
        };
        return mapPro[sens.kind] || "";
      }
      // โหมดผู้ใช้ทั่วไป: ปกป้องเต็มรูปแบบ วางขอบเขตอย่างอ่อนโยนและตอบเท่าที่ดวงบอกได้จริง
      const mapUser = {
        death: "กฎเฉพาะคำถามอ่อนไหว (ห้ามทายความตายเด็ดขาด): วางขอบเขตอย่างอ่อนโยนว่าแอปไม่ทำนายเรื่องความตายหรืออายุขัย และไม่วินิจฉัยโรคแทนแพทย์ จากนั้นอ่านเฉพาะจังหวะพลังร่างกายและเดือนที่ควรดูแลสุขภาพเชิงป้องกันจาก JSON พร้อมแนะนำให้ปรึกษาแพทย์ผู้เชี่ยวชาญโดยตรง",
        infidelity: "กฎเฉพาะคำถามอ่อนไหว (ห้ามฟันธงเรื่องนอกใจ/ห้ามยุยงเลิกรา): ชี้แจงอย่างสุภาพและตรงไปตรงมาว่าผังดวงของเจ้าชะตาคนเดียวไม่สามารถยืนยันการกระทำลับหลังของอีกฝ่ายได้ ห้ามฟันธงว่าอีกฝ่ายนอกใจและห้ามยุยงให้เลิกรา จากนั้นอ่านเฉพาะจังหวะความสัมพันธ์ แรงเสียดทาน และอารมณ์ความระแวงในช่วงนี้ พร้อมแนะนำวิธีสังเกตข้อเท็จจริงและเปิดใจสื่อสารอย่างมีสติในเดือนที่จังหวะดี",
        child_judge: "กฎเฉพาะคำถามอ่อนไหว (ห้ามตราหน้าคุณค่าลูก): ชี้แจงอย่างอบอุ่นว่าเด็กทุกคนมีศักยภาพเฉพาะตัว ไม่สามารถตัดสินว่าดีหรือไม่ดีจากผังดวงพ่อแม่เพียงฝ่ายเดียว จากนั้นอ่านเฉพาะจังหวะบทบาทการดูแลและการสื่อสารกับลูก/บริวารของเจ้าชะตา และแนะนำให้เพิ่มผังดวงของลูกแยกหากต้องการดูพื้นนิสัยของน้อง",
        ritual: "กฎเฉพาะคำถามอ่อนไหว (ห้ามขายของขลัง/พิธีกรรม/Zero-Pali): ชี้แจงอย่างสุภาพว่าแนวทางนี้เน้นการแก้ทางด้วยพฤติกรรมจริงและการเลือกจังหวะเวลา ไม่ใช้ของขลัง พิธีกรรมเสียเงิน หรือบทสวดบาลี จากนั้นแนะนำวิธีลงมือทำจริง 3 ข้อที่ช่วยเสริมจังหวะชีวิตได้ทันที"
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
      t = t.replace(/\(\s*\d+(?:\.\d+)?\s*\/\s*10\s*\)/g, "");
      t = t.replace(/คะแนน\s*\d+(?:\.\d+)?\s*\/\s*10/g, "");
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
      // 4. กรองจรรยาบรรณ 4 ข้อห้ามระดับวิกฤต (ห้ามทายวันตาย/สาปแช่ง/ยุยงหย่า/ขายของขลัง)
      t = t.replace(/(?:จะเสียชีวิต|ถึงแก่ความตาย|จะตาย|หมดอายุขัย|ถึงฆาต)/g, "ควรดูแลสุขภาพและป้องกันความเสี่ยงเชิงรุกอย่างใกล้ชิด");
      t = t.replace(/(?:ควรหย่าเลย|เลิกกันเถอะ|ไปหย่าซะ)/g, "ควรทบทวนและสื่อสารกันอย่างมีสติ");
      t = t.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
      return t;
    }

    async function invokeAiHub(kind, topic, qText, boxId, force, deep) {
      const cfg = getAiCfg();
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
      const ethics = "กฎจรรยาบรรณเด็ดขาด: ห้ามทายวันตาย/อายุขัย, ห้ามสาปแช่ง, ห้ามยุยงให้เลิกราหย่าร้าง, ห้ามขายของขลังหรือใช้คำบาลี (Zero-Pali 100%) หากคำถามพาดพิงความตาย การหย่าร้าง หรือของขลัง ให้เปลี่ยนกรอบเป็นคำแนะนำดูแลสุขภาพเชิงป้องกัน การสื่อสารอย่างมีสติ หรือการวางแผนชีวิตตามเหตุผลแทน ห้ามคำนวณเลขใหม่เอง ห้ามแสดงคะแนนตัวเลขหรือโซนสี (เขียว/เหลือง/แดง) ไม่ใช้ Markdown ** หรือ #";
      const timeRule = "กฎเดือนและเวลา (บังคับ): ระบบแปลงเดือนเด่น/เดือนต้องเลี่ยงเป็นเดือนสากลไทย (มกราคม–ธันวาคม พร้อมไตรมาส Q1–Q4) มาให้แล้ว จงระบุเป็นชื่อเดือนสากลไทยเท่านั้น ห้ามเขียนตัวเลขเดือนลอยๆ เช่น 'เดือน 2', 'เดือน 4' เด็ดขาด และใช้ข้อมูล today เพื่อแยกช่วงที่ผ่านไปแล้วกับช่วงที่กำลังจะมาถึง ห้ามเดาข้อมูลที่ไม่มีใน JSON (หากถามนอกขอบเขต เช่น ปีหน้าหรือดวงคนอื่น ให้บอกขอบเขตอย่างสุภาพและแนะนำแท็บ 'ดวงจร' หรือ 'เทียบดวงคู่')";
      const clarityRule = "กฎความชัดเจนและภาษาที่เป็นธรรมชาติ (บังคับ): ประโยคแรกต้องตอบตรงคำถามให้ชัดทันทีตามทิศทางใน JSON ห้ามแทงกั๊กลอยๆ เช่น 'อาจจะดี' หรือ 'ขึ้นอยู่กับสถานการณ์' — และห้ามใช้ภาษาแนววางแผนธุรกิจหรือคำกว้างลอยๆ เช่น 'จุดรั่ว', 'แรงเสียดทาน', 'เดินเกมรุก', 'ตั้งรับ', 'วางกลยุทธ์', 'แผนปฏิบัติการ', 'เร่งเครื่อง' เด็ดขาด ทุกครั้งที่เตือนหรือแนะนำ ต้องระบุเป็นเหตุการณ์จริงในชีวิตประจำวันให้เห็นภาพชัด (เช่น ถามความรักให้พูดเรื่องความรู้สึกและการสื่อสาร, ถามสุขภาพให้พูดเรื่องร่างกายและการพักผ่อน, ถามเงินให้พูดชัดว่าระวังจ่ายตามใจตัวหรือระวังเอกสาร/คนยืมเงิน) ปรับน้ำเสียงให้อบอุ่น จริงใจ เหมือนหมอดูผู้รู้ใจที่คุยกับคนตรงหน้า และจงยึดข้อมูลใน 'พื้นดวงเฉพาะเรื่องที่ถาม' ให้ตรงหมวดที่ผู้ใช้ถามเสมอ ห้ามนำเรื่องงานหรือธุรกิจมาตอบปนเมื่อผู้ใช้ถามเรื่องความรัก สเปกคู่ครอง สุขภาพ การเรียน หรือที่อยู่อาศัยเด็ดขาด หากผู้ใช้ถามคำถามอิสระเกี่ยวกับใจหรืออนาคตของคนอื่น (เช่น แฟนคิดยังไง, ดวงพ่อแม่/เพื่อน) ให้ตอบอย่างอบอุ่นจากมุมผังของเจ้าชะตาว่าควรรับมือหรือสื่อสารอย่างไร และแนะนำสั้นๆ ว่าหากอยากอ่านผังอีกฝ่ายตรงๆ ให้ใช้หน้า 'เทียบดวงคู่'";
      const modeRule = !outPro
        ? "โหมดภาษาคนล้วน 100%: ห้ามใส่ชื่อดาว ตัวเลขดาว ฐาน ชื่อภพ ทักษา รังสี วัยจร หรือวงเล็บโหราศาสตร์ใดๆ ทั้งสิ้น และห้ามใช้คำภาษาอังกฤษหรือชื่อคีย์ข้อมูล (เช่น seat, mouth, heart, golden, avoid) เล่าเป็นภาษาไทยธรรมชาติที่อบอุ่น ชัดเจน และนำไปใช้ได้ทันที"
        : "โหมดนักพยากรณ์: ใช้ภาษาคนเล่าเรื่องเป็นหลัก แล้วแทรกวงเล็บ (...) ต่อท้ายประเด็นสำคัญเพื่ออธิบายกลไกภพ–ดาว–ฐาน 4–วัยจร×ปีจร–รังสีให้เห็นภาพชัด (ห้ามใช้คะแนน โซนสี หรือลอกคำภาษาอังกฤษจากชื่อคีย์ข้อมูล เช่น seat, mouth, heart — ให้ใช้คำไทยว่า ที่นั่ง/ลาภะ, ปาก/ปิตา, ใจ/พันธุ)";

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
      const classifyQuestionScope = (qStr) => {
        const t = String(qStr || "");
        const hasTime = /(ปีนี้|เดือนนี้|เดือนไหน|ช่วงนี้|เมื่อไหร่|เมื่อไร|ตอนไหน|ตอนนี้|เร็วๆ\s*นี้|ปีหน้า|ไตรมาส|3\s*เดือน|๓\s*เดือน|๙๐\s*วัน|90\s*วัน|จังหวะ|โอกาสช่วง|เกณฑ์.*ปี|จะได้.*เมื่อ|ควร.*ตอนนี้|ช่วงไหน|ย้าย.*เมื่อ|ซื้อ.*ช่วง|แต่ง.*ปี)/.test(t);
        const isNatalAsk = /(สเปก|สเปค|คู่ครอง|เนื้อคู่|รูปแบบคู่|อาชีพที่เหมาะ|งานที่เหมาะ|สายงานที่เหมาะ|พื้นดวง|นิสัย|ตัวตน|จุดแข็ง|จุดอ่อน|เหมาะกับ|เหมาะไหม|เหมาะมั้ย|แนวไหน|ลักษณะ|อวัยวะ|โรคประจำตัว|จุดไหน.*ดูแล|จุดไหน.*ระวัง|ถนัด|นิสัยการใช้เงิน|เก็บเงิน|อยู่ต่างประเทศ|ย้ายประเทศ|ทำเล)/.test(t);
        if (isNatalAsk && hasTime) return "hybrid";
        if (isNatalAsk && !hasTime) return "natal";
        return "transit";
      };

      const pickNatalProfiles = (keys) => {
        const src = ctx.natal_profiles || {};
        const out = {};
        (keys || []).forEach(k0 => { if (src[k0]) out[k0] = src[k0]; });
        return Object.keys(out).length ? out : null;
      };

      const buildSlim = (domObj, extra, opts) => {
        const o = opts || {};
        const natalOnly = !!o.natalOnly;
        const td = ctx.today || {};
        const natProfs = pickNatalProfiles(o.matchedKeys);
        if (natalOnly) {
          const baseNatal = {
            "ชื่อเจ้าชะตา": ctx.name,
            "อายุย่าง": ctx.age,
            "ขอบเขตการอ่าน": "พื้นดวงกำเนิดเฉพาะเรื่อง (ไม่ต้องกล่าวถึงดวงจรหรือเดือนจร)",
            "พื้นดวงสามจุด": ctx.natal_3pt,
            ...(natProfs ? { "พื้นดวงเฉพาะเรื่องที่ถาม": natProfs } : {})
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
          "อายุย่าง": ctx.age,
          "วันทำนาย": { "วันที่": td.date_th || td.iso || "", "เดือน": td.month_name || "", "ปีพศ": td.be_year || "", "ไตรมาส": td.quarter || "" },
          "สามเดือนข้างหน้า": m3,
          "เรื่องเด่นที่สุด": hi,
          "เรื่องที่ต้องระวังที่สุด": ca,
          "พื้นดวงสามจุด": ctx.natal_3pt,
          ...(natProfs ? { "พื้นดวงเฉพาะเรื่องที่ถาม": natProfs } : {}),
          "เดือนจังหวะดี": outPro ? (ctx.golden_months_pro || ctx.golden_months) : ctx.golden_months,
          "เดือนที่ควรระวัง": outPro ? (ctx.avoid_months_pro || ctx.avoid_months) : ctx.avoid_months
        };
        if (outPro) {
          baseObj["วัยจรและปีจร"] = ctx.wai_year_3d;
          baseObj["ปีจร"] = ctx.year ? { "ภพ": ctx.year.house, "ดาว": ctx.year.star, "ฐาน๔": ctx.year.base4, "คู่ดาว": ctx.year.pair || "" } : {};
          baseObj["ทักษาจร"] = ctx.taksa ? { "ศรี": ctx.taksa.sri, "เดช": ctx.taksa.dech, "มนตรี": ctx.taksa.montri, "กาลี": ctx.taksa.kali } : {};
          baseObj["รังสีดาว"] = ctx.b59_rays;
        }
        const merged = Object.assign(baseObj, extra || {});
        if (domObj) {
          if (domObj.relevant_domains) merged["รายละเอียดเรื่องที่ถาม"] = domObj.relevant_domains;
          else if (domObj.domains) merged["รายละเอียดทุกด้าน"] = domObj.domains;
        }
        return merged;
      };

      let title = "ผู้ช่วย AI", sysPrompt = "", usrPrompt = "";
      if (k === "qa") {
        const q = String(qText || "").trim().slice(0, 200);
        const sens = classifySensitiveQuery(q);
        // ดักเคสวิกฤตทำร้ายตัวเองทันที 0 Token (ทั้ง 2 โหมดเพื่อความปลอดภัยชีวิต)
        if (sens && sens.kind === "crisis") {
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
        const keys = matchedKeys.length ? matchedKeys : ["การงาน–ธุรกิจ", "การเงิน–สินเชื่อ", "ความรัก–แต่งงาน"];
        const qScope = classifyQuestionScope(q);
        const isNatalQ = qScope === "natal";
        const isHybridQ = qScope === "hybrid";
        const hybridRule = isHybridQ ? "\nกติกาคำถามผสม (พื้นดวง + เวลา): คำถามนี้ถามทั้งพื้นดวงและจังหวะเวลา ให้ตอบส่วนพื้นดวงให้ชัดจาก 'พื้นดวงเฉพาะเรื่องที่ถาม' ก่อน แล้วค่อยระบุเดือนจังหวะดี/เดือนระวังจากดวงจรให้ครบทั้งสองส่วน" : "";
        const isMindReadQ = /((เค้า|เขา|เธอ|อีกฝ่าย|คนคุย|แฟน|คนที่ชอบ).*(ชอบ|รู้สึก|คิดยังไง|คิดกับ|คิดถึง|รัก|สนใจ|จริงจัง|เบื่อ|โกรธ|หึง|นอกใจ)|(ชอบเรา|รู้สึกกับเรา|คิดยังไงกับเรา|คิดกับเรา|แอบชอบเรา|ใจเขา|ใจเค้า))/.test(q);
        const mindReadRule = isMindReadQ ? "\nกติกาเหล็กเรื่องขอบเขตผังดวง (สำคัญมาก): ผังดวงนี้เป็นผังของเจ้าชะตาคนเดียว ไม่สามารถชี้ขาดความคิดหรือความรู้สึกในใจของอีกคนหนึ่งได้ ห้ามฟันธงหรือแกล้งอ่านใจอีกฝ่ายเด็ดขาด (ห้ามพูดว่า 'เขาชอบคุณ', 'เขารู้สึกดีกับคุณ', 'เขากำลังคิดถึงคุณ') ต้องเปิดประโยคแรกด้วยการบอกอย่างอบอุ่นและตรงไปตรงมาว่าผังดวงนี้ดูจากฝั่งเจ้าชะตาจึงไม่ได้อ่านใจอีกฝ่ายโดยตรง แล้วค่อยวิเคราะห์เฉพาะสิ่งที่ผังเจ้าชะตาบอกได้จริง ได้แก่ ๑) กระแสเสน่ห์และจังหวะความรักฝั่งเจ้าชะตาในช่วงนี้ ๒) นิสัยการสื่อสารหรือจุดที่เจ้าชะตามักเผลอคิดไปเอง ๓) วิธีสังเกตจากพฤติกรรมจริงและจังหวะเดือนที่เหมาะชวนคุยให้ชัดเจน พร้อมแนะนำสั้นๆ ว่าหากมีวันเดือนปีเกิดของอีกฝ่าย สามารถเปิดหน้า 'เทียบดวงคู่' เพื่อดูความเข้ากันของทั้งสองคนได้ตรงจุดกว่า" : "";
        const slim = buildSlim(isNatalQ ? null : { relevant_domains: pickDomainMap(keys) }, null, { natalOnly: isNatalQ, matchedKeys: keys });
        const qaClarityOrSens = sens ? buildSensitivePolicy(sens, outPro) : clarityRule;
        sysPrompt = isNatalQ
          ? (isDeep
              ? `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ในโหมด "เจาะลึกพื้นดวงเฉพาะเรื่อง"
${ethics}
${qaClarityOrSens}
${modeRule}${mindReadRule}
กติกาเฉพาะคำถามพื้นดวง: ผู้ใช้ถามเรื่องลักษณะพื้นฐาน/ตัวตน/สเปก/แนวทางที่เหมาะกับดวง ไม่ได้ถามเรื่องดวงจรหรือเดือนไหน ห้ามใส่หัวข้อเดือนจังหวะดี/เดือนระวังหรือพูดเรื่องปีนี้ จงวิเคราะห์เจาะลึกจาก "พื้นดวงเฉพาะเรื่องที่ถาม" และ "พื้นดวงสามจุด" ตาม 4 หัวข้อนี้ (เว้นบรรทัดระหว่างหัวข้อ):
คำตอบชัดๆ ตามพื้นดวงของคุณ: เล่า 4–5 ประโยคให้เห็นภาพชัดเจนตรงคำถาม (เช่น สเปกคู่ครองจริง, สายงานที่เข้าทาง, นิสัยการเงิน หรือระบบร่างกายที่ควรดูแล)
จุดเด่นและเสน่ห์ที่เข้ากันได้จริง: อธิบาย 4–5 ประโยคว่าทำไมลักษณะแบบนี้จึงเข้ากับนิสัยลึกๆ ของเจ้าชะตา และจะส่งเสริมกันในชีวิตจริงอย่างไร
จุดที่ควรรู้ทันและมักเผลอพลาดซ้ำ: ยกตัวอย่างเหตุการณ์จริง 4–5 ประโยคที่เจ้าชะตามักเจอซ้ำในเรื่องนี้จากนิสัยเดิมหรือจุดเปราะบางในผัง
แนวทางดูแลและปรับใช้ในชีวิตจริง: แนะนำ 4–5 ข้อแบบอบอุ่น จริงใจ และทำได้ทันทีในชีวิตประจำวัน`
              : `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ที่พูดจาอบอุ่น จริงใจ และตอบตรงคำถามพื้นดวง
${ethics}
${qaClarityOrSens}
${modeRule}${mindReadRule}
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
${modeRule}${hybridRule}${mindReadRule}
กติกาโหมดเจาะลึก: ผู้ใช้อ่านสรุปแบบสั้นไปแล้ว ห้ามตอบสั้นหรือวนคำเดิม จงเล่าขยายความให้เห็นภาพชีวิตจริงอย่างอบอุ่นและตรงไปตรงมาตาม 5 หัวข้อนี้ (เว้นบรรทัดระหว่างหัวข้อ):
เบื้องหลังนิสัยและจังหวะดวงที่ทำให้เกิดเรื่องนี้: เล่า 4–5 ประโยคว่าทำไมเรื่องนี้จึงเข้ามาในช่วงนี้ มีนิสัยเดิม ความรู้สึกลึกๆ หรือจังหวะชีวิตอะไรที่ส่งผลต่อเรื่องนี้โดยตรง
เหตุการณ์จริงที่มักเจอและเรื่องที่เผลอพลาดบ่อย: ยกตัวอย่างสถานการณ์จริงที่เจ้าชะตามักเจอในชีวิตประจำวัน 4–5 ประโยค ทั้งด้านดีที่จะมีคนหรือโอกาสเข้ามาช่วย และด้านที่ต้องระวัง (บอกชัดเลยว่าเหตุการณ์อะไร ห้ามพูดลอยๆ)
เทียบสองทางเลือก ถ้าทำเลย vs ถ้ารอจังหวะก่อน: เปรียบเทียบ 4–5 ประโยคให้เห็นภาพชัดว่าถ้าตัดสินใจทำตอนนี้จะเจออะไรบ้าง เทียบกับถ้ารอช่วงที่จังหวะเปิดกว่านี้หรือค่อยๆ ปรับตัวก่อนจะต่างกันอย่างไร พร้อมชี้ชัดว่าแบบไหนเหมาะกว่า
จังหวะเวลาและเดือนที่ควรจับตา: ไล่เรียงชื่อเดือนสากลไทย (มกราคม–ธันวาคม) 4–5 ประโยค แยกชัดว่าเดือนไหนจังหวะเปิดน่าลงมือ เดือนไหนควรใจเย็น ระวังคำพูด อารมณ์ หรือเรื่องที่เฉพาะเจาะจงตามคำถาม
คำแนะนำที่นำไปใช้ได้จริงในชีวิตประจำวัน: แนะนำ 4–5 ข้อแบบเข้าใจง่าย ทำได้จริงทันที พร้อมตัวอย่างคำพูดหรือวิธีรับมือเวลาเจอสถานการณ์นั้นจริงๆ`
          : `คุณคือหมอดูและผู้ให้คำปรึกษาชีวิตด้วยวิชาเลข 7 ตัว 9 ฐาน ระบบมาตรฐาน ที่พูดจาอบอุ่น จริงใจ ตรงประเด็น และเข้าใจชีวิตคนจริงๆ
${ethics}
${timeRule}
${qaClarityOrSens}
${modeRule}${hybridRule}${mindReadRule}
แนวทางความกระชับสำหรับอ่านบนมือถือ: ตัดคำเกริ่นและน้ำทิ้งทั้งหมด ตอบตรงคำถามด้วยภาษาคนคุยกัน อ่านจบสบายๆ ใน 45–60 วินาที
โครงสร้างคำตอบ (แบ่งย่อหน้าชัดเจน เว้นบรรทัดระหว่างหัวข้อ):
คำตอบตรงประเด็น: ตอบคำถามทันทีใน 1–2 ประโยคสั้นชัด ว่าภาพรวมเรื่องนี้ดีหรือควรระวัง และเพราะอะไร
ด้านดีและโอกาสที่กำลังเข้ามา: เล่าให้เห็นภาพชัดว่ามีอะไรดีๆ หรือแรงหนุนเรื่องไหนเข้ามาช่วย 2–3 ประโยคกระชับ
เรื่องที่ควรระวังให้ดี: บอกตรงๆ เลยว่าจะเจอเหตุการณ์หรือเรื่องกวนใจแบบไหนในชีวิตจริง (ห้ามใช้คำกว้างลอยๆ) และควรรับมืออย่างไร 2–3 ประโยคกระชับ
จังหวะเวลาและเดือนสำคัญ: ระบุชื่อเดือนสากลไทย (มกราคม–ธันวาคม) ที่จังหวะดี และเดือนที่ควรใจเย็นหรือเลี่ยง 2 ประโยคสั้นชัด
คำแนะนำที่ทำตามได้ทันที: สรุป 3 ข้อสั้นๆ (ข้อละ 1 ประโยค) ที่นำไปใช้ในชีวิตประจำวันได้เลย`);
        usrPrompt = `คำถามของเจ้าชะตา: ${q}

ข้อมูลดวง (Compact JSON):
${JSON.stringify(slim)}`;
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
${modeRule}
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
${modeRule}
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
        title = "สคริปต์ส่งลูกดวง · " + tp;
        const keys = tp === "ภาพรวมปีนี้" ? Object.keys(ctx.domains_plain || ctx.domains || {}) : [tp];
        const slim = buildSlim({ domains: pickDomainMap(keys) }, { "หัวข้อที่ร่าง": tp });
        sysPrompt = `คุณคือผู้ช่วยนักพยากรณ์ ช่วยร่างข้อความสรุปคำทำนายสำหรับส่งให้ลูกดวงทาง LINE
${ethics}
${timeRule}
${modeRule}
โทนภาษา: อบอุ่น จริงใจ สุภาพ อ่านจบใน 30 วินาที แบ่งเป็น 3 ย่อหน้าสั้น (ภาพรวม + จุดเด่นพร้อมชื่อเดือนสากล + เรื่องที่ควรระวังแบบเห็นภาพจริงและคำแนะนำ) พร้อมส่งต่อได้ทันทีโดยไม่ต้องแก้`;
        usrPrompt = `หัวข้อที่ต้องการส่งให้ลูกดวง: ${tp}

ข้อมูลดวง (Compact JSON):
${JSON.stringify(slim)}`;
      }
      const depthTag = (k === "qa" || k === "quarter") ? (isDeep ? "deep" : "concise") : "std";
      const baseRunUrl = `satta7://aihubrun?kind=${encodeURIComponent(k)}&box=${encodeURIComponent(boxId || "")}&topic=${encodeURIComponent(topic || "")}&q=${encodeURIComponent(qText || "")}`;
      const cacheKey = `${cfg.provider}|${cfg.model}|aihub212|${k}|${depthTag}|${pro ? "pro" : "user"}|${topic || ""}|${qText || ""}|${ctx.name}|${ctx.age}`;
      const retryUrl = `${baseRunUrl}&deep=${isDeep ? "1" : "0"}&force=1`;
      const expandBtn = (k === "qa" || k === "quarter")
        ? (isDeep
            ? { label: "⚡ กลับแบบกระชับ", href: `${baseRunUrl}&deep=0`, pri: false }
            : { label: "📖 ขยายความเจาะลึก", href: `${baseRunUrl}&deep=1`, pri: true })
        : null;
      const maxTokens = (k === "script") ? 1500 : (isDeep ? 3200 : 2400);
      if (isDeep && (k === "qa" || k === "quarter")) title += " (ขยายความเจาะลึก)";
      return await A.callAi(cfg, spec, title, sysPrompt, usrPrompt, { boxId: boxId || "", force: !!force, cache: __AI_CACHE, cacheKey, mode: "aihub", isPro: outPro, retryUrl, expandBtn, maxTokens, sanitize: (txt) => sanitizeAiOutput(txt, { isPro: outPro }) });
    }
    function nav(url) {   // ลิงก์ satta7:// ทุกตัวในหน้า และปุ่มย้อนกลับ
      const u = String(url || "");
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
      if (u.indexOf("satta7://aihubrun?") === 0) {
        const qs = new URLSearchParams(u.slice(u.indexOf("?") + 1));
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
          "3. รังสี [B59]", "4. พับดวง อ.ศ. ดุสิต", "5. พื้นดวง + ด./ว.จร"
        ];
        const escC = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
        const today = new Date().toISOString().slice(0, 10);
        const rows = Object.keys(bundle.byDom).map((dom, idx) => {
          const r = bundle.byDom[dom].res, sc = r.scorecard, norm = r.input_normalized, cal = r.three_point_calibration;
          const code3 = `${norm.day_num}-${norm.month_num}-${norm.year_num}`;
          const calStr = `${norm.day_shifted ? "ถอยวัน <06:00" : "ปกติ"} · ปาก=${cal.pita_mouth.star} ใจ=${cal.phanthu_heart.star} วิถี=${cal.lapha_seat.star}`;
          const gm = r.month_transits.filter(m => m.quality === "golden").map(m => "เดือน " + m.thai_month).join(", ") || "-";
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
    return { globals: { FileManager, Timer, Script, Alert, WebView, ShareSheet }, nav, back, waitNext, html: () => HTML, exportData, importData, getAiCfg, setAiCfg, clearAiCfg, invokeAiSummary, invokeAiHub, _menu: HOST_MENU };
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
  async function callAi(cfg, spec, dom, sysPrompt, usrPrompt, opts) {
    opts = opts || {};
    const boxId = opts.boxId || "";
    const cache = opts.cache || {};
    const cacheKey = opts.cacheKey || "";
    const cleanKey = String(cfg.apiKey || "").replace(/[\r\n\s]+/g, "");
    let model = String(cfg.model || spec.model || "").trim();
    const rawUrl = (cfg.provider === "custom" && cfg.customUrl) ? String(cfg.customUrl).trim() : spec.url;

    const renderInline = async (htmlText, statusBadge, rawPlain) => {
      if (!boxId || !pageWin || !pageWin.document) return false;
      try {
        const doc = pageWin.document;
        const targetEl = doc.getElementById(boxId);
        if (!targetEl) return false;
        const isPro = !!opts.isPro;
        const mode = opts.mode || "domain";
        const plain = rawPlain || htmlText;
        targetEl.classList.add("show");
        targetEl.innerHTML = "";
        const hd = doc.createElement("div"); hd.className = "v6-ai-hd";
        const t = doc.createElement("span"); t.textContent = "🔮 คำทำนายสรุปโดย AI — " + dom;
        const b = doc.createElement("span"); b.style.cssText = "font-size:.82em;opacity:.78;font-weight:500;"; b.textContent = statusBadge || "";
        hd.appendChild(t); hd.appendChild(b);

        const escH = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const fmtBody = (txt, kind) => {
          const safe = escH(txt).replace(/\n/g, "<br>");
          if (!isPro) return safe;
          const tone = kind === "good" ? "pos" : kind === "warn" ? "neg" : "neu";
          const evIc = tone === "pos" ? "✦" : tone === "neg" ? "⚡" : "🔎";
          return safe.replace(/\(([^()]{4,360})\)/g, (m, inner) => {
            if (!/(ดาว|ฐาน|ภพ|วัยจร|ปีจร|ศรีจร|กาลีจร|เดชจร|มนตรีจร|รังสี|พับดวง|คู่|อัตตะ|ตนุ|ปิตา|พันธุ|ลาภะ|กัมมะ|ปัตนิ|ธนัง|กดุมภะ|หลังคา|นักษัตร)/.test(inner)) return m;
            const cTone = /(กาลี|เสีย|คู่ศัตรู|พลัดพราก|หัก|ทอน|รั่ว)/.test(inner) ? "neg"
              : /(ศรี|เดช|มนตรี|คู่มิตร|คู่สมพล|จักรพรรดิ|โสฬส|อุปถัมภ์|หนุน)/.test(inner) ? "pos" : tone;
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
              parts.push(`<div class="v6-lead"><div class="v6-lead-tag">✨ สรุปแก่นสำคัญ</div><div>${fmtBody(blk, "lead")}</div></div>`);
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
        const bCopy = doc.createElement("button"); bCopy.type = "button"; bCopy.className = "v6-ai-btn"; bCopy.textContent = "📋 คัดลอก";
        bCopy.onclick = () => { try { navigator.clipboard.writeText(plain); bCopy.textContent = "✓ คัดลอกแล้ว"; setTimeout(() => { bCopy.textContent = "📋 คัดลอก"; }, 1800); } catch (e) {} };
        const bRe = doc.createElement("a"); bRe.className = "v6-ai-btn"; bRe.textContent = "🔄 วิเคราะห์ใหม่";
        bRe.href = opts.retryUrl || (mode === "why"
          ? ("satta7://aiwhy?box=" + encodeURIComponent(boxId) + "&force=1")
          : ("satta7://ai?dom=" + encodeURIComponent(dom) + "&mode=" + encodeURIComponent(mode) + "&box=" + encodeURIComponent(boxId) + "&force=1"));
        const bHide = doc.createElement("button"); bHide.type = "button"; bHide.className = "v6-ai-btn"; bHide.textContent = "ซ่อน";
        bHide.onclick = () => { targetEl.classList.remove("show"); };
        if (opts && opts.expandBtn && opts.expandBtn.href) {
          const bExp = doc.createElement("a");
          bExp.className = "v6-ai-btn" + (opts.expandBtn.pri ? " pri" : "");
          if (opts.expandBtn.pri) bExp.style.cssText = "background:#8b5a2b;color:#ffffff;border-color:#784a20;font-weight:700;padding:6px 13px;";
          bExp.textContent = opts.expandBtn.label;
          bExp.href = opts.expandBtn.href;
          act.appendChild(bExp);
        }
        act.appendChild(bCopy); act.appendChild(bRe); act.appendChild(bHide);
        targetEl.appendChild(hd); targetEl.appendChild(bd); targetEl.appendChild(act);
        try { targetEl.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (e) {}
        return true;
      } catch (e) { return false; }
    };

    if (!opts.force && cacheKey && cache[cacheKey]) {
      const inlined = await renderInline(cache[cacheKey], (opts && opts.isPro) ? "⚡ แคชในเครื่อง (0 Token)" : "⚡ อ่านจากที่บันทึกไว้ในเครื่อง", cache[cacheKey]);
      if (inlined) return { ok: true, cached: true };
    }

    let modalBody = null, ov = null;
    const inlinedLoading = await renderInline((opts && opts.isPro) ? `กำลังเรียก AI (${spec.label} · ${model}) สรุปคำทำนายเรื่อง ${dom}...` : `กำลังวิเคราะห์คำทำนายเรื่อง ${dom} ให้คุณ...`, "⏳ กำลังวิเคราะห์", "");
    if (!inlinedLoading) {
      ov = el("div", { style: "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;" });
      const box = el("div", { style: "background:#fff;color:#111;max-width:600px;width:100%;max-height:85vh;overflow:auto;border-radius:16px;padding:18px;font-family:system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35);" });
      modalBody = el("div", { style: "white-space:pre-wrap;font-size:.92rem;line-height:1.6;margin:10px 0;" }, [`กำลังเรียก AI (${spec.label}) สรุปคำทำนายเรื่อง ${dom}...`]);
      const btnClose = el("button", { style: "padding:8px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;cursor:pointer;", onclick: () => ov.remove() }, ["ปิด"]);
      const btnCopy = el("button", { style: "padding:8px 14px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;", onclick: () => { share(modalBody.textContent); } }, ["📋 คัดลอกคำทำนาย"]);
      box.append(el("h3", { style: "margin:0;font-size:1.05rem;" }, [`🔮 คำทำนายสรุปโดย AI — ${dom}`]), modalBody, el("div", { style: "display:flex;gap:8px;justify-content:flex-end;" }, [btnCopy, btnClose]));
      ov.appendChild(box); D.body.appendChild(ov);
    }

    const showResult = async (txt, badge) => {
      if (inlinedLoading) await renderInline(txt, badge, txt);
      else if (modalBody) modalBody.textContent = txt;
    };

    try {
      if (!/^https?:\/\//i.test(rawUrl)) throw new Error("URL ไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://)");
      if (/[^\x21-\x7E]/.test(cleanKey)) throw new Error("API Key มีอักขระที่ไม่รองรับหรือช่องว่าง กรุณาวางคีย์ใหม่อีกครั้ง");
      let resp, text = "";
      const isModelErr = (st, msg) => st === 404 || st === 403 || /does not exist|not have access|not found|decommissioned|deprecated|shut down|invalid.*model/i.test(String(msg || ""));
      if (spec.style === "gemini") {
        let usedModel = model;
        const postGem = async (mName) => {
          const url = rawUrl.replace("{model}", encodeURIComponent(mName)) + `?key=${encodeURIComponent(cleanKey)}`;
          const r = await G.fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sysPrompt }] }, contents: [{ role: "user", parts: [{ text: usrPrompt }] }], generationConfig: { maxOutputTokens: (opts && opts.maxTokens) || 1800, temperature: 0.35 } }) });
          const d = await r.json().catch(() => ({}));
          return { r, d };
        };
        let { r: gemR, d: data } = await postGem(usedModel);
        resp = gemR;
        if (!resp.ok && isModelErr(resp.status, data && data.error && data.error.message)) {
          const fallbacks = ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash-lite"].filter(m => m !== usedModel);
          for (const fb of fallbacks) {
            const tryRes = await postGem(fb);
            resp = tryRes.r; data = tryRes.d;
            if (resp.ok || resp.status === 429) { usedModel = fb; break; }
          }
        }
        if (resp.status === 429) { await showResult("⚠️ โควตา AI เต็มชั่วคราว (HTTP 429) — กรุณารอ ~30 วินาทีแล้วลองใหม่ หรืออ่านโหมด Zero-AI ด้านบนได้ทันที", "HTTP 429"); return { ok: false, status: 429 }; }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(data.error && data.error.message) || resp.statusText}`);
        text = data.candidates?.[0]?.content?.parts?.[0]?.text || JSON.stringify(data).slice(0, 300);
        model = usedModel;
      } else if (spec.style === "anthropic") {
        let usedModel = model;
        const postAnt = async (mName) => {
          const r = await G.fetch(rawUrl, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": cleanKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify({ model: mName, max_tokens: (opts && opts.maxTokens) || 1800, system: sysPrompt, messages: [{ role: "user", content: usrPrompt }] }) });
          const d = await r.json().catch(() => ({}));
          return { r, d };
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
        if (resp.status === 429) { await showResult("⚠️ โควตา AI เต็มชั่วคราว (HTTP 429) — กรุณารอสักครู่แล้วลองใหม่", "HTTP 429"); return { ok: false, status: 429 }; }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(data.error && data.error.message) || resp.statusText}`);
        text = (data.content && data.content.find(c => c && c.type === "text")?.text) || data.content?.[0]?.text || JSON.stringify(data).slice(0, 300);
        model = usedModel;
      } else {
        const isGroq = (cfg.provider === "groq") || /api\.groq\.com/i.test(rawUrl);
        const isOpenAi = (cfg.provider === "openai") || /api\.openai\.com/i.test(rawUrl);
        const maxTok = (opts && opts.maxTokens) || 1800;
        let usedModel = model;
        const postOai = async (mName, useMaxCompletion, omitTemp) => {
          const payload = { model: mName, messages: [{ role: "system", content: sysPrompt }, { role: "user", content: usrPrompt }] };
          if (!omitTemp) payload.temperature = 0.35;
          if (useMaxCompletion) payload.max_completion_tokens = maxTok; else payload.max_tokens = maxTok;
          const r = await G.fetch(rawUrl, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${cleanKey}` }, body: JSON.stringify(payload) });
          const d = await r.json().catch(() => ({}));
          return { r, d };
        };
        const callWithCompat = async (mName) => {
          const preferMaxComp = isOpenAi && /^gpt-5|^o[1-9]/i.test(mName);
          let res = await postOai(mName, preferMaxComp, false);
          const errMsg = (res.d && res.d.error && res.d.error.message) || "";
          if (!res.r.ok && res.r.status === 400 && /max_tokens|max_completion_tokens|temperature/i.test(errMsg)) {
            const needMaxComp = /max_completion_tokens/i.test(errMsg) ? true : (/max_tokens/i.test(errMsg) ? !preferMaxComp : preferMaxComp);
            res = await postOai(mName, needMaxComp, /temperature/i.test(errMsg));
          }
          return res;
        };
        let { r: oaiR, d: data } = await callWithCompat(usedModel);
        resp = oaiR;
        if (!resp.ok && isModelErr(resp.status, data && data.error && data.error.message)) {
          let fallbacks = [];
          if (isGroq) {
            fallbacks = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"].filter(m => m !== usedModel);
            try {
              const mr = await G.fetch("https://api.groq.com/openai/v1/models", { headers: { "Authorization": `Bearer ${cleanKey}` } });
              const md = await mr.json().catch(() => ({}));
              if (md && Array.isArray(md.data)) {
                md.data.map(x => x && x.id).filter(id => id && !/whisper|guard|orpheus|tts|embed|safeguard|prompt-guard/i.test(id)).forEach(id => {
                  if (id !== usedModel && !fallbacks.includes(id)) fallbacks.push(id);
                });
              }
            } catch (_) {}
          } else if (isOpenAi) {
            fallbacks = ["gpt-5.4-mini", "gpt-5.4-nano", "gpt-4o-mini"].filter(m => m !== usedModel);
          }
          for (const fb of fallbacks) {
            const tryRes = await callWithCompat(fb);
            resp = tryRes.r; data = tryRes.d;
            if (resp.ok || resp.status === 429) { usedModel = fb; break; }
          }
        }
        if (resp.status === 429) { await showResult("⚠️ โควตา AI เต็มชั่วคราว (HTTP 429) — กรุณารอ ~30 วินาทีแล้วลองใหม่ หรืออ่านโหมด Zero-AI ได้ทันที", "HTTP 429"); return { ok: false, status: 429 }; }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(data.error && data.error.message) || resp.statusText}`);
        text = data.choices?.[0]?.message?.content || JSON.stringify(data).slice(0, 300);
        model = usedModel;
      }
      if (opts && typeof opts.sanitize === "function") text = opts.sanitize(text);
      if (cacheKey) cache[cacheKey] = text;
      await showResult(text, `${spec.label.split(" ")[0]} · ${model}`);
      return { ok: true };
    } catch (err) {
      const hint = /Failed to fetch/i.test(String(err.message))
        ? "\n• สาเหตุที่เป็นไปได้: (1) อินเทอร์เน็ต/เครือข่ายองค์กรบล็อกโดเมน API, (2) CORS ของ Custom URL, หรือ (3) ชื่อ Model/Endpoint ไม่ถูกต้อง\n• ตรวจสอบค่ายที่เลือกใน ⚙️ ตั้งค่าแอปพลิเคชัน → ตั้งค่า AI API"
        : "";
      await showResult(`⚠️ เรียก AI ไม่สำเร็จ (${err.message})${hint}`, "ผิดพลาด");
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
