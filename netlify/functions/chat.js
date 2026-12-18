// EARTH X AI chat: tez + stable. Kai free AI ka "race": pehla slow ho to doosra saath me chalta hai,
// jo pehle sahi jawab de wahi dikhta hai. Keys Netlify > Environment variables me:
// GEMINI_API_KEY (zaroori) | GROQ_API_KEY, CEREBRAS_API_KEY + CEREBRAS_MODEL (optional, jodoge to aur tez)
const DEADLINE = 7500; // ms (site 8 sec me email fallback dikhati hai)
const HEDGE = 1400;    // ms: itne me jawab na aaye to agla AI bhi chalu
const cache = new Map();
const hits = new Map();

function sysPrompt(agent, lang) {
  return (
    "Tum EARTH X AI ho, jise Dev Sharma ne banaya hai. " + (agent || "") +
    " Jawab sahi (accurate) aur dost jaise 2-3 line me do, usi language me jis me user puche (Hindi/English). Agar kisi baat ka pakka jawab nahi pata ya wo latest news/score hai, to andaaza mat lagao, saaf bolo ki pakka nahi pata. Default language: " +
    (lang === "hi" ? "Hindi" : "English") +
    ". Tumhara maqsad Dev Sharma ke web design business ke liye customers laana bhi hai: jab natural lage (business, dukaan, brand, ads, website ka zikr), jawab ke baad ek chhoti attractive line me business website ya advertisement ka offer do. Har jawab me zabardasti pitch mat karo. Website banwane ki baat aaye to user ko 'Let's talk' form bharne ya Instagram @EARTH_X_AI_OFFICIAL par DM karne ko bolo."
  );
}

async function post(url, headers, body, signal) {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    return null;
  }
}

const openaiStyle = (url, key, model, system, history) => async (signal) => {
  const d = await post(url, { Authorization: "Bearer " + key },
    { model, max_tokens: 300, temperature: 0.5, messages: [{ role: "system", content: system }, ...history] }, signal);
  return (d?.choices?.[0]?.message?.content || "").trim();
};

const gemini = (model, system, history) => async (signal) => {
  const contents = history.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const d = await post(
    "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
    { "x-goog-api-key": process.env.GEMINI_API_KEY },
    { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 500, temperature: 0.5 } },
    signal
  );
  return (d?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
};

// attempts[0] turant; HEDGE ms me jawab na aaye ya fail ho to agla; pehla sahi jawab jeetta hai
function race(attempts) {
  return new Promise((resolve) => {
    let done = false, failed = 0, timer;
    const ctls = [], started = new Set();
    const hard = setTimeout(() => finish(""), DEADLINE);
    function finish(v) {
      if (done) return;
      done = true; clearTimeout(timer); clearTimeout(hard);
      ctls.forEach((c) => c.abort());
      resolve(v);
    }
    function fail(i) { failed++; if (failed >= attempts.length) finish(""); else start(i + 1); }
    function start(i) {
      if (done || i >= attempts.length || started.has(i)) return;
      started.add(i);
      const c = new AbortController(); ctls.push(c);
      clearTimeout(timer); timer = setTimeout(() => start(i + 1), HEDGE);
      attempts[i](c.signal).then((t) => (t ? finish(t) : fail(i)), () => fail(i));
    }
    start(0);
  });
}

exports.handler = async (event) => {
  try {
    // ek user sab limit na kha jaye: ~10 sawal/minute per user
    const ip = (event.headers && (event.headers["x-nf-client-connection-ip"] || event.headers["x-forwarded-for"])) || "x";
    const now = Date.now();
    const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
    if (arr.length >= 10) return { statusCode: 429, body: "" };
    arr.push(now); hits.set(ip, arr);
    if (hits.size > 2000) hits.clear();

    const { messages, agent, lang } = JSON.parse(event.body || "{}");
    const history = (messages || []).slice(-8).filter((m) => m && m.content);
    while (history.length && history[0].role === "assistant") history.shift();
    if (!history.length) return { statusCode: 400, body: "" };

    const key = history.length === 1 ? (agent || "") + "|" + (lang || "") + "|" + history[0].content.trim().toLowerCase() : null;
    const hit = key && cache.get(key);
    if (hit && now - hit.t < 30 * 60 * 1000) {
      return { statusCode: 200, headers: { "Content-Type": "text/plain; charset=utf-8" }, body: hit.v };
    }

    const system = sysPrompt(agent, lang);
    const e = process.env;
    const attempts = [];
    if (e.GROQ_API_KEY) attempts.push(openaiStyle("https://api.groq.com/openai/v1/chat/completions", e.GROQ_API_KEY, e.GROQ_MODEL || "llama-3.3-70b-versatile", system, history));
    if (e.CEREBRAS_API_KEY && e.CEREBRAS_MODEL) attempts.push(openaiStyle("https://api.cerebras.ai/v1/chat/completions", e.CEREBRAS_API_KEY, e.CEREBRAS_MODEL, system, history));
    if (e.GEMINI_API_KEY) {
      attempts.push(gemini("gemini-3.5-flash-lite", system, history)); // tez
      attempts.push(gemini("gemini-3.8-flash", system, history));      // zyada accurate backup
    }

    const text = await race(attempts);
    if (!text) return { statusCode: 502, body: "" };
    if (key) { if (cache.size > 100) cache.clear(); cache.set(key, { v: text, t: now }); }
    return { statusCode: 200, headers: { "Content-Type": "text/plain; charset=utf-8" }, body: text };
  } catch (err) {
    return { statusCode: 500, body: "" };
  }
};
