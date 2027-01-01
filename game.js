// =========================================================
// GRAVITY×RUNNERS
// 2人パーティーで自動で走り続けるランゲーム。
// 操作: タップでジャンプ / 攻撃はオート / スキルと前衛・後衛の
// 入れ替えだけ手動（スキルにはリキャスト時間あり）。
// 自キャラ1人 + クラウド上の他ユーザーのキャラ1人を相棒にする。
// 保存: ローカルは適宜、クラウドは1ゲーム終了時に自動保存。
// タイムスタンプ比較でクラウドとローカルの新しい方を採用する。
// GRAVITY外ではクラウド保存せずローカルのみ。
// スコア（到達距離m）はリザルト表示時点で1回だけ親へ送る。
// =========================================================
(function () {
  'use strict';

  var BASE = window.__GR_BASE__ || '';
  var IMG = window.__GR_IMG__ || { grachan: BASE + 'assets/grachan.png', graime: BASE + 'assets/graime.png' };
  function currencyTag(kind, px) {
    var src = IMG[kind === 'hoshi' ? 'currency_hoshitsubu' : 'currency_point'];
    if (!src) return kind === 'hoshi' ? '⭐' : '🪙';
    return '<img src="' + src + '" alt="" style="width:' + px + 'px;height:' + px +
      'px;object-fit:contain;vertical-align:-' + Math.round(px * 0.28) + 'px">';
  }
  function weaponImgTag(w, px) {
    var src = IMG['weapon_' + w.id];
    if (!src) return w.icon;
    return '<img src="' + src + '" alt="" style="width:' + px + 'px;height:' + px +
      'px;object-fit:contain;vertical-align:-' + Math.round(px * 0.28) + 'px">';
  }
  var API = 'https://game-save-api.namnam2727.workers.dev';
  var CLOUD_PREFIX = 'grunners:';
  var LOCAL_KEY = 'gravityRunnersSaveV1';

  // ---------- 装備データ（職業はなく、装備で攻撃方法が変わる） ----------
  var WEAPONS = [
    { id: 'star_blade',     icon: '⚔️', name: 'ほしくずブレード',   price: 0,    interval: 0.45, dmg: 16, range: 105, kind: 'melee',
      desc: '近くの敵を弧を描いて斬る。', skill: 'スピンスラッシュ', skillDesc: '周囲の敵をまとめて斬る', recast: 8 },
    { id: 'star_shooter',   icon: '🔫', name: 'スターシューター',   price: 300,  interval: 0.3, dmg: 6,  range: 460, kind: 'shot',
      desc: '星弾をまっすぐ高速連射する。', skill: 'バーストショット', skillDesc: '星弾を一気に8連射', recast: 10 },
    { id: 'gravity_hammer', icon: '🔨', name: 'グラビティハンマー', price: 800,  interval: 1.2, dmg: 48, range: 130, kind: 'smash',
      desc: '遅いが重い一撃で地面ごと叩く。', skill: 'グラビティプレス', skillDesc: '重力で画面内の敵を押し潰し鈍らせる', recast: 12 },
    { id: 'comet_rod',      icon: '☄️', name: 'コメットロッド',     price: 1500, interval: 0.85, dmg: 16, range: 520, kind: 'homing',
      desc: '波打つ彗星を水平に放つ。', skill: 'メテオシャワー', skillDesc: '流星を降らせて全体攻撃', recast: 14 },
    { id: 'bubble_blaster', icon: '🫧', name: 'バブルブラスター',   price: 2400, interval: 0.62, dmg: 5,  range: 420, kind: 'spread',
      desc: '3方向に泡を飛ばして押し返す。', skill: 'ジャイアントバブル', skillDesc: '巨大な泡で敵を包んで押し流す', recast: 11 },
    { id: 'first_aid_kit',  icon: '🩹', name: '救急箱',             price: 600,  interval: 1.0, dmg: 8,  range: 105, kind: 'melee', grip: [0.5, 0.12],
      desc: '近接で殴る。威力も速度も控えめだが、回復スキルが頼れる。', skill: 'ヒーリングライト', skillDesc: 'パーティー全体の体力を回復する', recast: 16 },
    { id: 'gravity_lance',  icon: '🔱', name: 'グラビティランス',   price: 1200, interval: 0.7, dmg: 22, range: 200, kind: 'spear', grip: [0.16, 0.92],
      desc: '中距離まで届く槍の突き。', skill: 'ドライブスラスト', skillDesc: '前方を突いて敵を大きく吹き飛ばす', recast: 11 },
    { id: 'shadow_dagger',  icon: '🗡️', name: 'シャドウダガー',     price: 900,  interval: 0.22, dmg: 6, range: 72,  kind: 'dagger', grip: [0.28, 0.86],
      desc: '超短距離だが高速で斬りつける。', skill: 'ミラージュステップ', skillDesc: '姿が半透明になり、短時間だけ敵の接触ダメージを受けない（トゲは効く）。スキルLvで効果時間が延びる', recast: 14 }
  ];
  var PASSIVES = [
    { id: 'star_badge',   icon: '⭐', name: 'ほしくずバッジ',     price: 0,    desc: '攻撃力+10%。', atkMul: 1.10 },
    { id: 'speed_star',   icon: '💨', name: 'スピードスター',     price: 400,  desc: '攻撃間隔が15%短くなる。', intervalMul: 0.85 },
    { id: 'barrier',      icon: '🛡️', name: 'バリアシールド',     price: 500,  desc: '体力+60。', hp: 60 },
    { id: 'jet_boots',    icon: '🚀', name: 'ジェットブーツ',     price: 500,  desc: 'ジャンプが少し高くなる。', jumpMul: 1.15 },
    { id: 'crit_star',    icon: '💥', name: 'クリティカルスター', price: 800,  desc: '15%の確率でダメージ1.8倍。', crit: 0.15 },
    { id: 'regen_ring',   icon: '💚', name: 'リジェネリング',     price: 900,  desc: '後衛での回復が2倍になる。', regenMul: 2.0 },
    { id: 'quick_recast', icon: '⏱️', name: 'クイックリキャスト', price: 1000, desc: 'スキルのリキャストが25%短くなる。', recastMul: 0.75 },
    { id: 'coin_magnet',  icon: '🧲', name: 'ポイントマグネット',   price: 1400, desc: 'ポイントを吸い寄せ、獲得量+50%。', coinMul: 1.5, magnet: true },
    { id: 'lucky_star',   icon: '🍀', name: 'ラッキースター',     price: 1600, desc: 'ハートが出やすくなり、ポイント+25%。', coinMul: 1.25, heartMul: 3 }
  ];
  // パッシブガチャ2の9種
  var PASSIVES2 = [
    { id: 'vampire',       icon: '🧛', name: 'ヴァンパイア',       desc: '与ダメージの5%をHP吸収する（上限50%）。' },
    { id: 'wind_boots',    icon: '👟', name: 'ウィンドブーツ',     desc: '移動速度+10%（上限+100%）。' },
    { id: 'heavy_blow',    icon: '👊', name: 'ヘビーブロウ',       desc: '攻撃のノックバック距離+10%（上限+100%）。' },
    { id: 'iron_skin',     icon: '🧱', name: 'アイアンスキン',     desc: '被ダメージ-10%（上限-50%）。' },
    { id: 'guard_time',    icon: '⏳', name: 'ガードタイム',       desc: '被弾後の無敵時間+0.3秒（上限+1.5秒）。' },
    { id: 'revival',       icon: '✨', name: 'リバイバル',         desc: 'ダウン時に1回だけ体力30%で復活する。' },
    { id: 'spike_guard',   icon: '🦔', name: 'スパイクガード',     desc: 'トゲのダメージ-50%（上限-90%）。' },
    { id: 'landing_shock', icon: '💥', name: 'ランディングショック', desc: '着地時に周囲の敵へ40ダメージ＋ノックバック。' },
    { id: 'kill_charge',   icon: '🔋', name: 'キルチャージ',       desc: '敵を倒すたびスキルリキャストが0.5秒進む（上限3秒）。' }
  ];
  var ALL_PASSIVES = PASSIVES.concat(PASSIVES2);
  var MAX_PASSIVES = 3;
  function skillLvText(w, lv) {
    var mul = 1 + 0.25 * (lv - 1);
    if (w.id === 'first_aid_kit') return '回復量 最大体力の' + Math.round(Math.min(0.6, 0.22 * mul) * 100) + '%';
    if (w.id === 'shadow_dagger') return '効果時間 ' + (3 + (mul - 1) * 1).toFixed(2).replace(/0$/, '') + '秒';
    return 'ダメージ×' + mul.toFixed(2);
  }
  function passiveDesc(p, lv) {
    var f = 1 + 0.3 * (lv - 1);
    var pct = function (v) { return Math.round(v * 100); };
    switch (p.id) {
      case 'star_badge': return '攻撃力+' + pct(0.10 * f) + '%。';
      case 'speed_star': {
        var im = Math.max(0.5, 1 - 0.15 * f);
        return '攻撃間隔が' + pct(1 - im) + '%短くなる。' + (im <= 0.5 ? '（上限）' : '');
      }
      case 'barrier': return '体力+' + Math.round(60 * f) + '。';
      case 'jet_boots': return 'ジャンプが' + pct(0.15 * f) + '%高くなる。';
      case 'crit_star': return Math.min(100, pct(0.15 * f)) + '%の確率でダメージ1.8倍（通常攻撃のみ）。';
      case 'regen_ring': return '後衛での回復が' + (1 + f).toFixed(1).replace(/\.0$/, '') + '倍になる。';
      case 'quick_recast': {
        var rm = Math.max(0.4, 1 - 0.25 * f);
        return 'スキルのリキャストが' + pct(1 - rm) + '%短くなる。' + (rm <= 0.4 ? '（上限）' : '');
      }
      case 'coin_magnet': return 'ポイントを吸い寄せ、獲得量+' + pct(0.5 * f) + '%。';
      case 'lucky_star': return 'ハートが出やすくなり（出現率' + Math.min(100, pct(0.05 * (1 + 2 * f))) + '%）、ポイント+' + pct(0.25 * f) + '%。';
      case 'vampire': { var v = Math.min(50, pct(0.05 * f)); return '与ダメージの' + v + '%をHP吸収する。' + (v >= 50 ? '（上限）' : ''); }
      case 'wind_boots': { var w2 = Math.min(100, pct(0.10 * f)); return '移動速度+' + w2 + '%。' + (w2 >= 100 ? '（上限）' : ''); }
      case 'heavy_blow': { var hb = Math.min(100, pct(0.10 * f)); return '攻撃のノックバック距離+' + hb + '%。' + (hb >= 100 ? '（上限）' : ''); }
      case 'iron_skin': { var ir = Math.min(50, pct(0.10 * f)); return '被ダメージ-' + ir + '%。' + (ir >= 50 ? '（上限）' : ''); }
      case 'guard_time': { var gt = Math.min(1.5, 0.3 * f); return '被弾後の無敵時間+' + gt.toFixed(1) + '秒。' + (gt >= 1.5 ? '（上限）' : ''); }
      case 'revival': { var rv = Math.min(80, 30 + 5 * (lv - 1)); return 'ダウン時に1回だけ体力' + rv + '%で復活する。' + (rv >= 80 ? '（上限）' : ''); }
      case 'spike_guard': { var sg = Math.min(90, 50 + 5 * (lv - 1)); return 'トゲのダメージ-' + sg + '%。' + (sg >= 90 ? '（上限）' : ''); }
      case 'landing_shock': return '着地時に周囲の敵へ' + Math.round(40 * (1 + 0.5 * (lv - 1))) + 'ダメージ＋ノックバック。';
      case 'kill_charge': { var kc = Math.min(3, 0.5 * f); return '敵を倒すたびスキルリキャストが' + kc.toFixed(1) + '秒進む。' + (kc >= 3 ? '（上限）' : ''); }
      default: return p.desc;
    }
  }
  function findById(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }

  // ---------- 状態 ----------
  var me = { uid: null, name: 'ゲストグラちゃん', portrait: '', frame: '', inGravity: false, linked: false, linkToken: '' };
  var save = null;
  var players = [];        // クラウド上の他ユーザー一覧
  var playersLoaded = false;
  var partner = null;      // 選択中の相棒データ {uid,name,portrait,level,equip}
  var soundOn = true;

  function defaultSave() {
    return {
      v: 1, updatedAt: 0, uid: me.uid, name: me.name, portrait: me.portrait, frame: me.frame || '',
      level: 1, exp: 0, coins: 0, gems: 0, best: 0, usedCount: 0,
      weaponLv: {}, passiveLv: {}, skillLv: {},
      owned: { weapon: ['star_blade'], passive: ['star_badge'] },
      equip: { weapon: 'star_blade', passives: ['star_badge'] },
      follow: [], followers: [], partnerUid: null, mergePending: false, platform: '', linkToken: ''
    };
  }
  function sanitizeSave(d) {
    var s = defaultSave();
    if (!d || typeof d !== 'object') return s;
    s.updatedAt = +d.updatedAt || 0;
    s.uid = (d.uid !== undefined && d.uid !== null) ? String(d.uid) : null;
    s.name = typeof d.name === 'string' && d.name ? d.name : s.name;
    s.portrait = typeof d.portrait === 'string' ? d.portrait : '';
    s.frame = typeof d.frame === 'string' ? d.frame : '';
    s.usedCount = Math.max(0, Math.floor(+d.usedCount || 0));
    ['weaponLv', 'passiveLv', 'skillLv'].forEach(function (k) {
      if (d[k] && typeof d[k] === 'object') {
        Object.keys(d[k]).forEach(function (id) {
          var lv = Math.floor(+d[k][id] || 0);
          if (lv > 1) s[k][id] = Math.min(99, lv);
        });
      }
    });
    s.level = Math.max(1, Math.min(999, +d.level || 1));
    s.exp = Math.max(0, +d.exp || 0);
    s.coins = Math.max(0, Math.floor(+d.coins || 0));
    s.gems = Math.max(0, Math.floor(+d.gems || 0));
    s.best = Math.max(0, Math.floor(+d.best || 0));
    if (d.owned) {
      if (Array.isArray(d.owned.weapon) && d.owned.weapon.length)
        s.owned.weapon = d.owned.weapon.filter(function (x) { return typeof x === 'string'; });
      var oldAcc = Array.isArray(d.owned.passive) ? d.owned.passive
        : Array.isArray(d.owned.accessory) ? d.owned.accessory : null;
      if (oldAcc && oldAcc.length)
        s.owned.passive = oldAcc.filter(function (x) { return typeof x === 'string'; });
    }
    if (d.equip) {
      if (typeof d.equip.weapon === 'string') s.equip.weapon = d.equip.weapon;
      if (Array.isArray(d.equip.passives))
        s.equip.passives = d.equip.passives.filter(function (x) { return typeof x === 'string'; }).slice(0, MAX_PASSIVES);
      else if (typeof d.equip.accessory === 'string')
        s.equip.passives = [d.equip.accessory];
    }
    // 所持していないパッシブは外し、重複も除く
    s.equip.passives = s.equip.passives.filter(function (id, i, arr) {
      return s.owned.passive.indexOf(id) >= 0 && arr.indexOf(id) === i;
    }).slice(0, MAX_PASSIVES);
    if (Array.isArray(d.follow)) s.follow = d.follow.filter(function (x) { return typeof x === 'string'; }).slice(0, 200);
    if (Array.isArray(d.followers)) s.followers = d.followers.filter(function (x) { return typeof x === 'string'; }).slice(0, 500);
    s.partnerUid = typeof d.partnerUid === 'string' ? d.partnerUid : null;
    s.mergePending = d.mergePending === true;
    s.platform = typeof d.platform === 'string' ? d.platform : '';
    s.linkToken = typeof d.linkToken === 'string' ? d.linkToken : '';
    return s;
  }

  // ---------- 保存 ----------
  // ローカル保存はCache APIを使う（GRAVITYでもアプリを閉じて開き直しても残る。
  // localStorageはアプリ終了で消えるため控えとしてだけ書く）。
  var CACHE_NAME = 'gravity-runners-save-v1';
  function cacheKey() {
    return 'https://gravity-runners.local/save' + (me.uid ? '/' + me.uid : '');
  }
  function localLoad() {
    try {
      var raw = localStorage.getItem(LOCAL_KEY + (me.uid ? ':' + me.uid : ''));
      if (raw) return sanitizeSave(JSON.parse(raw));
    } catch (e) { /* 読めなければ新規 */ }
    return null;
  }
  function cacheLoad() {
    if (!window.caches) return Promise.resolve(null);
    return caches.open(CACHE_NAME)
      .then(function (c) { return c.match(cacheKey()); })
      .then(function (res) { return res ? res.json() : null; })
      .then(function (d) { return d ? sanitizeSave(d) : null; })
      .catch(function () { return null; });
  }
  function stampIdentity() {
    save.platform = me.inGravity ? 'gravity'
      : me.linked ? (/Android/i.test(navigator.userAgent) ? 'android-web' : 'web') : save.platform;
    if (me.linkToken) save.linkToken = me.linkToken;
  }
  function localSave() {
    save.updatedAt = Date.now();
    stampIdentity();
    save.uid = me.uid; save.name = me.name; save.portrait = me.portrait; save.frame = me.frame || save.frame || '';
    var text = JSON.stringify(save);
    try { localStorage.setItem(LOCAL_KEY + (me.uid ? ':' + me.uid : ''), text); } catch (e) { /* 控えが書けなくてもよい */ }
    if (window.caches) {
      caches.open(CACHE_NAME).then(function (c) {
        return c.put(cacheKey(), new Response(text, { headers: { 'Content-Type': 'application/json' } }));
      }).catch(function () { /* 保存できなくても遊べる */ });
    }
  }
  var cloudSaveBlocked = false; // 起動時にクラウドが読めず白紙で始めた時は上書き防止で保存しない
  function cloudSave() {
    // GRAVITY外ではクラウド保存しない。呼ぶのはゲームリザルト時とガチャ時のみ（回数節約）。
    if ((!me.inGravity && !me.linked) || !me.uid) return Promise.resolve(false);
    if (cloudSaveBlocked) {
      // 保存のタイミングでもう一度読み直し、読めたら前のデータへ今回分を加算して保存する
      return cloudLoad().then(function (cloud) {
        if (cloud === 'error') return false; // まだ読めない。次回起動時の加算に回す
        if (cloud) {
          cloud.coins += save.coins;
          cloud.gems += save.gems;
          cloud.best = Math.max(cloud.best, save.best);
          cloud.mergePending = false;
          save = cloud;
          toast('前のデータに今回分を加算したよ');
        }
        cloudSaveBlocked = false;
        save.mergePending = false;
        localSave();
        return cloudSave();
      });
    }
    save.uid = me.uid; save.name = me.name; save.portrait = me.portrait; save.frame = me.frame || save.frame || '';
    stampIdentity();
    return fetch(API + '/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: CLOUD_PREFIX + me.uid, data: save })
    }).then(function (r) { return r.json(); })
      .then(function (j) { return !!(j && j.ok); })
      .catch(function () { return false; });
  }
  function cloudLoad() {
    if ((!me.inGravity && !me.linked) || !me.uid) return Promise.resolve(null);
    return fetch(API + '/load?userId=' + encodeURIComponent(CLOUD_PREFIX + me.uid))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) return 'error';
        return j.data ? sanitizeSave(j.data) : null;
      })
      .catch(function () { return 'error'; });
  }
  // IDごとにセーブは2つ：本体（grunners:<uid>）とフレンド使用用（grunners-use:<uid>）。
  // 相棒に使われた分は使用用セーブに溜まり、ログイン時に値があれば
  // ポイントへ換えて、使用用セーブをクリアして保存する。
  // 同じユーザーからは1日1回まで（サーバー側でタイムスタンプ判定）。
  var pendingUse = null;
  function claimUseReward() {
    // 起動時にフレンド使用用セーブを確認し、値があれば受け取りポップアップを出す準備だけする。
    // 実際に受け取るのはボタンが押された時（その時に使用用セーブをクリアして保存）。
    if ((!me.inGravity && !me.linked) || !me.uid) return Promise.resolve(0);
    var useKey = 'grunners-use:' + me.uid;
    return fetch(API + '/load?userId=' + encodeURIComponent(useKey))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var d = (j && j.ok && j.data) ? j.data : null;
        var count = d ? Math.max(0, Math.floor(+d.count || 0)) : 0;
        if (d && save) {
          var changed = false;
          Object.keys(d.follows || {}).forEach(function (uid) {
            if (save.followers.indexOf(uid) < 0) { save.followers.push(uid); changed = true; }
          });
          Object.keys(d.unfollows || {}).forEach(function (uid) {
            var i = save.followers.indexOf(uid);
            if (i >= 0) { save.followers.splice(i, 1); changed = true; }
          });
          if (changed) localSave();
        }
        if (count) pendingUse = { count: count, lastBy: (d && d.lastBy) || {},
          follows: (d && d.follows) || {}, unfollows: (d && d.unfollows) || {} };
        return count;
      })
      .catch(function () { return 0; });
  }
  function showClaimPopup() {
    if (!pendingUse) return;
    var count = pendingUse.count;
    document.getElementById('gr-claim-msg').textContent = count + '人のグラ友と冒険したよ！';
    var btn = document.getElementById('gr-claim-btn');
    btn.textContent = (count * 100) + 'ポイント受け取る';
    document.getElementById('gr-claim').classList.add('on');
    var claimed = false;
    btn.onclick = function () {
      btn.disabled = true;
      if (!claimed) {
        claimed = true;
        save.usedCount = (save.usedCount || 0) + count;
        save.coins += count * 100;
        localSave();
        SFX.gem();
      }
      // 使用用セーブをクリアして保存（1日1回の判定用タイムスタンプは残す）。
      // 本体はローカルのみ。次回リザルト・ガチャ時にクラウドへ。
      var cleared = { count: 0, lastBy: pendingUse.lastBy, follows: pendingUse.follows || {}, unfollows: pendingUse.unfollows || {}, updatedAt: Date.now() };
      pendingUse = null;
      fetch(API + '/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'grunners-use:' + me.uid, data: cleared })
      }).then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.ok) throw new Error('save failed');
          document.getElementById('gr-claim').classList.remove('on');
          btn.disabled = false;
          toast((count * 100) + 'ポイント受け取った！');
          renderHome();
        })
        .catch(function () {
          // クリア保存が確認できるまでポップアップを閉じない（再タップで保存だけ再試行）
          pendingUse = { count: count, lastBy: cleared.lastBy, follows: cleared.follows, unfollows: cleared.unfollows };
          btn.disabled = false;
          btn.textContent = 'もう一度タップして保存';
          toast('保存に失敗したよ。もう一度タップしてね');
        });
    };
  }
  var inboxMap = {}; // uid -> 受け取りボックス {follows, unfollows}
  function loadInboxes() {
    return fetch(API + '/list?prefix=' + encodeURIComponent('grunners-use:') + '&limit=100')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        inboxMap = {};
        if (j && j.ok && Array.isArray(j.items)) j.items.forEach(function (it) {
          inboxMap[String(it.userId).slice('grunners-use:'.length)] = it.data || {};
        });
      }).catch(function () {});
  }
  function loadPlayers() {
    return Promise.all([loadInboxes(),
    fetch(API + '/list?prefix=' + encodeURIComponent(CLOUD_PREFIX) + '&limit=100')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        playersLoaded = true;
        if (!j || !j.ok || !Array.isArray(j.items)) { players = []; return players; }
        players = j.items.map(function (it) {
          var uid = (it.data && it.data.uid !== undefined && it.data.uid !== null)
            ? String(it.data.uid) : String(it.userId).slice(CLOUD_PREFIX.length);
          var d = sanitizeSave(it.data);
          return { uid: uid, name: d.name, portrait: d.portrait, frame: d.frame, level: d.level, best: d.best,
                   equip: d.equip, weaponLv: d.weaponLv, passiveLv: d.passiveLv, skillLv: d.skillLv, usedCount: d.usedCount,
                   follow: d.follow, followers: d.followers, updatedAt: d.updatedAt };
        }).filter(function (p) { return p.uid && p.uid !== me.uid; });
        return players;
      })]).then(function (r) { return r[1]; })
      .catch(function () { playersLoaded = true; players = []; return players; });
  }
  // フォロー／解除は相手の本体を書き換えず、受け取りボックスへ追加する
  function notifyFollow(uid, on) {
    var box = inboxMap[uid] || (inboxMap[uid] = { follows: {}, unfollows: {} });
    box.follows = box.follows || {}; box.unfollows = box.unfollows || {};
    if (me.uid) {
      if (on) { box.follows[me.uid] = 1; delete box.unfollows[me.uid]; }
      else { box.unfollows[me.uid] = 1; delete box.follows[me.uid]; }
    }
    if ((!me.inGravity && !me.linked) || !me.uid) return;
    fetch(API + '/use', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: CLOUD_PREFIX + uid, fromUid: me.uid, type: on ? 'follow' : 'unfollow' })
    }).catch(function () {});
  }

  // ---------- GRAVITY SDK（ユーザー情報の取得だけに使う） ----------
  function fetchMyInfo() {
    return new Promise(function (resolve) {
      if (!window.AgentSDK || !window.AgentSDK.user || !window.AgentSDK.user.getMyUserInfo) return resolve(false);
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 3000);
      try {
        window.AgentSDK.user.getMyUserInfo().then(function (result) {
          if (done) return; done = true; clearTimeout(timer);
          if (result && result.errno === 0 && result.data && result.data.user_id) { // ブラウザのシェアページでは user_id:0 のダミーが返るのでGRAVITY内扱いしない
            me.uid = String(result.data.user_id);
            me.name = result.data.name || 'グラちゃん';
            me.portrait = result.data.portrait || result.data.portait || '';
            var fr = result.data.portrait_frame;
            me.frame = typeof fr === 'string' ? fr
              : fr && typeof fr === 'object' ? (fr.url || fr.image || fr.src || fr.frame_url || '') : '';
            me.inGravity = true;
            resolve(true);
          } else resolve(false);
        }).catch(function () { if (!done) { done = true; clearTimeout(timer); resolve(false); } });
      } catch (e) { clearTimeout(timer); resolve(false); }
    });
  }

  // ---------- プロフィールを開く（Fall_Grasの方式） ----------
  function openProfile(uid) {
    if (me.inGravity) {
      var paramObj = { uid: Number(uid), selectedIndex: 0, web_url: 'https://www.gravity.place/user/' + uid, s: 'web', b: 'user' };
      var innerUrl = 'usercenter?0=' + encodeURIComponent(JSON.stringify(paramObj));
      var deepLink = 'slme://internal?type=5&ani=1&url=' + encodeURIComponent(innerUrl);
      try { window.top.location.href = deepLink; }
      catch (e) {
        var i = document.createElement('iframe');
        i.style.cssText = 'position:absolute;width:0;height:0;opacity:0';
        i.src = deepLink; document.body.appendChild(i);
        setTimeout(function () { i.remove(); }, 5000);
      }
    } else {
      window.open('https://www.gravity.place/user/' + uid, '_blank');
    }
  }

  // ---------- 音（WebAudio合成） ----------
  var audioCtx = null;
  function beep(freq, dur, type, vol, slideTo) {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'square'; o.frequency.value = freq;
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.05, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* 音が出なくても遊べる */ }
  }
  var SFX = {
    jump: function () { beep(420, 0.14, 'square', 0.04, 760); },
    hit: function () { beep(180, 0.07, 'sawtooth', 0.035, 90); },
    kill: function () { beep(660, 0.12, 'square', 0.045, 990); },
    coin: function () { beep(1180, 0.09, 'sine', 0.05, 1560); },
    gem: function () { beep(880, 0.16, 'sine', 0.06, 1760); },
    hurt: function () { beep(220, 0.18, 'sawtooth', 0.06, 110); },
    skill: function () { beep(520, 0.25, 'triangle', 0.07, 1240); },
    swap: function () { beep(740, 0.1, 'sine', 0.045, 520); },
    result: function () { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { beep(f, 0.22, 'triangle', 0.06); }, i * 130); }); }
  };

  // ---------- レイアウト ----------
  function topExclusion() { return window.innerHeight >= 812 ? 98 : 74; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var app, screens = {};
  var CSS = [
    '*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}',
    '#gr-root{position:fixed;inset:0;font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;color:#fff;overflow:hidden;background:linear-gradient(180deg,#141b3d 0%,#27356e 55%,#3a4a8f 100%)}',
    '.gr-screen{position:absolute;inset:0;display:none;flex-direction:column}',
    '.gr-screen.on{display:flex}',
    '.gr-pad{padding:calc(var(--gr-top) + 10px) 16px 16px;flex:1;display:flex;flex-direction:column;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}',
    '.gr-title{font-size:34px;font-weight:900;text-align:center;letter-spacing:1px;text-shadow:0 3px 0 #1b2450,0 6px 14px rgba(0,0,0,.45)}',
    '.gr-title .x{color:#ffd94d}',
    '.gr-sub{text-align:center;opacity:.85;font-size:13px;margin-top:2px}',
    '.gr-card{background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.25);border-radius:16px;padding:12px}',
    '.gr-btn{display:block;width:100%;border:none;border-radius:16px;padding:15px;font-size:18px;font-weight:800;color:#fff;background:linear-gradient(180deg,#ffb340,#ff7a3c);box-shadow:0 4px 0 #c44f14;cursor:pointer;font-family:inherit}',
    '.gr-btn:active{transform:translateY(3px);box-shadow:0 1px 0 #c44f14}',
    '.gr-btn.sub{background:rgba(255,255,255,.16);box-shadow:0 4px 0 rgba(0,0,0,.35);font-size:16px;padding:12px}',
    '.gr-btn:disabled{opacity:.45}',
    '.gr-row{display:flex;gap:10px}',
    '.gr-row>*{flex:1}',
    '.gr-tabs{display:flex;gap:8px;margin:10px 0}',
    '.gr-tab{flex:1;padding:10px 2px;white-space:nowrap;border-radius:12px;border:2px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit}',
    '.gr-tab.on{background:#ffd94d;color:#5a3b00;border-color:#ffd94d}',
    '.gr-list{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;min-height:0;padding-bottom:8px}',
    '.gr-item{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.2);border-radius:14px;padding:10px;margin-bottom:8px}',
    '.gr-item .ic{font-size:30px;width:44px;text-align:center;flex:none}',
    '.gr-item img.ic{width:44px;height:44px;border-radius:50%;object-fit:cover;background:#fff}',
    '.gr-item .grow{flex:1;min-width:0}',
    '.gr-item .nm{font-weight:800;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.gr-item .ds{font-size:12px;opacity:.85;line-height:1.35}',
    '.gr-mini{border:none;border-radius:10px;padding:8px 10px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;background:#ffd94d;color:#5a3b00;flex:none}',
    '.gr-mini.ghost{background:rgba(255,255,255,.18);color:#fff}',
    '.gr-mini:disabled{opacity:.5}',
    '.gr-statbar{display:flex;justify-content:center;gap:14px;font-weight:800;font-size:15px;margin:8px 0}',
    '.gr-mainrow{flex:1;display:flex;gap:12px;min-height:0;margin-top:6px}',
    '.gr-charcol{flex:0 0 44%;display:flex;flex-direction:column;align-items:center;min-height:0}',
    '.gr-preview{width:100%;max-width:240px;flex:1;min-height:0;object-fit:contain}',
    '.gr-chardesc{width:100%;background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.25);border-radius:14px;padding:10px;min-height:74px}',
    '.gr-sidecol{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}',
    '.gr-sidehead{font-weight:900;font-size:13px;opacity:.85;margin:10px 0 6px}',
    '.gr-equiprow{display:flex;align-items:center;gap:8px;word-break:keep-all;overflow-wrap:anywhere;background:rgba(255,255,255,.05);border:2px solid rgba(255,255,255,.16);border-radius:12px;padding:8px 10px;margin-bottom:6px;font-weight:800;font-size:14px}',
    '#gr-preview-home{width:185%;max-width:none;margin-right:-85%}',
    '.gr-nameitem{display:block;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.2);border-radius:12px;padding:12px;margin-bottom:8px;color:#fff;font-weight:800;font-size:15px;cursor:pointer;font-family:inherit}',
    '.gr-nameitem.sel{border-color:#ffd94d;background:rgba(255,217,77,.22)}',
    '.gr-equiptop{flex:0 0 32%;display:flex;flex-direction:column;align-items:center;min-height:0}',
    '.gr-equiptop .gr-preview{width:100%;max-width:none;flex:1;min-height:0}',
    '.gr-equipbottom{flex:1;display:flex;gap:12px;min-height:0;margin-top:8px}',
    '.gr-equipbottom .gr-chardesc{flex:0 0 42%;overflow-y:auto}',
    '.gr-nameitem .nic{display:inline-block;width:30px;text-align:center;vertical-align:middle;margin-right:4px}',
    '#gr-gacha-stage{position:relative;flex:1;min-height:300px;overflow:hidden;touch-action:pan-y}',
    '.gr-gacha-banner{position:absolute;top:50%;left:50%;width:min(72vw,300px);aspect-ratio:300/392;transform:translate(-50%,-50%) scale(.82);opacity:.45;transition:all .45s cubic-bezier(.2,.9,.3,1);pointer-events:none}',
    '.gr-gacha-banner[data-gbanner="weapon"]{transform:translate(calc(-50% - 62vw),-50%) scale(.82)}',
    '.gr-gacha-banner[data-gbanner="passive"]{transform:translate(calc(-50% + 62vw),-50%) scale(.82)}',
    '.gr-gacha-banner.active{transform:translate(-50%,-50%) scale(1);opacity:1}',
    '.gr-gacha-banner.peek-left{transform:translate(calc(-50% - 62vw),-50%) scale(.82)}',
    '.gr-gacha-banner.peek-right{transform:translate(calc(-50% + 62vw),-50%) scale(.82)}',
    '.gr-gacha-frame{position:absolute;inset:0;border-radius:26px;background:radial-gradient(ellipse at 50% 42%,rgba(190,220,255,.95) 0%,rgba(110,160,255,.85) 45%,rgba(70,90,230,.9) 100%);border:3px solid rgba(230,245,255,.95);box-shadow:0 0 46px rgba(150,195,255,.85),inset 0 0 44px rgba(255,255,255,.5)}',
    '#gr-gacha-list{position:fixed;inset:0;z-index:66;display:none;background:rgba(8,10,30,.66)}',
    '#gr-gacha-list.on{display:block}',
    '#gr-claim{position:fixed;inset:0;z-index:65;display:none;background:rgba(8,10,30,.62)}',
    '#gr-claim.on{display:block}',
    '#gr-gacha-fx{position:fixed;inset:0;z-index:70;display:none;background:radial-gradient(ellipse at 50% 65%,#2c3a7d 0%,#141b3d 55%,#0a0e26 100%)}',
    '#gr-gacha-fx.on{display:block}',
    '#gr-gacha-fx canvas{position:absolute;inset:0;width:100%;height:100%}',
    '.gr-gacha-card{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%) scale(.6);opacity:0;width:min(72vw,300px);text-align:center;padding:26px 18px 20px;border-radius:22px;background:linear-gradient(180deg,rgba(90,110,220,.35),rgba(30,38,96,.55));border:2px solid rgba(180,205,255,.75);box-shadow:0 0 42px rgba(140,175,255,.65),inset 0 0 30px rgba(140,175,255,.25);transition:all .45s cubic-bezier(.2,1.6,.4,1)}',
    '.gr-gacha-card.show{transform:translate(-50%,-50%) scale(1);opacity:1}',
    '.gr-gacha-btns{position:absolute;left:0;right:0;bottom:calc(28px + env(safe-area-inset-bottom));display:flex;gap:12px;justify-content:center;padding:0 22px;opacity:0;pointer-events:none;transition:opacity .4s}',
    '.gr-gacha-btns.show{opacity:1;pointer-events:auto}',
    '#gr-link-btn{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:60;border:2px solid rgba(255,255,255,.45);background:rgba(20,24,60,.82);color:#fff;font-weight:900;font-size:14px;border-radius:999px;padding:9px 18px;cursor:pointer;display:none;max-width:86vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#gr-link{position:fixed;inset:0;z-index:90;background:rgba(8,10,34,.78);display:none;align-items:center;justify-content:center;padding:18px}',
    '#gr-link.on{display:flex}',
    '#gr-sound{position:fixed;top:calc(var(--gr-top,98px) + 8px);right:12px;z-index:60;width:48px;height:48px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(20,24,60,.72);color:#fff;font-size:20px;cursor:pointer}',
    '.gr-bottomnav{display:flex;gap:6px;padding:8px 10px calc(10px + env(safe-area-inset-bottom));background:rgba(16,22,52,.92);border-top:2px solid rgba(255,255,255,.2)}',
    '.gr-navbtn{flex:1;border:2px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;border-radius:14px;padding:8px 2px;font-weight:900;font-size:12px;cursor:pointer;font-family:inherit}',
    '.gr-navbtn .ic{display:block;font-size:20px;line-height:1.15}',
    '.gr-navbtn.on{background:#ffd94d;color:#5a3b00;border-color:#ffd94d}',
    '.gr-navbtn:active{transform:translateY(2px)}',
    '#gr-canvas{position:absolute;inset:0;display:block}',
    '.gr-hud{position:absolute;left:0;right:0;top:calc(var(--gr-top) + 8px);display:flex;justify-content:space-between;align-items:flex-start;padding:0 68px 0 12px;pointer-events:none}',
    '.gr-dist{font-size:26px;font-weight:900;text-shadow:0 2px 6px rgba(0,0,0,.6)}',
    '.gr-hpwrap{width:140px;margin-bottom:5px}',
    '.gr-hpname{font-size:11px;font-weight:800;text-shadow:0 1px 3px rgba(0,0,0,.7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.gr-hpbar{height:10px;border-radius:5px;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.6);overflow:hidden}',
    '.gr-hpfill{height:100%;background:linear-gradient(90deg,#57e389,#b6f09c);transition:width .15s}',
    '.gr-ctl{position:absolute;bottom:18px;display:flex;gap:12px;align-items:flex-end}',
    '.gr-round{width:74px;height:74px;border-radius:50%;border:3px solid rgba(255,255,255,.75);background:rgba(20,27,61,.55);color:#fff;font-size:13px;font-weight:900;cursor:pointer;font-family:inherit;position:relative;overflow:hidden}',
    '.gr-round .ic{font-size:26px;display:block;line-height:1.1}',
    '.gr-round .cd{position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.55);pointer-events:none}',
    '.gr-round:active{background:rgba(255,217,77,.6)}',
    '.gr-toast{position:absolute;left:50%;top:calc(var(--gr-top) + 64px);transform:translateX(-50%);background:rgba(0,0,0,.65);padding:8px 16px;border-radius:999px;font-weight:800;font-size:14px;pointer-events:none;opacity:0;transition:opacity .25s;white-space:nowrap;z-index:5}',
    '.gr-result-num{font-size:52px;font-weight:900;text-align:center;color:#ffd94d;text-shadow:0 3px 0 #8a5a00}',
    '.gr-kv{display:flex;justify-content:space-between;padding:6px 4px;font-weight:700;border-bottom:1px dashed rgba(255,255,255,.3)}'
  ].join('\n');

  // ---------- ステータス計算 ----------
  function weaponLvOf(lvMap, id) { return (lvMap && lvMap[id]) || 1; }
  function charStats(level, equip, weaponLv, passiveLv, skillLv) {
    var w = findById(WEAPONS, equip.weapon);
    var wlv = weaponLvOf(weaponLv, w.id);
    var passiveIds = Array.isArray(equip.passives) ? equip.passives.slice(0, MAX_PASSIVES)
      : equip.accessory ? [equip.accessory] : [];
    var st = {
      weapon: w, passives: [],
      maxHp: Math.round(100 + (level - 1) * 9),
      atk: w.dmg * (1 + 0.1 * (wlv - 1)),
      weaponLv: wlv,
      skillLv: weaponLvOf(skillLv, w.id),
      skillMul: 1 + 0.25 * (weaponLvOf(skillLv, w.id) - 1), // ダブりでスキル倍率アップ
      jumpMul: 1, regenMul: 1, coinMul: 1, magnet: false,
      intervalMul: 1, recastMul: 1, crit: 0, heartMul: 1,
      lifesteal: 0, moveMul: 1, knockMul: 1, dmgCut: 0, guardAdd: 0,
      revivePct: 0, spikeCut: 0, landingDmg: 0, killCharge: 0
    };
    passiveIds.forEach(function (id) {
      var p = ALL_PASSIVES.filter(function (x) { return x.id === id; })[0];
      if (!p) return;
      st.passives.push(p);
      var f = 1 + 0.3 * (weaponLvOf(passiveLv, id) - 1); // ダブり強化で効果アップ
      if (p.hp) st.maxHp += Math.round(p.hp * f);
      if (p.atkMul) st.atk *= 1 + (p.atkMul - 1) * f;
      if (p.jumpMul) st.jumpMul *= 1 + (p.jumpMul - 1) * f;
      if (p.regenMul) st.regenMul *= 1 + (p.regenMul - 1) * f;
      if (p.coinMul) st.coinMul *= 1 + (p.coinMul - 1) * f;
      if (p.magnet) st.magnet = true;
      if (p.intervalMul) st.intervalMul *= Math.max(0.5, 1 + (p.intervalMul - 1) * f);
      if (p.recastMul) st.recastMul *= Math.max(0.4, 1 + (p.recastMul - 1) * f);
      if (p.crit) st.crit += p.crit * f;
      if (p.heartMul) st.heartMul *= 1 + (p.heartMul - 1) * f;
      var plv = weaponLvOf(passiveLv, id);
      if (p.id === 'vampire') st.lifesteal = Math.min(0.5, 0.05 * f);
      if (p.id === 'wind_boots') st.moveMul = 1 + Math.min(1, 0.10 * f);
      if (p.id === 'heavy_blow') st.knockMul = 1 + Math.min(1, 0.10 * f);
      if (p.id === 'iron_skin') st.dmgCut = Math.min(0.5, 0.10 * f);
      if (p.id === 'guard_time') st.guardAdd = Math.min(1.5, 0.3 * f);
      if (p.id === 'revival') st.revivePct = Math.min(0.8, 0.30 + 0.05 * (plv - 1));
      if (p.id === 'spike_guard') st.spikeCut = Math.min(0.9, 0.50 + 0.05 * (plv - 1));
      if (p.id === 'landing_shock') st.landingDmg = 40 * (1 + 0.5 * (plv - 1));
      if (p.id === 'kill_charge') st.killCharge = Math.min(3, 0.5 * f);
    });
    return st;
  }
  function expNeed(level) { return Math.round(60 * Math.pow(level, 1.35)); }

  function npcPartner() {
    return { uid: null, name: 'おたすけグラちゃん', portrait: '', level: Math.max(1, save.level),
             equip: { weapon: 'star_shooter', passives: ['star_badge', 'speed_star'] }, npc: true };
  }
  function resolvePartner() {
    if (save.partnerUid) {
      for (var i = 0; i < players.length; i++) {
        if (players[i].uid === save.partnerUid) { partner = players[i]; return partner; }
      }
    }
    partner = npcPartner();
    return partner;
  }
  function isFollowing(uid) { return save.follow.indexOf(uid) >= 0; }
  function followerSetOf(p) {
    var set = {};
    (p.followers || []).forEach(function (uid) { set[uid] = 1; });
    var box = inboxMap[p.uid] || {};
    Object.keys(box.follows || {}).forEach(function (uid) { set[uid] = 1; });
    Object.keys(box.unfollows || {}).forEach(function (uid) { delete set[uid]; });
    return set;
  }
  function followerCount(p) { return Object.keys(followerSetOf(p)).length; }

  // ---------- DOM構築 ----------
  function buildDom() {
    app = document.getElementById('app');
    app.innerHTML =
      '<style>' + CSS + '</style>' +
      '<div id="gr-root">' +
        '<div class="gr-screen" id="gr-home"></div>' +
        '<div class="gr-screen" id="gr-equip"></div>' +
        '<div class="gr-screen" id="gr-enhance"></div>' +
        '<div class="gr-screen" id="gr-gacha"></div>' +
        '<div class="gr-screen" id="gr-prep"></div>' +
        '<div class="gr-screen" id="gr-friends"></div>' +
        '<div class="gr-screen" id="gr-run">' +
          '<canvas id="gr-canvas"></canvas>' +
          '<div class="gr-hud"><div id="gr-hps"></div><div style="text-align:right">' +
            '<div class="gr-dist" id="gr-dist">0m</div><div id="gr-coins" style="font-weight:800;text-shadow:0 1px 3px rgba(0,0,0,.7)"></div>' +
          '</div></div>' +
          '<div class="gr-ctl" style="left:14px"><button class="gr-round" id="gr-swap"><span class="ic">⇆</span>入れ替え</button></div>' +
          '<div class="gr-ctl" style="right:14px">' +
            '<button class="gr-round" id="gr-skill-back"></button>' +
            '<button class="gr-round" id="gr-skill-front" style="width:86px;height:86px"></button>' +
          '</div>' +
          '<div class="gr-toast" id="gr-toast"></div>' +
        '</div>' +
        '<div class="gr-screen" id="gr-result"></div>' +
        '<button id="gr-sound" aria-label="音のON/OFF">🔊</button>' +
        '<div id="gr-link"><div class="gr-gacha-card show" style="position:relative;top:auto;left:auto;transform:none;width:min(92vw,380px);max-height:88vh;overflow-y:auto" id="gr-link-card"></div></div>' +
        '<div id="gr-claim"><div class="gr-gacha-card show" style="top:46%">' +
          '<div style="font-size:44px">🤝</div>' +
          '<div id="gr-claim-msg" style="font-weight:900;font-size:19px;line-height:1.6;margin:10px 0 16px"></div>' +
          '<button class="gr-btn" id="gr-claim-btn"></button>' +
        '</div></div>' +
        '<div id="gr-gacha-list"></div>' +
        '<div id="gr-gacha-fx"><canvas id="gr-gacha-canvas"></canvas>' +
          '<div class="gr-gacha-card" id="gr-gacha-card"></div>' +
          '<div class="gr-gacha-btns" id="gr-gacha-btns">' +
            '<button class="gr-btn sub" id="gr-gacha-close" style="flex:0 0 110px">閉じる</button>' +
            '<button class="gr-btn" id="gr-gacha-again" style="flex:1">もう1回まわす<br><small>星粒 ×1</small></button>' +
          '</div></div>' +
      '</div>';
    ['home', 'equip', 'enhance', 'gacha', 'prep', 'friends', 'run', 'result'].forEach(function (n) {
      screens[n] = document.getElementById('gr-' + n);
    });
    adjustLayout();
    var soundBtn = document.getElementById('gr-sound');
    function applySound() { soundBtn.textContent = soundOn ? '🔊' : '🔇'; }
    // 音のON/OFFはローカルに保存（Cache API＋控えのlocalStorage）
    try {
      var savedSound = localStorage.getItem('gravityRunnersSound');
      if (savedSound !== null) { soundOn = savedSound === '1'; applySound(); }
    } catch (e) {}
    if (window.caches) {
      caches.open(CACHE_NAME).then(function (c) {
        return c.match('https://gravity-runners.local/sound');
      }).then(function (res) { return res ? res.text() : null; })
        .then(function (t) { if (t !== null) { soundOn = t === '1'; applySound(); } })
        .catch(function () {});
    }
    soundBtn.onclick = function () {
      soundOn = !soundOn;
      applySound();
      try { localStorage.setItem('gravityRunnersSound', soundOn ? '1' : '0'); } catch (e) {}
      if (window.caches) {
        caches.open(CACHE_NAME).then(function (c) {
          return c.put('https://gravity-runners.local/sound', new Response(soundOn ? '1' : '0'));
        }).catch(function () {});
      }
    };
  }
  function adjustLayout() {
    document.documentElement.style.setProperty('--gr-top', topExclusion() + 'px');
  }
  window.addEventListener('resize', adjustLayout);
  function show(name) {
    if (name === 'run' || name === 'result' || name === 'prep' || name === 'friends') stopPreview();
    Object.keys(screens).forEach(function (n) { screens[n].classList.toggle('on', n === name); });
  }
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('gr-toast');
    if (!el) return;
    el.textContent = msg; el.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.opacity = '0'; }, Math.max(1800, msg.length * 110));
  }

  // ---------- ホーム / メニュー共通 ----------
  function portraitImg(p, cls) {
    var st = 'width:44px;height:44px;border-radius:50%;object-fit:cover;background:#dfe8ff;flex:none';
    var img = (p && p.portrait)
      ? '<img class="' + (cls || 'ic') + '" src="' + esc(p.portrait) + '" alt="" style="' + st + '">'
      : '<img class="' + (cls || 'ic') + '" src="' + (IMG.grachan_home || IMG.grachan) + '" alt="" style="' + st + ';object-fit:contain">';
    if (p && p.frame) {
      return '<span style="position:relative;width:44px;height:44px;flex:none;display:inline-block">' + img +
        '<img src="' + esc(p.frame) + '" alt="" style="position:absolute;inset:-4px;width:52px;height:52px;object-fit:contain;pointer-events:none"></span>';
    }
    return img;
  }
  var NAV = [
    { key: 'equip', label: '装備変更', icon: '🎒' },
    { key: 'enhance', label: '強化', icon: '🔨' },
    { key: 'home', label: 'ホーム', icon: '🏠' },
    { key: 'gacha', label: 'ガチャ', icon: '🎰' },
    { key: 'friends', label: 'フレンド', icon: '👥' }
  ];
  function navHtml(active) {
    return '<div class="gr-bottomnav">' + NAV.map(function (n) {
      var key = n.key, label = n.label, icon = n.icon;
      return '<button class="gr-navbtn' + (n.key === active ? ' on' : '') + '" data-nav="' + key + '">' +
        '<span class="ic">' + icon + '</span>' + label + '</button>';
    }).join('') + '</div>';
  }
  function bindNav(container) {
    container.querySelectorAll('[data-nav]').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-nav');
        SFX.swap();
        if (k === 'equip') renderEquip('weapon');
        else if (k === 'enhance') renderEnhance();
        else if (k === 'home') renderHome();
        else if (k === 'gacha') renderGacha();
        else if (k === 'friends') renderFriends('following');
      };
    });
  }
  function charPanelHtml(descHtml, screenKey) {
    return '<div class="gr-charcol">' +
      '<canvas class="gr-preview" id="gr-preview-' + screenKey + '" width="' + (screenKey === 'home' ? 440 : 240) + '" height="320"></canvas>' +
      '<div class="gr-chardesc">' + (descHtml || '') + '</div></div>';
  }
  // キャラプレビュー（装備画面では武器の攻撃間隔で振り続ける）
  var preview = { raf: 0, weaponId: null, swing: false, particles: [], shots: [], lastCycle: -1, start: 0, t: 0, skillAt: -9, ghostUntil: -9 };
  function stopPreview() {
    if (preview.raf) cancelAnimationFrame(preview.raf);
    preview.raf = 0;
  }
  function startPreview(weaponId, swing, screenKey) {
    stopPreview();
    preview.weaponId = weaponId;
    preview.swing = swing;
    preview.particles = [];
    preview.shots = [];
    preview.lastCycle = -1;
    preview.start = performance.now();
    preview.skillAt = -9; preview.ghostUntil = -9;
    var cv = document.getElementById('gr-preview-' + screenKey);
    if (!cv) return;
    if (screenKey === 'equip' || screenKey === 'enhance') {
      cv.style.cursor = 'pointer';
      cv.onclick = function () {
        preview.skillAt = preview.t; preview.skillFxDone = false;
        var w = findById(WEAPONS, preview.weaponId || save.equip.weapon);
        SFX.skill();
        toast(w.icon + ' ' + w.skill + '！');
      };
    }
    var ctx = cv.getContext('2d');
    function frame(now) {
      if (!document.getElementById('gr-preview-' + screenKey)) { preview.raf = 0; return; }
      drawPreview(ctx, cv, (now - preview.start) / 1000);
      preview.raf = requestAnimationFrame(frame);
    }
    preview.raf = requestAnimationFrame(frame);
  }
  function drawPreview(ctx, cv, t) {
    preview.t = t;
    var W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    var w = findById(WEAPONS, preview.weaponId || save.equip.weapon);
    var isGun = w.kind === 'shot' || w.kind === 'spread' || w.kind === 'homing';
    var wide = W > 340;
    var size = wide ? 175 : 190;
    var cx = wide ? W * 0.2 : W * 0.44, feet = H - 26 + Math.sin(t * 2.2) * 3;
    // 影
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(cx, H - 18, 52, 10, 0, 0, 6.29); ctx.fill();
    // 腕の角度
    var armAng;
    var skillProg = (t - preview.skillAt) / 0.7;
    if (skillProg >= 0 && skillProg < 1) {
      if (!preview.skillFxDone) {
        preview.skillFxDone = true;
        spawnPreviewSkillFx(w, cx, feet, t);
      }
      // スキル動作: 大きく振りかぶって振り下ろす（槍は大きく引いて突く）
      if (w.kind === 'spear') {
        armAng = 0.35;
      } else if (isGun) {
        armAng = 0.28 - Math.sin(skillProg * Math.PI) * 0.5;
      } else {
        var se = skillProg < 0.4 ? skillProg / 0.4 * 0.3 : 0.3 + (skillProg - 0.4) / 0.6 * 0.7;
        armAng = -0.95 + se * 2.2;
      }
    } else if (preview.swing) {
      var cycle = Math.floor(t / w.interval);
      var ct = t - cycle * w.interval;
      if (cycle !== preview.lastCycle) {
        preview.lastCycle = cycle;
        if (t > 0.05) spawnPreviewFx(w, cx, feet);
      }
      if (ct < 0.26) {
        var prog = ct / 0.26;
        if (w.kind === 'spear') {
          armAng = 0.35; // 前後の移動（thrustOff）で突く
        } else if (isGun) armAng = 0.28 - Math.sin(prog * Math.PI) * 0.34;
        else {
          var ease = prog < 0.35 ? prog / 0.35 * 0.25 : 0.25 + (prog - 0.35) / 0.65 * 0.75;
          armAng = -0.62 + ease * 1.78;
        }
      } else {
        armAng = isGun ? 0.28 : 0.72;
      }
    } else {
      armAng = w.kind === 'spear' ? 0.35 : (isGun ? 0.28 : 0.72) + Math.sin(t * 2.2) * 0.05;
    }
    var thrustOff = 0;
    if (w.kind === 'spear') {
      if (skillProg >= 0 && skillProg < 1) {
        thrustOff = skillProg < 0.4 ? -26 * (skillProg / 0.4)
          : skillProg < 0.65 ? -26 + 74 * ((skillProg - 0.4) / 0.25)
          : 48 - 48 * ((skillProg - 0.65) / 0.35);
      } else if (preview.swing) {
        var cyc = Math.floor(t / w.interval), ctt = t - cyc * w.interval;
        if (ctt < 0.26) {
          var pp = ctt / 0.26;
          thrustOff = pp < 0.35 ? -20 * (pp / 0.35)
            : pp < 0.6 ? -20 + 58 * ((pp - 0.35) / 0.25)
            : 38 - 38 * ((pp - 0.6) / 0.4);
        }
      }
    }
    // 本体（右腕なし）
    if (t < preview.ghostUntil) ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#f5c98b';
    ctx.beginPath(); ctx.ellipse(cx, feet - size * 0.52, size * 0.3, size * 0.13, 0, 0, 6.29); ctx.fill();
    if (imgGrachan.complete && imgGrachan.naturalWidth) {
      var iw = size * 0.74;
      ctx.drawImage(imgGrachan, cx - iw / 2, feet - size, iw, size);
    }
    // 腕＋武器
    var shX = cx + size * 0.2, shY = feet - size * 0.34;
    var armLen = size * 0.3;
    var handAng = armAng - 0.78;
    var handX = shX + Math.cos(handAng) * armLen + thrustOff;
    var handY = shY + Math.sin(handAng) * armLen;
    var px = -Math.sin(handAng), py = Math.cos(handAng);
    var w0 = size * 0.075, w1 = size * 0.055;
    ctx.beginPath();
    ctx.moveTo(shX + px * w0, shY + py * w0);
    ctx.quadraticCurveTo((shX + handX) / 2 + px * w0 * 1.15, (shY + handY) / 2 + py * w0 * 1.15, handX + px * w1, handY + py * w1);
    ctx.quadraticCurveTo(handX + Math.cos(handAng) * w1 * 1.6, handY + Math.sin(handAng) * w1 * 1.6, handX - px * w1, handY - py * w1);
    ctx.quadraticCurveTo((shX + handX) / 2 - px * w0 * 1.15, (shY + handY) / 2 - py * w0 * 1.15, shX - px * w0, shY - py * w0);
    ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = Math.max(2, size * 0.022); ctx.strokeStyle = '#23232e'; ctx.stroke();
    var wimg = imgWeapons[w.id];
    if (wimg && wimg.complete && wimg.naturalWidth) {
      var wsize = size * (w.kind === 'smash' ? 0.78 : w.kind === 'melee' || w.kind === 'homing' ? 0.72 : 0.6);
      var ww = wsize, wh = wsize * wimg.naturalHeight / wimg.naturalWidth;
      var grip = w.grip || (w.kind === 'melee' ? [0.3, 0.8] : w.kind === 'smash' ? [0.22, 0.86]
        : w.kind === 'homing' ? [0.2, 0.88] : [0.34, 0.86]);
      ctx.save();
      ctx.translate(handX, handY);
      ctx.rotate(w.kind === 'spear' ? 0.82 : isGun ? armAng - 0.28 : armAng - 0.35);
      ctx.drawImage(wimg, -ww * grip[0], -wh * grip[1], ww, wh);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // 攻撃の軌道
    preview.shots = preview.shots.filter(function (p) { return p.life > 0 && p.x < W + 40; });
    preview.shots.forEach(function (p) {
      if (p.delay > 0) { p.delay -= 1 / 60; return; }
      p.life -= 1 / 60; p.t += 1 / 60;
      p.x += p.vx / 60;
      if (p.kind === 'comet') p.y = p.baseY + Math.sin(p.t * 9) * 26;
      else if (p.kind === 'bubble') { p.y += p.vy / 60; p.vy -= 55 / 60; }
      else p.y += p.vy / 60;
      ctx.save();
      if (p.kind === 'star') {
        ctx.fillStyle = '#ffd94d';
        ctx.shadowColor = '#ffb340'; ctx.shadowBlur = 12;
        ctx.beginPath();
        for (var i = 0; i < 10; i++) {
          var ang = i * Math.PI / 5 + p.t * 9;
          var r = i % 2 ? 6 : 13;
          var vx2 = p.x + Math.cos(ang) * r, vy2 = p.y + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(vx2, vy2); else ctx.lineTo(vx2, vy2);
        }
        ctx.closePath(); ctx.fill();
      } else if (p.kind === 'bubble') {
        ctx.strokeStyle = 'rgba(191,233,255,0.95)'; ctx.lineWidth = 2.5;
        ctx.fillStyle = 'rgba(191,233,255,0.22)';
        ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, 6.29); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(p.x - 5, p.y - 5, 3.5, 0, 6.29); ctx.fill();
      } else if (p.kind === 'bigbubble') {
        ctx.strokeStyle = 'rgba(191,233,255,0.95)'; ctx.lineWidth = 3;
        ctx.fillStyle = 'rgba(191,233,255,0.2)';
        ctx.beginPath(); ctx.arc(p.x, p.y, 44, 0, 6.29); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(p.x - 15, p.y - 15, 9, 0, 6.29); ctx.fill();
      } else if (p.kind === 'meteor') {
        ctx.font = '34px sans-serif'; ctx.textAlign = 'center';
        ctx.translate(p.x, p.y); ctx.rotate(Math.PI);
        ctx.fillText('☄️', 0, 12);
      } else if (p.kind === 'comet') {
        var grad = ctx.createLinearGradient(p.x - 54, p.y, p.x, p.y);
        grad.addColorStop(0, 'rgba(255,120,40,0)');
        grad.addColorStop(1, 'rgba(255,170,60,0.95)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(p.x - 54, p.y);
        ctx.quadraticCurveTo(p.x - 20, p.y - 13, p.x, p.y);
        ctx.quadraticCurveTo(p.x - 20, p.y + 13, p.x - 54, p.y);
        ctx.fill();
        ctx.fillStyle = '#ffe9b0';
        ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, 6.29); ctx.fill();
      } else if (p.kind === 'thrust') {
        var kt = 1 - p.life / 0.26;
        ctx.strokeStyle = 'rgba(207,232,255,' + (0.95 - kt * 0.8) + ')';
        ctx.lineWidth = 8 - kt * 4;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 60 + kt * 130, p.y); ctx.stroke();
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(p.x + 6, p.y - 9); ctx.lineTo(p.x + 50 + kt * 110, p.y - 9); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p.x + 6, p.y + 9); ctx.lineTo(p.x + 50 + kt * 110, p.y + 9); ctx.stroke();
      } else if (p.kind === 'slash') {
        var k = 1 - p.life / 0.26;
        ctx.strokeStyle = 'rgba(207,232,255,' + (0.95 - k * 0.8) + ')';
        ctx.lineWidth = 9 - k * 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 62, -1.25 + k * 0.5, 0.55 + k * 0.5);
        ctx.stroke();
      } else if (p.kind === 'ring') {
        var k2 = 1 - p.life / 0.4;
        ctx.strokeStyle = 'rgba(255,179,64,' + (0.95 - k2 * 0.85) + ')';
        ctx.lineWidth = 7 - k2 * 4;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 26 + k2 * 96, (26 + k2 * 96) * 0.3, 0, 0, 6.29);
        ctx.stroke();
      }
      ctx.restore();
    });
    // エフェクト粒子
    preview.particles = preview.particles.filter(function (p) { return p.life > 0; });
    preview.particles.forEach(function (p) {
      p.life -= 1 / 60;
      p.x += p.vx / 60; p.y += p.vy / 60; p.vy += 300 / 60;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / 0.45);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
      ctx.restore();
    });
  }
  function spawnPreviewSkillFx(w, cx, feet, t) {
    var sx = cx + 70, sy = feet - 92;
    function parts(color, n, spd) {
      for (var i = 0; i < n; i++) {
        var ang = Math.random() * 6.28;
        preview.particles.push({ x: cx + 40, y: feet - 90, vx: Math.cos(ang) * spd * (0.4 + Math.random()),
          vy: Math.sin(ang) * spd * 0.7 - 60, life: 0.7, size: 3 + Math.random() * 4, color: color });
      }
    }
    if (w.id === 'star_blade') {
      preview.shots.push({ kind: 'slash', x: cx + 40, y: feet - 90, vx: 0, vy: 0, life: 0.26, t: 0 });
      preview.shots.push({ kind: 'ring', x: cx + 40, y: feet - 8, vx: 0, vy: 0, life: 0.4, t: 0 });
      parts('#cfe8ff', 26, 300);
    } else if (w.id === 'star_shooter') {
      for (var i = 0; i < 8; i++) preview.shots.push({ kind: 'star', x: sx, y: sy + (i % 3 - 1) * 16,
        vx: 560, vy: (i % 3 - 1) * 36, life: 0.85, t: 0, delay: i * 0.07 });
    } else if (w.id === 'gravity_hammer') {
      preview.shots.push({ kind: 'ring', x: cx + 150, y: feet - 8, vx: 0, vy: 0, life: 0.4, t: 0 });
      parts('#c9a7eb', 30, 340);
    } else if (w.id === 'comet_rod') {
      for (var j = 0; j < 7; j++) preview.shots.push({ kind: 'meteor', x: cx + 40 + j * 52,
        y: feet - 240 - Math.random() * 40, vx: -30, vy: 420, life: 0.75, t: 0, delay: j * 0.08 });
    } else if (w.id === 'bubble_blaster') {
      preview.shots.push({ kind: 'bigbubble', x: sx, y: sy - 16, vx: 300, vy: -26, life: 1.3, t: 0 });
    } else if (w.id === 'first_aid_kit') {
      preview.shots.push({ kind: 'ring', x: cx, y: feet - 8, vx: 0, vy: 0, life: 0.4, t: 0 });
      parts('#8dffb0', 26, 200);
    } else if (w.id === 'gravity_lance') {
      preview.shots.push({ kind: 'thrust', x: cx + 56, y: sy, vx: 0, vy: 0, life: 0.26, t: 0 });
      parts('#cfe8ff', 18, 380);
    } else if (w.id === 'shadow_dagger') {
      preview.ghostUntil = t + 1.4;
      parts('#c9a7eb', 22, 260);
    }
  }
  function spawnPreviewFx(w, cx, feet) {
    // 攻撃の軌道そのもの（弾・泡・彗星・斬撃・衝撃波）
    var sx = cx + 70, sy = feet - 92;
    if (w.kind === 'shot') {
      preview.shots.push({ kind: 'star', x: sx, y: sy, vx: 520, vy: 0, life: 0.85, t: 0 });
    } else if (w.kind === 'spread') {
      [-0.16, 0, 0.16].forEach(function (a) {
        preview.shots.push({ kind: 'bubble', x: sx, y: sy, vx: Math.cos(a) * 400, vy: Math.sin(a) * 400, life: 1.1, t: 0 });
      });
    } else if (w.kind === 'homing') {
      preview.shots.push({ kind: 'comet', x: sx, y: sy - 10, baseY: sy - 10, vx: 400, vy: 0, life: 1.2, t: 0 });
    } else if (w.kind === 'melee' || w.kind === 'dagger') {
      preview.shots.push({ kind: 'slash', x: cx + (w.kind === 'dagger' ? 44 : 58), y: feet - 86, vx: 0, vy: 0, life: 0.26, t: 0 });
    } else if (w.kind === 'spear') {
      preview.shots.push({ kind: 'thrust', x: cx + 56, y: feet - 92, vx: 0, vy: 0, life: 0.26, t: 0 });
    } else if (w.kind === 'smash') {
      preview.shots.push({ kind: 'ring', x: cx + 86, y: feet - 8, vx: 0, vy: 0, life: 0.4, t: 0 });
    }
    var color = w.kind === 'smash' ? '#ffb340' : w.kind === 'homing' ? '#ff9a3c'
      : w.kind === 'spread' ? '#bfe9ff' : w.kind === 'shot' ? '#ffd94d' : '#cfe8ff';
    for (var i = 0; i < 10; i++) {
      var ang = -0.9 + Math.random() * 1.1;
      var spd = 130 + Math.random() * 220;
      preview.particles.push({
        x: cx + 62, y: feet - 86,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 40,
        life: 0.45, size: 2.5 + Math.random() * 3.5, color: color
      });
    }
  }
  function statLineHtml() {
    var st = charStats(save.level, save.equip, save.weaponLv, save.passiveLv);
    return '<div class="gr-statbar" style="flex-wrap:wrap;gap:8px 12px">' +
      '<span>⭐ Lv.' + save.level + '</span><span>❤️ ' + st.maxHp + '</span>' +
      '<span>⚔️ ' + Math.round(st.atk) + '</span>' +
      '<span>' + currencyTag('point', 20) + ' ' + save.coins + '</span>' +
      '<span>' + currencyTag('hoshi', 20) + ' ' + save.gems + '</span>' +
      '<span>🏆 ' + save.best + 'm</span></div>';
  }

  function renderHome() {
    resolvePartner();
    var myW = findById(WEAPONS, save.equip.weapon);
    var wlv = weaponLvOf(save.weaponLv, myW.id);
    var passiveHtml = save.equip.passives.length
      ? save.equip.passives.map(function (id) {
          var p = findById(ALL_PASSIVES, id);
          var lv = weaponLvOf(save.passiveLv, id);
          return '<div class="gr-equiprow"><span>' + p.icon + ' ' + esc(p.name) + (lv > 1 ? ' <b>Lv.' + lv + '</b>' : '') + '</span></div>';
        }).join('')
      : '<div class="gr-equiprow"><span style="opacity:.7">パッシブなし</span></div>';
    screens.home.innerHTML =
      '<div class="gr-pad" style="overflow:hidden">' +
        '<div class="gr-title" style="font-size:26px">GRAVITY<span class="x">×</span>RUNNERS</div>' +
        statLineHtml() +
        '<div class="gr-mainrow">' +
          charPanelHtml(
            '<div style="display:flex;align-items:center;gap:8px;justify-content:center">' + portraitImg({ portrait: me.portrait, frame: me.frame || save.frame }) +
            '<div style="text-align:left"><div style="font-weight:900">' + esc(me.name) + '</div>' +
            '<div style="font-size:12px;opacity:.85">使われた回数 ' + (save.usedCount || 0) + '回</div></div></div>', 'home') +
          '<div class="gr-sidecol">' +
            '<div class="gr-sidehead">現在の装備</div>' +
            '<div class="gr-equiprow main">' + weaponImgTag(myW, 34) +
              '<span>' + esc(myW.name) + (wlv > 1 ? ' <b>+' + (wlv - 1) + '</b>' : '') + '</span></div>' +
            '<div class="gr-sidehead">パッシブ（' + save.equip.passives.length + '/' + MAX_PASSIVES + '）</div>' +
            passiveHtml +
          '</div>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;margin-top:10px">' +
          (linkBtnVisible() ? '<button id="gr-home-link" style="border:2px solid rgba(255,255,255,.45);background:rgba(20,24,60,.82);color:#fff;font-weight:900;font-size:13px;border-radius:999px;padding:10px 14px;cursor:pointer;max-width:46%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
            (me.linked ? '🔗 ' + esc(me.name) + '（連携中）' : '🔗 アカウント連携') + '</button>'
            : '<button id="gr-home-recommend" style="border:2px solid rgba(255,255,255,.45);background:rgba(20,24,60,.82);color:#fff;font-weight:900;font-size:13px;border-radius:999px;padding:10px 14px;cursor:pointer;max-width:46%">📱 Androidの人へ</button>') +
          '<button class="gr-btn" id="gr-home-run" style="width:58%;border-radius:999px;padding:16px 10px;font-size:19px">🏃 走る</button>' +
        '</div>' +
      '</div>' + navHtml('home');
    bindNav(screens.home);
    document.getElementById('gr-home-run').onclick = function () { SFX.swap(); renderPrep(); };
    var hl = document.getElementById('gr-home-link');
    if (hl) hl.onclick = function () { if (me.linked) openUnlinkConfirm(); else openLinkFlow(); };
    var hr = document.getElementById('gr-home-recommend');
    if (hr) hr.onclick = openRecommend;
    show('home');
    startPreview(save.equip.weapon, false, 'home');
  }

  // ---------- 装備変更 ----------
  var equipSel = { tab: 'weapon', id: null };
  function renderEquip(tabKey, selId) {
    equipSel.tab = tabKey || 'weapon';
    var isPassive = equipSel.tab === 'passive';
    var list = (isPassive ? ALL_PASSIVES : WEAPONS).filter(function (item) {
      return save.owned[isPassive ? 'passive' : 'weapon'].indexOf(item.id) >= 0;
    });
    if (!selId || !list.some(function (i) { return i.id === selId; })) {
      selId = isPassive ? (save.equip.passives[0] || (list[0] && list[0].id)) : save.equip.weapon;
    }
    equipSel.id = selId;
    var sel = list.filter(function (i) { return i.id === selId; })[0];
    var equipped = isPassive
      ? save.equip.passives.indexOf(selId) >= 0
      : save.equip.weapon === selId;
    var desc = '';
    if (sel) {
      var lv = weaponLvOf(isPassive ? save.passiveLv : save.weaponLv, sel.id);
      desc = '<div style="font-weight:900">' + esc(sel.name) +
        (isPassive ? (lv > 1 ? ' Lv.' + lv : '') : (lv > 1 ? ' +' + (lv - 1) : '')) +
        (equipped ? ' <span style="color:#ffd94d">装備中</span>' : '') + '</div>' +
        '<div style="font-size:13px;opacity:.9;line-height:1.5">' + esc(isPassive ? passiveDesc(sel, lv) : sel.desc) +
        (isPassive ? '' : '<br>攻撃間隔 ' + sel.interval + '秒／スキル「' + esc(sel.skill) + '」' + esc(sel.skillDesc) +
          '（リキャスト' + sel.recast + '秒）<br>スキルLv.' + weaponLvOf(save.skillLv, sel.id) +
          '（' + skillLvText(sel, weaponLvOf(save.skillLv, sel.id)) + '）') + '</div>' +
        (equipped && isPassive
          ? '<button class="gr-btn sub" id="gr-equip-confirm" style="margin-top:8px;padding:10px">外す</button>'
          : equipped
            ? '<button class="gr-btn sub" disabled style="margin-top:8px;padding:10px">装備中</button>'
            : '<button class="gr-btn" id="gr-equip-confirm" style="margin-top:8px;padding:10px">装備する</button>');
    }
    screens.equip.innerHTML =
      '<div class="gr-pad" style="overflow:hidden">' +
        '<div style="font-size:20px;font-weight:900;text-align:center">🎒 装備変更</div>' +
        '<div class="gr-equiptop">' +
          '<canvas class="gr-preview" id="gr-preview-equip" width="560" height="260"></canvas>' +
        '</div>' +
        '<div class="gr-equipbottom">' +
          '<div class="gr-chardesc">' + desc + '</div>' +
          '<div class="gr-sidecol">' +
            '<div class="gr-tabs" style="margin:0 0 8px">' +
              '<button class="gr-tab' + (!isPassive ? ' on' : '') + '" data-etab="weapon">武器</button>' +
              '<button class="gr-tab' + (isPassive ? ' on' : '') + '" data-etab="passive">パッシブ変更</button>' +
            '</div>' +
            (isPassive ? '<div style="font-size:12px;opacity:.85;margin-bottom:6px">付けているパッシブ ' +
              save.equip.passives.length + '/' + MAX_PASSIVES + '</div>' : '') +
            '<div class="gr-list">' +
              list.map(function (item) {
                var lv = weaponLvOf(isPassive ? save.passiveLv : save.weaponLv, item.id);
                var eq = isPassive ? save.equip.passives.indexOf(item.id) >= 0 : save.equip.weapon === item.id;
                return '<button class="gr-nameitem' + (item.id === selId ? ' sel' : '') + '" data-sel="' + item.id + '">' +
                  '<span class="nic" style="position:relative">' + (isPassive ? item.icon : weaponImgTag(item, 28)) +
                  (eq ? '<span style="position:absolute;right:-6px;bottom:-4px;background:#ffd94d;color:#5a3b00;font-weight:900;font-size:11px;line-height:1;border-radius:5px;padding:2px 5px;box-shadow:0 1px 4px rgba(0,0,0,.4)">E</span>' : '') +
                  '</span>' +
                  esc(item.name) + (isPassive ? (lv > 1 ? ' <b>Lv.' + lv + '</b>' : '') : (lv > 1 ? ' <b>+' + (lv - 1) + '</b>' : '')) +
                  '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' + navHtml('equip');
    bindNav(screens.equip);
    screens.equip.querySelectorAll('[data-etab]').forEach(function (b) {
      b.onclick = function () { renderEquip(b.getAttribute('data-etab')); };
    });
    screens.equip.querySelectorAll('[data-sel]').forEach(function (b) {
      b.onclick = function () { renderEquip(equipSel.tab, b.getAttribute('data-sel')); };
    });
    var confirmBtn = document.getElementById('gr-equip-confirm');
    if (confirmBtn) confirmBtn.onclick = function () {
      if (isPassive) {
        if (equipped) {
          save.equip.passives = save.equip.passives.filter(function (id) { return id !== selId; });
        } else if (save.equip.passives.length >= MAX_PASSIVES) {
          toast('パッシブは' + MAX_PASSIVES + 'つまで。先に1つ外してね');
          return;
        } else {
          save.equip.passives.push(selId);
        }
      } else {
        save.equip.weapon = selId;
      }
      localSave(); SFX.swap(); renderEquip(equipSel.tab, selId);
    };
    show('equip');
    startPreview(isPassive ? save.equip.weapon : selId, true, 'equip');
  }

  // ---------- 強化 ----------
  function enhanceCost(lv) { return 100 * lv; }
  function renderEnhance(selId) {
    var list = WEAPONS.filter(function (w) { return save.owned.weapon.indexOf(w.id) >= 0; });
    if (!selId || !list.some(function (i) { return i.id === selId; })) selId = save.equip.weapon;
    var sel = findById(WEAPONS, selId);
    var lv = weaponLvOf(save.weaponLv, selId);
    var cost = enhanceCost(lv);
    var atkNow = (sel.dmg * (1 + 0.1 * (lv - 1))).toFixed(1);
    var atkNext = (sel.dmg * (1 + 0.1 * lv)).toFixed(1);
    var desc = '<div style="font-weight:900">' + esc(sel.name) + (lv > 1 ? ' +' + (lv - 1) : '') + '</div>' +
      '<div style="font-size:13px;opacity:.9;line-height:1.5">攻撃力 ' + atkNow + ' → ' + atkNext + '<br>' +
      esc(sel.desc) + '</div>' +
      '<button class="gr-btn" id="gr-enhance-do" style="margin-top:8px;padding:10px"' +
      (save.coins < cost ? ' disabled' : '') + '>強化する（' + cost + 'P）</button>';
    screens.enhance.innerHTML =
      '<div class="gr-pad" style="overflow:hidden">' +
        '<div style="font-size:20px;font-weight:900;text-align:center">🔨 強化</div>' +
        statLineHtml() +
        '<div class="gr-equiptop">' +
          '<canvas class="gr-preview" id="gr-preview-enhance" width="560" height="260"></canvas>' +
        '</div>' +
        '<div class="gr-equipbottom">' +
          '<div class="gr-chardesc">' + desc + '</div>' +
          '<div class="gr-sidecol"><div class="gr-sidehead">武器を選ぶ</div><div class="gr-list">' +
            list.map(function (item) {
              var ilv = weaponLvOf(save.weaponLv, item.id);
              return '<button class="gr-nameitem' + (item.id === selId ? ' sel' : '') + '" data-esel="' + item.id + '">' +
                '<span class="nic">' + weaponImgTag(item, 28) + '</span>' +
                esc(item.name) + (ilv > 1 ? ' <b>+' + (ilv - 1) + '</b>' : '') + '</button>';
            }).join('') +
          '</div></div>' +
        '</div>' +
      '</div>' + navHtml('enhance');
    bindNav(screens.enhance);
    screens.enhance.querySelectorAll('[data-esel]').forEach(function (b) {
      b.onclick = function () { renderEnhance(b.getAttribute('data-esel')); };
    });
    document.getElementById('gr-enhance-do').onclick = function () {
      if (save.coins < cost) return;
      save.coins -= cost;
      save.weaponLv[selId] = lv + 1;
      localSave(); SFX.gem(); // 強化はローカル保存のみ（クラウドはリザルト・ガチャ時）
      toast(sel.name + ' +' + lv + ' になった！');
      renderEnhance(selId);
    };
    show('enhance');
    startPreview(selId, true, 'enhance');
  }

  // ---------- ガチャ ----------
  var gachaKind = 'weapon';
  function gachaPool(kind) { return kind === 'weapon' ? WEAPONS : kind === 'passive2' ? PASSIVES2 : PASSIVES; }
  function gachaTitle(kind) { return kind === 'weapon' ? '武器ガチャ' : kind === 'passive2' ? 'パッシブガチャ2' : 'パッシブガチャ'; }
  function gachaBannerHtml(kind, active) {
    var isW = kind === 'weapon';
    var pool = gachaPool(kind);
    // 実際に当たるアイテムそのものを並べる（画像と中身を一致させる）
    var icons = pool.map(function (item, i) {
      var ang = -90 + i * (360 / pool.length);
      var rad = isW ? 104 : 112;
      var x = Math.cos(ang * Math.PI / 180) * rad;
      var y = Math.sin(ang * Math.PI / 180) * rad;
      var inner = isW ? weaponImgTag(item, 86)
        : '<span style="display:flex;align-items:center;justify-content:center;width:58px;height:58px;border-radius:50%;background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.95),rgba(170,200,255,.75));border:2px solid rgba(255,255,255,.9);box-shadow:0 4px 14px rgba(40,60,180,.45);font-size:32px">' + item.icon + '</span>';
      return '<span style="position:absolute;left:calc(50% + ' + Math.round(x) + 'px);top:calc(44% + ' + Math.round(y) + 'px);transform:translate(-50%,-50%);filter:drop-shadow(0 4px 10px rgba(20,30,90,.5))">' + inner + '</span>';
    }).join('');
    return '<div class="gr-gacha-banner' + (active ? ' active' : '') + '" data-gbanner="' + kind + '">' +
      '<div class="gr-gacha-frame" style="overflow:hidden">' +
        '<span style="position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);font-size:78px;text-shadow:0 0 30px rgba(255,240,180,1)">⭐</span>' +
        icons +
        '<div style="position:absolute;left:0;right:0;bottom:0;padding:26px 0 8px;background:linear-gradient(180deg,rgba(10,14,50,0),rgba(10,14,50,.78));text-align:center">' +
          '<div style="font-weight:900;font-size:24px;color:#fff;text-shadow:0 2px 10px rgba(60,40,160,.9)">' + gachaTitle(kind) + '</div>' +
          '<div style="font-size:12px;opacity:.92">タップで当選アイテム一覧</div>' +
        '</div>' +
      '</div></div>';
  }
  function renderGacha() {
    stopPreview();
    var isW = gachaKind === 'weapon';
    screens.gacha.innerHTML =
      '<div class="gr-pad" style="overflow:hidden;background:radial-gradient(ellipse at 50% 78%,#5f8dff 0%,#2c3a7d 52%,#141b3d 100%);margin:-14px -14px 0;padding-left:14px;padding-right:14px">' +
        '<div style="font-size:20px;font-weight:900;text-align:center">🎰 ガチャ</div>' +
        statLineHtml() +
        '<div style="display:flex;justify-content:center;gap:22px;font-weight:900;font-size:16px;margin:4px 0 2px">' +
          ['weapon', 'passive', 'passive2'].map(function (k) {
            var on = gachaKind === k;
            return '<span data-gtab="' + k + '" style="cursor:pointer;' + (on ? 'color:#ffd94d;text-shadow:0 0 12px rgba(255,217,77,.8)' : 'opacity:.55') + '">' + (k === 'weapon' ? '武器' : k === 'passive' ? 'パッシブ' : 'パッシブ2') + '</span>';
          }).join('') +
        '</div>' +
        '<div id="gr-gacha-stage">' +
          gachaBannerHtml('weapon', gachaKind === 'weapon') + gachaBannerHtml('passive', gachaKind === 'passive') + gachaBannerHtml('passive2', gachaKind === 'passive2') +
        '</div>' +
        '<div style="text-align:center;font-size:12px;opacity:.85;margin:2px 0 8px">← スライドで切り替え →　ダブったら強化されるよ</div>' +
        '<div style="display:flex;gap:12px">' +
          '<button class="gr-btn sub" id="gr-gacha-1" style="flex:1;border-radius:999px;padding:14px 6px"' + (save.gems < 1 ? ' disabled' : '') + '>1回まわす<br><small>' + currencyTag('hoshi', 18) + ' ×1</small></button>' +
          '<button class="gr-btn" id="gr-gacha-10" style="flex:1;border-radius:999px;padding:14px 6px"' + (save.gems < 10 ? ' disabled' : '') + '>10回まわす<br><small>' + currencyTag('hoshi', 18) + ' ×10</small></button>' +
        '</div>' +
        (save.gems < 1 ? '<div style="font-size:12px;opacity:.85;text-align:center;margin-top:8px">星粒はジャンボグライムを倒すと手に入るよ。</div>' : '') +
      '</div>' + navHtml('gacha');
    bindNav(screens.gacha);
    screens.gacha.querySelectorAll('[data-gtab]').forEach(function (el) {
      el.onclick = function () { gachaKind = el.getAttribute('data-gtab'); SFX.swap(); renderGacha(); };
    });
    document.getElementById('gr-gacha-1').onclick = function () { doGacha(gachaKind, 1); };
    document.getElementById('gr-gacha-10').onclick = function () { doGacha(gachaKind, 10); };
    // 左右スライドで切り替え、真ん中タップで一覧
    var stage = document.getElementById('gr-gacha-stage');
    var banners = stage.querySelectorAll('.gr-gacha-banner');
    var startX = null, moved = false, dragX = 0;
    var GORDER = ['weapon', 'passive', 'passive2'];
    function applyDrag(dx, animate) {
      banners.forEach(function (b) {
        var kind = b.getAttribute('data-gbanner');
        var active = kind === gachaKind;
        b.classList.toggle('active', active);
        b.style.transition = animate ? '' : 'none';
        var base = (GORDER.indexOf(kind) - GORDER.indexOf(gachaKind)) * 62;
        var scale = active ? 1 - Math.min(0.18, Math.abs(dx) / 900) : 0.82 + Math.min(0.18, Math.abs(dx) / 900);
        b.style.transform = 'translate(calc(-50% + ' + base + 'vw + ' + dx + 'px),-50%) scale(' + scale + ')';
        b.style.opacity = active ? String(1 - Math.min(0.5, Math.abs(dx) / 420)) : String(0.45 + Math.min(0.5, Math.abs(dx) / 420));
      });
      screens.gacha.querySelectorAll('[data-gtab]').forEach(function (el) {
        var on = el.getAttribute('data-gtab') === gachaKind;
        el.style.color = on ? '#ffd94d' : '';
        el.style.opacity = on ? '1' : '.55';
        el.style.textShadow = on ? '0 0 12px rgba(255,217,77,.8)' : '';
      });
    }
    applyDrag(0, false);
    stage.addEventListener('pointerdown', function (e) {
      startX = e.clientX; moved = false; dragX = 0;
      stage.setPointerCapture && e.pointerId !== undefined && stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', function (e) {
      if (startX === null) return;
      dragX = e.clientX - startX;
      if (Math.abs(dragX) > 8) moved = true;
      // 端では外側へ動かさない
      if (gachaKind === 'weapon' && dragX > 0) dragX = 0;
      if (gachaKind === 'passive2' && dragX < 0) dragX = 0;
      applyDrag(dragX, false);
    });
    function endDrag() {
      if (startX === null) return;
      var dx = dragX;
      startX = null; dragX = 0;
      var gi = GORDER.indexOf(gachaKind);
      if ((dx < -56 && gi < 2) || (dx > 56 && gi > 0)) {
        gachaKind = GORDER[gi + (dx < 0 ? 1 : -1)];
        SFX.swap();
        applyDrag(0, true); // 再描画せず、そのまま滑らかに中央へ
      } else {
        applyDrag(0, true);
        if (!moved) openGachaList(gachaKind);
      }
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    show('gacha');
  }
  function openGachaList(kind) {
    var pool = gachaPool(kind);
    var box = document.getElementById('gr-gacha-list');
    box.innerHTML =
      '<div class="gr-gacha-card show" style="top:47%;width:min(88vw,360px);max-height:82vh;overflow-y:auto">' +
        '<div style="font-weight:900;font-size:18px;margin-bottom:4px">' + gachaTitle(kind) + ' 当選アイテム</div>' +
        '<div style="font-size:12px;opacity:.85;margin-bottom:12px">全' + pool.length + '種・等確率。アイコンをタップで詳細</div>' +
        '<div style="display:grid;grid-template-columns:repeat(' + (kind === 'weapon' ? 3 : 3) + ',1fr);gap:10px">' +
          pool.map(function (item) {
            var owned = save.owned[kind === 'weapon' ? 'weapon' : 'passive'].indexOf(item.id) >= 0;
            return '<button data-gitem="' + item.id + '" style="background:rgba(255,255,255,.1);border:2px solid ' + (owned ? 'rgba(255,217,77,.85)' : 'rgba(255,255,255,.28)') + ';border-radius:16px;padding:10px 4px 7px;color:#fff;cursor:pointer">' +
              (kind === 'weapon' ? weaponImgTag(item, 46) : '<span style="font-size:36px">' + item.icon + '</span>') +
              '<div style="font-size:11px;font-weight:800;line-height:1.35;margin-top:4px">' + esc(item.name) + '</div>' +
              '<div style="font-size:10px;opacity:.8">' + (owned ? '所持中' : '未所持') + '</div></button>';
          }).join('') +
        '</div>' +
        '<div id="gr-gacha-detail" style="text-align:left;font-size:13px;line-height:1.65;margin-top:14px;min-height:64px;opacity:.95">アイコンをタップすると詳細が出るよ。</div>' +
        '<button id="gr-gacha-list-close" aria-label="閉じる" style="position:absolute;top:10px;right:10px;width:40px;height:40px;border-radius:50%;border:2px solid rgba(255,255,255,.5);background:rgba(20,24,60,.75);color:#fff;font-size:18px;font-weight:900;cursor:pointer">✕</button>' +
      '</div>';
    box.classList.add('on');
    box.querySelectorAll('[data-gitem]').forEach(function (b) {
      b.onclick = function () {
        var item = findById(pool, b.getAttribute('data-gitem'));
        var lv = weaponLvOf(kind === 'weapon' ? save.skillLv : save.passiveLv, item.id);
        document.getElementById('gr-gacha-detail').innerHTML =
          '<b style="font-size:15px">' + esc(item.name) + (lv > 1 ? ' ' + (kind === 'weapon' ? 'スキルLv.' : 'Lv.') + lv : '') + '</b><br>' + esc(kind !== 'weapon' ? passiveDesc(item, lv) : item.desc) +
          (kind === 'weapon' ? '<br>攻撃間隔 ' + item.interval + '秒／威力 ' + item.dmg +
            '<br>スキル「' + esc(item.skill) + '」' + esc(item.skillDesc) + '（リキャスト' + item.recast + '秒）' : '');
        SFX.swap();
      };
    });
    document.getElementById('gr-gacha-list-close').onclick = function () { box.classList.remove('on'); };
    box.onclick = function (e) { if (e.target === box) box.classList.remove('on'); };
  }
  function dupCapped(kind, item, lv) {
    if (kind === 'weapon') return item.id === 'first_aid_kit' && lv >= 8; // 回復量60%上限
    if (item.id === 'speed_star') return lv >= 9; // 攻撃間隔-50%上限
    if (item.id === 'quick_recast') return lv >= 6; // リキャスト-60%上限
    if (item.id === 'crit_star') return lv >= 20; // 確率100%上限
    if (item.id === 'vampire' || item.id === 'wind_boots' || item.id === 'heavy_blow') return lv >= 31;
    if (item.id === 'iron_skin' || item.id === 'guard_time') return lv >= 15;
    if (item.id === 'revival') return lv >= 11;
    if (item.id === 'spike_guard') return lv >= 9;
    if (item.id === 'kill_charge') return lv >= 18;
    return false;
  }
  function doGacha(kind, count) {
    count = count || 1;
    if (save.gems < count) return;
    save.gems -= count;
    var pool = gachaPool(kind);
    var results = [];
    for (var n = 0; n < count; n++) {
      var item = pool[Math.floor(Math.random() * pool.length)];
      var ownedList = save.owned[kind === 'weapon' ? 'weapon' : 'passive'];
      var isNew = ownedList.indexOf(item.id) < 0;
      var lvMap = kind === 'weapon' ? save.skillLv : save.passiveLv;
      var refund = false;
      if (isNew) ownedList.push(item.id);
      else if (dupCapped(kind, item, weaponLvOf(lvMap, item.id))) { refund = true; save.gems += 1; }
      else lvMap[item.id] = weaponLvOf(lvMap, item.id) + 1;
      results.push({ item: item, isNew: isNew, refund: refund, lv: weaponLvOf(lvMap, item.id) });
    }
    localSave(); // ガチャはローカル保存のみ（クラウドはリザルト時）
    playGachaFx(kind, results, 0);
  }
  // ガチャ演出：暗い星空に光るカード→砕けて飛び散る→光の放射→結果カード。
  // 10回は1回ずつ出してタップで次へ、最後に全てを一覧アイコンで表示。
  var gachaFx = null;
  function playGachaFx(kind, results, idx) {
    var fx = document.getElementById('gr-gacha-fx');
    var canvas = document.getElementById('gr-gacha-canvas');
    var card = document.getElementById('gr-gacha-card');
    var btns = document.getElementById('gr-gacha-btns');
    canvas.width = window.innerWidth; canvas.height = window.innerHeight;
    var res = results[idx];
    var item = res.item;
    card.className = 'gr-gacha-card';
    card.style.width = '';
    btns.className = 'gr-gacha-btns';
    card.innerHTML =
      (results.length > 1 ? '<div style="font-size:12px;opacity:.85;font-weight:800">' + (idx + 1) + ' / ' + results.length + '</div>' : '') +
      (res.isNew ? '<div style="font-weight:900;color:#ffd94d;font-size:20px;text-shadow:0 0 12px rgba(255,217,77,.8)">NEW!</div>'
             : res.refund ? '<div style="font-weight:900;color:#ffe9a8">上限のため星粒1個返金！</div>'
             : '<div style="font-weight:900;color:#bfe9ff">ダブり！' + (kind === 'weapon' ? 'スキル強化' : '強化された') + '</div>') +
      '<div style="margin:12px 0 6px">' + (kind === 'weapon' ? weaponImgTag(item, 96) : '<span style="font-size:72px">' + item.icon + '</span>') + '</div>' +
      '<div style="font-weight:900;font-size:21px">' + esc(item.name) + (res.lv > 1 ? ' ' + (kind === 'weapon' ? 'スキルLv.' : 'Lv.') + res.lv : '') + '</div>' +
      '<div style="font-size:13px;opacity:.92;line-height:1.6;margin-top:6px">' + esc(kind !== 'weapon' ? passiveDesc(item, res.lv) : item.desc) + '</div>' +
      (results.length > 1 && idx < results.length - 1 ? '<div style="font-size:12px;opacity:.8;margin-top:12px">タップで次へ</div>' : '');
    var againBtn = document.getElementById('gr-gacha-again');
    againBtn.innerHTML = results.length > 1 ? 'もう10回まわす<br><small>星粒 ×10</small>' : 'もう1回まわす<br><small>星粒 ×1</small>';
    againBtn.disabled = save.gems < results.length;
    fx.classList.add('on');
    stopPreview();
    var stars = [];
    for (var i = 0; i < 130; i++) stars.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.8 + 0.4, p: Math.random() * 6.28 });
    var frags = [];
    for (var j = 0; j < 26; j++) {
      var a = Math.random() * 6.28, sp = 130 + Math.random() * 340;
      frags.push({ x: 0, y: 0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 9, s: 12 + Math.random() * 30, hue: 225 + Math.random() * 45 });
    }
    gachaFx = { t0: performance.now(), stars: stars, frags: frags, shown: false, burstPlayed: false, kind: kind, results: results, idx: idx, grid: false };
    SFX.swap();
    requestAnimationFrame(gachaFxLoop);
    fx.onclick = function (e) {
      if (e.target.closest('button') || !gachaFx) return;
      if (!gachaFx.shown) { gachaFx.t0 = performance.now() - 2100; return; } // 演出中タップで結果へ
      if (gachaFx.grid) return;
      if (gachaFx.idx < gachaFx.results.length - 1) {
        playGachaFx(gachaFx.kind, gachaFx.results, gachaFx.idx + 1);
      } else if (gachaFx.results.length > 1) {
        showGachaGrid();
      }
    };
    document.getElementById('gr-gacha-close').onclick = function () {
      fx.classList.remove('on'); gachaFx = null; renderGacha();
    };
    againBtn.onclick = function () {
      var k = gachaFx.kind, c = gachaFx.results.length;
      fx.classList.remove('on'); gachaFx = null; doGacha(k, c);
    };
  }
  function showGachaGrid() {
    gachaFx.grid = true;
    var card = document.getElementById('gr-gacha-card');
    card.style.width = 'min(88vw,360px)';
    card.innerHTML =
      '<div style="font-weight:900;font-size:18px;margin-bottom:12px">10回の結果</div>' +
      '<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:9px">' +
        gachaFx.results.map(function (res) {
          return '<div style="background:rgba(255,255,255,.1);border:2px solid ' + (res.isNew ? 'rgba(255,217,77,.9)' : 'rgba(255,255,255,.25)') + ';border-radius:14px;padding:8px 2px 6px;position:relative">' +
            (res.isNew ? '<span style="position:absolute;top:-7px;right:-4px;background:#ffd94d;color:#5a3b00;font-size:9px;font-weight:900;border-radius:8px;padding:1px 5px">NEW</span>' : '') +
            (gachaFx.kind === 'weapon' ? weaponImgTag(res.item, 40) : '<span style="font-size:32px">' + res.item.icon + '</span>') +
            '<div style="font-size:9px;font-weight:800;line-height:1.3;margin-top:3px">' + esc(res.item.name) + '</div>' +
            '<div style="font-size:9px;opacity:.8">' + (res.lv > 1 ? (gachaFx.kind === 'weapon' ? 'スキルLv.' : 'Lv.') + res.lv : '') + '</div></div>';
        }).join('') +
      '</div>';
    card.classList.add('show');
    document.getElementById('gr-gacha-btns').classList.add('show');
    SFX.gem();
  }
  function gachaFxLoop(ts) {
    if (!gachaFx) return;
    var canvas = document.getElementById('gr-gacha-canvas');
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var t = (ts - gachaFx.t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    gachaFx.stars.forEach(function (st) {
      ctx.globalAlpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.4 + st.p));
      ctx.fillStyle = '#dfe9ff';
      ctx.beginPath(); ctx.arc(st.x * W, st.y * H, st.r, 0, 6.29); ctx.fill();
    });
    ctx.globalAlpha = 1;
    var cx = W / 2, cy = H * 0.44;
    if (t < 0.85) {
      var k = Math.min(1, t / 0.55);
      var scale = 0.55 + 0.45 * (1 - Math.pow(1 - k, 3));
      var w = 190 * scale, h = 258 * scale;
      var bob = Math.sin(t * 3) * 6;
      ctx.save();
      ctx.translate(cx, cy + bob);
      ctx.shadowColor = 'rgba(150,180,255,.95)'; ctx.shadowBlur = 46;
      var grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      grad.addColorStop(0, '#7d5cff'); grad.addColorStop(0.55, '#4a6bff'); grad.addColorStop(1, '#37c8ff');
      ctx.fillStyle = grad;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, 22); else ctx.rect(-w / 2, -h / 2, w, h);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(230,240,255,.95)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath();
      for (var i = 0; i < 8; i++) {
        var ang = i * Math.PI / 4 - Math.PI / 2;
        var r = i % 2 ? 16 * scale : 46 * scale;
        var vx = Math.cos(ang) * r, vy = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
      }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    } else if (t < 1.75) {
      if (!gachaFx.burstPlayed) { gachaFx.burstPlayed = true; SFX.skill(); }
      var ft = t - 0.85;
      gachaFx.frags.forEach(function (f) {
        var x = cx + f.vx * ft, y = cy + f.vy * ft + 190 * ft * ft;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(f.rot + f.vr * ft);
        ctx.globalAlpha = Math.max(0, 1 - ft / 0.95);
        ctx.fillStyle = 'hsl(' + f.hue + ',85%,72%)';
        ctx.beginPath();
        ctx.moveTo(-f.s / 2, f.s / 3); ctx.lineTo(0, -f.s / 2); ctx.lineTo(f.s / 2, f.s / 4); ctx.lineTo(f.s / 6, f.s / 2);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      });
      ctx.globalAlpha = 1;
    } else if (t < 2.15) {
      var bt = (t - 1.75) / 0.4;
      ctx.save();
      ctx.translate(cx, cy);
      for (var r2 = 0; r2 < 18; r2++) {
        var ang2 = r2 / 18 * 6.283 + bt * 0.35;
        var len = Math.max(W, H) * (0.25 + bt * 0.75);
        var g2 = ctx.createLinearGradient(0, 0, Math.cos(ang2) * len, Math.sin(ang2) * len);
        g2.addColorStop(0, 'rgba(255,255,255,' + (0.95 - bt * 0.5) + ')');
        g2.addColorStop(1, 'rgba(120,190,255,0)');
        ctx.strokeStyle = g2; ctx.lineWidth = 7 - bt * 4;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang2) * len, Math.sin(ang2) * len); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,' + (0.9 - bt * 0.6) + ')';
      ctx.beginPath(); ctx.arc(0, 0, 30 + bt * 90, 0, 6.29); ctx.fill();
      ctx.restore();
    } else if (!gachaFx.shown) {
      gachaFx.shown = true;
      SFX.gem();
      document.getElementById('gr-gacha-card').classList.add('show');
      // 10回の途中はボタンなしでタップで次へ。最後（と1回）はボタンを出す
      if (gachaFx.results.length === 1 || gachaFx.idx >= gachaFx.results.length - 1) {
        document.getElementById('gr-gacha-btns').classList.add('show');
      }
    }
    if (t < 2.6 || !gachaFx.shown) requestAnimationFrame(gachaFxLoop);
  }

  // ---------- 走る準備（相棒選択） ----------
  function renderPrep() {
    resolvePartner();
    var sorted = players.slice().sort(function (a, b) {
      return (isFollowing(b.uid) ? 1 : 0) - (isFollowing(a.uid) ? 1 : 0);
    });
    var rows = sorted.map(function (p) {
      var w = findById(WEAPONS, p.equip.weapon);
      var isPartner = save.partnerUid === p.uid;
      return '<div class="gr-item">' + portraitImg(p) +
        '<div class="grow"><div class="nm" style="white-space:normal;overflow:visible;text-overflow:clip;word-break:break-all;line-height:1.4">' + esc(p.name) + (isFollowing(p.uid) ? ' <small style="color:#ffd94d">フォロー中</small>' : '') + '</div>' +
        '<div class="ds">Lv.' + p.level + '　' + weaponImgTag(w, 18) + ' ' + esc(w.name) + '　🏆' + (p.best || 0) + 'm</div></div>' +
        (isPartner ? '<button class="gr-mini" disabled>相棒中</button>'
                   : '<button class="gr-mini" data-partner="' + esc(p.uid) + '">相棒にする</button>') +
        '</div>';
    }).join('');
    screens.prep.innerHTML =
      '<div class="gr-pad">' +
        '<div style="font-size:20px;font-weight:900;text-align:center">🏃 走る準備</div>' +
        '<div class="gr-sub">一緒に走る相棒を選んでね</div>' +
        '<div class="gr-card" style="margin:10px 0;display:flex;align-items:center;gap:10px">' + portraitImg(partner) +
          '<div style="flex:1;min-width:0"><div style="font-weight:900">' + esc(partner.name) + '（相棒）</div>' +
          '<div style="font-size:12px;opacity:.85">Lv.' + partner.level + '</div></div>' +
          (save.partnerUid ? '<button class="gr-mini ghost" id="gr-prep-npc">おたすけに戻す</button>' : '') +
        '</div>' +
        '<div class="gr-list">' +
          (players.length ? rows : '<div style="text-align:center;padding:20px;opacity:.85;line-height:1.7">まだ他のプレイヤーがいないみたい。<br>今は「おたすけグラちゃん」が相棒だよ。</div>') +
        '</div>' +
        '<button class="gr-btn" id="gr-prep-start">🏃 スタート！</button>' +
        '<div style="font-size:12px;opacity:.8;text-align:center;margin-top:8px">タップでジャンプ（2段ジャンプ可）。攻撃は自動、スキルと入れ替えだけ手動。</div>' +
      '</div>' + navHtml('prep');
    bindNav(screens.prep);
    screens.prep.querySelectorAll('[data-partner]').forEach(function (b) {
      b.onclick = function () {
        save.partnerUid = b.getAttribute('data-partner');
        localSave(); resolvePartner(); SFX.swap(); renderPrep();
      };
    });
    var npcBtn = document.getElementById('gr-prep-npc');
    if (npcBtn) npcBtn.onclick = function () { save.partnerUid = null; localSave(); resolvePartner(); renderPrep(); };
    document.getElementById('gr-prep-start').onclick = function () { stopPreview(); startRun(); };
    show('prep');
  }

  // ---------- フレンド / 相棒選び ----------
  function renderFriends(tabKey) {
    var tabs = [
      { key: 'following', label: 'フォロー中' },
      { key: 'followers', label: 'フォロワー' },
      { key: 'recommend', label: 'おすすめ' }
    ];
    var list;
    if (tabKey === 'following') list = players.filter(function (p) { return isFollowing(p.uid); });
    else if (tabKey === 'followers') {
      var myFollowers = followerSetOf({ uid: me.uid, followers: save.followers });
      list = players.filter(function (p) {
        return myFollowers[p.uid] || (p.follow && me.uid && p.follow.indexOf(me.uid) >= 0);
      });
    }
    else {
      list = players.slice().sort(function (a, b) { return (b.best || 0) - (a.best || 0); });
      // 相棒中のフレンドをフォローしていなければ、おすすめの一番上に
      if (save.partnerUid && !isFollowing(save.partnerUid)) {
        list.sort(function (a, b) {
          return (b.uid === save.partnerUid ? 1 : 0) - (a.uid === save.partnerUid ? 1 : 0);
        });
      }
    }

    var html = '<div class="gr-pad">' +
      '<div style="font-size:22px;font-weight:900;text-align:center">👥 フレンド</div>' +
      '<div class="gr-sub">フォローとフォロワーの確認ができるよ（起動時のデータ）</div>' +
      '<div class="gr-tabs">' + tabs.map(function (t) {
        return '<button class="gr-tab' + (t.key === tabKey ? ' on' : '') + '" data-ftab="' + t.key + '">' + t.label + '</button>';
      }).join('') + '</div>' +
      '<div class="gr-list">';
    if (!playersLoaded) {
      html += '<div style="text-align:center;padding:24px;opacity:.85">読み込み中…</div>';
    } else if (!list.length) {
      html += '<div style="text-align:center;padding:24px;opacity:.85;line-height:1.7">' +
        (tabKey === 'following' ? 'まだ誰もフォローしていないよ。' :
         tabKey === 'followers' ? 'まだフォロワーはいないよ。<br>ゲームを1回遊ぶと、あなたのキャラが他の人の相棒候補に出るよ。' :
         'まだ他のプレイヤーがいないみたい。<br>今は「おたすけグラちゃん」が相棒だよ。') + '</div>';
    }
    list.forEach(function (p) {
      var w = findById(WEAPONS, p.equip.weapon);
      var isPartner = save.partnerUid === p.uid;
      var passiveIcons = (p.equip.passives || []).map(function (id) {
        var pp = findById(ALL_PASSIVES, id);
        return pp ? '<span title="' + esc(pp.name) + '" style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.95),rgba(170,200,255,.7));font-size:14px">' + pp.icon + '</span>' : '';
      }).join('');
      html += '<div class="gr-item" style="flex-direction:column;align-items:stretch;gap:6px">' +
        '<div style="font-weight:800;font-size:15px;line-height:1.4;word-break:break-all">' + esc(p.name) + '</div>' +
        '<div style="display:flex;gap:10px;align-items:center">' +
        '<div style="display:flex;flex-direction:column;align-items:center;gap:3px;flex:none">' + portraitImg(p) +
          '<div style="font-size:12px;font-weight:900">Lv.' + p.level + '</div></div>' +
        '<div class="grow">' +
         '<div style="display:flex;align-items:center;gap:4px;margin:4px 0">' + weaponImgTag(w, 24) + passiveIcons + '</div>' +
        '<div class="ds" style="white-space:nowrap;line-height:1.55">🏆 ' + (p.best || 0) + 'm<br>' +
        'フォロワー ' + followerCount(p) + '人<br>使われた ' + (p.usedCount || 0) + '回</div></div>' +
        '<div style="display:flex;flex-direction:column;gap:6px;align-items:stretch">' +
          (isPartner ? '<div style="background:#ffd94d;color:#5a3b00;font-size:14px;font-weight:900;border-radius:10px;padding:7px 10px;text-align:center">🤝 相棒中</div>' : '') +
          '<div style="display:flex;gap:6px">' +
            '<button class="gr-mini ghost" data-follow="' + esc(p.uid) + '">' + (isFollowing(p.uid) ? 'フォロー中' : 'フォロー') + '</button>' +
            '<button class="gr-mini ghost" data-profile="' + esc(p.uid) + '">プロフィール</button>' +
          '</div></div></div></div>';
    });
    html += '</div></div>' + navHtml('friends');
    screens.friends.innerHTML = html;
    screens.friends.querySelectorAll('[data-ftab]').forEach(function (b) {
      b.onclick = function () { renderFriends(b.getAttribute('data-ftab')); };
    });
    screens.friends.querySelectorAll('[data-follow]').forEach(function (b) {
      b.onclick = function () {
        var uid = b.getAttribute('data-follow');
        var i = save.follow.indexOf(uid);
        if (i >= 0) { save.follow.splice(i, 1); notifyFollow(uid, false); }
        else { save.follow.push(uid); notifyFollow(uid, true); }
        localSave(); renderFriends(tabKey);
      };
    });
    screens.friends.querySelectorAll('[data-profile]').forEach(function (b) {
      b.onclick = function () { openProfile(b.getAttribute('data-profile')); };
    });
    bindNav(screens.friends);
    show('friends');
  }

  // ---------- ラン本体 ----------
  var imgGrachan = new Image(), imgGraime = new Image(), imgArm = new Image();
  imgGrachan.src = IMG.grachan;
  imgGraime.src = IMG.graime;
  if (IMG.arm) imgArm.src = IMG.arm;
  var imgCurrency = { point: new Image(), hoshi: new Image() };
  if (IMG.currency_point) imgCurrency.point.src = IMG.currency_point;
  if (IMG.currency_hoshitsubu) imgCurrency.hoshi.src = IMG.currency_hoshitsubu;
  var imgWeapons = {};
  WEAPONS.forEach(function (w) {
    var im = new Image();
    if (IMG['weapon_' + w.id]) im.src = IMG['weapon_' + w.id];
    imgWeapons[w.id] = im;
  });
  var tintCache = {};
  function tinted(img, color) {
    if (!color) return img;
    var key = img.src + color;
    if (tintCache[key]) return tintCache[key];
    if (!img.complete || !img.naturalWidth) return img;
    var c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = color; g.globalAlpha = 0.45; g.fillRect(0, 0, c.width, c.height);
    tintCache[key] = c;
    return c;
  }

  var run = null;
  var scoreSent = false;
  function reportScore(score) {
    if (scoreSent) return;
    scoreSent = true;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'gameOver', score: Math.floor(score) }, '*');
    }
  }

  function makeRunner(data, isMe) {
    var st = charStats(data.level, data.equip, data.weaponLv, data.passiveLv, data.skillLv);
    return {
      name: data.name, portrait: data.portrait || '', level: data.level, isMe: !!isMe,
      stats: st, hp: st.maxHp, maxHp: st.maxHp, down: false, reviveLeft: st.revivePct > 0 ? 1 : 0,
      atkCd: 0.3 + Math.random() * 0.3, skillCd: 0, swingT: 0, hurtT: 0, ghostT: 0,
      feetY: 0, vy: 0, jumps: 2, grounded: true, jumpQueue: []
    };
  }

  function startRun() {
    resolvePartner();
    scoreSent = false;
    var canvas = document.getElementById('gr-canvas');
    run = {
      canvas: canvas, ctx: canvas.getContext('2d'),
      W: window.innerWidth, H: window.innerHeight,
      t: 0, partyX: 0, feetY: 0, vy: 0, jumps: 2, grounded: true,
      front: 0, swapCd: 0, swapAnim: 0, invulnT: 0, shake: 0, hurtFlash: 0, whiteFlash: 0, dustT: 0,
      chars: [makeRunner({ name: me.name, portrait: me.portrait, level: save.level, equip: save.equip, weaponLv: save.weaponLv, passiveLv: save.passiveLv, skillLv: save.skillLv }, true),
              makeRunner(partner, false)],
      segments: [], enemies: [], projectiles: [], particles: [], texts: [], pickups: [], spikes: [], effects: [],
      genX: -200, spawnT: 1.2, coinT: 2, bossAt: 500, boss: null,
      kills: 0, coinsGot: 0, gemsGot: 0, over: false, lastTs: 0, tutorial: 0, startX: 0
    };
    run.groundY = run.H * 0.76;
    run.feetY = run.groundY;
    run.chars.forEach(function (c) { c.feetY = run.groundY; });
    // 最初は平らな地面
    run.segments.push({ x: -300, w: 1400, y: run.groundY });
    run.genX = 1100;
    resizeCanvas();
    buildHud();
    show('run');
    requestAnimationFrame(runLoop);
  }
  function resizeCanvas() {
    if (!run) return;
    run.W = window.innerWidth; run.H = window.innerHeight;
    run.canvas.width = run.W; run.canvas.height = run.H;
    run.groundY = run.H * 0.76;
  }
  window.addEventListener('resize', resizeCanvas);

  function buildHud() {
    var hps = document.getElementById('gr-hps');
    hps.innerHTML = run.chars.map(function (c, i) {
      return '<div class="gr-hpwrap"><div class="gr-hpname" id="gr-hpname-' + i + '"></div>' +
        '<div class="gr-hpbar"><div class="gr-hpfill" id="gr-hpfill-' + i + '"></div></div></div>';
    }).join('');
    updateSkillButtons();
  }
  function distMNow() { return run.tutorial < 3 ? 0 : Math.max(0, (run.partyX - run.startX) / 50); }
  function frontChar() { return run.chars[run.front]; }
  function backChar() { return run.chars[1 - run.front]; }
  function updateSkillButtons() {
    if (!run) return;
    [['gr-skill-front', frontChar()], ['gr-skill-back', backChar()]].forEach(function (pair) {
      var btn = document.getElementById(pair[0]), c = pair[1];
      if (!btn) return;
      var w = c.stats.weapon;
      var ratio = c.skillCd > 0 ? Math.min(1, c.skillCd / w.recast) : 0;
      btn.innerHTML = '<span class="ic">' + weaponImgTag(w, 30) + '</span>' + (c.down ? 'ダウン' : c.skillCd > 0 ? Math.ceil(c.skillCd) + '秒' : 'スキル') +
        '<div class="cd" style="height:' + Math.round(ratio * 100) + '%"></div>';
      btn.style.opacity = (c.down || c.skillCd > 0) ? '0.75' : '1';
    });
  }

  // 地形生成
  function genTerrain() {
    while (run.genX < run.partyX + run.W + 600) {
      if (run.tutorial < 3) {
        // スタート前はフラットで敵も何もない場所を走り続ける
        run.segments.push({ x: run.genX, w: 700, y: run.groundY });
        run.genX += 700;
        continue;
      }
      var r = Math.random();
      var distM = (run.genX - run.startX) / 50;
      if (r < 0.16 && distM > 60) {
        // 穴（足場が途切れる）
        var gap = 110 + Math.random() * 90;
        // 穴の上にコインの弧
        for (var i = 0; i < 5; i++) {
          run.pickups.push({ x: run.genX + gap * (i / 4), y: run.groundY - 90 - Math.sin(i / 4 * Math.PI) * 70, kind: 'coin', taken: false });
        }
        run.genX += gap;
        var w1 = 420 + Math.random() * 500;
        run.segments.push({ x: run.genX, w: w1, y: run.groundY });
        run.genX += w1;
      } else if (r < 0.34) {
        // 浮島プラットフォーム
        var w2 = 500 + Math.random() * 500;
        run.segments.push({ x: run.genX, w: w2, y: run.groundY });
        var px = run.genX + 120 + Math.random() * 200;
        run.segments.push({ x: px, w: 180 + Math.random() * 140, y: run.groundY - 130 - Math.random() * 60, plat: true });
        for (var j = 0; j < 4; j++) run.pickups.push({ x: px + 30 + j * 45, y: run.groundY - 190, kind: 'coin', taken: false });
        maybeSpikes(run.genX, w2);
        run.genX += w2;
      } else {
        var w3 = 500 + Math.random() * 600;
        run.segments.push({ x: run.genX, w: w3, y: run.groundY });
        maybeSpikes(run.genX, w3);
        run.genX += w3;
      }
    }
    run.segments = run.segments.filter(function (s) { return s.x + s.w > run.partyX - 400; });
    run.spikes = run.spikes.filter(function (s) { return s.x > run.partyX - 400; });
  }
  function maybeSpikes(x, w) {
    if ((run.genX - run.startX) / 50 < 80) return;
    if (Math.random() < 0.4) {
      var sx = x + 180 + Math.random() * Math.max(60, w - 360);
      var n = 2 + Math.floor(Math.random() * 3);
      for (var i = 0; i < n; i++) run.spikes.push({ x: sx + i * 34, y: run.groundY });
    }
  }
  function groundAt(x, feetY) {
    var best = null;
    for (var i = 0; i < run.segments.length; i++) {
      var s = run.segments[i];
      if (x >= s.x - 6 && x <= s.x + s.w + 6 && s.y >= feetY - 4) {
        if (best === null || s.y < best) best = s.y;
      }
    }
    return best;
  }

  // 敵生成
  function spawnEnemy(forceType) {
    var distM = run.partyX / 50;
    var type = forceType;
    if (!type) {
      var r = Math.random();
      if (distM > 250 && r < 0.18) type = 'fly';
      else if (distM > 150 && r < 0.36) type = 'big';
      else if (distM > 80 && r < 0.55) type = 'fast';
      else type = 'normal';
      if (Math.random() < 0.03) type = 'gold';
    }
    var scaleHp = 1 + distM / 220;
    var e = { type: type, x: run.partyX + run.W + 120, phase: Math.random() * 6.28, slowT: 0, dead: false, hitT: 0, vx: 0 };
    if (type === 'normal') { e.hp = e.maxHp = 26 * scaleHp; e.size = 58; e.speed = 34; e.dmg = 9 + distM / 90; e.tint = null; e.y = run.groundY; }
    if (type === 'fast')   { e.hp = e.maxHp = 17 * scaleHp; e.size = 44; e.speed = 85; e.dmg = 8 + distM / 100; e.tint = '#ff9ecb'; e.y = run.groundY; }
    if (type === 'big')    { e.hp = e.maxHp = 85 * scaleHp; e.size = 96; e.speed = 22; e.dmg = 16 + distM / 70; e.tint = '#8fb7ff'; e.y = run.groundY; }
    if (type === 'fly')    { e.hp = e.maxHp = 22 * scaleHp; e.size = 52; e.speed = 55; e.dmg = 10 + distM / 90; e.tint = '#c9a7eb'; e.y = run.groundY - 150; e.fly = true; }
    if (type === 'gold')   { e.hp = e.maxHp = 20 * scaleHp; e.size = 50; e.speed = 70; e.dmg = 6; e.tint = '#ffd94d'; e.y = run.groundY; }
    if (type === 'boss') {
      e.hp = e.maxHp = 650 * (1 + distM / 500); e.size = 190; e.speed = 16;
      e.dmg = 24 + distM / 60; e.tint = '#ff8f8f'; e.y = run.groundY; e.boss = true;
      e.x = run.partyX + run.W * 0.85;
      run.boss = e;
      toast('⚠️ 巨大グライム出現！');
    }
    run.enemies.push(e);
    return e;
  }

  function addText(x, y, str, color) {
    run.texts.push({ x: x, y: y, str: str, color: color || '#fff', t: 0 });
  }
  function burst(x, y, color, n, opt) {
    opt = opt || {};
    for (var i = 0; i < (n || 10); i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = (opt.speed || 300) * (0.3 + Math.random() * 0.9);
      run.particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd + (opt.vx || 0),
        vy: Math.sin(ang) * spd * 0.8 - (opt.up || 120),
        life: (opt.life || 0.65) * (0.6 + Math.random() * 0.8), t: 0,
        color: color, size: (opt.size || 4.5) * (0.6 + Math.random() * 0.9),
        shape: opt.shape || (Math.random() < 0.35 ? 'star' : 'dot'),
        grav: opt.grav !== undefined ? opt.grav : 900,
        drag: opt.drag || 0, glow: opt.glow !== false,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 14
      });
    }
  }
  function ringFx(x, y, color, maxR, life, width) {
    run.effects.push({ kind: 'ring', x: x, y: y, color: color, maxR: maxR || 70,
      life: life || 0.38, t: 0, width: width || 5 });
  }
  function thrustFx(x, y, color, len) {
    run.effects.push({ kind: 'thrust', x: x, y: y, color: color, r: len || 190, life: 0.22, t: 0 });
  }
  function slashFx(x, y, color, r, flip) {
    run.effects.push({ kind: 'slash', x: x, y: y, color: color, r: r || 86,
      life: 0.2, t: 0, flip: !!flip });
  }
  function sparkFx(x, y, color, n, dirX) {
    for (var i = 0; i < (n || 6); i++) {
      var ang = (Math.random() - 0.5) * 1.9 + (dirX < 0 ? Math.PI : 0);
      var spd = 260 + Math.random() * 420;
      run.particles.push({ x: x, y: y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 60,
        life: 0.22 + Math.random() * 0.2, t: 0, color: color, size: 2.6,
        shape: 'spark', grav: 300, drag: 2.2, glow: true, rot: ang, vr: 0 });
    }
  }

  function damageEnemy(e, dmg, knock, crit, src) {
    if (e.dead || e.falling) return; // 落下中の敵は報酬・撃破数なしで退場する
    var dealt = Math.min(dmg, Math.max(0, e.hp)); // 実際に減らした体力まで
    e.hp -= dmg; e.hitT = 0.14;
    e.x += (knock || 14) * (src ? src.stats.knockMul : 1) * (e.boss ? 0.05 : 1);
    if (src && src.stats.lifesteal > 0 && !src.down) {
      // 1回の吸収は最大体力の2%まで
      src.hp = Math.min(src.maxHp, src.hp + Math.min(dealt * src.stats.lifesteal, src.maxHp * 0.02));
    }
    sparkFx(e.x - e.size * 0.3, e.y - e.size / 2, '#ffe27a', e.boss ? 8 : 5, 1);
    addText(e.x, e.y - e.size - 6, crit ? '💥' + Math.round(dmg) : Math.round(dmg), crit ? '#ffb340' : '#ffe27a');
    SFX.hit();
    if (e.hp <= 0) {
      e.dead = true; run.kills++;
      if (src && src.stats.killCharge > 0 && src.skillCd > 0) {
        // 1回のリキャストで進められるのは最大で半分まで
        var kcCap = (src.skillCdMax || 0) / 2;
        var kcUse = Math.min(src.stats.killCharge, kcCap - (src.killCharged || 0), src.skillCd);
        if (kcUse > 0) { src.skillCd -= kcUse; src.killCharged = (src.killCharged || 0) + kcUse; }
      }
      burst(e.x, e.y - e.size / 2, e.type === 'gold' ? '#ffd94d' : '#ffffff', e.boss ? 60 : 18,
        { speed: e.boss ? 460 : 340, size: e.boss ? 6 : 5, shape: 'star' });
      burst(e.x, e.y - e.size / 2, e.tint || '#bcd6ff', e.boss ? 30 : 10, { speed: 240, up: 200 });
      ringFx(e.x, e.y - e.size / 2, e.type === 'gold' ? '#ffd94d' : '#cfe8ff', e.boss ? 190 : 74, e.boss ? 0.55 : 0.34, e.boss ? 8 : 5);
      if (e.boss) { run.shake = Math.max(run.shake, 12); run.whiteFlash = 0.35; }
      SFX.kill();
      var coinMul = Math.max(run.chars[0].stats.coinMul, run.chars[1].stats.coinMul);
      var coins = e.boss ? 120 : e.type === 'gold' ? 60 : e.type === 'big' ? 14 : 6;
      run.coinsGot += Math.round(coins * coinMul);
      addText(e.x, e.y - e.size - 30, '+' + Math.round(coins * coinMul) + 'P', '#e8ecf4');
      if (e.boss) {
        run.gemsGot += 3; run.boss = null;
        addText(e.x, e.y - e.size - 58, '星粒+3', '#ffd94d');
        toast('巨大グライムを倒した！ 星粒+3');
        SFX.gem();
      } else if (Math.random() < 0.05 * Math.max(run.chars[0].stats.heartMul || 1, run.chars[1].stats.heartMul || 1)) {
        run.pickups.push({ x: e.x, y: e.y - 40, kind: 'heart', taken: false });
      }
    }
  }

  function nearestEnemy(range, fromX) {
    var best = null, bestDx = 1e9;
    run.enemies.forEach(function (e) {
      if (e.dead || e.falling) return;
      var dx = e.x - fromX;
      if (dx > -40 && dx < range && Math.abs((e.y - e.size / 2) - (run.feetY - 40)) < 280 && dx < bestDx) {
        best = e; bestDx = dx;
      }
    });
    return best;
  }

  function charAttack(c, isFront) {
    var w = c.stats.weapon;
    var dmgMul = isFront ? 1 : 0.7;
    // 敵の有無にかかわらず、常に攻撃を繰り返す。
    // 敵がいない時は前方へ向けて撃ち、照準用の仮ターゲットを使う。
    var target = nearestEnemy(w.range, run.partyX) ||
      { x: run.partyX + 320, y: run.feetY, size: 56, dead: true };
    c.atkCd = w.interval * (c.stats.intervalMul || 1);
    c.swingT = 0.22; c.swingDur = 0.22;
    var crit = Math.random() < (c.stats.crit || 0);
    var dmg = c.stats.atk * dmgMul * (0.9 + Math.random() * 0.2) * (crit ? 1.8 : 1);
    var sx = run.partyX + (isFront ? 34 : -30), sy = c.feetY - 52;
    if (w.kind === 'melee' || w.kind === 'smash' || w.kind === 'spear' || w.kind === 'dagger') {
      var radius = w.kind === 'smash' ? 150 : w.kind === 'dagger' ? 72 : 115;
      var centerX = run.partyX + (w.kind === 'spear' ? 130 : 60);
      if (w.kind === 'spear') radius = 105;
      run.enemies.slice().forEach(function (e) {
        if (!e.dead && Math.abs(e.x - centerX) < radius && Math.abs((e.y - e.size / 2) - (run.feetY - 40)) < 240) {
          damageEnemy(e, dmg, w.kind === 'smash' ? 42 : w.kind === 'spear' ? 34 : 20, crit, c);
        }
      });
      if (w.kind === 'spear') thrustFx(run.partyX + (isFront ? 46 : -22), run.feetY - 52, '#cfe8ff', 200);
      else slashFx(run.partyX + (isFront ? 52 : -14), run.feetY - 48,
        w.kind === 'smash' ? '#ffb340' : w.kind === 'dagger' ? '#c9a7eb' : '#cfe8ff',
        w.kind === 'smash' ? 118 : w.kind === 'dagger' ? 56 : 88, Math.random() < 0.5);
      burst(run.partyX + 80, run.feetY - 30, w.kind === 'smash' ? '#ffb340' : '#cfe8ff',
        w.kind === 'smash' ? 16 : 7, { shape: 'spark', speed: 380, up: 40 });
      if (w.kind === 'smash') {
        run.shake = Math.max(run.shake, 4);
        ringFx(run.partyX + 70, run.feetY - 6, '#ffb340', 96, 0.3, 6);
      }
    } else if (w.kind === 'shot') {
      // スターシューター: 水平にまっすぐ高速で飛ぶ
      burst(sx + 16, sy, '#ffd94d', 4, { shape: 'spark', speed: 240, up: 0, life: 0.18 });
      run.projectiles.push({ src: c,  x: sx + 14, y: sy, vx: 620 + (run.speed || 175), vy: 0, kind: 'star', dmg: dmg, life: 0.85, grav: 0, crit: crit });
    } else if (w.kind === 'spread') {
      // バブルブラスター: 前方3方向へ固定で放ち、泡はふわふわ浮き上がる
      [-0.16, 0, 0.16].forEach(function (a) {
        run.projectiles.push({ src: c,  x: sx + 12, y: sy, vx: Math.cos(a) * 430 + (run.speed || 175), vy: Math.sin(a) * 430,
          kind: 'bubble', dmg: dmg, life: 1.25, knock: 55, grav: -55, wobble: Math.random() * 6.28, crit: crit });
      });
    } else if (w.kind === 'homing') {
      // コメットロッド: 魔法らしく水平に、波打ちながら飛ぶ
      ringFx(sx, sy - 16, '#ffb340', 34, 0.3, 4);
      run.projectiles.push({ src: c,  x: sx + 10, y: sy - 14, baseY: sy - 14, vx: 420 + (run.speed || 175), vy: 0,
        kind: 'comet', dmg: dmg, life: 1.6, grav: 0, age: 0, waveAmp: 30, waveFreq: 9, crit: crit });
    }
  }

  function useSkill(c) {
    if (!run || run.over || c.down || c.skillCd > 0) return;
    var w = c.stats.weapon;
    c.skillCd = w.recast * (c.stats.recastMul || 1);
    c.skillCdMax = c.skillCd; c.killCharged = 0;
    c.swingT = 0.4; c.swingDur = 0.4;
    SFX.skill();
    toast(w.icon + ' ' + w.skill + '！');
    var dmg = c.stats.atk * (c.stats.skillMul || 1);
    if (w.id === 'star_blade') {
      run.enemies.slice().forEach(function (e) {
        if (!e.dead && Math.abs(e.x - run.partyX) < 210) damageEnemy(e, dmg * 2.6, 60, false, c);
      });
      burst(run.partyX + 40, run.feetY - 50, '#cfe8ff', 34, { shape: 'star', speed: 420 });
      ringFx(run.partyX + 20, run.feetY - 48, '#cfe8ff', 210, 0.42, 9);
      slashFx(run.partyX + 30, run.feetY - 48, '#ffffff', 150, false);
      slashFx(run.partyX + 30, run.feetY - 48, '#9be7ff', 150, true);
    } else if (w.id === 'star_shooter') {
      for (var i = 0; i < 8; i++) {
        run.projectiles.push({ src: c,  x: run.partyX + 34, y: run.feetY - 52 + (i % 3 - 1) * 14,
          vx: 620 + (run.speed || 175), vy: (i % 3 - 1) * 40, kind: 'star', dmg: dmg * 0.9, life: 0.9, delay: i * 0.07 });
      }
    } else if (w.id === 'gravity_hammer') {
      run.enemies.slice().forEach(function (e) {
        if (!e.dead && e.x > run.partyX - 60 && e.x < run.partyX + run.W) {
          e.slowT = 3.5; damageEnemy(e, dmg * 1.8, 26, false, c);
        }
      });
      run.shake = Math.max(run.shake, 10);
      burst(run.partyX + run.W * 0.45, run.groundY - 20, '#c9a7eb', 40, { speed: 420, up: 260 });
      ringFx(run.partyX + run.W * 0.45, run.groundY - 10, '#c9a7eb', run.W * 0.62, 0.55, 12);
      ringFx(run.partyX + 40, run.feetY - 40, '#ffffff', 120, 0.4, 7);
    } else if (w.id === 'comet_rod') {
      for (var j = 0; j < 10; j++) {
        run.projectiles.push({ src: c,  x: run.partyX + 80 + j * (run.W / 10), y: run.feetY - 460 - Math.random() * 120,
          vx: -60, vy: 520, kind: 'meteor', dmg: dmg * 1.5, life: 1.6, delay: j * 0.09, aoe: 90 });
      }
    } else if (w.id === 'first_aid_kit') {
      var healRate = Math.min(0.6, 0.22 * (c.stats.skillMul || 1));
      run.chars.forEach(function (cc, ci) {
        if (cc.down) return;
        var heal = Math.round(cc.maxHp * healRate);
        cc.hp = Math.min(cc.maxHp, cc.hp + heal);
        addText(run.partyX + (ci === run.front ? 36 : -34), cc.feetY - 118, '+' + heal, '#8dffb0');
        burst(run.partyX + (ci === run.front ? 36 : -34), cc.feetY - 52, '#8dffb0', 16,
          { shape: 'star', speed: 160, up: 180, grav: -120 });
      });
      ringFx(run.partyX, run.feetY - 48, '#8dffb0', 130, 0.45, 7);
      SFX.gem();
    } else if (w.id === 'gravity_lance') {
      run.enemies.slice().forEach(function (e) {
        if (!e.dead && e.x > run.partyX - 20 && e.x < run.partyX + 330 &&
            Math.abs((e.y - e.size / 2) - (run.feetY - 40)) < 260) {
          damageEnemy(e, dmg * 2.2, 280, false, c);
        }
      });
      thrustFx(run.partyX + 40, run.feetY - 52, '#ffffff', 300);
      burst(run.partyX + 200, run.feetY - 48, '#cfe8ff', 22, { shape: 'spark', speed: 520, up: 30 });
      run.shake = Math.max(run.shake, 5);
    } else if (w.id === 'shadow_dagger') {
      c.ghostT = 3 + ((c.stats.skillMul || 1) - 1) * 1; // スキルLvで効果時間延長（Lv.5で4秒、Lv.10で5.25秒）
      burst(charWorldX(c), c.feetY - 50, '#c9a7eb', 20, { shape: 'star', speed: 260, up: 60 });
      ringFx(charWorldX(c), c.feetY - 48, '#c9a7eb', 76, 0.4, 6);
    } else if (w.id === 'bubble_blaster') {
      run.projectiles.push({ src: c,  x: run.partyX + 40, y: run.feetY - 70, vx: 300 + (run.speed || 175), vy: -30,
        kind: 'bigbubble', dmg: dmg * 2.2, life: 2.4, knock: 150, aoe: 120, slow: 3 });
    }
    updateSkillButtons();
  }

  function swapChars() {
    if (!run || run.over || run.swapCd > 0) return;
    if (frontChar().down || backChar().down) return;
    run.front = 1 - run.front;
    run.swapCd = 1;
    run.swapAnim = 1;
    burst(run.partyX, run.feetY - 46, '#9be7ff', 14, { shape: 'spark', speed: 300, up: 30, life: 0.35 });
    ringFx(run.partyX, run.feetY - 46, '#9be7ff', 66, 0.32, 4);
    SFX.swap();
    updateSkillButtons();
  }
  function charWorldX(c) {
    return run.partyX + (c === frontChar() ? 36 : -34);
  }
  function doJump(c, second) {
    var jumpMul = Math.max(run.chars[0].stats.jumpMul, run.chars[1].stats.jumpMul);
    c.vy = -880 * jumpMul * (second ? 0.88 : 1);
    c.jumps = Math.max(0, c.jumps - 1);
    c.grounded = false;
    var x = charWorldX(c);
    if (second) {
      ringFx(x, c.feetY + 4, '#9be7ff', 52, 0.34, 5);
      burst(x, c.feetY, '#9be7ff', 10, { shape: 'star', speed: 200, up: 20, grav: 200 });
    } else {
      burst(x, c.feetY, 'rgba(255,255,255,0.85)', 7,
        { shape: 'dust', speed: 150, up: 10, grav: -60, size: 6, glow: false, life: 0.5 });
    }
  }
  function jump() {
    if (!run || run.over) return;
    var f = frontChar();
    if (f.jumps <= 0 || f.down) return;
    var second = f.jumps === 1;
    if (run.tutorial === 0 && !second) run.tutorial = 1;
    else if (run.tutorial === 1 && second) run.tutorial = 2;
    doJump(f, second);
    SFX.jump();
    // 後衛は同時ではなく、前衛が跳んだ同じ地点に来たら跳ぶ
    var b = backChar();
    if (!b.down) b.jumpQueue.push({ x: charWorldX(f), second: second });
  }

  function hurtFront(rawDmg, isSpike) {
    var c = frontChar();
    if (c.down || run.invulnT > 0 || run.over) return;
    if (!isSpike && c.ghostT > 0) return; // ミラージュステップ中は接触ダメージ無効（トゲは効く）
    var dmg = Math.max(1, rawDmg * (1 - c.stats.dmgCut) * (isSpike ? (1 - c.stats.spikeCut) : 1));
    c.hp -= dmg; c.hurtT = 0.3; run.invulnT = 0.9 + c.stats.guardAdd; run.shake = Math.max(run.shake, 5);
    run.hurtFlash = 0.4;
    burst(run.partyX + 36, run.feetY - 52, '#ff8f8f', 12, { shape: 'spark', speed: 320, up: 60 });
    addText(run.partyX + 34, run.feetY - 110, '-' + Math.round(dmg), '#ff8f8f');
    SFX.hurt();
    if (c.hp <= 0 && c.reviveLeft > 0) {
      c.reviveLeft--; c.hp = Math.round(c.maxHp * c.stats.revivePct);
      run.invulnT = 2; run.whiteFlash = 0.3;
      toast('✨ ' + c.name + ' が復活！');
      burst(run.partyX + 34, run.feetY - 60, '#ffe9a8', 30, { shape: 'star', speed: 320, up: 160 });
      ringFx(run.partyX + 34, run.feetY - 40, '#ffd94d', 110, 0.45, 6);
      updateSkillButtons();
      return;
    }
    if (c.hp <= 0) {
      c.hp = 0; c.down = true;
      toast(c.name + ' がダウン！');
      if (backChar().down) { endRun('全員ダウン…'); return; }
      run.front = 1 - run.front;
      updateSkillButtons();
    }
  }

  function update(dt) {
    run.t += dt;
    var distM = distMNow();
    var speed = Math.min(460, 175 + distM * 0.32) *
      Math.max(run.chars[0].stats.moveMul, run.chars[1].stats.moveMul);
    run.speed = speed;
    run.partyX += speed * dt;
    genTerrain();

    // 物理（キャラごと。後衛は前衛のジャンプ地点で跳ぶ）
    var fell = false;
    run.chars.forEach(function (c) {
      // 追従ジャンプ: 予約した地点に来たら跳ぶ
      while (c.jumpQueue.length && charWorldX(c) >= c.jumpQueue[0].x) {
        var q = c.jumpQueue.shift();
        if (!c.down && c.jumps > 0) doJump(c, q.second);
      }
      c.vy += 2100 * dt;
      var prevFeet = c.feetY;
      c.feetY += c.vy * dt;
      var g = groundAt(charWorldX(c), prevFeet);
      if (g !== null && c.vy >= 0 && c.feetY >= g) {
        if (!c.grounded && c.vy > 520) {
          burst(charWorldX(c), g, 'rgba(255,255,255,0.75)', 10,
            { shape: 'dust', speed: 210, up: 6, grav: -80, size: 7, glow: false, life: 0.55 });
          ringFx(charWorldX(c), g + 2, 'rgba(255,255,255,0.7)', 56, 0.3, 4);
          if (!c.down && c === frontChar() && c.stats.landingDmg > 0 && run.tutorial >= 3) {
            ringFx(charWorldX(c), g - 6, '#ffb340', 150, 0.38, 7);
            burst(charWorldX(c), g - 10, '#ffb340', 18, { shape: 'spark', speed: 420, up: 120 });
            run.enemies.slice().forEach(function (e) {
              if (!e.dead && Math.abs(e.x - charWorldX(c)) < 170) {
                damageEnemy(e, c.stats.landingDmg, 60, false, c);
              }
            });
            run.shake = Math.max(run.shake, 4);
          }
        }
        c.feetY = g; c.vy = 0; c.jumps = 2; c.grounded = true;
      } else {
        c.grounded = false;
        if (c.jumps === 2) c.jumps = 1; // 落下中は2段目だけ
      }
      if (!c.down && c === frontChar() && c.feetY > run.H + 90) fell = true; // 落下終了は前衛のみ
    });
    var fc = frontChar(), bc = backChar();
    if (bc.down) { bc.feetY = fc.feetY; bc.vy = 0; bc.jumpQueue = []; } // ダウン者は前衛に追従（穴で終了しない）
    if (!bc.down && !fc.down && bc.feetY > run.groundY + 150 && fc.feetY <= run.groundY + 40) {
      bc.feetY = fc.feetY; bc.vy = 0; bc.jumps = 2; bc.grounded = fc.grounded; bc.jumpQueue = [];
      burst(run.partyX - 34, bc.feetY - 50, '#9be7ff', 14, { shape: 'star', speed: 240, up: 80 });
      ringFx(run.partyX - 34, bc.feetY - 48, '#9be7ff', 62, 0.35, 5);
      fell = false;
    }
    run.feetY = frontChar().feetY;
    run.vy = frontChar().vy;
    run.grounded = frontChar().grounded;
    run.jumps = frontChar().jumps;
    if (fell) { endRun('落っこちた…'); return; }
    if (run.tutorial === 1 && frontChar().grounded) run.tutorial = 0;
    if (run.tutorial === 2 && frontChar().grounded) {
      run.tutorial = 3;
      run.startX = run.partyX;
      run.spawnT = 1.2; run.coinT = 2;
      toast('スタート！');
    }

    // スポーン（スタート前は出さない）
    if (run.tutorial >= 3) {
    run.spawnT -= dt;
    if (run.spawnT <= 0) {
      spawnEnemy();
      if (distM > 400 && Math.random() < 0.45) spawnEnemy();
      run.spawnT = Math.max(0.85, 2.1 - distM / 700) * (0.75 + Math.random() * 0.6);
    }
    if (distM >= run.bossAt) { spawnEnemy('boss'); run.bossAt += 500; }
    run.coinT -= dt;
    if (run.coinT <= 0) {
      run.coinT = 2.4 + Math.random() * 2.4;
      var cx = run.partyX + run.W + 80, cy = run.groundY - 70 - Math.random() * 130;
      for (var i = 0; i < 5; i++) run.pickups.push({ x: cx + i * 42, y: cy, kind: 'coin', taken: false });
      if (Math.random() < 0.14) run.pickups.push({ x: cx + 84, y: cy - 46, kind: 'gem', taken: false });
    }
    }

    // キャラ
    run.swapCd = Math.max(0, run.swapCd - dt);
    run.swapAnim = Math.max(0, run.swapAnim - dt * 3.2);
    run.invulnT = Math.max(0, run.invulnT - dt);
    run.shake = Math.max(0, run.shake - dt * 26);
    run.hurtFlash = Math.max(0, run.hurtFlash - dt * 1.8);
    run.whiteFlash = Math.max(0, run.whiteFlash - dt * 2.2);
    if (run.grounded) {
      run.dustT -= dt;
      if (run.dustT <= 0) {
        run.dustT = 0.14;
        run.particles.push({ x: run.partyX - 16, y: run.feetY - 2, vx: -120 - Math.random() * 80,
          vy: -30 - Math.random() * 40, life: 0.45, t: 0, color: 'rgba(255,255,255,0.55)',
          size: 5 + Math.random() * 4, shape: 'dust', grav: -70, drag: 1.5, glow: false, rot: 0, vr: 0 });
      }
    }
    run.chars.forEach(function (c, i) {
      c.atkCd -= dt;
      c.skillCd = Math.max(0, c.skillCd - dt);
      c.swingT = Math.max(0, c.swingT - dt);
      c.hurtT = Math.max(0, c.hurtT - dt);
      c.ghostT = Math.max(0, (c.ghostT || 0) - dt);
      if (c.down) return;
      var isFront = (i === run.front);
      if (!isFront) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.012 * c.stats.regenMul * dt);
      if (c.atkCd <= 0) charAttack(c, isFront);
    });

    // 敵
    run.enemies.forEach(function (e) {
      if (e.dead) return;
      e.hitT = Math.max(0, e.hitT - dt);
      e.slowT = Math.max(0, e.slowT - dt);
      var sp = e.speed * (e.slowT > 0 ? 0.35 : 1);
      e.x -= sp * dt;
      if (e.fly) e.y = run.groundY - 150 + Math.sin(run.t * 3 + e.phase) * 34;
      else if (e.boss) e.y = run.groundY;
      else {
        // 移動やノックバックで穴の上に出たら落ちる
        var eg = groundAt(e.x, run.groundY);
        if (e.falling || eg === null || eg > run.groundY + 4) {
          e.falling = true; // 一度落ち始めたら地面へ瞬間移動で戻らない
          e.vy = (e.vy || 0) + 2100 * dt;
          e.y += e.vy * dt;
          if (e.y > run.H + 120) e.dead = true; // 落下で退場（報酬なし）
        } else {
          e.y = run.groundY; e.vy = 0;
        }
      }
      // 接触ダメージ（前衛が受ける）
      var dx = e.x - (run.partyX + 34);
      var dy = (e.y - e.size / 2) - (run.feetY - 42);
      if (!e.falling && Math.abs(dx) < e.size * 0.42 + 26 && Math.abs(dy) < e.size * 0.5 + 34) {
        hurtFront(e.dmg);
        if (!e.boss) e.x += 90;
      }
    });
    run.enemies = run.enemies.filter(function (e) { return !e.dead && e.x > run.partyX - 320; });
    if (run.boss && (run.boss.dead || run.boss.x < run.partyX - 180)) run.boss = null; // 飛び越えたらHPゲージも消す

    // トゲ
    run.spikes.forEach(function (s) {
      if (Math.abs(s.x - (run.partyX + 20)) < 30 && run.feetY > s.y - 34) hurtFront(12 + distM / 80, true);
    });

    // 弾
    run.projectiles.forEach(function (p) {
      if (p.delay > 0) { p.delay -= dt; return; }
      p.life -= dt;
      p.age = (p.age || 0) + dt;
      if (p.grav) p.vy += p.grav * dt;
      if (p.kind === 'bubble' || p.kind === 'bigbubble') {
        p.vx *= Math.max(0, 1 - 0.18 * dt); // 泡は少しだけ減速
        p.x += Math.sin(run.t * 7 + (p.wobble || 0)) * 26 * dt;
      }
      p.x += p.vx * dt;
      if (p.kind === 'comet' && p.baseY !== undefined) {
        p.baseY += (run.feetY - 66 - p.baseY) * 0.7 * dt; // 高さはゆるやかに体に追従
        p.y = p.baseY + Math.sin(p.age * p.waveFreq) * p.waveAmp;
      } else {
        p.y += p.vy * dt;
      }
      // 軌跡
      var trailColor = p.kind === 'star' ? '#ffd94d' : p.kind === 'bubble' || p.kind === 'bigbubble'
        ? '#bfe9ff' : '#ffb340';
      run.particles.push({ x: p.x, y: p.y, vx: -p.vx * 0.08, vy: -p.vy * 0.08 + 24,
        life: p.kind === 'bigbubble' ? 0.5 : 0.32, t: 0, color: trailColor,
        size: p.kind === 'bigbubble' ? 7 : p.kind === 'meteor' ? 6 : 3.6,
        shape: p.kind === 'star' ? 'star' : 'dot', grav: p.kind === 'bubble' ? -160 : 60,
        drag: 1.2, glow: true, rot: Math.random() * 6.28, vr: 6 });
      run.enemies.forEach(function (e) {
        if (e.dead || p.life <= 0) return;
        var rr = e.size * 0.52 + (p.aoe ? 6 : 14);
        if (Math.abs(e.x - p.x) < rr && Math.abs((e.y - e.size / 2) - p.y) < rr) {
          if (p.aoe) {
            run.enemies.slice().forEach(function (e2) {
              if (!e2.dead && Math.abs(e2.x - p.x) < p.aoe) {
                if (p.slow) e2.slowT = Math.max(e2.slowT, p.slow);
                damageEnemy(e2, p.dmg, p.knock || 24, p.crit, p.src);
              }
            });
            burst(p.x, p.y, '#9be7ff', 20, { shape: 'star', speed: 360 });
            ringFx(p.x, p.y, '#9be7ff', p.aoe || 90, 0.36, 6);
          } else {
            damageEnemy(e, p.dmg, p.knock || 16, p.crit, p.src);
          }
          p.life = 0;
        }
      });
      if (p.kind === 'meteor' && p.y >= run.groundY - 8 && p.life > 0) {
        run.enemies.slice().forEach(function (e) {
          if (!e.dead && Math.abs(e.x - p.x) < (p.aoe || 90)) damageEnemy(e, p.dmg, 24, false, p.src);
        });
        burst(p.x, run.groundY - 14, '#ffb340', 20, { speed: 380, up: 300 });
        ringFx(p.x, run.groundY - 8, '#ffb340', 96, 0.36, 6);
        run.shake = Math.max(run.shake, 3);
        p.life = 0;
      }
    });
    run.projectiles = run.projectiles.filter(function (p) { return p.life > 0 || p.delay > 0; });

    // 拾い物
    var magnet = run.chars.some(function (c) { return c.stats.magnet && !c.down; });
    run.pickups.forEach(function (pk) {
      if (pk.taken) return;
      var dx = pk.x - run.partyX, dy = pk.y - (run.feetY - 46);
      var d = Math.sqrt(dx * dx + dy * dy);
      if (magnet && pk.kind === 'coin' && d < 190 && d > 1) {
        pk.x -= dx / d * 460 * dt; pk.y -= dy / d * 460 * dt;
      }
      if (d < 58) {
        pk.taken = true;
        burst(pk.x, pk.y, pk.kind === 'heart' ? '#ff9ecb' : pk.kind === 'gem' ? '#9be7ff' : '#ffd94d',
          9, { shape: 'star', speed: 190, up: 90, grav: 160, life: 0.5 });
        ringFx(pk.x, pk.y, pk.kind === 'heart' ? '#ff9ecb' : '#ffd94d', 40, 0.3, 4);
        if (pk.kind === 'coin') {
          var mul = Math.max(run.chars[0].stats.coinMul, run.chars[1].stats.coinMul);
          run.coinsGot += Math.round(5 * mul); SFX.coin();
          addText(pk.x, pk.y - 18, '+P', '#e8ecf4');
        } else if (pk.kind === 'gem') {
          run.gemsGot += 1; SFX.gem();
          addText(pk.x, pk.y - 18, '星粒+1', '#ffd94d');
        } else if (pk.kind === 'heart') {
          run.chars.forEach(function (c) { if (!c.down) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.3); });
          addText(pk.x, pk.y - 18, '❤️回復！', '#ff9ecb');
          SFX.gem();
        }
      }
    });
    run.pickups = run.pickups.filter(function (pk) { return !pk.taken && pk.x > run.partyX - 300; });

    run.particles.forEach(function (p) {
      p.t += dt;
      if (p.drag) { var dmp = Math.max(0, 1 - p.drag * dt); p.vx *= dmp; p.vy *= dmp; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.grav !== undefined ? p.grav : 900) * dt;
      p.rot = (p.rot || 0) + (p.vr || 0) * dt;
    });
    run.particles = run.particles.filter(function (p) { return p.t < p.life; });
    if (run.particles.length > 420) run.particles.splice(0, run.particles.length - 420);
    run.effects.forEach(function (e) { e.t += dt; });
    run.effects = run.effects.filter(function (e) { return e.t < e.life; });
    run.texts.forEach(function (t) { t.t += dt; t.y -= 46 * dt; });
    run.texts = run.texts.filter(function (t) { return t.t < 0.85; });

    updateHud();
  }

  function updateHud() {
    var dist = Math.floor(distMNow());
    document.getElementById('gr-dist').textContent = dist + 'm';
    document.getElementById('gr-coins').innerHTML = currencyTag('point', 20) + ' ' + run.coinsGot +
      (run.gemsGot ? '　' + currencyTag('hoshi', 20) + ' ' + run.gemsGot : '');
    run.chars.forEach(function (c, i) {
      var nameEl = document.getElementById('gr-hpname-' + i);
      var fillEl = document.getElementById('gr-hpfill-' + i);
      if (nameEl) nameEl.textContent = (i === run.front ? '▶前衛 ' : '後衛 ') + c.name + ' Lv.' + c.level;
      if (fillEl) {
        fillEl.style.width = Math.max(0, c.hp / c.maxHp * 100) + '%';
        fillEl.style.background = c.hp / c.maxHp < 0.3 ? '#ff8f8f' : '';
      }
    });
    updateSkillButtons();
  }

  // ---------- 描画 ----------
  function draw() {
    var ctx = run.ctx, W = run.W, H = run.H;
    var camX = run.partyX - W * 0.3;
    var shakeX = run.shake ? (Math.random() - 0.5) * run.shake : 0;
    var shakeY = run.shake ? (Math.random() - 0.5) * run.shake : 0;
    ctx.save();
    ctx.translate(shakeX, shakeY);

    // 空
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#141b3d'); sky.addColorStop(0.6, '#2c3a7d'); sky.addColorStop(1, '#4a5aa8');
    ctx.fillStyle = sky; ctx.fillRect(-12, -12, W + 24, H + 24);
    // 星（パララックス）
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (var i = 0; i < 70; i++) {
      var sx = ((i * 173.3 - camX * 0.15) % (W + 40) + W + 40) % (W + 40) - 20;
      var sy = (i * 97.7) % (H * 0.55);
      var tw = 0.5 + 0.5 * Math.sin(run.t * 2 + i);
      ctx.globalAlpha = 0.35 + tw * 0.6;
      ctx.fillRect(sx, sy, 2.4, 2.4);
    }
    ctx.globalAlpha = 1;
    // 惑星
    var planetX = W * 0.82 - (camX * 0.05 % 60), planetY = topExclusion() + 86;
    ctx.beginPath(); ctx.arc(planetX, planetY, 40, 0, 6.29);
    ctx.fillStyle = '#8fb7ff'; ctx.fill();
    ctx.beginPath(); ctx.arc(planetX - 13, planetY - 10, 9, 0, 6.29); ctx.fillStyle = '#6f9be0'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(planetX, planetY + 8, 62, 13, -0.25, 0, 6.29);
    ctx.strokeStyle = 'rgba(255,217,77,0.85)'; ctx.lineWidth = 5; ctx.stroke();
    // 遠くの丘
    ctx.fillStyle = '#232f63';
    ctx.beginPath(); ctx.moveTo(-12, run.groundY);
    for (var hx = -12; hx <= W + 12; hx += 24) {
      ctx.lineTo(hx, run.groundY - 46 - Math.sin((hx + camX * 0.35) * 0.008) * 42 - Math.sin((hx + camX * 0.35) * 0.021) * 16);
    }
    ctx.lineTo(W + 12, run.groundY); ctx.closePath(); ctx.fill();

    // 穴（床がない場所は暗い奈落にして、横線模様で埋まって見えないように）
    var pit = ctx.createLinearGradient(0, run.groundY, 0, H);
    pit.addColorStop(0, '#0a0f2a'); pit.addColorStop(1, '#05071a');
    ctx.fillStyle = pit;
    ctx.fillRect(-12, run.groundY, W + 24, H - run.groundY + 12);
    // 地面
    run.segments.forEach(function (s) {
      var x = s.x - camX;
      if (x + s.w < -20 || x > W + 20) return;
      var depth = s.plat ? 22 : H - s.y + 14;
      ctx.fillStyle = s.plat ? '#5a6bb5' : '#3d4c94';
      ctx.fillRect(x, s.y, s.w, depth);
      ctx.fillStyle = '#7ee2a8';
      ctx.fillRect(x, s.y, s.w, 9);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      for (var gx = Math.floor(s.x / 64) * 64; gx < s.x + s.w; gx += 64) {
        ctx.fillRect(gx - camX, s.y + 20 + ((gx * 7) % 26), 22, 5);
      }
    });
    // トゲ
    ctx.fillStyle = '#dfe8ff';
    run.spikes.forEach(function (s) {
      var x = s.x - camX;
      if (x < -40 || x > W + 40) return;
      ctx.beginPath();
      ctx.moveTo(x - 15, s.y); ctx.lineTo(x, s.y - 40); ctx.lineTo(x + 15, s.y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8fa3d9'; ctx.lineWidth = 2; ctx.stroke();
    });
    // 拾い物
    run.pickups.forEach(function (pk) {
      var x = pk.x - camX, y = pk.y + Math.sin(run.t * 4 + pk.x * 0.05) * 4;
      if (x < -40 || x > W + 40) return;
      ctx.font = pk.kind === 'coin' ? '22px sans-serif' : '26px sans-serif';
      ctx.textAlign = 'center';
      var cimg = pk.kind === 'coin' ? imgCurrency.point : pk.kind === 'gem' ? imgCurrency.hoshi : null;
      if (cimg && cimg.complete && cimg.naturalWidth) {
        ctx.drawImage(cimg, x - 15, y - 15, 30, 30);
      } else {
        ctx.fillText(pk.kind === 'coin' ? '🪙' : pk.kind === 'gem' ? '⭐' : '❤️', x, y + 8);
      }
    });

    // 敵（グライム）
    run.enemies.forEach(function (e) {
      var x = e.x - camX;
      if (x < -220 || x > W + 220) return;
      var hop = e.fly ? 0 : Math.abs(Math.sin(run.t * 7 + e.phase)) * (e.boss ? 4 : 9);
      var squash = e.hitT > 0 ? 1 + (e.hitT / 0.14) * 0.16 : 1;
      var w = e.size * 1.28 * squash, h = e.size / squash;
      var img = tinted(imgGraime, e.tint);
      ctx.save();
      if (e.hitT > 0) ctx.globalAlpha = 0.65;
      if (img && (img.naturalWidth || img.width)) ctx.drawImage(img, x - w / 2, e.y - h - hop, w, h);
      else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, e.y - h / 2, h / 2, 0, 6.29); ctx.fill(); }
      ctx.restore();
      if (e.slowT > 0) { ctx.font = '18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🌀', x, e.y - h - hop - 8); }
      if (e.hp < e.maxHp && !e.boss) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - 26, e.y - h - hop - 14, 52, 6);
        ctx.fillStyle = '#ff8f8f'; ctx.fillRect(x - 26, e.y - h - hop - 14, 52 * Math.max(0, e.hp / e.maxHp), 6);
      }
    });
    // ボスHP
    if (run.boss && !run.boss.dead) {
      var bw = Math.min(W - 48, 420), bx = (W - bw) / 2, by = topExclusion() + 58;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(bx, by, bw, 14);
      ctx.fillStyle = '#ff5f6d'; ctx.fillRect(bx, by, bw * Math.max(0, run.boss.hp / run.boss.maxHp), 14);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, 14);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('巨大グライム', W / 2, by - 5);
    }

    // パーティー
    var partyScreenX = W * 0.3;
    var order = [1 - run.front, run.front]; // 後衛を先に描く
    order.forEach(function (idx) {
      var c = run.chars[idx];
      var isFront = idx === run.front;
      var targetOff = isFront ? 36 : -34;
      var animOff = run.swapAnim > 0 ? Math.sin(run.swapAnim * Math.PI) * (isFront ? -70 : 70) * 0.5 : 0;
      var cx = partyScreenX + targetOff + animOff;
      var bob = c.grounded ? Math.abs(Math.sin(run.t * 11 + idx * 2)) * 7 : 0;
      var size = isFront ? 92 : 82;
      var feet = c.feetY - bob;
      ctx.save();
      ctx.translate(cx, feet);
      if (c.down) { ctx.rotate(-1.35); ctx.globalAlpha = 0.75; }
      else if (!c.grounded) ctx.rotate(Math.max(-0.22, Math.min(0.3, c.vy * 0.00028)));
      else ctx.rotate(Math.sin(run.t * 11 + idx * 2) * 0.06);
      if (c.ghostT > 0) ctx.globalAlpha = 0.4;
      else if (run.invulnT > 0 && isFront && Math.floor(run.t * 16) % 2 === 0) ctx.globalAlpha = 0.45;
      // スーツ色のマフラー
      ctx.fillStyle = '#f5c98b';
      ctx.beginPath(); ctx.ellipse(0, -size * 0.52, size * 0.3, size * 0.13, 0, 0, 6.29); ctx.fill();
      var img = imgGrachan;
      if (img.complete && img.naturalWidth) {
        var iw = size * 0.74, ih = size;
        ctx.drawImage(img, -iw / 2, -ih, iw, ih);
      }
      // 腕＋武器（振りに合わせて腕ごと動く）
      if (!c.down) {
        var wpn = c.stats.weapon;
        var isGun = wpn.kind === 'shot' || wpn.kind === 'spread' || wpn.kind === 'homing';
        var prog = c.swingT > 0 ? 1 - c.swingT / (c.swingDur || 0.22) : -1;
        var armAng;
        if (prog >= 0) {
          if (wpn.kind === 'spear') {
            armAng = 0.35; // 前後の移動で突く
          } else if (isGun) {
            armAng = 0.28 - Math.sin(prog * Math.PI) * 0.34; // 反動で跳ね上がる
          } else {
            var ease = prog < 0.35 ? prog / 0.35 * 0.25 : 0.25 + (prog - 0.35) / 0.65 * 0.75;
            armAng = -0.62 + ease * 1.78; // 振りかぶって振り下ろす
          }
        } else {
          armAng = wpn.kind === 'spear' ? 0.35 : (isGun ? 0.28 : 0.72) + Math.sin(run.t * 11 + idx * 2) * 0.07;
        }
        var thrustOff = 0;
        if (wpn.kind === 'spear' && prog >= 0) {
          thrustOff = prog < 0.35 ? -16 * (prog / 0.35)
            : prog < 0.6 ? -16 + 46 * ((prog - 0.35) / 0.25)
            : 30 - 30 * ((prog - 0.6) / 0.4);
        }
        var shX = size * 0.2, shY = -size * 0.34;
        var armLen = size * 0.3;
        var handAng = armAng - 0.78;
        var handX = shX + Math.cos(handAng) * armLen + thrustOff;
        var handY = shY + Math.sin(handAng) * armLen;
        // 元画像と同じ形の腕（白く平たい、黒い輪郭）を肩から手まで描く
        var px = -Math.sin(handAng), py = Math.cos(handAng);
        var w0 = size * 0.075, w1 = size * 0.055;
        ctx.beginPath();
        ctx.moveTo(shX + px * w0, shY + py * w0);
        ctx.quadraticCurveTo(
          (shX + handX) / 2 + px * w0 * 1.15, (shY + handY) / 2 + py * w0 * 1.15,
          handX + px * w1, handY + py * w1);
        ctx.quadraticCurveTo(
          handX + Math.cos(handAng) * w1 * 1.6, handY + Math.sin(handAng) * w1 * 1.6,
          handX - px * w1, handY - py * w1);
        ctx.quadraticCurveTo(
          (shX + handX) / 2 - px * w0 * 1.15, (shY + handY) / 2 - py * w0 * 1.15,
          shX - px * w0, shY - py * w0);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = Math.max(2, size * 0.022);
        ctx.strokeStyle = '#23232e';
        ctx.stroke();
        var wimg = imgWeapons[wpn.id];
        if (wimg && wimg.complete && wimg.naturalWidth) {
          var wsize = size * (wpn.kind === 'smash' ? 0.78 : wpn.kind === 'melee' || wpn.kind === 'homing' ? 0.72 : 0.6);
          var ww = wsize, wh = wsize * wimg.naturalHeight / wimg.naturalWidth;
          var grip = wpn.grip || (wpn.kind === 'melee' ? [0.3, 0.8]
            : wpn.kind === 'smash' ? [0.22, 0.86]
            : wpn.kind === 'homing' ? [0.2, 0.88]
            : [0.34, 0.86]);
          ctx.save();
          ctx.translate(handX, handY);
          ctx.rotate(wpn.kind === 'spear' ? 0.82 : isGun ? armAng - 0.28 : armAng - 0.35);
          ctx.drawImage(wimg, -ww * grip[0], -wh * grip[1], ww, wh);
          ctx.restore();
        } else {
          ctx.font = (isFront ? 30 : 26) + 'px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(wpn.icon, handX + 10, handY);
        }
      }
      ctx.restore();
      // 名前
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText((isFront ? '▶' : '') + (c.name.length > 7 ? c.name.slice(0, 7) + '…' : c.name), cx, feet - size - 8);
    });

    // リング・斬撃エフェクト
    run.effects.forEach(function (e) {
      var x = e.x - camX, k = e.t / e.life;
      if (x < -260 || x > W + 260) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (e.kind === 'ring') {
        var rr = e.maxR * (1 - Math.pow(1 - k, 2.4));
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = e.width * (1 - k * 0.7);
        ctx.beginPath(); ctx.ellipse(x, e.y, rr, rr * 0.42, 0, 0, 6.29); ctx.stroke();
        ctx.globalAlpha = (1 - k) * 0.35;
        ctx.beginPath(); ctx.ellipse(x, e.y, rr * 0.72, rr * 0.3, 0, 0, 6.29); ctx.stroke();
      } else if (e.kind === 'thrust') {
        var tk = Math.sin(Math.min(1, k * 1.2) * Math.PI);
        ctx.translate(x, e.y);
        ctx.globalAlpha = tk * 0.95;
        ctx.strokeStyle = e.color;
        ctx.lineCap = 'round';
        ctx.lineWidth = 10 * tk + 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(e.r * (0.35 + 0.65 * k), 0); ctx.stroke();
        ctx.globalAlpha = tk * 0.6;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4 * tk + 1;
        ctx.beginPath(); ctx.moveTo(6, -9); ctx.lineTo(e.r * (0.3 + 0.6 * k), -9); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(6, 9); ctx.lineTo(e.r * (0.3 + 0.6 * k), 9); ctx.stroke();
      } else if (e.kind === 'slash') {
        var sweep = Math.sin(Math.min(1, k * 1.15) * Math.PI);
        ctx.translate(x, e.y);
        if (e.flip) ctx.scale(1, -1);
        ctx.rotate(-0.7 + k * 1.5);
        ctx.globalAlpha = sweep * 0.95;
        ctx.strokeStyle = e.color;
        ctx.lineCap = 'round';
        ctx.lineWidth = 13 * sweep + 2;
        ctx.beginPath(); ctx.arc(0, 0, e.r, -0.85, 0.75); ctx.stroke();
        ctx.globalAlpha = sweep * 0.55;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5 * sweep + 1;
        ctx.beginPath(); ctx.arc(0, 0, e.r * 0.88, -0.7, 0.6); ctx.stroke();
      }
      ctx.restore();
    });

    // 弾
    run.projectiles.forEach(function (p) {
      if (p.delay > 0) return;
      var x = p.x - camX;
      if (x < -80 || x > W + 80) return;
      ctx.font = p.kind === 'bigbubble' ? '54px sans-serif' : p.kind === 'meteor' ? '34px sans-serif' : '24px sans-serif';
      ctx.textAlign = 'center';
      if (p.kind === 'meteor') {
        ctx.save(); ctx.translate(x, p.y); ctx.rotate(Math.PI);
        ctx.fillText('☄️', 0, 12); ctx.restore();
      } else if (p.kind === 'comet') {
        ctx.save();
        var grad = ctx.createLinearGradient(x, p.y, x - 54, p.y);
        grad.addColorStop(0, 'rgba(255,200,110,.95)');
        grad.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x, p.y - 8);
        ctx.quadraticCurveTo(x - 20, p.y - 13, x - 54, p.y);
        ctx.quadraticCurveTo(x - 20, p.y + 13, x, p.y + 8);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffe9b0';
        ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.arc(x, p.y, 10, 0, 6.29); ctx.fill();
        ctx.restore();
      } else {
        ctx.fillText(p.kind === 'star' ? '⭐' : '🫧', x, p.y + 8);
      }
    });
    // パーティクル
    run.particles.forEach(function (p) {
      var px = p.x - camX;
      if (px < -40 || px > W + 40) return;
      var fade = Math.max(0, 1 - p.t / p.life);
      ctx.save();
      if (p.glow) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      if (p.shape === 'star') {
        ctx.translate(px, p.y); ctx.rotate(p.rot || 0);
        var r = p.size * (0.7 + fade * 0.6);
        ctx.beginPath();
        for (var si = 0; si < 8; si++) {
          var sr = si % 2 === 0 ? r : r * 0.38;
          var sa = si * Math.PI / 4;
          if (si === 0) ctx.moveTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
          else ctx.lineTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
        }
        ctx.closePath(); ctx.fill();
      } else if (p.shape === 'spark') {
        ctx.lineCap = 'round'; ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(px, p.y);
        ctx.lineTo(px - p.vx * 0.028, p.y - p.vy * 0.028);
        ctx.stroke();
      } else if (p.shape === 'dust') {
        ctx.globalAlpha = fade * 0.55;
        ctx.beginPath(); ctx.arc(px, p.y, p.size * (1.6 - fade * 0.6), 0, 6.29); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(px, p.y, p.size * (0.5 + fade * 0.5), 0, 6.29); ctx.fill();
      }
      ctx.restore();
    });
    ctx.globalAlpha = 1;
    // ダメージ表示
    run.texts.forEach(function (t) {
      var pop = t.t < 0.14 ? 0.6 + (t.t / 0.14) * 0.65 : 1.25 - Math.min(0.25, (t.t - 0.14) * 0.5);
      ctx.globalAlpha = Math.max(0, 1 - t.t / 0.85);
      ctx.font = '900 ' + Math.round(18 * pop) + 'px sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,16,48,0.75)';
      ctx.strokeText(t.str, t.x - camX, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x - camX, t.y);
    });
    ctx.globalAlpha = 1;
    ctx.restore();
    if (run.tutorial < 3) {
      ctx.fillStyle = 'rgba(38,40,52,0.45)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = '900 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 8;
      ctx.fillText(run.tutorial === 0 ? 'タップでジャンプ' : '2回タップで2段ジャンプ', W / 2, H * 0.42);
      ctx.shadowBlur = 0;
    }
    // 被弾・撃破フラッシュ
    if (run.hurtFlash > 0) {
      var hg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.72);
      hg.addColorStop(0, 'rgba(255,60,80,0)');
      hg.addColorStop(1, 'rgba(255,60,80,' + (run.hurtFlash * 0.55) + ')');
      ctx.fillStyle = hg; ctx.fillRect(0, 0, W, H);
    }
    if (run.whiteFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (run.whiteFlash * 0.5) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function runLoop(ts) {
    if (!run || run.over) return;
    if (!run.lastTs) run.lastTs = ts;
    var dt = Math.min(0.033, (ts - run.lastTs) / 1000);
    run.lastTs = ts;
    update(dt);
    if (run && !run.over) {
      draw();
      requestAnimationFrame(runLoop);
    }
  }

  // ---------- 終了・リザルト ----------
  function endRun(reason) {
    if (!run || run.over) return;
    run.over = true;
    var dist = Math.floor(distMNow());
    var expGain = Math.round(dist / 8 + run.kills * 3);
    save.coins += run.coinsGot;
    save.gems += run.gemsGot;
    save.best = Math.max(save.best, dist);
    save.exp += expGain;
    var lvUps = 0;
    while (save.exp >= expNeed(save.level)) {
      save.exp -= expNeed(save.level);
      save.level++; lvUps++;
    }
    localSave();
    var cloudPromise = cloudSave(); // 1ゲーム終了時に自動でクラウド保存（GRAVITY内のみ）
    // 相棒に使ってもらった相手へ、使用回数+1と100ポイントを送る
    if (partner && partner.uid && !partner.npc) {
      fetch(API + '/use', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: CLOUD_PREFIX + partner.uid, fromUid: me.uid || '' })
      }).catch(function () { /* 送れなくても遊びは続く */ });
    }
    SFX.result();
    renderResult(reason, dist, expGain, lvUps, cloudPromise);
  }
  function renderResult(reason, dist, expGain, lvUps, cloudPromise) {
    show('result');
    reportScore(dist); // リザルト表示時点でスコア送信（1回だけ）
    screens.result.innerHTML =
      '<div class="gr-pad" style="justify-content:center">' +
        '<div style="font-size:24px;font-weight:900;text-align:center">' + esc(reason) + '</div>' +
        '<div class="gr-sub">到達距離</div>' +
        '<div class="gr-result-num">' + dist + 'm</div>' +
        (dist >= save.best && dist > 0 ? '<div style="text-align:center;font-weight:900;color:#ffd94d">🏆 ベスト記録！</div>' : '') +
        '<div class="gr-card" style="margin:14px 0;display:grid;grid-template-columns:1fr 1fr;gap:8px 14px">' +
          '<div>倒したグライム<br><b>' + run.kills + '体</b></div>' +
          '<div>' + currencyTag('point', 20) + ' ポイント<br><b>+' + run.coinsGot + '</b></div>' +
          '<div>' + currencyTag('hoshi', 20) + ' 星粒<br><b>+' + run.gemsGot + '</b></div>' +
          '<div>経験値<br><b>+' + expGain + (lvUps ? ' ⭐Lv.' + save.level : '') + '</b></div>' +
          '<div>ベスト<br><b>' + save.best + 'm</b></div>' +
          '<div>相棒<br><b>' + esc(partner.name) + '</b></div>' +
        '</div>' +
        ((partner && partner.uid && !partner.npc && !isFollowing(partner.uid))
          ? '<div class="gr-card" id="gr-result-follow" style="margin:0 0 14px;display:flex;align-items:center;gap:10px">' +
              portraitImg(partner) +
              '<div style="flex:1;min-width:0"><div style="font-weight:900">' + esc(partner.name) + '</div>' +
              '<div style="font-size:12px;opacity:.88">一緒に走ってくれたよ。フォローする？</div></div>' +
              '<div style="display:flex;flex-direction:column;gap:6px">' +
                '<button class="gr-mini" id="gr-follow-yes">フォローする</button>' +
                '<button class="gr-mini ghost" id="gr-follow-no">今はしない</button>' +
              '</div></div>'
          : '') +
        '<div id="gr-save-note" style="text-align:center;font-size:12px;opacity:.8;margin-bottom:12px">' +
          ((me.inGravity || me.linked) ? 'クラウドに保存中…' : '') + '</div>' +
        '<button class="gr-btn" id="gr-again" style="align-self:flex-start;width:66%">🏃 もう一度走る</button>' +
        '<button class="gr-btn sub" id="gr-result-home" style="align-self:flex-start;width:66%;margin-top:10px">ホームへ</button>' +
      '</div>';
    if ((me.inGravity || me.linked) && cloudPromise) {
      cloudPromise.then(function (ok) {
        var note = document.getElementById('gr-save-note');
        if (note) note.textContent = ok ? '☁️ クラウドに保存したよ' : 'クラウド保存に失敗したよ（ローカルには保存済み）';
      });
    }
    var followYes = document.getElementById('gr-follow-yes');
    if (followYes) {
      followYes.onclick = function () {
        if (save.follow.indexOf(partner.uid) < 0) { save.follow.push(partner.uid); notifyFollow(partner.uid, true); }
        localSave(); SFX.gem();
        document.getElementById('gr-result-follow').innerHTML =
          '<div style="font-weight:900">🤝 ' + esc(partner.name) + ' をフォローしたよ！</div>';
      };
      document.getElementById('gr-follow-no').onclick = function () {
        document.getElementById('gr-result-follow').style.display = 'none';
      };
    }
    document.getElementById('gr-again').onclick = function () { startRun(); };
    document.getElementById('gr-result-home').onclick = renderHome;
  }

  // ---------- 入力 ----------
  function bindInput() {
    var runScreen = screens.run;
    runScreen.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      e.preventDefault();
      jump();
    });
    function bindBtn(id, fn) {
      var b = document.getElementById(id);
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
    }
    bindBtn('gr-swap', swapChars);
    bindBtn('gr-skill-front', function () { if (run) useSkill(frontChar()); });
    bindBtn('gr-skill-back', function () { if (run) useSkill(backChar()); });
    // ズーム防止
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    var lastTouchEnd = 0;
    document.addEventListener('touchend', function (e) {
      var now = Date.now();
      if (now - lastTouchEnd <= 300) e.preventDefault();
      lastTouchEnd = now;
    }, { passive: false });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  }


  // ---------- アカウント連携（GRAVITY外） ----------
  // 投稿画面へ誘導→ハッシュタグ投稿を検索して本人確認する。ID手入力は不可。
  var LINK_KEY = 'gravityRunnersLink';
  var LINK_TAG = 'GRAVITYxRUNNERSアカウント連携';
  function loadLink() {
    try {
      var d = JSON.parse(localStorage.getItem(LINK_KEY) || 'null');
      if (d && d.uid && d.token) return d;
    } catch (e) {}
    return null;
  }
  function linkBtnVisible() {
    if (me.linked) return true;
    return !me.inGravity;
  }
  function updateLinkBtn() { /* 連携ボタンはホーム画面左下に表示 */ }
  function linkCard(html) {
    document.getElementById('gr-link-card').innerHTML = html;
    document.getElementById('gr-link').classList.add('on');
  }
  function closeLink() { document.getElementById('gr-link').classList.remove('on'); }
  function openUnlinkConfirm() {
    linkCard(
      '<div style="font-weight:900;font-size:19px;margin-bottom:10px">アカウント連携を解除する？</div>' +
      '<div style="text-align:left;font-size:14px;line-height:1.75">' +
      '解除しても、クラウド上のデータはそのまま残るよ。もう一度連携すれば、データを復旧して続きから遊べるよ。</div>' +
      '<button class="gr-btn" id="gr-unlink-yes">解除する</button>' +
      '<button class="gr-btn sub" id="gr-unlink-no" style="margin-top:10px">やめる</button>');
    document.getElementById('gr-unlink-no').onclick = closeLink;
    document.getElementById('gr-unlink-yes').onclick = function () {
      try { localStorage.removeItem(LINK_KEY); } catch (e) {}
      location.reload();
    };
  }
  function openRecommend() {
    var addr = 'https://www.gravity.place/share/ugcGame?id=46716';
    var pop = document.createElement('div');
    pop.style.cssText = 'position:fixed;inset:0;z-index:80;background:rgba(8,10,28,.72);display:flex;align-items:center;justify-content:center;padding:22px';
    pop.innerHTML = '<div style="position:relative;background:#1d2450;border:2px solid rgba(255,255,255,.25);border-radius:20px;padding:22px 18px;max-width:340px;width:100%;color:#fff;text-align:center">' +
      '<button id="gr-rec-close" style="position:absolute;top:8px;right:10px;background:none;border:none;color:#fff;font-size:20px;font-weight:900;cursor:pointer">✕</button>' +
      '<div style="font-weight:900;font-size:18px;margin-bottom:10px">📱 Androidの人へオススメ</div>' +
      '<div style="text-align:left;font-size:14px;line-height:1.8">Androidユーザーでも、ブラウザからアカウントを連携して、GRAVITYのアカウントのまま楽しめるよ。<br><br>下のアドレスをコピーして、Androidの友達に教えてあげてね。ブラウザで開いて「アカウント連携」から連携できるよ。</div>' +
      '<div style="font-size:12px;opacity:.9;margin:14px 0;word-break:break-all">' + addr + '</div>' +
      '<button class="gr-btn" id="gr-rec-copy">アドレスをコピーする</button></div>';
    document.body.appendChild(pop);
    pop.onclick = function (e) { if (e.target === pop) pop.remove(); };
    document.getElementById('gr-rec-close').onclick = function () { pop.remove(); };
    document.getElementById('gr-rec-copy').onclick = function () {
      var btn = this;
      var done = function () { btn.textContent = 'コピーしたよ！'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(addr).then(done).catch(done);
      } else {
        var ta = document.createElement('textarea');
        ta.value = addr; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta); done();
      }
    };
  }
  function openLinkFlow() {
    var code = String(Math.floor(10000000 + Math.random() * 90000000));
    var issuedAt = Math.floor(Date.now() / 1000);
    var text = code + ' #' + LINK_TAG;
    var isAndroid = /Android/i.test(navigator.userAgent);
    var inner = 'makefeed?0=' + encodeURIComponent(JSON.stringify({ s: 'web', b: 'makefeed', text: text }));
    var href = isAndroid
      ? 'intent://gravity.creativeappnow.com/main?tabParent=0&tabSub=0#Intent;scheme=slme;package=anonymous.sns.community.gravity;end'
      : 'slme://internal?type=5&ani=1&url=' + encodeURIComponent(inner);
    linkCard(
      '<div style="font-weight:900;font-size:19px;margin-bottom:10px">🔗 アカウント連携</div>' +
      '<div style="text-align:left;font-size:14px;line-height:1.75">' +
      'GRAVITYアプリのアカウントで遊べるようにするよ。<br><br>' +
      '① マイページの設定からプライバシー設定を開いて、検索許可設定を「許可する」に変更してください（同期が終わったらOFFにしてOKです）<br>' +
      (isAndroid
        ? '② 下のボタンでコードをコピーしてアプリを開くよ。右下の＋を押して、貼り付けて投稿してね<br>'
        : '② 下のボタンでアプリの投稿画面へ行って、そのまま投稿ボタンを押してね<br>') +
      '③ 戻ってきて「投稿したよ」を押すと照合するよ</div>' +
      '<div style="font-size:13px;opacity:.85;margin:12px 0">連携コード：<b>' + code + '</b></div>' +
      '<a class="gr-btn" id="gr-link-go" style="display:block;text-decoration:none;text-align:center" href="' + href + '">' +
      (isAndroid ? 'コードをコピーしてアプリを開く' : 'アプリの投稿画面へ') + '</a>' +
      '<button class="gr-btn" id="gr-link-check" style="margin-top:10px">投稿したよ（照合する）</button>' +
      '<div id="gr-link-msg" style="font-size:13px;margin-top:10px;line-height:1.6"></div>' +
      '<button class="gr-btn sub" id="gr-link-close" style="margin-top:10px">閉じる</button>');
    document.getElementById('gr-link-close').onclick = closeLink;
    if (isAndroid) {
      var copyCode = function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(function () {});
        } else {
          var ta = document.createElement('textarea');
          ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); } catch (e) {}
          document.body.removeChild(ta);
        }
      };
      document.getElementById('gr-link-go').addEventListener('click', function (e) {
        e.preventDefault();
        var pop = document.createElement('div');
        pop.id = 'gr-link-pop';
        pop.style.cssText = 'position:fixed;inset:0;z-index:80;background:rgba(8,10,28,.72);display:flex;align-items:center;justify-content:center;padding:22px';
        pop.innerHTML = '<div style="background:#1d2450;border:2px solid rgba(255,255,255,.25);border-radius:20px;padding:22px 18px;max-width:340px;width:100%;color:#fff;text-align:center">' +
          '<div style="font-size:15px;line-height:1.8;text-align:left">コピーしたものを投稿したら、この画面に戻ってね。</div>' +
          '<a class="gr-btn" id="gr-link-pop-go" style="display:block;text-decoration:none;text-align:center;margin-top:16px" href="' + href + '">貼り付けをして投稿してね</a>' +
          '<button class="gr-btn sub" id="gr-link-pop-close" style="margin-top:10px">やめる</button></div>';
        document.body.appendChild(pop);
        document.getElementById('gr-link-pop-close').onclick = function () { pop.remove(); };
        document.getElementById('gr-link-pop-go').addEventListener('click', function () {
          copyCode();
          pop.remove();
        });
      });
    }
    document.getElementById('gr-link-check').onclick = function () {
      verifyLinkPost(code, issuedAt, 0);
    };
  }
  function verifyLinkPost(code, issuedAt, attempt) {
    var msg = document.getElementById('gr-link-msg');
    var btn = document.getElementById('gr-link-check');
    if (!msg) return;
    btn.disabled = true;
    msg.textContent = '投稿を探してるよ…（' + (attempt + 1) + '回目）';
    var path = '/gravity/h5/feed/searchFeedByHashtag';
    var url = API + '/gravity?path=' + encodeURIComponent(path) +
      '&s=1&v=13.9&w=402&h=' + encodeURIComponent(LINK_TAG) +
      '&new_last_id=&hot_last_id=&nocache=1';
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var list = (j && j.data && j.data.new_feed_list) || [];
      var used = [];
      try { used = JSON.parse(localStorage.getItem('gravityRunnersUsedCodes') || '[]'); } catch (e) {}
      var hits = list.filter(function (it) {
        var cf = it.content_feed || {};
        return cf.desc && cf.desc.indexOf(code) >= 0 && (+cf.time || 0) >= issuedAt - 120 &&
          used.indexOf(code) < 0;
      }).sort(function (a, b) { return (+b.content_feed.time || 0) - (+a.content_feed.time || 0); });
      if (hits.length) {
        used.push(code);
        try { localStorage.setItem('gravityRunnersUsedCodes', JSON.stringify(used.slice(-50))); } catch (e) {}
        var u = (hits[0].content_feed && hits[0].content_feed.user) || hits[0].user || {};
        confirmLinkAccount({ uid: String(u.user_id), name: u.name || 'グラちゃん', portrait: u.portrait || '',
          frame: (typeof u.portrait_frame === 'string' ? u.portrait_frame : '') });
        return;
      }
      if (attempt < 5) {
        msg.textContent = 'まだ見つからないよ。投稿できてるか、検索許可がONか確認してね。自動で探し直すよ…';
        setTimeout(function () { verifyLinkPost(code, issuedAt, attempt + 1); }, 6000);
      } else {
        btn.disabled = false;
        msg.textContent = '見つからなかったよ。検索許可設定が「許可する」になっているか確認して、もう一度「投稿したよ」を押してね。';
      }
    }).catch(function () {
      btn.disabled = false;
      msg.textContent = '通信に失敗したよ。もう一度試してね。';
    });
  }
  function confirmLinkAccount(acct) {
    linkCard(
      '<div style="font-weight:900;font-size:19px;margin-bottom:14px">このアカウントで間違いないですか？</div>' +
      (acct.portrait ? '<img src="' + esc(acct.portrait) + '" alt="" style="width:84px;height:84px;border-radius:50%;object-fit:cover;background:#dfe8ff">' : '') +
      '<div style="font-weight:900;font-size:18px;margin:10px 0 16px">' + esc(acct.name) + '</div>' +
      '<button class="gr-btn" id="gr-link-yes">はい、このアカウントです</button>' +
      '<button class="gr-btn sub" id="gr-link-no" style="margin-top:10px">いいえ</button>');
    document.getElementById('gr-link-no').onclick = openLinkFlow;
    document.getElementById('gr-link-yes').onclick = function () { finishLink(acct); };
  }
  function finishLink(acct) {
    // 既にクラウドセーブがあり、今のデータにも進行があれば、どちらを使うか選んでもらう
    fetch(API + '/load?userId=' + encodeURIComponent(CLOUD_PREFIX + acct.uid))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var hasCloud = !!(j && j.ok && j.data);
        var hasProgress = save && (save.level > 1 || save.coins > 0 || save.gems > 0 || save.best > 0 ||
          save.owned.weapon.length > 1 || save.owned.passive.length > 1);
        if (hasCloud && hasProgress && me.uid !== acct.uid) {
          linkCard(
            '<div style="font-weight:900;font-size:18px;margin-bottom:12px">データが2つあるよ</div>' +
            '<div style="text-align:left;font-size:14px;line-height:1.75;margin-bottom:14px">' +
            'このアカウントには前回のデータがあって、今このブラウザにも進行中のデータがあるよ。どちらを使う？</div>' +
            '<button class="gr-btn" id="gr-link-prev">前回のデータを使う</button>' +
            '<button class="gr-btn sub" id="gr-link-over" style="margin-top:10px">今回のデータで上書きする</button>');
          document.getElementById('gr-link-prev').onclick = function () { applyLink(acct, 'prev'); };
          document.getElementById('gr-link-over').onclick = function () { applyLink(acct, 'overwrite'); };
        } else {
          applyLink(acct, hasCloud ? 'prev' : 'overwrite');
        }
      }).catch(function () { applyLink(acct, 'prev'); });
  }
  function applyLink(acct, choice) {
    var token = '';
    var chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    for (var i = 0; i < 24; i++) token += chars[Math.floor(Math.random() * chars.length)];
    try {
      localStorage.setItem(LINK_KEY, JSON.stringify(
        { uid: acct.uid, name: acct.name, portrait: acct.portrait, frame: acct.frame || '', token: token, choice: choice }));
    } catch (e) {}
    linkCard('<div style="font-weight:900;font-size:18px;line-height:1.7">連携が完了したよ！</div>' +
      '<div style="text-align:left;font-size:14px;line-height:1.75;margin-top:8px">' +
      '検索許可設定はOFFに戻してOKだよ。連携用の投稿も削除してOKだよ。<br>読み込み直すね…</div>');
    setTimeout(function () { location.reload(); }, 3200);
  }

  // ---------- 起動 ----------
  window.startGame = function () {
    buildDom();
    bindInput();
    screens.home.innerHTML = '<div class="gr-pad" style="justify-content:center;text-align:center">' +
      '<div class="gr-title">GRAVITY<span class="x">×</span>RUNNERS</div>' +
      '<div class="gr-sub" style="margin-top:14px">読み込み中…</div></div>';
    show('home');
    fetchMyInfo().then(function () {
      if (!me.inGravity) {
        var link = loadLink();
        if (link) {
          me.uid = String(link.uid); me.name = link.name || me.name;
          me.portrait = link.portrait || ''; me.frame = link.frame || ''; me.linked = true; me.linkToken = link.token;
          me.linkChoice = link.choice || '';
        }
      }
      updateLinkBtn();
      var refresh = Promise.resolve();
      if (me.linked) {
        refresh = fetch(API + '/gravity?path=' + encodeURIComponent('/gravity/h5/user/userInfoCenter') +
          '&a=' + encodeURIComponent(me.uid))
          .then(function (r) { return r.json(); })
          .then(function (j) {
            var d = j && j.data;
            if (d) {
              if (d.name) me.name = d.name;
              if (d.portrait) me.portrait = d.portrait;
              var fr = d.portrait_frame;
              if (typeof fr === 'string' && fr) me.frame = fr;
              updateLinkBtn();
            }
          }).catch(function () {});
      }
      return refresh.then(function () {
      return Promise.all([cacheLoad(), cloudLoad()]).then(function (pair) {
        var local = pair[0] || localLoad();
        var cloud = pair[1] === 'error' ? null : pair[1];
        if (cloud && local && local.mergePending) {
          // 前回クラウドが読めず白紙で遊んだ分のポイント・星粒を、前のデータへ加算する
          cloud.coins += local.coins;
          cloud.gems += local.gems;
          cloud.best = Math.max(cloud.best, local.best);
          cloud.mergePending = false;
          save = cloud;
          localSave();
          setTimeout(function () { toast('前回のポイントと星粒を加算したよ'); }, 600);
        } else if (cloud && local && me.linkChoice === 'prev') {
          save = cloud;
        } else if (cloud && local && me.linkChoice === 'overwrite') {
          save = local;
        } else if (cloud && local) {
          // タイムスタンプ比較で新しい方を採用
          save = cloud.updatedAt >= local.updatedAt ? cloud : local;
        } else save = cloud || local || defaultSave();
        if (me.linked && cloud && cloud.linkToken && me.linkToken &&
            cloud.linkToken !== me.linkToken && !me.linkChoice) {
          // 別のブラウザで連携し直された形跡。なりすまし防止に保存を止める
          cloudSaveBlocked = true;
          setTimeout(function () { toast('連携が別の場所で更新されてるよ。もう一度アカウント連携してね'); }, 600);
        }
        if (me.linkChoice) {
          // 連携直後：選択を消費して、トークンを刻んでクラウドへ反映
          try {
            var lk = loadLink();
            if (lk) { delete lk.choice; localStorage.setItem(LINK_KEY, JSON.stringify(lk)); }
          } catch (e) {}
          me.linkChoice = '';
          save.uid = me.uid; save.name = me.name; save.portrait = me.portrait;
          localSave();
          cloudSave();
        }
        // ローカルもなくクラウドが読めなかった白紙開始では、クラウドを上書きしない
        if (!local && pair[1] === 'error') {
          cloudSaveBlocked = true;
          save.mergePending = true;
          setTimeout(function () {
            toast('オンラインデータの読み込みに失敗したよ。今回のゲームで獲得したポイントと星粒は、次回起動時に前のデータに加算されるよ。');
          }, 600);
        }
        save.uid = me.uid; save.name = me.name; save.portrait = me.portrait; save.frame = me.frame || save.frame || '';
        // GRAVITY内ログインが確認できたら、クラウドのplatform印をgravityへ更新する
        if (me.inGravity && cloud && cloud.platform && cloud.platform !== 'gravity') {
          save.platform = 'gravity';
          localSave();
          cloudSave();
        }
        return claimUseReward().then(function () { return loadPlayers(); });
      });
      });
    }).then(function () {
      resolvePartner();
      renderHome();
      showClaimPopup();
    }).catch(function () {
      if (!save) save = defaultSave();
      renderHome();
    });
  };
})();
