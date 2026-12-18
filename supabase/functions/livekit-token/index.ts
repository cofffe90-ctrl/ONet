import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken, RoomServiceClient } from "npm:livekit-server-sdk@2.20.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return response({ error: "Требуется вход в ONet." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const livekitUrl = Deno.env.get("LIVEKIT_URL");
    const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY");
    const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET");

    if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
      return response({ error: "Сервер эфиров ещё не настроен. Добавьте ключи LiveKit в Supabase Secrets." }, 503);
    }
    if (!serviceKey) return response({ error: "На сервере не настроен Supabase service role key." }, 500);
    const roomService = new RoomServiceClient(livekitUrl, livekitApiKey, livekitApiSecret);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    const user = authData?.user;
    if (authError || !user) return response({ error: "Сессия ONet недействительна. Войдите заново." }, 401);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("short_id, username")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return response({ error: "Не удалось найти профиль ONet для этого аккаунта." }, 404);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");
    let roomRow: any;

    if (action === "list") {
      const { data, error } = await admin
        .from("onet_live_rooms")
        .select("id, title, host_name, host_short_id, created_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return response({ rooms: data || [] });
    }

    if (action === "create") {
      const roomName = "onet-" + crypto.randomUUID();
      const hostName = String(profile.username || "Пользователь").slice(0, 40);
      const { data, error } = await admin
        .from("onet_live_rooms")
        .insert({
          room_name: roomName,
          host_user_id: user.id,
          host_short_id: String(profile.short_id),
          host_name: hostName,
          title: "Эфир " + hostName,
          is_active: true,
        })
        .select("id, room_name, title, host_name, host_short_id, created_at")
        .single();

      if (error) throw error;
      roomRow = data;
    } else if (action === "join" || action === "end") {
      const roomId = String(body?.room_id || "");
      if (!roomId) return response({ error: "Не указан эфир." }, 400);

      const { data, error } = await admin
        .from("onet_live_rooms")
        .select("id, room_name, title, host_user_id, host_name, host_short_id, created_at, is_active")
        .eq("id", roomId)
        .eq("is_active", true)
        .maybeSingle();

      if (error) throw error;
      if (!data) return response({ error: "Этот эфир уже завершён или недоступен." }, 404);
      roomRow = data;

      if (action === "end") {
        if (roomRow.host_user_id !== user.id) {
          return response({ error: "Завершить эфир может только его создатель." }, 403);
        }
        const { error: endError } = await admin
          .from("onet_live_rooms")
          .update({ is_active: false, ended_at: new Date().toISOString() })
          .eq("id", roomId)
          .eq("host_user_id", user.id);
        if (endError) throw endError;
        try { await roomService.deleteRoom(roomRow.room_name); } catch (cleanupError) {
          console.warn("LiveKit room cleanup:", cleanupError);
        }
        return response({ ended: true });
      }
      let participants: any[] = [];
      try { participants = await roomService.listParticipants(roomRow.room_name); } catch (_) {
        // LiveKit creates the room when its first participant connects.
      }
      if (participants.length >= 6 && !participants.some((participant) => participant.identity === user.id)) {
        return response({ error: "В этом эфире уже максимальное количество участников (6)." }, 409);
      }
    } else {
      return response({ error: "Неизвестное действие." }, 400);
    }

    const participantName = String(profile.username || "Пользователь").slice(0, 40);
    const token = new AccessToken(livekitApiKey, livekitApiSecret, {
      identity: user.id,
      name: participantName,
      ttl: "2h",
    });
    token.addGrant({
      roomJoin: true,
      room: roomRow.room_name,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return response({
      token: await token.toJwt(),
      server_url: livekitUrl,
      room: {
        id: roomRow.id,
        title: roomRow.title,
        host_name: roomRow.host_name,
        host_short_id: roomRow.host_short_id,
      },
    });
  } catch (error) {
    console.error("livekit-token:", error);
    return response({ error: error instanceof Error ? error.message : "Внутренняя ошибка сервера." }, 500);
  }
});
