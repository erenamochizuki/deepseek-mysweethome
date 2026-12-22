import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../integration/web/cabin-bridge.js', import.meta.url), 'utf8');
const image = 'data:image/png;base64,iVBORw0KGgo=';

function page(result) {
  const window = {}, sent = [];
  let messages = [];
  runInNewContext(source, {
    window, document: { addEventListener() {}, querySelector: () => null },
    sessionStorage: { getItem: () => null, setItem(key, value) { messages = JSON.parse(value); } },
    fetch: async (url, options) => {
      sent.push({ url, data: JSON.parse(options.body) });
      return Response.json(result, { status: result.ok ? 200 : 502 });
    },
  });
  return { api: window.__cabinBridge.api, sent, history: () => messages };
}

test('窗台邀请与沙盘主动分享使用原图，聊天记录区分发起人', async () => {
  const { api, sent, history } = page({ ok: true, qqSent: true, reply: '好看。' });
  assert.equal((await api.shareShellPhoto(image, 'sill')).reply, '好看。');
  assert.equal((await api.shareShellPhoto(image, 'tray', 'girl')).qqSent, true);
  await assert.rejects(api.shareShellPhoto(image, 'other'), /窗台或门廊沙盘/);
  await assert.rejects(api.shareShellPhoto(image, 'tray', 'other'), /分享者/);
  assert.deepEqual(sent, [
    { url: '/api/cabin/shell-photo', data: { image, surface: 'sill', by: 'player' } },
    { url: '/api/cabin/shell-photo', data: { image, surface: 'tray', by: 'girl' } },
  ]);
  assert.deepEqual(history().map(m => m.who), ['me', 'her', 'her']);
  assert.match(history()[0].text, /阁楼窗台/);
  await api.shareStarChart(image);
  await api.shareTankPhoto(image);
  assert.deepEqual(sent.slice(2), [
    { url: '/api/cabin/star-chart', data: { image } },
    { url: '/api/cabin/tank-photo', data: { image } },
  ]);
});

test('QQ 回执丢失时仍能看见读图回复，不自动重发', async () => {
  const { api, sent, history } = page({ ok: false, qqSent: false, reply: '这一枚像月亮。', error: '未确认送达' });
  await assert.rejects(api.shareShellPhoto(image, 'sill', 'girl'), { message: '未确认送达', reply: '这一枚像月亮。' });
  assert.equal(sent.length, 1);
  assert.deepEqual(history().map(m => [m.who, m.text]), [['her', '这一枚像月亮。']]);
});

test('静默时丢弃主动分享，保留对比，不弹气泡也不添加历史', async () => {
  const {api,sent,history}=page({ok:true,skipped:true,qqSent:false});
  const comparison={before:1,after:2,unchanged:1,added:[['扇贝',[1,2,30,false]]],adjusted:[],removed:[]};
  assert.equal((await api.shareShellPhoto(image,'tray','girl',comparison)).skipped,true);
  assert.deepEqual(sent[0].data.comparison,comparison);
  assert.equal(history().length,0);
});
