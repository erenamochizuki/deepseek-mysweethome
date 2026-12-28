// Tabbed cockpit for the local cabin. Strings from the service are rendered
// only as text, including imported books, recipes and generated impressions.
(function (V3) {
  'use strict';
  if (!['home','cabin'].includes(V3.PAGE)) return;
  const {el} = V3.util;
  const box = (name,...kids) => el('div',{class:'hl-'+name},...kids);
  const text = (...kids) => el('p',{},...kids);
  const title = (...kids) => el('h3',{},...kids);
  const sub = (...kids) => el('small',{},...kids);
  const row = (...kids) => box('line', ...kids);
  const col = (...kids) => box('col', ...kids);
  const card = (...kids) => box('paper', ...kids);
  const section = (name,...kids) => row(el('h2',{},name),...kids);
  const chip = label => el('span',{class:'hl-chip'},label);
  const field = (name,input) => el('label',{class:'hl-field'},name,input);
  const button = (label, onclick, style='', disabled=false) =>
    el('button',{type:'button',class:'hl-button '+style,onclick,disabled},label);
  const shanghai = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const when = value=>Number.isFinite(+value) ? shanghai.format(+value) : '';
  const tabs = [['home','今天'],['kitchen','厨房'],['shop','商店'],['library','书架'],['art','画册'],['diary','日记'],['options','设置']];
  const fmt = time=>String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0');
  const labels = {meal:'正餐',read:'阅读',art:'绘画',draw:'绘画',review:'读后感',sketch:'涂鸦',snack:'零食',
    gift:'礼物',sleep:'入睡',wake:'起床',rest:'休息',cook:'下厨',shopping:'采购',order:'订单'};
  const paths = [
    'M3 10L12 3L21 10M5 9V21H19V9M10 21V14H14V21',
    'M3 11H21C20 17 17 20 12 20C7 20 4 17 3 11M9 20V21H15V20M7 8C10 6 5 5 8 3M12 8C15 6 10 5 13 3M17 8C20 6 15 5 18 3',
    'M3 9H21L19 20H5L3 9ZM7 9L10 4M17 9L14 4M9 13V16M15 13V16',
    'M12 6C9 4 5 4 3 5V19C5 18 9 18 12 20C15 18 19 18 21 19V5C19 4 15 4 12 6V20',
    'M3 4H21V20H3V4ZM3 16L8 11L14 17L17 14L21 18M15 8A1.5 1.5 0 1 1 15 11A1.5 1.5 0 1 1 15 8',
    'M6 3H20V21H6V3M4 7H8M4 12H8M4 17H8M12 8H17M12 12H16',
    'M3 6H11M15 6H21M3 12H7M11 12H21M3 18H13M17 18H21M11 4H15V8H11ZM7 10H11V14H7ZM13 16H17V20H13Z'
  ];
  function orderLine(order,compact=false){
    const label={reserving:'等待扣款',committing:'核对库存',refunding:'正在退款',declined:'未扣款',check:'待核对',done:'已到账',refunded:'已退款'};
    const name=title(order.title), status=sub('点数订单 · '+(label[order.status]||order.status));
    return compact?box('receipt',name,status):card(row(name,status));
  }
  function icon(i) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',paths[i]); svg.append(path);
    return svg;
  }
  V3.openLifePanel = function(life, initial='home', detail) {
    const previous = document.activeElement, hud=V3.hud;
    if (!hud || hud.modalOpen('cabin-life')) return;
    V3.shore?.close();
    const top = button('×',()=>hud.closeModal('cabin-life'),'hl-close');
    top.setAttribute('aria-label','合上生活手账');
    const profile = box('profile', el('h1',{id:'hl-title'},'海音的生活'),sub('海边小屋　/　私人手账'));
    const status = box('status'), banner=box('banner'), content=box('content'), nav=el('nav',{'aria-label':'生活手账栏目'});
    banner.setAttribute('role','status');
    const panel=el('section',{class:'hl',role:'dialog','aria-labelledby':'hl-title','aria-modal':'true'},
      el('header',{},profile,status,button('刷新',()=>load()),top),nav,banner,content);
    let closed=false,loading=false,pending=false,screen=initial,detailId=detail,version=0,
      state, currentGroup='all', purchaseView='food', pay='coins', editing=false;
    let older=[], reachedEnd=false, diaryCount=12;
    const anchor={food:0,snacks:0,bag:0}, quantities=new Map();
    let shopObserver,noticeTimer;
    const hooks = tabs.map(([id,name],i)=>{
      const item=button([icon(i),el('span',{},name)],()=>go(id));
      nav.append(item);
      return {item,id};
    });
    function message(s,bad=false) {
      if (closed) return;
      clearTimeout(noticeTimer);
      banner.replaceChildren(s || '');
      banner.classList.toggle('hl-error',bad);
      panel.classList.toggle('hl-notice',!!s&&!bad);
      if(screen==='shop'&&s&&!bad&&!pending)noticeTimer=setTimeout(()=>message(''),3400);
    }
    function fail(e) {
      message(/AbortError|TypeError|SyntaxError/.test(e?.name) ?
        '暂时连不上小屋服务，请稍后刷新。已提交的订单请先核对结果。' : e.message || '暂时无法完成，请稍后再试。', true);
    }
    function go(id, detail) {
      if (pending || closed) return;
      editing=false;
      screen=id;detailId=detail;version++;content.scrollTop=0;
      message('');
      if(state)render();else load();
    }
    function loadingUI() {
      content.replaceChildren(box('empty', '正在打开手账…'));
    }
    function summary() {
      const body = state.online?.body, model = state.online?.assistant;
      status.replaceChildren(chip('Body '+(body?'在线':'未连接')),chip('助手 '+(model?'在线':'未连接')));
    }
    async function load(silent=false) {
      if (closed || loading || pending || (silent && older.length && screen==='home')) return;
      loading=true;
      if (!silent) {message('');editing=false;}
      try {
        const data=await life.refresh();
        if (closed || pending) return;
        state=data;
        older=[];reachedEnd=false;
        summary();
        if (!silent || (!editing && !detailId && ['home','diary','art'].includes(screen))) render();
      } catch(e) {
        if (!state)content.replaceChildren(box('empty','等待本机生活服务',button('重试',()=>load())));
        fail(e);
      } finally {loading=false;}
    }
    async function send(op,fields,success,after) {
      if(pending || closed) return;
      pending=true;panel.setAttribute('aria-busy','true');message('正在保存…');
      const serving=op==='consume' && state.snacks?.find(item=>item.uid===fields.uid);
      let result;
      try {
        result=await life.command(op, fields);
        if(serving)V3.emit('game:food',{action:'snack',food:serving.sku,by:'player'});
        if(['buyFood','buySnack','consume'].includes(op)) void V3.cabinInventory?.refresh();
        state=await life.refresh();
        older=[];reachedEnd=false;
      } catch(e) {
        if(result) message('操作已提交，暂时无法刷新，请点刷新核对。',true);
        else fail(e);
        return;
      } finally {
        pending=false;panel.removeAttribute('aria-busy');
      }
      if(closed)return;
      if(after)after(result);
      summary();
      editing=false;render();
      message(result?.message || success || '已保存');
      if(serving){
        const src=V3.snackBar?.servingIcon(serving.sku,serving.left);
        if(src)banner.prepend(el('img',{src,alt:'',width:32,height:32}));
      }
      if(['meal','read','draw','cancel','settings'].includes(op)) void life.heartbeat();
    }
    const refreshTimer=setInterval(()=>{if(!document.hidden && !editing && !detailId && !pending)load(true);},12000);
    hud.modal(panel,{name:'cabin-life',cls:'hl-backdrop',onEsc(){
      if(screen==='shop' && V3.shopViewer?.close())return true;
      if(detailId){go(screen);return true;}
      return false;
    },onClose(){
      closed=true;version++;clearInterval(refreshTimer);clearTimeout(noticeTimer);
      shopObserver?.disconnect();
      if(screen==='shop')V3.shopViewer?.close();
      previous?.focus?.({preventScroll:true});
    }});
    panel.addEventListener('keydown', e=>{
      if (e.key!=='Tab') {e.stopPropagation();return;}
      const list=[...panel.querySelectorAll('button:not([disabled]), input:not([disabled]), select, textarea, summary')].filter(n=>n.offsetWidth);
      if (!list.length)return;
      if (e.shiftKey && document.activeElement===list[0]) {e.preventDefault();list.at(-1).focus();}
      else if (!e.shiftKey && document.activeElement===list.at(-1)){e.preventDefault();list[0].focus();}
    });
    top.focus({preventScroll:true});loadingUI();load();
    function render() {
      shopObserver?.disconnect();
      panel.classList.toggle('hl-store',screen==='shop');
      const pos=content.scrollTop;
      for(const {item,id} of hooks) {
        if (screen===id) item.setAttribute('aria-current','page'); else item.removeAttribute('aria-current');
      }
      content.replaceChildren();
      const page={home,kitchen,shop,library,art,diary,options}[screen] || home;
      page();
      content.scrollTop=pos;
    }
    function undo(entry) {
      const result = window.confirm('撤销“'+entry.title+'”的生活记录和成长依据？已经完成的消费和发送不会退回。');
      if(result)send('undo',{ref:entry.id},'已申请撤销。');
    }
    function entries(items) {
      return box('timeline',...items.map(entry=>{
        const revoked=entry.revoked || state.revoked?.includes(entry.id);
        const line=box('entry',el('time',{},when(entry.at)),col(row(chip(labels[entry.kind]||'生活'),
          entry.source==='offline'?sub('离开期间'):null, title(entry.title)),entry.note ? text(entry.note):null),
          revoked ? chip('已撤销'):button('撤销',()=>undo(entry),'hl-link'));
        if (entry.artId && !revoked) line.children[1].append(button('查看作品',()=>go('art',entry.artId),'hl-link'));
        if (entry.bookId && !revoked) line.children[1].append(button('翻开书页',()=>go('library',entry.bookId),'hl-link'));
        return line;
      }));
    }
    function home() {
      const s=state, v=s.body?.vitals, task=s.task, awake=!s.sleeping && !s.body?.sleeping;
      const phase=task ? (task.phase==='action'?'正在进行':'准备中') : !awake?'休息中':
        s.suspended?'等待连接':s.settings.auto ? '自由活动':'已暂停自动生活';
      const stats=box('stats',...[['energy','精力'],['fatigue','疲劳'],['hunger','饥饿'],['comfort','舒适']].map(([id,label])=>{
        const n=v && Number.isFinite(v[id]) ? Math.round(v[id]) : null;
        return col(row(label,el('strong',{},n ?? '—')),
          el('meter',{min:0,max:100,value:n||0,class:id,'aria-label':label}));
      }));
      const scene=box('scene',col(sub(phase),el('h2',{},task?.title || (awake?'海边的日常':'安静的休息时间')),
        task ? button('中断这次活动',()=>send('cancel',{ref:task.id},'活动已中断。'),'hl-light'):
          button(s.settings.auto?'暂停自动生活':'恢复自动生活',()=>send('settings',{patch:{auto:!s.settings.auto}},'已更新自动生活设置。'),'hl-light')));
      content.append(scene,stats);
      const prefs=s.preferences || [];
      if(prefs.length)content.append(row(sub('最近偏好'),...prefs.slice(0,5).map(chip)));
      if (s.warning)content.append(text(s.warning));
      if (s.order)content.append(orderLine(s.order));
      const list=[...(s.timeline || s.recent || []),...older];
      content.append(section('生活足迹',sub('上海时间')),row(
        ...[['all','全部'],['offline','离开期间'],['read','阅读'],['meal','饮食'],['draw','创作']].map(([id,name])=>
          button(name,()=>{currentGroup=id;render();},currentGroup===id?'hl-primary':''))));
      const filter=list.filter(e=>currentGroup==='all' || (currentGroup==='offline' && e.source==='offline') ||
        ({meal:['meal','snack','cook'],read:['read','review'],draw:['draw','art','sketch']})[currentGroup]?.includes(e.kind));
      content.append(filter.length?entries(filter):box('empty','这里还没有活动记录。'));
      if (!reachedEnd && list.length>=80) content.append(button('加载更早的记录', async()=>{
        if(loading||pending)return;
        loading=true;
        const here=version;
        try {
          const before=list.at(-1).at, page=await life.history(before);
          if (closed || here!==version || pending || state!==s)return;
          const rows=page.timeline.filter(e=>e.at<before);
          older.push(...rows);
          reachedEnd=rows.length<80;
          render();
        } catch(e) {fail(e);} finally {loading=false;}
      }));
      if (reachedEnd)content.append(sub('已到最早的记录'));
    }

    function kitchen(){
      const recipes=state.recipes||[], foods=state.foods||[];
      const foodMap=new Map(foods.map(f=>[f.id,f]));
      const recipe=recipes.find(r=>r.id===detailId);
      if(recipe?.editable){
        editing=true;
        content.append(row(button('‹ 菜单',()=>go('kitchen')),section(recipe.name)),
          card(title('原食谱'),text(recipe.ingredients || '暂无食材说明。'),sub('只调整每份用量，保留原食谱。')));
        const lines=box('col'),form=el('form',{class:'hl-paper'});
        const add=(need={})=>{
          const field=el('select',{'aria-label':'选择食材',required:true},
            el('option',{value:''},'选择食材'),
            foods.map(f=>el('option',{value:f.id,selected:f.id===need.id},f.name+'（'+f.unit+'）')));
          const qty=el('input',{type:'number','aria-label':'每份用量',required:true,min:1,max:99,value:need.qty||1});
          const line=row(field,qty,button('移除',()=>line.remove(),'hl-link'));
          lines.append(line);
        };
        for (const need of recipe.needs||[])add(need);
        if (!lines.children.length)add();
        form.append(title('每份用量'),lines,row(button('＋ 添加食材',()=>add()),
          el('button',{class:'hl-button hl-primary',type:'submit'},'保存用量')));
        form.addEventListener('submit',e=>{
          e.preventDefault();
          const needs=[...lines.children].map(line=>({id:line.querySelector('select').value,qty:line.querySelector('input').valueAsNumber}));
          if(!needs.length || needs.some(n=>!n.id) || new Set(needs.map(n=>n.id)).size!==needs.length)
            return message('至少选一种食材，每种只填一次。',true);
          send('recipe',{recipeId:recipe.id,needs},'配料已更新。',()=>{detailId=null;});
        });
        content.append(form);return;
      }
      const buy=()=>{purchaseView='food';go('shop');};
      const choosing=state.task?.phase==='choosing', budget=state.foodBudget||0;
      content.append(section('今天吃什么',button('让海音选菜',()=>send('meal',{},'已安排用餐。'),'hl-primary',!state.settings.meals || !!state.task)),
        sub('默认吃白米饭。海音想换口味时可自己选菜，缺料会按需补买。当前可自动花费 '+budget+' 贝币。'));
      if (state.ready)content.append(card(title('已出锅 · '+state.ready.title),sub('下次用餐时优先享用这道菜。')));
      if(choosing)content.append(text('海音正在看菜单。现在点菜会优先做你选的菜。'));
      else if(state.task)content.append(text('海音还在忙，当前活动结束后再点菜吧。'));
      const grid=box('grid');
      for (const r of recipes){
        const needs=r.needs||[], missing=r.missing||[];
        const canBuy=needs.length&&!r.canCook&&r.cost>0&&r.cost<=budget;
        grid.append(card(row(title(r.name),chip(!needs.length?'待确认':r.canCook?'备料齐全':canBuy?'可自动补齐':'缺材料')),
          text(needs.map(n=>{const f=foodMap.get(n.id);return (f?.name||n.id)+' '+n.qty+(f?.unit||'');}).join(' · ') || r.ingredients || '请先核对用量'),
          missing.length ? sub('还缺 '+(r.shortage?.map(n=>n.name+' '+n.qty+n.unit).join('、')||missing.join('、'))+
            (r.cost?'，补齐需 '+r.cost+' 贝币':'')) : null,
          row(r.editable ? button('编辑用量',()=>go('kitchen',r.id)) : sub(r.id==='house-rice'?'默认餐':'家常菜'),
            !r.canCook && needs.length && !canBuy ? button('采购',buy):
            button(canBuy?'补齐并点菜':'点这道菜',()=>send('meal',{recipeId:r.id},'已安排用餐。'),'hl-primary',
              !needs.length || !state.settings.meals || (!!state.task&&!choosing) || !!state.ready))));
      }
      content.append(recipes.length?grid:box('empty','食谱台还没有菜。先记下喜欢的做法吧。'),
        section('厨房库存',button('去采购',buy)),row(...foods.map(f=>chip(f.name+' '+f.qty+f.unit))));
    }
    // Keep the first visible item anchored when the available height changes.
    function shop() {
      const s=state, v=s.settings, tab=purchaseView, food=tab==='food', snacks=tab==='snacks';
      const balance=s.online?.body ? String(s.body?.balance??'—') : '—';
      const entries=food ? s.foods||[] : snacks ? s.catalog||[] : [...(s.snacks||[]),...(s.body?.gifts||[])];
      const tabs=box('shelves',...[['food','采购食材'],['snacks','购买零食'],['bag','背包与礼物']].map(([id,n])=>{
        const b=button(n,()=>{purchaseView=id;message('');render();});
        b.setAttribute('aria-pressed',String(tab===id));return b;
      }));
      const wallet=box('wallet',chip((s.coins??'—')+' 贝币'),chip(balance+' Body 点'));
      const header=box('storehead',tabs,wallet);
      const tools=box('storetools');
      if(food)tools.append(sub('自动采购每天限 '+v.autoBuy+' 贝币，至少保留 '+v.minCoins+' 贝币。'));
      else if(snacks){
        const toggle=box('payment',...[['coins','贝币'],['points','Body 点数']].map(([id,n])=>{
          const b=button(n,()=>{pay=id;message('');render();});
          b.setAttribute('aria-pressed',String(pay===id));return b;
        }));
        tools.append(toggle,sub(pay==='points'&&!s.online?.body?'Body 未连接，暂不可用': '1 贝币 = '+v.rate+' 点 · 整包购买'));
      }else tools.append(sub('和 Body 共用背包，每次吃一份。'));
      if(s.order&&!food)tools.append(orderLine(s.order,true));
      const grid=box('products'), pager=box('pager');
      const shelf=box('catalog',grid,pager);
      content.append(header,tools,shelf);
      if(!entries.length){shelf.replaceChildren(box('empty','这里还没有物品。'));return;}
      const prev=button('上一页',()=>turn(-1)), next=button('下一页',()=>turn(1));
      const position=el('select',{'aria-label':'跳转页码',onchange:()=>turn(Number(position.value)-page)});
      const count=el('small',{'aria-live':'polite'});
      pager.append(prev,position,next,count);
      let page,perPage,columns;
      function turn(by){
        if(pending)return;
        anchor[tab]=(page+by)*perPage;
        message('');drawPage();
        if(document.activeElement?.disabled)position.focus({preventScroll:true});
      }
      function layout(){
        // Read the tile limits from the same stylesheet as the snack-size pictures.
        const style=getComputedStyle(grid), gap=parseFloat(style.rowGap);
        const minWidth=parseFloat(style.getPropertyValue('--tile-width'));
        const minHeight=parseFloat(style.getPropertyValue('--tile-height'));
        const cols=Math.max(1,Math.min(4,Math.floor((grid.clientWidth+gap)/(minWidth+gap))));
        const fit=h=>Math.max(1,Math.floor((h+gap)/(minHeight+gap)));
        // Test the space without paging controls first, so hiding them cannot
        // cause a resize loop when the last row only just fits.
        pager.hidden=cols*fit(shelf.clientHeight)>=entries.length;
        const rows=fit(grid.clientHeight);
        if(cols===columns&&perPage===rows*cols)return;
        columns=cols;perPage=cols*rows;
        grid.style.setProperty('--columns',cols);
        grid.style.setProperty('--rows',rows);
        drawPage();
      }
      function drawPage(){
        const total=Math.ceil(entries.length/perPage);
        page=Math.min(total-1,Math.max(0,Math.floor(anchor[tab]/perPage)));
        const start=page*perPage;
        if(anchor[tab]>=entries.length)anchor[tab]=start;
        prev.disabled=!page;next.disabled=page===total-1;
        if(position.length!==total)position.replaceChildren(...Array.from({length:total},(_,i)=>el('option',{value:i},(i+1)+' / '+total)));
        position.value=String(page);
        count.textContent=(start+1)+'–'+Math.min(start+perPage,entries.length)+' / '+entries.length+' 件';
        grid.replaceChildren(...entries.slice(start,start+perPage).map(product));
        grid.scrollTop=0;
      }
      function product(item,index){
        const gift=!food&&!snacks&&!item.uid;
        const bodyFood={strawberry_cake:'cake',caramel_pudding:'pudding'}[item.sku];
        const model=food?item.id:gift&&!bodyFood?item.sku:null;
        const snack=!model&&V3.snackCatalog?.get(bodyFood||item.sku);
        const art=V3.pantryModels;
        const canPreview=V3.shopViewer&&(snack||art?.has(model));
        const cover=el('button',{type:'button',class:'hl-product-photo','aria-label':'查看'+item.name+'模型',
          'aria-haspopup':'dialog',disabled:!canPreview,onclick:inspect});
        const url=snack?V3.snackModels.icon(snack.sku,{size:176}):art?.icon(model);
        if(url)cover.append(el('img',{src:url,alt:'',draggable:'false'}));
        else cover.append(sub(item.name));
        function inspect(){
          const back=()=>cover.focus({preventScroll:true});
          if(snack&&!gift)return V3.shopViewer.open(snack,back);
          const summary=food?item.price+' 贝币 / '+item.unit+'　·　厨房已有 '+item.qty+item.unit:'来自 Body 的礼物';
          V3.shopViewer.open(item,back,{summary,desc:'拖动旋转，滚轮或双指缩放。',
            model:{label:()=>item.name+'模型，方向键旋转，加减键缩放',
              build:()=>snack?V3.snackModels.pack(snack.sku):art.build(model),
              view:snack?undefined:art.view(model),still:()=>el('img',{src:url,alt:item.name})}});
        }
        const label=title(item.name), actions=box('product-actions');
        label.title=item.name;
        function price(b,desc){
          b.textContent=desc||'购买';
          b.setAttribute('aria-label',desc?'购买 · '+desc:'购买');
          b.title='购买'+item.name+(desc?' · '+desc:'');
          b.classList.toggle('hl-price',!!desc);
        }
        let info;
        if(food){
          const f=item, qty=el('input',{type:'number',min:1,max:99,step:1,value:quantities.get(f.id)??1,required:true,'aria-label':f.name+'采购数量'});
          const buy=button('购买',()=>{
            if(!qty.reportValidity())return;
            send('buyFood',{foodId:f.id,qty:qty.valueAsNumber},f.name+'已放进厨房。',()=>quantities.delete(f.id));
          },'hl-primary');
          const update=()=>{
            const cost=qty.valueAsNumber*f.price;
            price(buy,qty.validity.valid?cost+' 贝币':'');
            buy.disabled=!qty.validity.valid || cost>s.coins || !v.shop || !v.meals;
          };
          qty.addEventListener('input',()=>{quantities.set(f.id,qty.value);update();});update();
          info='已有 '+f.qty+f.unit;
          actions.append(qty,buy);
        }else if(snacks){
          const byPoints=pay==='points', cost=item.price*(byPoints?v.rate:1);
          const desc=cost+(byPoints?' 点':' 贝币');
          info=item.count+(item.unit||'份');
          const buy=button('',()=>{
            if(!window.confirm('花 '+desc+' 购买一份'+item.name+'？'))return;
            send('buySnack',{sku:item.sku,pay,rate:v.rate},byPoints?'已提交点数订单，请在背包核对到账。':'已放入零食篮。');
          },'hl-primary',!v.shop || !v.items || (byPoints?(!s.online?.body || cost>s.body?.balance):cost>s.coins));
          price(buy,desc); actions.append(buy);
        }else if(!gift){
          info='余 '+item.left+' / '+item.count;
          actions.append(button('喂一份',()=>send('consume',{uid:item.uid},'已喂一份'+item.name+'。'),'hl-primary',
            !item.left || !v.items || !s.online?.body || s.body?.sleeping || s.sleeping));
        }else{
          info='礼物';
          actions.append(item.edible?button('享用礼物',()=>send('gift',{giftId:item.id},'已提交，请等待 Body 确认。'),'hl-primary',
            !v.items || !s.online?.body || s.body?.sleeping || s.sleeping):item.sku==='light_novel'?
            button('去书架',()=>go('library')):sub('已收藏'));
        }
        const tile=box('product',cover,box('product-label',label,sub(info)),actions);
        tile.dataset.tone=String((index+page*perPage)%4);
        return tile;
      }
      layout();
      shopObserver=new ResizeObserver(layout);
      shopObserver.observe(shelf);
    }
    function library(){
      const books=state.books||[], book=books.find(b=>b.id===detailId);
      if(book){
        const versionAtOpen=version, trail=[];
        const leaf=box('reader');
        content.append(row(button('‹ 书架',()=>go('library')),title(book.title)),leaf);
        async function page(offset){
          const key=++leafVersion;
          leaf.replaceChildren(sub('正在翻页…'));
          try {
            const data=await life.book(book.id,offset);
            if(closed || version!==versionAtOpen || key!==leafVersion)return;
            const next = data.next;
            leaf.replaceChildren(row(sub(data.chapter||book.title),chip(
              Math.min(data.length,(data.offset||0)+data.text.length)+' / '+data.length+' 字')),text(data.text||'已经读到最后了。'),
              row(button('上一页',()=>page(trail.pop()),'',trail.length===0),
                button('翻到开头',()=>{trail.length=0;page(0);},'hl-link'),
                button('下一页',()=>{trail.push(offset);page(next);},'hl-primary',
                  !Number.isFinite(next)||next<=offset||next>=data.length)));
            content.scrollTop=0;
          } catch(e){ if(key===leafVersion && version===versionAtOpen)fail(e); }
        }
        let leafVersion=0;
        void page(book.offset>=book.length?0:book.offset);
        content.append(sub('这里可自由翻阅，海音的书签只在她完成阅读后更新。'));
        return;
      }
      const input=el('input',{type:'file',accept:'.txt,text/plain',hidden:true,'aria-label':'导入 TXT'});
      input.addEventListener('change',async()=>{
        const file=input.files[0];
        if(!file || pending)return;
        input.value='';
        if(!file.name.toLowerCase().endsWith('.txt') || file.size>2*1024*1024)return message('请选不超过 2 MB 的 UTF-8 文本。',true);
        let contents;
        try {contents=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
        catch {return message('读取失败，请另存为 UTF-8 编码的 TXT 再试。',true);}
        if(!contents.trim() || contents.includes('\0'))return message('文件为空或无法识别。',true);
        if(!window.confirm('导入《'+file.name.slice(0,-4)+'》？海音读到的短片段可交给当前模型生成感想。'))return;
        send('import',{title:file.name.slice(0,-4).slice(0,80),text:contents},'新书已经放上书架。');
      });
      content.append(section('海音的书架',input,button('导入 TXT',()=>input.click(),'hl-primary')),
        sub('每分钟约 '+state.settings.speed+' 字　·　今日读后感 '+(state.usage?.review||0)+' / 4 次'));
      const grid=box('grid');
      for(const [i,b] of books.entries()){
        const n=Math.min(100,Math.floor(b.offset/Math.max(b.length,1)*100));
        grid.append(box('paper hl-book',row(box('cover hl-hue'+(i%4),icon(3)),
          col(title(b.title),sub(b.chapter || '开篇','　·　',b.chapters,' 章'))),
          row(el('progress',{max:100,value:n,'aria-label':'阅读进度'}),sub(n+'%')),
          row(button('翻阅',()=>go('library',b.id)),
            button(n===100?'已读完':n?'继续读':'请她读这本',()=>send('read',{bookId:b.id},'已邀请海音阅读。'),
              'hl-primary',n===100 || !!state.task || !state.settings.reading))));
      }
      content.append(grid);
      const notes=(state.timeline||[]).filter(e=>e.kind==='review' && !e.revoked);
      if(notes.length)content.append(section('读书小记'),entries(notes));
    }

    function art(){
      const s=state, works=s.art||[], chosen=works.find(w=>w.id===detailId);
      if (chosen){
        const url=life.art(chosen.id);
        content.append(row(button('‹ 画册',()=>go('art')),title(chosen.title),sub(when(chosen.at))),
          el('img',{class:'hl-full',src:url,alt:chosen.title}),
          button('在阁楼欣赏',async()=>{
            if (!V3.artDesk?.drawForAlbum) return message('请进入有画垫的房间。',true);
            hud.closeModal('cabin-life');
            let shown=false;
            try { shown=await V3.artDesk.drawForAlbum({imageUrl:url}); } catch {}
            if(!shown)hud.toast('暂时无法在阁楼展示，稍后再试。');
          },'hl-primary'));
        return;
      }
      content.append(section('私人画册',chip('今日创作 '+(s.usage?.draw||0)+' / 4 次'),
        button('请海音创作',()=>send('draw',{},'创作邀请已提交。'),'hl-primary',
          !s.online?.assistant || !s.settings.drawing || s.usage?.draw>=4 || !!s.task)),
        sub('自主作品保存在这里。主动分享沿用助手的私聊设置。手动画画仍可从阁楼画垫发起。'));
      const grid=box('gallery');
      for(const w of works){
        grid.append(button([el('img',{src:life.art(w.id),loading:'lazy',alt:w.title}),title(w.title),sub(when(w.at))],
          ()=>go('art',w.id),'hl-work'));
      }
      content.append(works.length?grid:box('empty','这里会收藏海音完成的作品。'));
    }
    function diary(){
      content.append(section('私人生活附页'),sub('按日期整理，保留在本机和主人私聊。'));
      if(!state.privateDiary?.length)content.append(box('empty','有了新的日记，生活附页会出现在这里。'));
      const days=(state.privateDiary||[]).slice().sort((a,b)=>b.day.localeCompare(a.day));
      for(const d of days.slice(0,diaryCount))content.append(box('reader',title(d.day),text(d.text)));
      if(days.length>diaryCount)content.append(button('查看更早的日记',()=>{diaryCount+=12;render();}));
    }
    function options(){
      editing=true;
      const source=state.settings, entries={}, form=el('form',{class:'hl-options'});
      const toggle=(key,label)=>{
        const v=entries[key]=el('input',{type:'checkbox',checked:source[key]});
        return el('label',{class:'hl-switch'},v,label);
      };
      const qty=(key,label,min,max,type='number')=>{
        const isTime=type==='time';
        const f=isTime?fmt:x=>x;
        const input=entries[key]=el('input',{type,required:true,min:f(min),max:f(max),value:f(source[key])});
        return field(label,input);
      };
      form.append(section('作息与互动'),box('checks',
        ...Object.entries({auto:'自动生活',offline:'网页关闭后继续生活',meals:'正餐与烹饪',reading:'自主阅读',drawing:'自主绘画',
          events:'QQ 私聊生活指令',mood:'心情联动',growth:'性格成长',recall:'私聊回忆',share:'向主人主动分享',diary:'私人日记附页',
          items:'零食与礼物互通',shop:'购买商品'}).map(([k,v])=>toggle(k,v))),
        section('生活习惯',sub('使用上海时间')),box('grid',
          qty('sleepStart','入睡时间',1080,1439,'time'),qty('sleepEnd','起床时间',300,719,'time'),
          qty('speed','每分钟阅读字数',100,1000)),
        section('采购和定价'),box('grid',
          qty('autoBuy','每日自动采购上限（贝币）',0,100),
          qty('minCoins','自动采购保留余额（贝币）',0,10000),
          qty('rate','每贝币折合 Body 点数',1,1000)),
        sub('自动采购上限设为 0 即关闭。点数只用于商品结算。主动联系沿用助手的频率限制。'),
        el('button',{class:'hl-button hl-primary',type:'submit'},'保存设置'));
      form.addEventListener('submit',e=>{
        e.preventDefault();
        const patch={};
        for(const [key,ctrl] of Object.entries(entries)){
          const value=ctrl.type==='checkbox'?ctrl.checked:ctrl.type==='time'?ctrl.valueAsNumber/60000:ctrl.valueAsNumber;
          if(value!==source[key])patch[key]=value;
        }
        if(!Object.keys(patch).length)return message('设置未变动。');
        send('settings',{patch},'生活设置已保存。');
      });
      content.append(form);
    }
  };
})(window.V3);
