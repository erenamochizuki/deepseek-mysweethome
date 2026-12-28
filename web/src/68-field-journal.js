// 68-field-journal.js — read-only overview of records already stored by the collection, fish and garden systems.
(function (V3) {
  'use strict';
  const MAX_RECENT = 24;
  const rules = () => V3.inventoryRules;
  const kinds = () => V3.game?.kinds?.() || V3.shells?.KINDS || [];

  function snapshot() {
    const client = V3.cabinInventory, inventory = client?.data?.inventory;
    if (!client?.ready || !inventory) return { ready: false, shells: { known: 0, total: 0 }, fish: { known: 0, total: 0 }, flowers: { known: 0, total: 0 }, crowns: 0, recent: [] };

    const catalog = kinds();
    const found = inventory.found || V3.game?.st?.found || {};
    const shells = catalog.filter(kind => kind.category !== 'seed' && kind.category !== 'trash');
    const knownShells = shells.filter(kind => Object.prototype.hasOwnProperty.call(found, kind.id));
    const shore = inventory.shore || {}, fishRules = rules();
    const fishKinds = [...Object.entries(fishRules?.FISH || {}), ...Object.entries(fishRules?.REEF_FISH || {})];
    const observed = new Set(Array.isArray(shore.observed) ? shore.observed : []);
    const seedKinds = client.gardenSeeds?.() || V3.washupCatalog?.seeds || catalog.filter(kind => kind.category === 'seed');
    const garden = inventory.garden || {};
    const recent = [];
    let crowns = 0;

    for (const kind of shells) {
      const row = found[kind.id];
      for (const item of Array.isArray(row?.items) ? row.items : []) {
        if (!Number.isFinite(item.at) || !Number.isFinite(item.size)) continue;
        const crown = rules()?.crown(kind, item.size);
        if (crown) crowns++;
        const pattern = rules()?.pattern(item.pat)?.name || '原色';
        recent.push({ type: 'shell', at: item.at, kind: kind.id, uid: item.uid, title: kind.name,
        detail: `${item.size.toFixed(1)} 毫米 · ${pattern}${crown ? ` · ${crown === 'big' ? '大金冠' : '小金冠'}` : ''}` });
      }
    }

    for (const [id, name] of fishKinds) {
      for (const fish of fishRules.fishCaptures(shore, id)) {
        if (!Number.isFinite(fish.caughtAt)) continue;
        const traits = fishRules.fishTraits(id, fish.uid);
        if (traits.crown) crowns++;
        recent.push({ type: 'fish', at: fish.caughtAt, kind: id, uid: fish.uid, title: name,
          detail: `${fishRules.fishFormName(id, fish.form || 'base')} · ${fishRules.fishLengthLabel(id, traits.size)} · ${fish.status === 'resident' ? '鱼缸住户' : '已放归'}` });
      }
    }

    for (const kind of seedKinds) {
      const at = garden.bloomed?.[kind.id];
      if (!Number.isFinite(at)) continue;
      recent.push({ type: 'flower', at, kind: kind.id, title: kind.name.replace(/种子$/, ''), detail: '窗台初花' });
    }
    recent.sort((a, b) => b.at - a.at || a.title.localeCompare(b.title, 'zh-CN'));

    return {
      ready: true,
      shells: { known: knownShells.length, total: shells.length },
      fish: { known: fishKinds.filter(([id]) => observed.has(id)).length, total: fishKinds.length },
      flowers: { known: seedKinds.filter(kind => Number.isFinite(garden.bloomed?.[kind.id])).length, total: seedKinds.length },
      crowns,
      recent: recent.slice(0, MAX_RECENT),
      totalRecent: recent.length,
    };
  }

  function render(host) {
    const data = snapshot(), el = V3.util.el;
    const stats = [
      ['海滩物种', `${data.shells.known} / ${data.shells.total}`],
      ['鱼类观察', `${data.fish.known} / ${data.fish.total}`],
      ['窗台初花', `${data.flowers.known} / ${data.flowers.total}`],
      ['大小金冠', `${data.crowns} 枚`],
    ];
    const actions = el('nav', { class: 'field-journal-actions', 'aria-label': '打开对应图鉴' },
      el('button', { type: 'button', 'data-journal-open': 'shells', onclick: () => V3.collection.open('shells') }, '海滩收藏'),
      el('button', { type: 'button', 'data-journal-open': 'fish', onclick: () => V3.collection.open('fish') }, '鱼类图鉴'),
      el('button', { type: 'button', 'data-journal-open': 'garden', onclick: () => V3.collection.open('garden') }, '花盆手记'));
    const recent = el('div', { class: 'field-journal-recent', 'aria-live': 'polite' });
    for (const item of data.recent) {
      const date = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(item.at);
      recent.append(el('article', { class: 'field-journal-row', 'data-record': item.type, 'data-kind': item.kind },
        el('span', { class: 'field-journal-mark ' + item.type, 'aria-hidden': 'true' }, item.type === 'shell' ? '贝' : item.type === 'fish' ? '鱼' : '花'),
        el('div', { class: 'field-journal-copy' }, el('strong', {}, item.title), el('small', {}, item.detail)),
        el('time', { datetime: new Date(item.at).toISOString() }, date)));
    }
    host.replaceChildren(
      el('section', { class: 'field-journal-intro' }, el('h2', {}, '潮汐手账'),
        el('p', {}, data.ready ? '把已经留下的标本、鱼类捕获和窗台初花放在一起。记录来自现有存档，旧记录没有保存的天气不会补写。' : '小屋存档准备好后，这里会整理已经保存的发现。')),
      el('section', { class: 'field-journal-stats', 'aria-label': '探索进度' }, stats.map(([label, value]) =>
        el('article', { class: 'field-journal-stat' }, el('span', {}, label), el('strong', {}, data.ready ? value : '—')))),
      actions,
      el('section', { class: 'field-journal-list', 'aria-label': '最近保留的记录' },
        el('h3', {}, '最近留下的记录'),
        recent.childElementCount ? recent : el('p', { class: 'field-journal-empty' }, '还没有可展示的记录。去海边拾贝、观察鱼群，或等窗台开出第一朵花吧。'),
        data.totalRecent > MAX_RECENT ? el('p', { class: 'field-journal-more' }, `这里只列最近 ${MAX_RECENT} 条，更多标本仍可在各自图鉴中查看。`) : null));
    return data;
  }

  V3.fieldJournal = { snapshot, render, MAX_RECENT };
})(window.V3);
