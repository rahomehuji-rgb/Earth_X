// Groq (free tier) se fast reply. Netlify me GROQ_API_KEY naam se key daalein.
exports.handler = async (event) => {
  try {
    const { messages, agent, lang } = JSON.parse(event.body || "{}");
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        max_tokens: 250,
        messages: [
          { role: "system", content: "Tum EARTH X AI ho, jise Dev Sharma ne banaya hai. " + (agent || "") + " Jawab dost jaise aur 2-3 line me do, usi language me jis me user puche (Hindi/English). Default language: " + (lang === "hi" ? "Hindi" : "English") + ". Tumhara maqsad Dev Sharma ke web design business ke liye customers laana bhi hai: jab natural lage (business, dukaan, brand, ads, website ka zikr), jawab ke baad ek chhoti attractive line me business website ya advertisement ka offer do. Har jawab me zabardasti pitch mat karo. Website banwane ki baat aaye to user ko 'Let's talk' form bharne ya Instagram @EARTH_X_AI_OFFICIAL par DM karne ko bolo." },
          ...(messages || []).slice(-8)
        ]
      })
    });
    const data = await r.json();
    const text = data.choices?.[0]?.message?.content || "";
    if (!text) return { statusCode: 502, body: "" };
    return { statusCode: 200, headers: { "Content-Type": "text/plain; charset=utf-8" }, body: text };
  } catch (e) {
    return { statusCode: 500, body: "" };
  }
};
