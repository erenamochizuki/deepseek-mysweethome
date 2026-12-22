// 风铃、窗台和沙盘共用两行选择器。调用方决定哪些藏品可用以及如何摆放。
(function (V3) {
  'use strict';
  const el = V3.util.el;
  function row(cls, label) {
    const node = el('div', { class: cls, role: 'group', 'aria-label': label });
    node.addEventListener('wheel', ev => {
      if (ev.ctrlKey || ev.shiftKey || ev.deltaX || !ev.deltaY || node.scrollWidth <= node.clientWidth) return;
      ev.preventDefault();
      node.scrollLeft += ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? node.clientWidth : 1);
    }, { passive: false });
    return node;
  }
  // 自动存档和旋转都会触发重绘。可选的实例没变时保留按钮、焦点和指针捕获。
  const previous = new WeakMap();
  function unchanged(old, groups) {
    return old?.length === groups.length && groups.every(({ k, items }, i) => {
      const last = old[i];
      return k.id === last.k.id && items.length === last.items.length && items.every((it, j) => {
        const before = last.items[j];
        return it.uid === before.uid && it.pat === before.pat && it.size === before.size;
      });
    });
  }
  V3.shellPicker = function (host, groups, { empty, noun, pickClass = '', onDrag, onPick }) {
    if (groups.length && unchanged(previous.get(host), groups)) return;
    previous.set(host, groups);
    if (!groups.length) {
      host.replaceChildren(el('p', { class: 'tray-empty' }, empty));
      return;
    }
    const previousKinds = host.querySelector('.chime-kinds')?.scrollLeft || 0;
    const previousItems = host.querySelector('.chime-items')?.scrollLeft || 0;
    const previousIndex = [...host.querySelectorAll('.chime-kind')].findIndex(tab => tab.dataset.kind === host.dataset.kind);
    const kinds = row('chime-kinds', '贝壳种类'), list = row('chime-items', noun);
    host.replaceChildren(kinds, list);
    const icon = (k, px, pat) => el('img', {
      src: V3.shellIcons.get(k.id, { size: V3.hud.iconPx(px), pat }), alt: '', draggable: 'false',
    });
    function show({ k, items }, scroll = 0) {
      host.dataset.kind = k.id;
      for (const tab of kinds.children) tab.setAttribute('aria-pressed', String(tab.dataset.kind === k.id));
      list.setAttribute('aria-label', k.name + '的可用' + noun);
      list.replaceChildren();
      for (const it of items) {
        const pat = V3.inventoryRules.pattern(it.pat), crown = V3.inventoryRules.crown(k, it.size);
        const label = k.name + ' · ' + pat.name + ' · ' + it.size + ' mm';
        const pick = el('button', { type: 'button', class: ('chime-pick ' + pickClass).trim(),
          'data-uid': it.uid, 'aria-label': label, title: label },
          icon(k, 44, it.pat), el('span', null, it.size + ' mm'), el('span', null, pat.name),
          crown ? V3.collection.crownEl(crown) : null);
        pick.addEventListener('pointerdown', ev => onDrag(ev, k, it));
        // 鼠标和触屏由拖放收尾，键盘或辅助技术激活时才走 click。
        pick.onclick = ev => { if (ev.detail === 0) onPick(it); };
        list.append(pick);
      }
      list.scrollLeft = scroll;
    }
    for (const group of groups) {
      const { k, items } = group;
      kinds.append(el('button', { type: 'button', class: 'chime-kind', 'data-kind': k.id, onclick: () => show(group) },
        icon(k, 64), k.name, el('span', { class: 'chime-stock' }, String(items.length))));
    }
    kinds.scrollLeft = previousKinds;
    const selected = groups.find(group => group.k.id === host.dataset.kind);
    if (selected) show(selected, previousItems);
    else {
      // 用完最后一枚时接着选旁边的种类，避免跳回开头。
      const next = Math.min(Math.max(previousIndex, 0), groups.length - 1);
      show(groups[next]);
      if (previousIndex >= 0) kinds.children[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };
})(window.V3);
