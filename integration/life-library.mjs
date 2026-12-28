import {createHash} from 'node:crypto';

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const clean = (s,n=80) => typeof s === 'string' ? s.replace(/[\p{Cc}\p{Cf}<>]/gu,' ').trim().slice(0,n) : '';
export function requireLife(ok, message) {
  if (!ok) throw Object.assign(Error(message), {status:409, life:true});
}
export const defaults = Object.freeze({auto:true, events:true, meals:true, reading:true, drawing:true, mood:true,
  recall:true, growth:true, share:true, diary:true, items:true, shop:true, offline:true,
  autoBuy:6, minCoins:10, rate:25, speed:300, sleepStart:1410, sleepEnd:480});
const bounds = {autoBuy:[0,100],minCoins:[0,10000],rate:[1,1000],speed:[100,1000],
  sleepStart:[1080,1439],sleepEnd:[300,719]};
export function updateSettings(settings,patch) {
  requireLife(patch && typeof patch==='object' && !Array.isArray(patch),'无效设置');
  for (const [k,v] of Object.entries(patch)) {
    requireLife(Object.hasOwn(defaults,k),'不支持的设置');
    const r=bounds[k];
    requireLife(r ? Number.isInteger(v)&&v>=r[0]&&v<=r[1] : typeof v==='boolean','设置数值超出范围');
  }
  return {...settings,...patch};
}

export const pantry = [
  ['rice','大米','份',1,4],['noodle','面条','份',1,2],['bread','面包','片',1,2],
  ['egg','鸡蛋','个',1,4],['meat','猪肉','份',3,1],['chicken','鸡肉','份',3,1],
  ['beef','牛肉','份',4,0],['fish','鲜鱼','条',3,0],['shrimp','虾仁','份',3,0],
  ['tomato','番茄','个',1,3],['greens','青菜','份',1,3],['carrot','胡萝卜','根',1,2],
  ['potato','土豆','个',1,1],['tofu','豆腐','块',1,1],['apple','苹果','个',1,2],
  ['milk','牛奶','杯',1,2],['fruit','水果','份',1,1],['flour','面粉','份',1,0],
  ['sugar','糖','份',1,0],['salt','盐','份',1,1],['oil','食用油','份',1,1],
  ['sauce','酱油','份',1,1],['onion','葱','份',1,1],['mushroom','蘑菇','份',1,0]
].map(([id,name,unit,price,initial])=>({id,name,unit,price,initial}));
const names = new Map([...pantry.map(f=>[f.name,f]), ...[['西红柿','tomato'],['米饭','rice'],
  ['油','oil'],['白糖','sugar'],['生抽','sauce'],['小葱','onion'],['鸡胸肉','chicken']].map(([k,id])=>[k,pantry.find(f=>f.id===id)])]);
const digits='一二三四五六七八九十';
function infer(text) {
  const parts=text.normalize('NFKC').trim().split(/[,;、，；\n]+/).filter(t=>t.trim());
  const counts=new Map();
  for(const line of parts) {
    const m=/^(.{1,16}?)\s*[:：]?\s*(\d{1,2}|[一二三四五六七八九十两])\s*(个|份|片|根|杯|块|条|只|颗|枚|碗)$/.exec(line.trim());
    const f=m && names.get(m[1].trim());
    if(!f || !(f.unit===m[3] || (f.unit==='个' && /[颗枚只]/.test(m[3])) || (f.id==='rice' && m[3]==='碗'))) return [];
    const n=Number(m[2]) || (m[2]==='两'?2:digits.indexOf(m[2])+1);
    if(!n || (counts.get(f.id)||0)+n>99) return [];
    counts.set(f.id,(counts.get(f.id)||0)+n);
  }
  return [...counts].map(([id,qty])=>({id,qty}));
}
export function checkNeeds(value) {
  requireLife(Array.isArray(value)&&value.length>0&&value.length<=pantry.length,'请指定每份菜的材料');
  const seen=new Set();
  return value.map(row=>{
    const {id,qty}=row||{};
    requireLife(pantry.some(f=>f.id===id)&&!seen.has(id)&&Number.isInteger(qty)&&qty>=1&&qty<=99,'食材或数量无效');
    seen.add(id);return {id,qty};
  });
}
const basic = [
  ['morning','牛奶烤面包',['milk','bread']], ['oyako','鸡肉亲子饭',['rice','chicken','egg']],
  ['tomato','番茄炒蛋饭',['tomato','egg','rice']],['soup','青菜汤面',['greens','noodle']],
  ['dumpling','水饺',['flour','meat','greens']],
  ['rice','白米饭',['rice']]
].map(([key,name,foods])=>({id:'house-'+key,name,needs:foods.map(id=>({id,qty:1})),ingredients:foods.map(id=>pantry.find(f=>f.id===id).name).join('、')}));
export function menu(state,recipes) {
  return [...recipes,...basic].map(r=>{
    const name=clean(r.name);
    const needs=r.needs || state.mapping[r.id]?.[r.updatedAt] || infer(r.ingredients);
    const shortage=needs.filter(n=>state.stock[n.id]<n.qty).map(n=>{
      const {id,name,unit,price}=pantry.find(f=>f.id===n.id);
      return {id,name,unit,price,qty:n.qty-state.stock[id]};
    });
    const missing=shortage.map(n=>n.name);
    const cost=shortage.reduce((sum,n)=>sum+n.price*n.qty,0);
    return {id:r.id,name,needs,canCook:!!needs.length&&!missing.length,missing,shortage,cost,
      ingredients:r.ingredients,updatedAt:r.updatedAt,editable:!r.needs};
  });
}

export const originals=[
  ['等潮水回信', '第一章 退潮时的邮筒\n每天早上七点，小岛的邮递员都要向海里走三百步。他不是去送信，而是去取信。退潮的时候，老礁石中间会露出一只绿色的邮筒。它的门上用白漆写着，寄给明天。\n今天，邮筒里躺着一张画着半只鲸的卡片。落款是一枚小小的脚印。\n第二章 蓝墨水\n邮递员把卡片交给港口的画家。她拿起笔，补上鲸的尾巴，又在尾巴的水花里画了一只背着邮包的小鸟。她说，我小时候也往海里寄过一幅画。\n第三章 第三百零一步\n第二天退潮，他们多走了一步。礁石的另一面藏着一块玻璃，玻璃里有个倒过来的小岛。一个扎着两根辫子的孩子正隔着玻璃，认真地画一只邮筒。'],
  ['屋顶上的小小气象站','第一章 风从哪边来\n小满把晒衣绳上最后一只夹子染成红色。只要它开始朝东转，奶奶就会在三分钟后喊她收衣服。她在纸上画了三列，风向、云的形状、奶奶的声音。\n第二章 雨点的节拍\n那天没有风。第一滴水落在铁皮上，第二滴落在玻璃上，第三滴敲到她的鼻尖。她忘了收衣服，却记住了雨声里有三个音。晚上她把它们弹给奶奶听。\n第三章 晴天\n从那以后，气象站的记录多了一行五线谱。夹子依旧红得发亮。邻居从屋顶经过，总要问上一声，今天的天气听起来怎么样？'],
  ['贝壳里的旧车站','第一章 末班车\n我把贝壳贴近耳朵，听到一位站长在报站。末班车还有一分钟到达，请带好手里的月光。我急急忙忙把窗台上的一小片白光叠好，装进衬衣口袋。\n第二章 票根\n车厢里坐着一群困得睁不开眼的寄居蟹。检票员递给我一张湿漉漉的票根，说，等你回去时，把它埋在最想念的地方。\n第三章 萌芽\n春天我家的窗台上冒出一根小小的路牌，从东到西指着两站，家和远方。每当风吹过，那两段小小的木头就咔嗒咔嗒地响，像一列火车。']
];
export const novel=['潮汐钟表店','第一章 慢一分钟\n码头尽头的店只修走慢的钟。店员说，快了的钟自己会等人，慢了的钟却总是着急。她把我的怀表放在耳边，摇了摇头。它在等一艘没有回来的船。\n第二章 海雾\n傍晚，雾把最后一截栈桥藏了起来。怀表忽然跳动，一个小小的汽笛声从口袋传来。我举起表，一颗亮点穿过了表盘。\n第三章 准时\n亮点变成了船。甲板上传来一个我熟悉的声音。那天，我没有调快它。'];
export function indexBook(title,text) {
  requireLife(typeof text==='string' && text.trim() && Buffer.byteLength(text)<=2097152 && !text.includes('\0'),'请使用有效的 TXT，最多 2 MB');
  text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  title=clean(title).replace(/\.txt$/i,'')||'未命名读物';
  const chapters=[];
  for(const m of text.matchAll(/^(?:第[〇零一二三四五六七八九十百千万\d]+[卷章节回部]|Chapter\s+\d+|#{1,3}\s+)[^\n]{0,90}$/gmi)) {
    if(chapters.length>=5000)break;
    chapters.push([m.index,clean(m[0])]);
  }
  if(!chapters.length || chapters[0][0])chapters.unshift([0,'正文']);
  return {id:digest(text).slice(0,32),title,text,chapters};
}
export function chapterAt(chapters,offset) {
  return chapters.findLast(([at])=>at<=offset)?.[1]||'正文';
}
