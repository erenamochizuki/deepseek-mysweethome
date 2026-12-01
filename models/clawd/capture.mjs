import { writeFile } from 'node:fs/promises';
import { launchBrowser } from '../../web/tools/mc-lib.mjs';
const browser = await launchBrowser({ width:1200,height:850,gpu:'swiftshader' });
try {
 const page = await browser.newPage(); await page.setViewport({width:1200,height:850,deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(new URL('preview.html',import.meta.url).href);await page.waitForFunction(()=>window.__READY);
 const expressions=await page.evaluate(()=>({ids:V3.clawdModel.expressions,labels:Array.from(document.querySelectorAll('#eyes button'),b=>b.getAttribute('aria-label'))}));
 if(expressions.ids.length!==6||expressions.labels.length!==6||expressions.ids.includes('curious')||expressions.labels.includes('好奇'))throw Error('Expected six expression choices without curious');
 await page.evaluate(()=>{preview.pause();preview.at(0)});
 await page.screenshot({path:new URL('clawd-expression-sheet.png',import.meta.url).pathname.slice(1),fullPage:true});
 await page.evaluate(()=>{preview.hero.camera.position.set(0,.14,1.04);preview.hero.camera.lookAt(0,.14,0);preview.hero.render()});
 await page.screenshot({path:new URL('clawd-front-view.png',import.meta.url).pathname.slice(1),fullPage:true});
 await page.evaluate(()=>{preview.hero.camera.position.set(.45,.34,.96);preview.hero.camera.lookAt(0,.13,.015)});
 await page.evaluate(()=>{preview.hero.model.rotation.y=2.7;preview.hero.render()});
 await page.screenshot({path:new URL('clawd-back-view.png',import.meta.url).pathname.slice(1),fullPage:true});
 const poses=await page.evaluate(()=>{const results={};preview.hero.model.rotation.y=0;for(const action of ['idle','walk','wave','gift','sign']){preview.selectAction(action);preview.at(1);const a=preview.hero.rig.geo.attributes.position.array;results[action]={finite:Array.from(a).every(Number.isFinite),minimumY:Math.min(...Array.from(a).filter((_,i)=>i%3===1))};}return results});
 await page.screenshot({path:new URL('clawd-sign-view.png',import.meta.url).pathname.slice(1),fullPage:true});
 const sign=await page.evaluate(()=>({message:preview.hero.sign.root.userData.message,visible:preview.hero.sign.root.visible,text:preview.hero.sign.root.getObjectByName('clawd:sign:text')?.userData.message}));
 if(sign.message!=='您的账户已经被封禁'||sign.text!==sign.message||!sign.visible)throw Error('Missing physical sign text');
 if(Object.values(poses).some(p=>!p.finite||p.minimumY<0))throw Error('Invalid preview pose');
 await writeFile(new URL('preview-check.json',import.meta.url),JSON.stringify({errors,expressions,poses,sign},null,2));
 if(errors.length)throw Error(errors.join('\n'));console.log('Preview rendered without page errors.');
} finally {await browser.close();}
