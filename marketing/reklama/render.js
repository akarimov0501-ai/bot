const {chromium}=require('playwright');const fs=require('fs');const {css}=require('./lib');const {execFile}=require('child_process');
const cta=process.env.HANDLE?'@'+process.env.HANDLE:'7 kun bepul sinab ko‘ring';
fs.writeFileSync('built.html',fs.readFileSync('scene.html','utf8').replace('/*FONTS*/',css).replace('/*CTA*/',cta));
(async()=>{const b=await chromium.launch();const times=process.argv[2]=='all'?null:process.argv.slice(2).map(Number);const FPS=30;const mk=async()=>{const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>console.log('ERR',e.message));await p.goto('file://'+__dirname+'/built.html');await p.evaluate(()=>ready);return p};
if(times){fs.rmSync('prev',{recursive:true,force:true});fs.mkdirSync('prev');const p=await mk();for(const t of times){await p.evaluate(t=>seek(t),t);await p.screenshot({path:`prev/${t.toFixed(2).padStart(5,'0')}.jpg`,type:'jpeg',quality:80})}}
else{const [s,W]=[+process.argv[3],+process.argv[4]];const p=await mk();const N=Math.round(await p.evaluate(()=>DUR)*FPS);fs.mkdirSync('fr',{recursive:true});for(let i=s;i<N;i+=W){await p.evaluate(t=>seek(t),i/FPS);await p.screenshot({path:`fr/${String(i).padStart(5,'0')}.jpg`,type:'jpeg',quality:96})}}
await b.close()})()
