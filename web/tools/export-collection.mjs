import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

// Render from the same built game and icon catalogue used by the collection box.
const [pageFile, output, view = 'collection'] = process.argv.slice(2);
if (!pageFile || !output || !['collection','fish'].includes(view)) throw Error('Usage: node export-collection.mjs home.html output-directory [collection|fish]');
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route(/^https?:/, route => route.abort());
  await page.goto(pathToFileURL(path.resolve(pageFile)).href);
  await page.waitForFunction(() => window.V3?.R?.renderer && V3.washupCatalog && V3.shellIcons);
  const result = await page.evaluate(async view => {
    const fish = view === 'fish';
    const catalog = fish ? V3.fishGuide.entries() : [...V3.shells.KINDS, ...V3.washupCatalog.collectibles];
    const columns = Math.ceil(Math.sqrt(catalog.length));
    const cell = 128, header = 48;
    const canvas = document.createElement('canvas');
    canvas.width = columns * cell;
    canvas.height = header + Math.ceil(catalog.length / columns) * cell;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#eef4f1'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#183d3d'; ctx.font = 'bold 24px "Microsoft YaHei",sans-serif';
    ctx.fillText((fish ? '鱼类收藏图鉴 · ' : '海滩收藏图鉴 · ') + catalog.length + ' 种', 18, 33);
    const icons = {};
    for (const [i, kind] of catalog.entries()) {
      const img = new Image();
      img.src = fish ? V3.fishGuide.portrait({ ...kind, observed:true }, 'base', 96) : V3.shellIcons.get(kind.id, {size:96});
      await img.decode();
      if (img.width !== 96 || Object.hasOwn(icons, kind.id)) throw Error('Invalid icon: ' + kind.id);
      const x = (i % columns) * cell, y = header + Math.floor(i / columns) * cell;
      ctx.fillStyle = '#fff'; ctx.fillRect(x+2, y+2, cell-4, cell-4);
      ctx.drawImage(img, x+16, y+4);
      ctx.textAlign = 'center'; ctx.fillStyle = '#173536'; ctx.font = '16px "Microsoft YaHei",sans-serif';
      ctx.fillText(kind.name, x+cell/2, y+117, cell-8);
      if (fish) continue;
      const patterns = {};
      for (const {id, name} of V3.inventoryRules.PATTERNS) {
        const variant = new Image();
        variant.src = V3.shellIcons.get(kind.id, {size:96, pat:id});
        await variant.decode();
        if (variant.width !== 96 || variant.height !== 96) throw Error('Missing variant: ' + kind.id + '/' + id);
        patterns[id] = {name, png:variant.src.split(',')[1]};
      }
      icons[kind.id] = {name:kind.name, patterns};
    }
    const rows = [];
    for (let i = 0; i < catalog.length; i += columns) {
      rows.push(catalog.slice(i,i+columns).map(kind=>kind.name).join('、'));
    }
    return {rows, count:catalog.length, atlas:canvas.toDataURL('image/png').split(',')[1], icons, width:canvas.width, height:canvas.height};
  }, view);
  await fs.mkdir(output,{recursive:true});
  await fs.writeFile(path.join(output,view+'.png'),Buffer.from(result.atlas,'base64'));
  if (view === 'collection') await fs.writeFile(path.join(output,'icons.json'),JSON.stringify(result.icons));
  await fs.writeFile(path.join(output,view === 'fish' ? 'fish-names.txt' : 'names.txt'),result.rows.join('\n')+'\n');
  console.log(result.count, result.width, result.height);
} finally { await browser.close(); }
