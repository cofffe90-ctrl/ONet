import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) throw new Error("Нужно войти в ONet заново.");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const openAiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openAiKey) throw new Error("На сервере не задан OPENAI_API_KEY.");

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) throw new Error("Сессия истекла. Войди в ONet заново.");

    const body = await req.json();
    const path = String(body?.path || "");
    if (!/^[a-z0-9_-]+\/[a-f0-9-]{36}\/[a-z0-9._-]+$/i.test(path)) {
      throw new Error("Некорректный адрес голосового сообщения.");
    }

    const { data: audioBlob, error: downloadError } = await supabase.storage.from("chat-voice").download(path);
    if (downloadError || !audioBlob) throw new Error("Не удалось получить аудиофайл.");

    const form = new FormData();
    const extension = path.split(".").pop()?.toLowerCase() || "m4a";
    form.append("file", new File([audioBlob], "voice." + extension, { type: audioBlob.type || "audio/mp4" }));
    form.append("model", "whisper-1");
    form.append("response_format", "json");

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey },
      body: form,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error?.message || "Сервис распознавания временно недоступен.");

    const recognizedText = String(result.text || "").trim();
    if (!recognizedText) throw new Error("В голосовом не удалось распознать речь.");

    const translationResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + openAiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "Переведи текст голосового сообщения на русский язык. Если текст уже на русском, верни его без изменений. Сохраняй смысл и не добавляй пояснений." },
          { role: "user", content: recognizedText },
        ],
        temperature: 0.1,
      }),
    });
    const translation = await translationResponse.json();
    if (!translationResponse.ok) throw new Error(translation?.error?.message || "Не удалось перевести распознанный текст.");
    const translatedText = String(translation?.choices?.[0]?.message?.content || recognizedText).trim();

    return new Response(JSON.stringify({ text: translatedText }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Не удалось распознать голосовое." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
