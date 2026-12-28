// Local cabin schedule. The hosted bridge may store a local copy for either chat entry point.
(function (V3) {
  'use strict';
  if (!['home', 'cabin'].includes(V3.PAGE)) return;
  const ACTOR_KIND = new Map([['meal', 'eat'], ['diary', 'write_diary'], ['draw', 'draw'], ['read', 'read'], ['reply_private', 'reply_private']]);
  const LOG_KIND = new Map([...ACTOR_KIND].map(([k, v]) => [v, k]));
  // Recipes have their own durable store. These two cues only animate a confirmed operation.
  ACTOR_KIND.set('recipe_read', 'recipe_read');
  ACTOR_KIND.set('recipe_write', 'recipe_write');
  const EXTERNAL = new Set(['reply_private', 'diary', 'draw', 'recipe_read', 'recipe_write']);
  // 提醒和实际吃到分开，只有扣除成功才记录具体食物。
  function foodFields(action, food, by) {
    if (!['snack','meal'].includes(action) || typeof food !== 'string' || !/^[a-z0-9_-]{1,48}$/.test(food)) return {};
    return {food, ...(action === 'snack' ? {by:by==='girl'?'girl':'player'} : {})};
  }
  const isAction = (action) => action === 'shell' || action === 'snack' || ACTOR_KIND.has(action);
  const PREFIX = 'cabin.routine.unread.v2:';
  const MEAL_KEY = 'cabin.routine.lunch.v1';
  const LIMIT = 24, TTL = 120000;
  const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const openedAt = Date.now(), memory = new Map(), seen = new Map(), pending = [];
  const shanghai = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  let lunchDay = '', lunchStartedDay = '', nextLunch = 0, nextLeisure = openedAt + 90000, nextSnack = openedAt + 120000, inChat = false;
  // 空闲时她自己找的消遣（65 的 leisure 行为）和各自的权重；测试可以改 V3.cabinRoutine.leisure 固定成某一样（2026-11-14）
  // stargaze（阁楼望远镜）只在天黑、看得到星星时开始得了，白天挑中了会换下一样；天黑以后它的权重最高
  const LEISURE = [['sea', 3], ['watch_tv', 2], ['read', 2], ['album', 1], ['stargaze', 4], ['watch_tank', 2], ['draw', 2], ['window_sill', 2], ['sand_tray', 2]];
  // 自己找事做的时长（2026-11-18）：读设置「消遣」的最短/最长（分钟），每次随机取；
  // 以前 read 固定 15 秒、看电视 35–65 秒，用户反馈「有时候很快就停下来」。
  function leisureSeconds() {
    const S = (V3.game && V3.game.S) || {};
    const lo = Math.max(0.5, Number(S.leisureMin) || 1) * 60;
    const hi = Math.max(lo, (Number(S.leisureMax) || 5) * 60);
    return lo + Math.random() * (hi - lo);
  }
  let uploader = null, uploading = null, retryAt = 0;
  function dayAndMinute(at) {
    const p = Object.fromEntries(shanghai.formatToParts(at).map(({ type, value }) => [type, value]));
    return { day: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
  }
  function get(k) { try { return (k === MEAL_KEY && V3.cabinProgress?.storage || localStorage).getItem(k); } catch (_) { return null; } }
  function set(k, v) { try { (k === MEAL_KEY && V3.cabinProgress?.storage || localStorage).setItem(k, v); return true; } catch (_) { return false; } }
  function drop(k) { memory.delete(k); try { localStorage.removeItem(k); } catch (_) {} }
  function records() {
    const map = new Map(memory);
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k?.startsWith(PREFIX)) continue;
        try {
          const r = JSON.parse(get(k)), id = k.slice(PREFIX.length);
          if (ID.test(id) && Number.isSafeInteger(r?.at) && r.at > 0 && isAction(r.action)) map.set(k, { id, at: r.at, action: r.action, ...foodFields(r.action,r.food,r.by), ...(r.action === 'shell' && r.kind ? {kind:r.kind} : {}), ...(r.action === 'shell' && r.kind && r.pat ? {pat:r.pat} : {}) });
        } catch (_) { /* ignore invalid local data */ }
      }
    } catch (_) { /* private browser or quota fallback */ }
    return [...map].sort(([ka, a], [kb, b]) => a.at - b.at || ka.localeCompare(kb));
  }
  function flush(force = false) {
    if (uploading) return uploading;
    if (!uploader || (!force && Date.now() < retryAt)) return Promise.resolve(false);
    const snapshot = records().slice(-LIMIT);
    if (!snapshot.length) { retryAt = Date.now() + 1500; return Promise.resolve(true); }
    const rows = snapshot.map(([, r]) => r);
    uploading = Promise.resolve().then(async () => {
      const result = await uploader(rows);
      // Older bridges accept exactly three fields. Their validation failure commits no records.
      if (result?.status === 400 && result.data?.ok === false &&
          result.data.error === 'events 必须是 1~24 条严格的 {id,at,action} 记录' &&
          rows.some(r => r.food || r.action === 'shell' && r.kind)) {
        return uploader(rows.map(({ id, at, action }) => ({ id, at, action })));
      }
      return result;
    }).then(result => {
      const ids = result?.ok && result.data?.ok && result.data.ackIds;
      if (!Array.isArray(ids)) return false;
      const ack = new Set(ids);
      for (const [key, { id }] of snapshot) if (ack.has(id)) drop(key);
      return snapshot.every(([, { id }]) => ack.has(id));
    }).catch(() => false).then(ok => {
      retryAt = ok ? 0 : Date.now() + 12000;
      uploading = null;
      return ok;
    });
    return uploading;
  }
  function setUploader(send) {
    if (typeof send !== 'function' || uploader) return;
    uploader = send;
    void flush(true);
  }
  function newId() {
    const c = globalThis.crypto;
    if (c.randomUUID) return c.randomUUID();
    const b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  }
  function record(action, at = Date.now(), kind, pat, food, by) {
    const id = newId();
    const key = PREFIX + id, data = { id, at, action, ...foodFields(action,food,by), ...(kind ? {kind} : {}), ...(kind && pat ? {pat} : {}) };
    if (!set(key, JSON.stringify(data))) memory.set(key, data);
    const all = records();
    for (const [k] of all.slice(0, Math.max(0, all.length - LIMIT))) drop(k);
    void flush();
  }
  function available() {
    return !(V3.backgroundPaused?.() ?? document.hidden) && !document.body?.classList.contains('ui-off') && !V3.arrange?.on && !V3.fb?.enabled;
  }
  // 回复动画随时能让位，去电脑的路上和已经坐下都一样。
  const freeForAction = actor => actor.behavior?.kind === 'reply_private' ||
    (!actor.behavior && ['idle', 'wander'].includes(actor.state));
  function dispatch(action, opts, drawing) {
    const actor = V3.actor;
    if (!actor || V3.shellControls?.busy) return false;
    const cur = actor.behavior, free = freeForAction(actor);
    // 回复动作单独等空闲，其他外部活动可以中断收拾。
    const urgent = EXTERNAL.has(action);
    const watering = cur?.kind === 'garden_water';
    const yielding = watering || !!(cur && cur.leisure) || (urgent && !cur && actor.state === 'collect');
    if (!free && !yielding) return false;
    if (drawing) {
      if (!drawing.start()) drawing.expired();
      return true;
    }
    if (action === 'shell') {
      if (!free && !watering) return false;
      const G = V3.game;
      const pos = actor.pos;
      let best = null, distance = Infinity;
      for (const item of G?.free?.() || []) {
        if (G.kind(item.kind)?.category === 'trash') continue;
        const d = pos ? Math.hypot(item.x - pos[0], item.z - pos[2]) : 0;
        if (d < distance) { distance = d; best = item; }
      }
      return !!(best && actor.collect?.(best.id));
    }
    if (action === 'snack') {
      if (watering && V3.snackBar) actor.cancelBehavior('preempted');
      return !!((free || watering) && V3.snackBar?.girlSnack({ force: true }));
    }
    const kind = ACTOR_KIND.get(action);
    // A house with a rice cooker: she serves cooked rice, not a cold pot. The optional furniture hook starts a pot when
    // nothing is ready and answers false until it is; the caller simply asks again on its normal cadence.
    if (kind === 'eat' && V3.furniturePlay?.mealReady && !V3.furniturePlay.mealReady()) return false;
    const interrupt = yielding || action === 'recipe_read' || action === 'recipe_write';
    return !!(kind && actor.startBehavior?.(kind, interrupt ? { ...opts, interrupt: true } : opts));
  }
  // 她闲着（站着 / 闲逛）时按权重挑一样消遣去做；挑中的做不了（没有那件家具、走不到、下雨不看海）就换下一样
  function startLeisure() {
    const actor = V3.actor;
    if (!actor || !freeForAction(actor) || V3.shellControls?.busy) return false;
    // The connected service chooses a book and schedules complete drawings.
    // Keep short, uncommissioned sketches in the local leisure pool.
    const pool = (V3.cabinRoutine.leisure || LEISURE).filter(([k]) => {
      if (k==='window_sill' || k==='sand_tray') {
        const surface=k==='window_sill'?'sill':'tray';
        const chance=V3.game.S?.[surface+'Chance'] ?? 1;
        return chance>0 && V3.sandTray?.leisureSpot?.(surface) && (chance>=1 || Math.random()<chance);
      }
      return !V3.cabinLife?.connected() || (k !== 'read' && (k !== 'draw' || V3.cabinLife.settings?.drawing));
    });
    while (pool.length) {
      let r = Math.random() * pool.reduce((sum, p) => sum + p[1], 0), i = 0;
      while (i < pool.length - 1 && (r -= pool[i][1]) >= 0) i++;
      const kind = pool.splice(i, 1)[0][0];
      const seconds = leisureSeconds();
      if (kind==='window_sill' || kind==='sand_tray') {
        // A remote policy check must finish before she sets off. Recheck priority if a task arrived meanwhile.
        const allowed=()=>actor===V3.actor && freeForAction(actor) && !actor.resting && !V3.cabinLife?.paused &&
          !V3.cabinLife?.task && !inChat && !pending.length && available();
        void V3.sandTray.autoAllowed().then(ok=>{
          if (ok && allowed() && actor.startBehavior(kind,{interrupt:true,seconds,leisure:true})) return;
          nextLeisure=Date.now()+15000;
        });
        return true;
      }
      if (actor.startBehavior?.(kind, { interrupt: true, seconds, leisure: true })) return true;
    }
    return false;
  }
  // 单独保留最近一次回复，不占普通队列的位置，也不参与夜间唤醒。
  let reply = null;
  function enqueue(action, now = Date.now()) {
    if (action === 'reply_private') {
      if (V3.actor?.behavior?.kind !== 'reply_private' && !V3.actor?.resting && (!reply || now + TTL > reply.expires)) {
        reply = { expires: now + TTL };
      }
      return true;
    }
    if ((action === 'recipe_read' || action === 'recipe_write') && V3.actor?.behavior?.kind === action) return true;
    if (!isAction(action) || pending.some(p => p.action === action) || pending.length >= 6) return false;
    pending.push({ action, expires: now + TTL });
    return true;
  }
  // Keep the actual sheet with the wake-up request until she has got out of bed.
  function requestDrawing(start, expired) {
    let item = pending.find(p => p.action === 'draw');
    if (item?.drawing || (!item && !enqueue('draw'))) return false;
    item = item || pending[pending.length - 1];
    Object.assign(item, { drawing: { start, expired }, expires: Date.now() + TTL });
    tick();
    return true;
  }
  function acceptEvents(events) {
    if (!Array.isArray(events)) return;
    const now = Date.now();
    for (const [id, at] of seen) if (at + TTL < now) seen.delete(id);
    for (const e of events.slice(0, 24)) {
      if (!EXTERNAL.has(e?.action) || typeof e.id !== 'string' || e.id.length < 1 || e.id.length > 96 || seen.has(e.id) || !Number.isSafeInteger(e.at) || e.at < openedAt || e.at < now - TTL || e.at > now + 5000) continue;
      seen.set(e.id, e.at);
      enqueue(e.action, e.at);
    }
    tick();
  }
  // The night routine (88-cabin-night, optional) works on this same queue: has(action?) = something is waiting (that action / anything),
  // take(action) drops it, run(action, opts?) performs it through dispatch() and drops it when that started.
  const NIGHT_IO = {
    has: action => pending.some(p => action == null || p.action === action),
    take: action => { const i = pending.findIndex(p => p.action === action); if (i !== -1) pending.splice(i, 1); return i !== -1; },
    run: (action, opts) => { const i = pending.findIndex(p => p.action === action); if (i === -1 || !dispatch(action, opts, pending[i].drawing)) return false; pending.splice(i, 1); return true; },
  };
  function expired(item, now, sharingSky) {
    if (item.pausedAt != null) {
      if (sharingSky) return false;
      item.expires += Math.max(0, now - item.pausedAt);
      item.pausedAt = null;
    }
    if (item.expires <= now) return true;
    if (sharingSky) item.pausedAt = now;
    return false;
  }
  function tick() {
    const now = Date.now(), night = V3.cabinNight;
    // 点了「一起看星星」后，保留上阁楼和看星图的时间。排队中的动作在离开时继续计时。
    const b = V3.actor?.behavior;
    const sharingSky = b?.kind === 'stargaze' && b.together && b.hold && (b.phase !== 'action' || V3.starView?.isOpen);
    for (let i = pending.length - 1; i >= 0; i--) {
      if (expired(pending[i], now, sharingSky)) pending.splice(i, 1)[0].drawing?.expired();
    }
    if (reply && (b?.kind === 'sleep' || expired(reply, now, sharingSky))) reply = null;
    if (night) night.guard(now);   // past 08:00 she gets up even while the page cannot act (hidden tab, arrange mode)
    if (!available() || !window.__READY || !V3.actor) return;
    void flush();
    if (inChat || sharingSky || V3.shallows?.tankCapturePending || V3.starView?.capturePending) return;
    if (night && night.tick(now, NIGHT_IO)) return;   // 夜间作息接管时，不派发白天的活动。
    if (V3.cabinLife?.task) return;
    const next = pending.findIndex(p => dispatch(p.action, undefined, p.drawing));
    if (next !== -1) { pending.splice(next, 1); return; }
    if (V3.game?.live && V3.game.auto && automatic(now)) return;
    const actor = V3.actor;
    if (reply && !pending.length && !actor.behavior && actor.state === 'idle' && !actor.resting &&
        !V3.shellControls?.busy && actor.startBehavior?.('reply_private')) reply = null;
  }
  function automatic(now) {
    if (V3.cabinLife?.paused) return false;
    const { day, minute } = dayAndMinute(now);
    if (!V3.cabinLife?.connected() && minute >= 11 * 60 + 30 && minute < 13 * 60 && lunchDay !== day && get(MEAL_KEY) !== day && now >= nextLunch) {
      nextLunch = now + 5000;
      if (dispatch('meal')) { lunchStartedDay = day; return true; }
    }
    // 夜间、对话队列和午饭先处理；她站着或闲逛时才拿壶，闲暇消遣排在后面。
    const actor = V3.actor;
    if (!pending.length && V3.windowGarden?.water && V3.game.S?.gardenHelp !== false && freeForAction(actor) &&
        actor.startBehavior?.('garden_water', { interrupt: true })) return true;
    // 零食（69-snack-bar）：有零食、她闲着、离上次够久了，偶尔自己去冰箱上的零食篮拿一份吃
    // 检查间隔可在设置「零食」里调（默认 5 分钟；snackBar.settings() 给出 checkMs）
    if (now >= nextSnack) { nextSnack = now + (V3.snackBar?.settings?.().checkMs || 300000); if (V3.snackBar?.considerGirl?.(now)) return true; }
    if (now < nextLeisure) return false;
    const started = startLeisure();
    nextLeisure = now + (started ? 10 * 60000 : 15000);
    return started;
  }
  function receiveAction(action) { enqueue(action); tick(); }
  async function chat(post) {
    // Flush locally before requesting an answer so the bridge can claim the
    // same queue for both web chat and an owner-private QQ wake.
    async function run(lock = true) {
      if (!lock || inChat) return { ok: false, data: { error: '小屋已有一条聊天请求在等回复' } };
      inChat = true;
      try {
        if (await flush(true) && records().length) await flush(true);
        const result = await post();
        if (result?.ok && result.data?.ok && result.data.reply?.text) receiveAction(result.data.cabinAction);
        return result;
      } finally { inChat = false; }
    }
    if (navigator.locks?.request) return navigator.locks.request('cabin.routine.chat.v1', { ifAvailable: true }, run);
    return run();
  }
  V3.cabinRoutine = { acceptEvents, chat, setUploader, tick, requestDrawing, leisure: LEISURE, leisureSeconds,
    recipeVisit(writing) { receiveAction(writing ? 'recipe_write' : 'recipe_read'); } };
  V3.on('actor:behavior', e => {
    // 一样消遣做完（或被打断）：隔 2.5–4.5 分钟再找下一样
    if (e && e.leisure && (e.phase === 'completed' || e.phase === 'cancelled')) nextLeisure = Date.now() + 150000 + Math.random() * 120000;
    const action = LOG_KIND.get(e.kind);
    if (!action || action === 'draw' && e.leisure) return;
    const at = Number.isSafeInteger(e.at) ? e.at : Date.now();
    if (action === 'meal' ? e.phase === 'completed' : e.phase === 'action') record(action, at, null, null, e.food);
    if (action === 'meal' && e.phase === 'completed') {
      lunchDay = lunchStartedDay || dayAndMinute(at).day;
      set(MEAL_KEY, lunchDay);
    }
    if (action === 'meal' && (e.phase === 'completed' || e.phase === 'cancelled')) lunchStartedDay = '';
  });
  V3.on('game:cabin-event', e => {
    if (e?.type === 'snack_eat') record('snack', e.at, null, null, e.detail.sku, e.detail.by);
  });
  V3.on('game:food', e => record(e.action, Date.now(), null, null, e.food, e.by));
  V3.on('game:collect', e => {
    if (e?.by === 'girl' && e.kind?.category !== 'trash') record('shell', Date.now(), e.kind?.id, e.instance?.pat ?? e.operation?.pat ?? e.item?.pat);
  });
  V3.on('ready', () => { tick(); setInterval(tick, 1500); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
})(window.V3);
