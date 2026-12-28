// Connected cabin only. The life service owns the schedule. A page may play
// a task only when the service has assigned that page's ephemeral client id.
(function (V3) {
  'use strict';
  if (!['cabin','home'].includes(V3.PAGE) || !V3.cabinProgress || !window.crypto?.randomUUID) return;
  const client = crypto.randomUUID(), path = '/api/cabin/life';
  const generation = V3.cabinProgress.generation || '0';
  let busy = false, assigned, activeTask, launching, natural, state, seen = 0, stale = false, leader=false;
  const boot=Date.now();
  const done = new Set();
  const usable = () => !stale && !document.hidden && window.__READY && !!V3.actor && !!V3.game?.live &&
    !V3.arrange?.on && !V3.fb?.enabled && !document.body.classList.contains('ui-off');
  const connected = () => !stale && seen > Date.now()-22000;
  async function request(url, body) {
    if (stale) throw Error('请重新载入小屋以使用新存档。');
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(path + url, {cache:'no-store', signal:ctrl.signal, redirect:'error',
        ...(body ? {method:'POST', headers:{'content-type':'application/json','x-cabin-life':'1','x-cabin-generation':generation},
          body:JSON.stringify(body)} : {})});
      const data = await res.json();
      if (data?.error === 'stale_generation' || (data?.generation != null && data.generation !== generation)) {
        stale = true;
        throw V3.cabinProgress.restoredElsewhere();
      }
      if (!res.ok || !data?.ok) throw Error(data?.error || '生活服务暂时不可用。');
      return data;
    } finally { clearTimeout(timer); }
  }
  function command(op, fields={}, id=crypto.randomUUID()) {
    return request('', {...fields, id, op, generation, client});
  }
  async function refresh() {
    const data = await request('');
    state = data;
    return data;
  }
  const life = V3.cabinLife = {
    client, command, refresh, connected,
    get settings(){return connected() ? state?.settings : null;},
    get standby(){return stale || (!seen && Date.now()-boot<6000) || (connected() && !leader);},
    get paused(){return life.standby || (connected() && (state?.suspended || state?.body?.sleeping || state?.settings?.auto === false));},
    get task(){return activeTask || (connected() && assigned);},
    get mealTitle(){
      const meal=life.task;
      return meal?.kind==='meal' ? Array.from(meal.title || '').slice(0,24).join('') : '';
    },
    get mealRecipeId(){
      const meal=life.task;
      return meal?.kind==='meal' ? String(meal.recipeId || '') : '';
    },
    history:before => request('?' + new URLSearchParams({before})),
    book:(id,offset) => request('/book?' + new URLSearchParams({id,offset})),
    art:id => path+'/art?'+new URLSearchParams({id}),
    open:(tab,detail)=>V3.openLifePanel?.(life, tab, detail),
    reportDrawing(title, seconds) {
      if (connected()) publish('activity',{kind:'draw',title,seconds});
    }
  };
  // Ordered, bounded retries with the same operation number. A timeout never
  // creates a second meal or a second reading session.
  let sending = Promise.resolve();
  function publish(op, fields) {
    const id = crypto.randomUUID();
    sending = sending.then(async () => {
      for (let i=0; i<3 && !stale; i++) {
        try { await command(op, fields, id); return; }
        catch(e) {
          if (e.name !== 'AbortError' && e.name !== 'TypeError') return;
          await new Promise(resolve=>setTimeout(resolve, 1250));
        }
      }
    }).catch(()=>{});
  }
  function finish(task, ok) {
    done.add(task.id);
    if (done.size>64) done.delete(done.values().next().value);
    if (task === activeTask) activeTask = null;
    if (task.id === assigned?.id) assigned = null;
    publish('phase',{ref:task.id,phase:ok?'completed':'cancelled'});
  }
  function drive(task) {
    assigned=leader && task?.client===client && !done.has(task.id) ? task : null;
    if (activeTask && task?.id !== activeTask.id) {
      const old = activeTask;
      activeTask = null;
      if (V3.actor?.behavior?.kind === old.actorKind) V3.actor.cancelBehavior?.('life-cancelled');
    }
    if (!task || !leader || !usable() || task.client !== client || activeTask || done.has(task.id)) return;
    if (!['meal','read','draw'].includes(task.kind)) return;
    const actor = V3.actor;
    const current = actor.behavior;
    if (V3.shellControls?.busy || V3.artDesk?.waitingForAlbum || (current && !current.leisure && current.kind !== 'reply_private')) return;
    const actorKind = task.kind === 'meal' ? 'eat' : task.kind;
    // The actor joins an existing reading session without emitting "started".
    // Wait for the old activity to finish before assigning the new book.
    if (current?.kind===actorKind && current.leisure) return;
    const opts = {interrupt:true, seconds:task.seconds, text:task.kind === 'meal' ? (life.mealTitle ? '今天吃'+life.mealTitle+'，开动啦。' : '开动啦。') :
      task.kind === 'read' ? '翻几页书吧。' : '去画垫上坐一会儿吧。'};
    const can = actor.behaviorAvailability?.(actorKind,opts);
    if (can?.available === false) {
      if (!['busy','blocked','actor-not-ready'].includes(can.reason)) finish(task, false);
      return;
    }
    if (actorKind === 'eat' && (!life.mealRecipeId || life.mealRecipeId==='house-rice') && V3.furniturePlay?.mealReady && !V3.furniturePlay.mealReady()) return;
    launching={...task,actorKind};
    try {
      if (!actor.startBehavior(actorKind,opts)) finish(task,false);
    } finally { launching = null; }
  }
  V3.on('actor:behavior', e => {
    if (!e) return;
    if (e.phase === 'started') {
      natural = null;
      if (launching && e.kind === launching.actorKind) {activeTask=launching;return;}
      if (!connected() || !leader) return;
      const kind = e.kind === 'eat' ? 'meal' : e.kind === 'read' && !e.together ? 'read' :
        e.kind === 'draw' && e.leisure ? 'sketch' : e.kind === 'sleep' ? 'sleep' : null;
      if (kind) natural={kind,actorKind:e.kind};
      return;
    }
    if (activeTask?.actorKind === e.kind) {
      if (e.phase === 'action' && !activeTask.atDesk) {
        activeTask.atDesk=true;
        publish('phase',{ref:activeTask.id,phase:'action'});
      }
      if (e.phase === 'completed' || e.phase === 'cancelled') finish(activeTask,e.phase==='completed' && activeTask.atDesk);
      return;
    }
    if (!natural || natural.actorKind !== e.kind) return;
    if (e.phase === 'action' && !natural.since) {
      natural.since = Date.now();
      if (natural.kind === 'sleep') publish('activity',{kind:'sleep',seconds:0});
    }
    if (e.phase !== 'completed' && e.phase !== 'cancelled') return;
    const n=natural; natural=null;
    if (!n.since || (!connected() && n.kind !== 'sleep')) return;
    if (n.kind === 'sleep' || e.phase === 'completed') {
      const seconds = Math.max(1,Math.round((e.durationMs || Date.now()-n.since)/1000));
      publish('activity',{kind:n.kind==='sleep'?'wake':n.kind, seconds});
    }
  });
  async function heartbeat() {
    if (busy || stale) return;
    busy = true;
    try {
      const data = await command('heartbeat',{active:Boolean(usable()),auto:!!V3.game?.auto});
      if (!state || !connected() || Date.now()-lastState > 30000) {
        await refresh();
        lastState = Date.now();
      }
      seen=Date.now(); leader=data.leader===true;
      drive(leader ? data.task : null);
    } catch { /* The original page still works when the local service is absent. */ }
    finally { busy = false; }
  }
  let lastState = 0;
  life.heartbeat=heartbeat;
  V3.on('ready', () => {
    heartbeat();
    setInterval(()=>{ if (!document.hidden || activeTask) heartbeat(); },5000);
    document.addEventListener('visibilitychange',heartbeat);
  });
})(window.V3);
