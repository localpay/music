import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const read=(file)=>readFileSync('public/'+file);
const manifest=JSON.parse(read('manifest.webmanifest'));
const css=read('style.css').toString();
const html=read('index.html').toString();
const sw=read('sw.js').toString();
const pathOf=src=>new URL(src,'https://waveroom.example').pathname.slice(1);
function dimensions(bytes){
  assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  assert.equal(bytes.toString('ascii',12,16),'IHDR');
  return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),depth:bytes[24],color:bytes[25],interlace:bytes[28]};
}
test('NOIR: all launcher and favicon PNG sizes match their declared dimensions',()=>{
  for (const [file,n] of Object.entries({'icon-32.png':32,'icon-180.png':180,'icon-192.png':192,'icon-512.png':512,'icon-maskable-512.png':512})){
    assert.deepEqual(dimensions(read(file)),{width:n,height:n,depth:8,color:2,interlace:0},file);
  }
});
test('NOIR: PWA identity, icon cache-busting and independent maskable icon',()=>{
  assert.deepEqual([manifest.id,manifest.start_url,manifest.scope,manifest.name],['/','/','/','웨이브룸']);
  assert.equal(manifest.display,'standalone');
  assert.equal(manifest.icons.find(i=>i.purpose==='maskable').src,'/icon-maskable-512.png?v=56');
  for(const i of manifest.icons){
    assert.match(i.src,/\?v=56$/);
    assert.ok(existsSync('public/'+pathOf(i.src)));
    if(i.type==='image/png'){
      const d=dimensions(read(pathOf(i.src)));assert.equal(i.sizes,`${d.width}x${d.height}`);
    }
  }
  assert.match(html,/rel="icon" href="\/icon-32.png\?v=56"/);
  assert.match(html,/rel="apple-touch-icon" href="\/icon-180.png\?v=56"/);
  assert.match(html,/rel="icon" href="\/icon.svg\?v=56"/);
});
test('NOIR: legacy SVG fallback contains exactly the new 512px artwork',()=>{
  const svg=read('icon.svg').toString();
  const b64=svg.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)?.[1];
  assert.ok(b64);assert.deepEqual(Buffer.from(b64,'base64'),read('icon-512.png'));
});
function decodeRgb(bytes){
  const {width,height,depth,color,interlace}=dimensions(bytes);
  assert.equal(depth,8);assert.equal(color,2);assert.equal(interlace,0);
  let off=8,parts=[];
  while(off<bytes.length){const n=bytes.readUInt32BE(off);const type=bytes.toString('ascii',off+4,off+8);if(type==='IDAT')parts.push(bytes.subarray(off+8,off+8+n));off+=n+12;if(type==='IEND')break;}
  const raw=inflateSync(Buffer.concat(parts)),stride=width*3;
  assert.equal(raw.length,(stride+1)*height);
  const rgb=Buffer.alloc(stride*height);
  function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
  for(let y=0;y<height;y++){
    const f=raw[y*(stride+1)];assert.ok(f<=4);
    for(let x=0;x<stride;x++){
      const i=y*stride+x,a=x>=3?rgb[i-3]:0,b=y?rgb[i-stride]:0,c=y&&x>=3?rgb[i-stride-3]:0;
      rgb[i]=(raw[y*(stride+1)+1+x]+(f===1?a:f===2?b:f===3?Math.floor((a+b)/2):f===4?paeth(a,b,c):0))&255;
    }
  }
  return {width,height,rgb};
}
test('NOIR: opaque maskable image keeps all emblem pixels inside 80% circle',()=>{
  const {width:w,height:h,rgb}=decodeRgb(read('icon-maskable-512.png'));
  let bright=0,max=0;
  // The source has a nearly black field. Track the visible silver / lime
  // mark (including antialiased edges above the dark background).
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*3;
    if(Math.max(rgb[i],rgb[i+1],rgb[i+2])>48){bright++;max=Math.max(max,Math.hypot(x+.5-w/2,y+.5-h/2));}
  }
  assert.ok(bright>5000);
  assert.ok(max<=Math.min(w,h)*.4,`mark radius ${max}`);
});
test('NOIR: offline shell version includes every new icon',()=>{
  assert.match(sw,/sorichang-shell-v13/);
  for(const i of ['/icon.svg','/icon-32.png','/icon-180.png','/icon-192.png','/icon-512.png','/icon-maskable-512.png','/manifest.webmanifest'])assert.ok(sw.includes("'"+i+"'"),i);
  assert.match(sw,/SHELL\.includes\(url\.pathname\)/);
});
function rule(selector){
  const esc=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const m=css.match(new RegExp(esc+'\\s*\\{([^{}]*)\\}'));assert.ok(m,selector);
  return Object.fromEntries(m[1].split(';').filter(x=>x.includes(':')).map(x=>{const i=x.indexOf(':');return [x.slice(0,i).trim(),x.slice(i+1).trim()];}));
}
test('UI: anchor and button rectangular actions align both axes with balanced padding',()=>{
  const common=rule('.find button,.btn'),cast=rule('.cast-diagnostic .btn');
  assert.equal(common.display,'inline-flex');
  assert.equal(cast.display,'flex');
  for(const r of [common,cast]){
    assert.equal(r['align-items'],'center');assert.equal(r['justify-content'],'center');
    assert.equal(r['min-height'],'52px');assert.equal(r.height,'auto');
    assert.match(r.padding,/^12px \d+px$/);
    assert.equal(r['white-space'],'normal');assert.equal(r['text-align'],'center');
  }
  assert.equal(cast['text-decoration'],'none');
  assert.equal(rule('.cast-diag-link:not(.btn)').display,'block');
  assert.equal(rule('.cast-diagnostic .btn[hidden]').display,'none');
});
test('UI: Chrome launch link stays a link and shares exactly the diagnostic button class',()=>{
  const app=read('app.js').toString();
  assert.match(app,/h\('a',\{className:'btn alt cast-diag-link',href:chromeIntent\(location\.origin\),textContent:'Google Chrome에서 열기'/);
  assert.match(app,/h\('button',\{className:'btn alt',type:'button',textContent:'연결 상태 다시 확인'/);
  assert.match(app,/h\('button',\{className:'btn alt',type:'button',textContent:'웨이브룸 주소 복사'/);
});
