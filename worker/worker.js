
export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });
    try {
      if (url.pathname === "/save" && request.method === "POST") {
        const { userId, data } = await request.json();
        if (!userId || typeof userId !== "string" || userId.length > 128) return json({ ok: false, error: "userId required" }, 400);
        const text = JSON.stringify(data ?? null);
        if (text.length > 100000) return json({ ok: false, error: "data too large" }, 413);
        await env.DB.prepare("INSERT INTO saves (user_id, data, updated_at) VALUES (?, ?, datetime()) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(userId, text).run();
        return json({ ok: true });
      }
      if (url.pathname === "/load" && request.method === "GET") {
        const userId = url.searchParams.get("userId");
        if (!userId) return json({ ok: false, error: "userId required" }, 400);
        const row = await env.DB.prepare("SELECT data, updated_at FROM saves WHERE user_id = ?").bind(userId).first();
        if (!row) return json({ ok: true, data: null });
        return json({ ok: true, data: JSON.parse(row.data), updatedAt: row.updated_at });
      }
      if (url.pathname === "/list" && request.method === "GET") {
        const prefix = url.searchParams.get("prefix") || "";
        // ゲームごとの接頭辞（例: "grunners:"）が必須。全件ダンプはさせない
        if (!prefix.includes(":") || prefix.length > 64) return json({ ok: false, error: "prefix required" }, 400);
        let limit = parseInt(url.searchParams.get("limit") || "50", 10);
        if (!Number.isFinite(limit) || limit < 1) limit = 50;
        if (limit > 100) limit = 100;
        const like = prefix.replace(/[%_\\]/g, "\\$&") + "%";
        const rows = await env.DB.prepare("SELECT user_id, data, updated_at FROM saves WHERE user_id LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT ?").bind(like, limit).all();
        const items = (rows.results || []).map(r => {
          let data = null;
          try { data = JSON.parse(r.data); } catch (e) { /* 壊れた行は飛ばす */ }
          return { userId: r.user_id, data, updatedAt: r.updated_at };
        }).filter(i => i.data !== null);
        return json({ ok: true, items });
      }
      return json({ ok: true, service: "game-save-api", endpoints: ["POST /save", "GET /load?userId=...", "GET /list?prefix=...&limit=..."] });
    } catch (e) {
      return json({ ok: false, error: String(e) }, 500);
    }
  }
};
