import { createClient } from "npm:@supabase/supabase-js@2";
import { send as sendWebPush } from "jsr:@daaku/webpush@0.2.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const legacyServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
let defaultSecretKey = "";

try {
  if (secretKeysRaw) {
    const secretKeys = JSON.parse(secretKeysRaw);
    defaultSecretKey = typeof secretKeys?.default === "string" ? secretKeys.default : "";
  }
} catch (error) {
  console.error("SUPABASE_SECRET_KEYS is not valid JSON:", error);
}

const serviceKey = legacyServiceKey || defaultSecretKey;

if (!supabaseUrl || !serviceKey) {
  console.error("Missing Supabase URL or server secret key.");
}

const admin = supabaseUrl && serviceKey
  ? createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "";
const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
let vapidPrivateJwk: JsonWebKey | null = null;

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function makeVapidPrivateJwk(publicKey: string, privateKey: string): JsonWebKey {
  const publicBytes = decodeBase64Url(publicKey);
  const privateBytes = decodeBase64Url(privateKey);

  // VAPID public key is an uncompressed P-256 point: 0x04 + X(32) + Y(32).
  if (publicBytes.length !== 65 || publicBytes[0] !== 4 || privateBytes.length !== 32) {
    throw new Error("VAPID keys have an invalid length or format.");
  }

  return {
    kty: "EC",
    crv: "P-256",
    x: encodeBase64Url(publicBytes.slice(1, 33)),
    y: encodeBase64Url(publicBytes.slice(33, 65)),
    d: encodeBase64Url(privateBytes),
    ext: true,
    key_ops: ["sign"],
  };
}

try {
  if (vapidSubject && vapidPublicKey && vapidPrivateKey) {
    vapidPrivateJwk = makeVapidPrivateJwk(vapidPublicKey, vapidPrivateKey);
    // Проверяем формат/совместимость приватного P-256 ключа при старте функции.
    // Формат ключа проверяется выше; подпись проверится при отправке push.
  } else {
    console.error("Missing VAPID_SUBJECT, VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY.");
  }
} catch (error) {
  vapidPrivateJwk = null;
  console.error("VAPID configuration error:", error);
}

Deno.serve(async (request: Request) => {
  try {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  if (!admin) {
    return jsonResponse({ error: "Supabase server credentials are not configured." }, 500);
  }

  if (!vapidPrivateJwk || !vapidSubject) {
    return jsonResponse({ error: "VAPID secrets are not configured correctly." }, 500);
  }

  const authorization = request.headers.get("Authorization") ?? "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  const { data: authData, error: authError } = await admin.auth.getUser(tokenMatch[1]);
  const caller = authData?.user;
  if (authError || !caller) {
    return jsonResponse({ error: "Invalid or expired session." }, 401);
  }

  let body: { action?: string; message_id?: number | string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  const isSelfTest = body?.action === "self-test";
  let recipientUserId = caller.id;
  let notificationTitle = "ONet";
  let preview = "Вы вошли в ONet";
  let notificationTag = `onet-login-${Date.now()}`;

  if (!isSelfTest) {
    const messageId = body?.message_id;
    if (messageId === undefined || messageId === null || String(messageId).trim() === "") {
      return jsonResponse({ error: "message_id is required." }, 400);
    }

    const { data: senderProfile, error: senderProfileError } = await admin
      .from("profiles")
      .select("user_id, short_id, username")
      .eq("user_id", caller.id)
      .maybeSingle();

    if (senderProfileError) {
      console.error("Sender profile lookup failed:", senderProfileError);
      return jsonResponse({ error: "Could not verify sender profile." }, 500);
    }

    if (!senderProfile) {
      return jsonResponse({ error: "Sender profile not found." }, 403);
    }

    const { data: message, error: messageError } = await admin
      .from("messages")
      .select("id, chat_id, sender_id, content")
      .eq("id", messageId)
      .maybeSingle();

    if (messageError) {
      console.error("Message lookup failed:", messageError);
      return jsonResponse({ error: "Could not load message." }, 500);
    }

    if (!message) {
      return jsonResponse({ error: "Message not found." }, 404);
    }

    if (message.chat_id === null || message.chat_id === undefined) {
      return jsonResponse({ sent: 0, reason: "Global chat notifications are disabled." });
    }

    if (String(message.sender_id) !== String(senderProfile.short_id)) {
      return jsonResponse({ error: "You cannot send a notification for another user's message." }, 403);
    }

    const { data: chat, error: chatError } = await admin
      .from("chats")
      .select("id, user1_id, user2_id")
      .eq("id", message.chat_id)
      .maybeSingle();

    if (chatError) {
      console.error("Chat lookup failed:", chatError);
      return jsonResponse({ error: "Could not load chat." }, 500);
    }

    if (!chat) {
      return jsonResponse({ error: "Chat not found." }, 404);
    }

    const senderShortId = String(senderProfile.short_id);
    const user1 = String(chat.user1_id);
    const user2 = String(chat.user2_id);

    let recipientShortId: string;
    if (senderShortId === user1) {
      recipientShortId = user2;
    } else if (senderShortId === user2) {
      recipientShortId = user1;
    } else {
      return jsonResponse({ error: "Sender is not a member of this chat." }, 403);
    }

    const { data: recipientProfile, error: recipientProfileError } = await admin
      .from("profiles")
      .select("user_id, short_id")
      .eq("short_id", recipientShortId)
      .maybeSingle();

    if (recipientProfileError) {
      console.error("Recipient profile lookup failed:", recipientProfileError);
      return jsonResponse({ error: "Could not load recipient profile." }, 500);
    }

    if (!recipientProfile?.user_id) {
      return jsonResponse({ sent: 0, reason: "Recipient profile is not linked to an account." });
    }

    recipientUserId = recipientProfile.user_id;
    notificationTitle = String(senderProfile.username || "Новое сообщение");

    const rawContent = String(message.content ?? "").trim();
    const isPhoto = rawContent.startsWith("ONET_IMAGE:");
    preview = isPhoto
      ? "Отправил(а) фото"
      : (rawContent.length > 110 ? `${rawContent.slice(0, 107)}…` : rawContent) || "Новое сообщение";
    notificationTag = `onet-chat-${String(chat.id)}`;
  }

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from("push_subscriptions")
    .select("user_id, endpoint, subscription")
    .eq("user_id", recipientUserId);

  if (subscriptionsError) {
    console.error("Push subscriptions lookup failed:", {
      message: subscriptionsError.message,
      code: subscriptionsError.code,
      details: subscriptionsError.details,
      hint: subscriptionsError.hint,
    });
    return jsonResponse({
      error: "Could not load recipient subscriptions.",
      database_error: subscriptionsError.message,
      database_code: subscriptionsError.code ?? null,
      database_details: subscriptionsError.details ?? null,
      database_hint: subscriptionsError.hint ?? null,
    }, 500);
  }

  if (!subscriptions?.length) {
    // Диагностика self-test: показываем, какой UUID реально пришёл из access token.
    // Это позволяет отличить неверный аккаунт от отсутствующей записи в таблице.
    if (isSelfTest) {
      console.error("Push self-test: no subscriptions for authenticated caller", {
        caller_user_id: caller.id,
        recipient_user_id: recipientUserId,
        subscription_count: subscriptions?.length ?? 0,
      });
      return jsonResponse({
        sent: 0,
        reason: "Подписок не найдено для авторизованного UUID: " + caller.id,
        diagnostic: {
          authenticated_user_id: caller.id,
          recipient_user_id: recipientUserId,
          subscription_count: subscriptions?.length ?? 0,
        },
      });
    }
    return jsonResponse({ sent: 0, reason: "Recipient has no enabled devices." });
  }

  const payload = JSON.stringify({
    title: notificationTitle,
    body: preview,
    tag: notificationTag,
    url: "/",
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;

  const sendResults = await Promise.allSettled(subscriptions.map(async (row) => {
    try {
      const subscription = typeof row.subscription === "string"
        ? JSON.parse(row.subscription)
        : row.subscription;

      if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
        throw new Error("Stored push subscription is incomplete.");
      }

      await sendWebPush(subscription, payload, {
        vapid: vapidPrivateJwk!,
        subscriber: vapidSubject,
        ttl: 60,
        urgency: "high",
      });

      return { ok: true as const, endpoint: row.endpoint };
    } catch (error) {
      const statusCode = Number((error as { statusCode?: number })?.statusCode ?? 0);
      console.error("Push delivery failed:", statusCode, error);

      if (statusCode === 404 || statusCode === 410) {
        const { error: deleteError } = await admin
          .from("push_subscriptions")
          .delete()
          .eq("user_id", recipientUserId)
          .eq("endpoint", row.endpoint);

        if (!deleteError) removed++;
        else console.error("Could not remove expired subscription:", deleteError);
      }

      throw error;
    }
  }));

  for (const result of sendResults) {
    if (result.status === "fulfilled") sent++;
    else failed++;
  }

  return jsonResponse({
    sent,
    failed,
    removed_expired_subscriptions: removed,
  });
  } catch (error) {
    // Ловим исключения, которые раньше превращались в общий EDGE_FUNCTION_ERROR.
    console.error("send-push unhandled error:", error);
    return jsonResponse({ error: "Push function failed unexpectedly. Check Edge Function logs." }, 500);
  }
});
