const {chromium}=require('playwright');const {spawn}=require('child_process');const fs=require('fs');const path=require('path');
const specs=JSON.parse(fs.readFileSync(__dirname+'/specs.json'));
const [mode,arg1,arg2]=process.argv.slice(2); // mode: stills|video ; worker idx/count
// Writes straight into the website's public/videos folder.
const OUT=process.env.OUT_DIR||path.join(__dirname,'../../site/public/videos');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:720}});await p.goto('file://'+__dirname+'/engine.html');
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 if(mode==='stills'){const idx=arg1.split(',').map(Number);for(const i of idx){const s=specs[i];const dur=await p.evaluate(s=>setup(s),s);
   const times=[1.0,2.2+2.6,2.2+4.6+2.8,2.2+9.2+3.2,dur-0.6];let k=0;for(const t of times){await p.evaluate(t=>frame(t),t);await p.screenshot({path:`${__dirname}/still_${i}_${k++}.png`})}}
   console.log('errors',errs);await b.close();return}
 const W=Number(arg1),N=Number(arg2);const FPS=24;
 for(let i=W;i<specs.length;i+=N){const s=specs[i];const out=path.join(OUT,s.file);fs.mkdirSync(path.dirname(out),{recursive:true});
   const dur=await p.evaluate(s=>setup(s),s);const frames=Math.round(dur*FPS);
   const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-preset','medium','-movflags','+faststart',out]);
   for(let f=0;f<frames;f++){await p.evaluate(t=>frame(t),f/FPS);const buf=await p.screenshot({type:'jpeg',quality:92});if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r))}
   ff.stdin.end();await new Promise(r=>ff.on('close',r));console.log('done',s.file,frames,'frames',errs.length?'ERR '+errs.join('|'):'')}
 await b.close()})();
