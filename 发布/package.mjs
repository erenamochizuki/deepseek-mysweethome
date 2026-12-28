// 打包可发布版本（页面 + 本机集成文件 + 说明 + 模组），不含源码。在任何一台机器上都能跑：
//   node 发布/package.mjs [--live <本机小屋 web 目录>] [--version v1.1.0] [--build <已构建好的目录>] [--date 20261118]
//
// --live 或 CABIN_LIVE 可按文件覆盖仓库里的集成资源。
// --build：不给就自己构建一份（web/build.mjs --no-builtin-girl，输出到 build-<日期>/；默认角色为可爱小鲸鱼 · 低双马尾）。
// 产物：发布/海边小屋-<日期>-可发布/（.gitignore 里，不进仓库）。之后压成 zip 传到 Releases，见 docs/PUBLISHING.md。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeZip } from '../web/tools/mc-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined; };
const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const DATE = arg('date') || `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}`;
const VERSION = arg('version') || 'v1.5.7';
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

if (!/^\d{8}$/.test(DATE)) throw new Error('--date 需要八位日期 YYYYMMDD');
const liveArg = arg('live') || process.env.CABIN_LIVE;
const LIVE = liveArg ? path.resolve(liveArg) : null;
if (LIVE && !fs.statSync(LIVE).isDirectory()) throw new Error('--live 必须指向集成目录');

const inputs = [
  ...['cabin-bridge.js', 'cabin-bridge.css', 'cabin-gallery.js', 'cabin-gallery.css'].map(file => [file, 'integration/web/' + file]),
  ['house-v4.png', 'web/assets/house/house-v4.png'],
  ['xiaojingyu-0.1.0.jar', 'mod/build/libs/xiaojingyu-0.1.0.jar'],
  ['说明/PHOTOS.md', 'docs/PHOTOS.md'],
  ['说明/BLOCK-EDITOR.md', 'web/docs/BLOCK-EDITOR.md'],
  ['说明/INTEGRATION-V4.md', 'docs/INTEGRATION-V4.md'],
];
function sourceFor(file, repoPath) {
  const override = LIVE && path.join(LIVE, file);
  return override && fs.existsSync(override) ? override : path.join(ROOT, repoPath);
}
for (const [file, repoPath] of inputs) {
  if (!fs.existsSync(sourceFor(file, repoPath))) {
    throw new Error('缺少 ' + repoPath + (file.endsWith('.jar') ? '，请按 mod/README.md 使用 JDK 25 构建模组' : ''));
  }
}

// ---- 构建 ----
let BUILD = arg('build') ? path.resolve(arg('build')) : null;
if (!BUILD) {
  BUILD = path.join(ROOT, `build-${DATE}`);
  console.log(`构建到 ${path.relative(ROOT, BUILD)}（--no-builtin-girl）…`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'web', 'build.mjs'), '--no-builtin-girl', 'home', 'cabin', 'studio'],
    { cwd: path.join(ROOT, 'web'), env: { ...process.env, CABIN_BUILD_DIR: BUILD }, stdio: 'inherit' });
  if (r.status !== 0) { console.error('构建失败'); process.exit(1); }
}
for (const f of ['home.html', 'cabin.html', 'studio.html', 'inventory-rules.mjs']) {
  if (!fs.existsSync(path.join(BUILD, f))) { console.error(`构建目录里没有 ${f}：${BUILD}`); process.exit(1); }
}
const maidAssets = ['characters/Blue-Whale-Maid-Twin.zip', 'characters/Blue-Whale-Maid-Loose.zip'];
const embeddedMaid = maidAssets.map((asset) => {
  const bytes = fs.readFileSync(path.join(ROOT, 'web', 'assets', asset));
  return JSON.stringify(asset) + ':' + JSON.stringify(bytes.toString('base64'));
});
for (const page of ['home.html', 'cabin.html', 'studio.html']) {
  const html = fs.readFileSync(path.join(BUILD, page), 'utf8');
  if (embeddedMaid.some(entry => !html.includes(entry)) || [...html.matchAll(/"characters\/([^"]+?)":"/g)].length !== maidAssets.length || /"girl\/[^"]+":"[A-Za-z0-9+/=]+"/.test(html)) {
    throw new Error(page + ' 需用当前源码和 --no-builtin-girl 重新构建，确保仅内置 Twin 和 Loose 并排除本机角色资源');
  }
}

const OUT = path.join(ROOT, '发布', `海边小屋-${DATE}-${VERSION}-可发布`);
fs.mkdirSync(OUT, { recursive: true });
const copied = [];
function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  copied.push({ rel: path.relative(OUT, to).replace(/\\/g, '/'), bytes: fs.statSync(to).size });
}
for (const f of ['home.html', 'cabin.html', 'studio.html']) copy(path.join(BUILD, f), path.join(OUT, f));
// LICENSE 用仓库里的（本机那份可能写着不随包分发的第三方模型）
copy(path.join(ROOT, 'LICENSE.md'), path.join(OUT, 'LICENSE.md'));
for (const [file, repoPath] of inputs) copy(sourceFor(file, repoPath), path.join(OUT, file));
// 这一版新增：本机服务升级用的规则模块 + 两份给集成方的说明
copy(path.join(BUILD, 'inventory-rules.mjs'), path.join(OUT, '服务端', 'inventory-rules.mjs'));
for (const f of ['INVENTORY-V2.md', 'CABIN-TOOLS-BRIDGE.md']) copy(path.join(ROOT, 'docs', f), path.join(OUT, '说明', f));
const starLicense = 'd3-celestial-LICENSE.txt';
copy(path.join(ROOT, 'web', 'vendor', starLicense), path.join(OUT, '说明', starLicense));

// ---- 使用说明：本机小屋的那份 + 角色模型一节 + 这一版的新玩法 ----
let guide = fs.readFileSync(sourceFor('使用说明.md', 'docs/RELEASE-V4.md'), 'utf8');
const MODEL_SECTION = [
  '## 角色模型', '',
  '- 默认角色是 Moci 的**可爱小鲸鱼 · 低双马尾**（页面内置，不需要额外文件）。设置里也可以选散发版。',
  '- 也可以在设置 →「角色」→「导入模型」里加载自己的 YSM 模型 zip；本机服务版会把导入的模型保存在小屋服务端。', '', '',
].join('\n');
const PLAY_SECTION = [
  '## 潮汐手账与窗台花盆', '',
  '打开收集盒里的「潮汐手账」，可以查看贝壳、鱼类和窗台初花记录。切到「外观」并拉远镜头，偶尔会飘过一朵长着黑眼睛的 Dot 云。点它可以获得随机藏品或种子。', '',
  'Claude 星瓣菊种子也能在海滩捡到。点阁楼朝海窗台的花盆播种，累计浇水 12 天开花，再浇 3 天可收种。', '',
  '## Windows 本机服务版', '',
  '点右下角「她现在」可开关「通知亮屏保护」。接电时，系统短暂亮屏后申请保持唤醒 60 秒。默认关闭。服务运行期间生效，关掉网页也可用。', '',
  '## 贝壳、小店和沙盘（' + VERSION + '）', '',
  '- **每一枚贝壳都不一样**：冲上岸时就定好尺寸和花纹（原色、晚霞、雾蓝、环纹、斑点，稀有的白化、虹彩）。尺寸落在这一种的最大 / 最小 5% 内会得到**大金冠 / 小金冠**，收集盒卡片右上角会显示。收集盒详情里能看到每一枚的尺寸、花纹和捡到的时间。',
  '- **小店**（右下角「小店」）：清理门廊垃圾桶每件得 1 贝币；卖贝壳常见 1、少见 3、稀有 5 贝币。带王冠的和每种最后一枚默认不卖，摆着的不能卖。新鲜水果、咸点与轻食、甜点和饮品可以分架选购。',
  '- **零食**（右下角「零食」）：按住一份拖到小鲸鱼身上喂她；杯装的拖杯子给她喝一口，一杯 3 口，喝完的空杯可以扔进垃圾桶再换 1 贝币。零食篮在小冰箱顶上，她闲着时偶尔会自己去拿一份吃。',
  '- **沙盘展示盒**（门廊靠墙、右窗下）：点它或收集盒里的按钮打开，把贝壳按真实大小拖到沙子上摆成图案；可以转、翻面、拍照。',
  '- **存档**：在「设置 → 存档」点击「导出存档」可备份收藏、设置、房屋、相册、自定义模型、纹理和食谱。点击「导入存档」，选中之前导出的 JSON，确认后会用它替换当前进度。', '', '',
].join('\n');
const anchor = '\n## 网页和编辑器';
guide = guide.includes(anchor) ? guide.replace(anchor, '\n' + MODEL_SECTION + PLAY_SECTION + '## 网页和编辑器') : guide + '\n' + MODEL_SECTION + PLAY_SECTION;
// 本机那份可能把第三方模型写成默认角色；发布包里默认是小鲸鱼，那个模型不随包分发
guide = guide.replace(/小鲸鱼 v1\b/g, '小鲸鱼').replace(/默认角色模型「[^」]*」[^。\n]*。/g, '');
guide = guide.replaceAll('小鲸鱼之家.html', 'home.html').replaceAll('海边小屋.html', 'cabin.html').replaceAll('工作台.html', 'studio.html');
fs.writeFileSync(path.join(OUT, '使用说明.md'), guide, 'utf8');

// ---- manifest.json ----
const manifest = { version: VERSION, createdAt: new Date().toISOString(), defaultModel: 'builtin:blue-whale-maid-twin',
  note: '内置低双马尾和散发两款小鲸鱼；其他 YSM 模型由使用者自行导入', files: [] };
const RELEASE_NOTE = [
  `# 海边小屋 / 小鲸鱼之家 ${VERSION}`, '',
  '网页小屋 + 工作台 + Minecraft 模组。', '',
  '## 这一版新增', '',
  '- 收集盒新增「潮汐手账」，可以回顾贝壳标本、鱼类捕获和窗台初花。', '',
  '- Dot 云偶尔飘过小屋，点一下可收一份礼物。海滩和云朵都有机会带来 Claude 星瓣菊种子。', '',
  '- 六种窗台盆栽和七组室外绿植每件均在 1,000 个三角面内。保留了开花、风摆和房屋布置互动。', '',
  '- 落地镜支持试穿和自拍。小鲸鱼可以自己布置窗台和沙盘，进食时也有新反馈。', '',
  '- 本机服务新增生活记录、阅读和用餐功能。升级时请同时更新服务和网页，先备份原存档。', '',
  '## 包里有什么', '',
  '- home.html：游玩页（干净的玩法，不带调试工具）',
  '- cabin.html：完整版（布置模式、房屋调试、?fb=1 反馈工具）',
  '- studio.html：模型预览 + 方块编辑器',
  '- cabin-bridge.*、cabin-gallery.*、manifest.json、服务端/inventory-rules.mjs：本机集成用',
  '- 支持在设置 →「角色」→「导入模型」里加载自己的 YSM 模型 zip（不随包分发）',
  '- 说明/、使用说明.md：文档', '',
  '## 怎么放', '',
  '- 使用服务端存档请下载同一 Release 的 haibian-cabin-server-' + VERSION + '.zip，解压后在该目录执行 node integration/server.mjs（Node.js 24 或以上），从 http://127.0.0.1:5194/ 进入。',
  '- 升级已有服务时，先备份原 state 目录。使用 CABIN_INVENTORY_DATA_DIR 指向这份已有数据，保持原来的访问地址，并从平时游玩的浏览器首次打开。',
  '- 静态版可双击 home.html 或在 Pages 游玩，进度保存在当前浏览器。', '',
].join('\n');
fs.writeFileSync(path.join(OUT, '发布说明.md'), RELEASE_NOTE, 'utf8');

const sources = new Map([
  ...inputs,
  ...['home', 'cabin', 'studio'].map(page => [page + '.html', 'web/build.mjs']),
  ['说明/INVENTORY-V2.md', 'docs/INVENTORY-V2.md'],
  ['说明/CABIN-TOOLS-BRIDGE.md', 'docs/CABIN-TOOLS-BRIDGE.md'],
  ['说明/' + starLicense, 'web/vendor/' + starLicense],
  ['服务端/inventory-rules.mjs', 'web/src/58-inventory-rules.js'],
  ['使用说明.md', 'docs/RELEASE-V4.md'], ['发布说明.md', '发布/package.mjs'], ['LICENSE.md', 'LICENSE.md'],
]);
for (const [file, source] of sources) {
  const buf = fs.readFileSync(path.join(OUT, file));
  manifest.files.push({ file, source, bytes: buf.length, sha256: sha(buf) });
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

let total = 0;
for (const c of copied) total += c.bytes;
if (LIVE) console.log(`集成覆盖目录：${LIVE}`);
console.log(`打包到 ${OUT}`);
for (const f of fs.readdirSync(OUT)) console.log('  ' + f);
console.log(`文件 ${copied.length} 个，约 ${(total / 1048576).toFixed(1)} MB`);

// Build both downloads from explicit public inputs. The server ZIP mirrors the
// source layout so it can run directly with Node, with state outside web/dist.
const assets = path.dirname(OUT);
const staticEntries = [...sources.keys(), 'manifest.json'].map(name => [name, fs.readFileSync(path.join(OUT, name))]);
fs.writeFileSync(path.join(assets, `haibian-cabin-${VERSION}.zip`), makeZip(staticEntries));
const serverEntries = [
  ...['server.mjs', 'cabin-inventory.mjs', 'cabin-progress.mjs', 'cabin-recipes.mjs', 'cabin-save.mjs',
    'cabin-power.mjs', 'CabinPower.cs', 'cabin-life.mjs', 'life-archive.mjs', 'life-engine.mjs',
    'life-library.mjs', 'life-store.mjs'].map(name =>
    ['integration/' + name, fs.readFileSync(path.join(ROOT, 'integration', name))]),
  ...inputs.filter(([name]) => /^cabin-(bridge|gallery)\.(js|css)$/.test(name)).map(([name]) =>
    ['integration/web/' + name, fs.readFileSync(path.join(OUT, name))]),
  ...['home.html', 'cabin.html', 'studio.html', 'inventory-rules.mjs'].map(name =>
    ['web/dist/' + name, fs.readFileSync(path.join(BUILD, name))]),
  ...['LICENSE.md', '使用说明.md', '发布说明.md', '说明/d3-celestial-LICENSE.txt'].map(name =>
    [name, fs.readFileSync(path.join(OUT, name))]),
];
fs.writeFileSync(path.join(assets, `haibian-cabin-server-${VERSION}.zip`), makeZip(serverEntries));
