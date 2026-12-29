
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

      if (url.pathname === "/use" && request.method === "POST") {
        // IDごとにセーブは2つ：本体（grunners:<uid>）とフレンド使用用（grunners-use:<uid>）。
        // 相棒として使われた分は使用用セーブに溜め、本人がログイン時に受け取ってクリアする。
        // 本体へ直接足すと、本人の次のクラウド保存で上書きされて報酬が消えるため。
        // 同じユーザーからは1日1回まで（日本時間の日付で判定）。
        const { userId, fromUid, type } = await request.json();
        if (!userId || typeof userId !== "string" || !userId.includes(":") || userId.length > 128)
          return json({ ok: false, error: "userId required" }, 400);
        const from = String(fromUid || "");
        if (!from) return json({ ok: true, counted: false, reason: "no fromUid" });
        const useKey = userId.replace(":", "-use:");
        const row = await env.DB.prepare("SELECT data FROM saves WHERE user_id = ?").bind(useKey).first();
        let data = { count: 0, lastBy: {} };
        if (row) { try { data = JSON.parse(row.data) || data; } catch (e) { /* 壊れていたら作り直す */ } }
        if (!data.lastBy || typeof data.lastBy !== "object") data.lastBy = {};
        if (!data.follows || typeof data.follows !== "object") data.follows = {};
        if (!data.unfollows || typeof data.unfollows !== "object") data.unfollows = {};
        // フォロー／解除は本体を書き換えず、受け取りボックスに記録する
        if (type === "follow" || type === "unfollow") {
          if (type === "follow") { data.follows[from] = 1; delete data.unfollows[from]; }
          else { data.unfollows[from] = 1; delete data.follows[from]; }
          data.updatedAt = Date.now();
          await env.DB.prepare("INSERT INTO saves (user_id, data, updated_at) VALUES (?, ?, datetime()) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
            .bind(useKey, JSON.stringify(data)).run();
          return json({ ok: true, type });
        }
        const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); // 日本時間の日付
        if (data.lastBy[from] === today) return json({ ok: true, counted: false, reason: "already today" });
        data.lastBy[from] = today;
        // 古いタイムスタンプは掃除する
        for (const k of Object.keys(data.lastBy)) if (data.lastBy[k] !== today) delete data.lastBy[k];
        data.count = Math.max(0, Math.floor(+data.count || 0)) + 1;
        data.updatedAt = Date.now();
        await env.DB.prepare("INSERT INTO saves (user_id, data, updated_at) VALUES (?, ?, datetime()) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
          .bind(useKey, JSON.stringify(data)).run();
        return json({ ok: true, counted: true, count: data.count });
      }
      if (url.pathname === "/gravity" && request.method === "GET") {
        // GRAVITY Web版APIの中継。ゲーム内からはCORSで直接呼べないため。
        // 許可するのは読み取り系のパスだけ。ログイン系は通さない。
        const target = url.searchParams.get("path") || "";
        const allowed = (target.startsWith("/gravity/h5/") || target.startsWith("/gravity/web/"))
          && !/login|logoff|email|code|third|password/i.test(target);
        if (!allowed) return json({ ok: false, error: "path not allowed" }, 400);
        const upstream = new URL("https://api.gravity.place" + target);
        url.searchParams.forEach((v, k) => { if (k !== "path") upstream.searchParams.set(k, v); });
        // 上流は頻度制限が厳しいので、成功応答だけ1時間キャッシュして使い回す
        const cache = caches.default;
        const cacheKey = new Request(upstream.toString());
        // nocache=1 の時はキャッシュを読まずに上流へ聞く（連携照合など鮮度が要る時）
        const hit = url.searchParams.get("nocache") === "1" ? null : await cache.match(cacheKey);
        if (hit) return new Response(await hit.text(), { headers: { ...cors, "Content-Type": "application/json" } });
        const res = await fetch(upstream.toString(), {
          headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15", "Referer": "https://www.gravity.place/", "Accept-Language": "ja" },
        });
        const text = await res.text();
        let ok = false;
        try { ok = JSON.parse(text).errno === 0; } catch (e) {}
        if (ok) await cache.put(cacheKey, new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=3600" } }));
        return new Response(text, { status: res.status, headers: { ...cors, "Content-Type": "application/json" } });
      }
      return json({ ok: true, service: "game-save-api", endpoints: ["POST /save", "GET /load?userId=...", "GET /list?prefix=...&limit=...", "GET /gravity?path=/gravity/h5/...&a=...", "POST /use"] });
    } catch (e) {
      return json({ ok: false, error: String(e) }, 500);
    }
  }
};
