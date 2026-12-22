const {chromium}=require('playwright');const fs=require('fs');const F=__dirname+'/node_modules/@fontsource-variable/';
const b64=p=>fs.readFileSync(F+p).toString('base64');
const css=`@font-face{font-family:'Bricolage Grotesque';font-weight:200 800;src:url(data:font/woff2;base64,${b64('bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2')})}
@font-face{font-family:'Onest';font-weight:100 900;src:url(data:font/woff2;base64,${b64('onest/files/onest-latin-wght-normal.woff2')})}`;
exports.css=css;
exports.open=async(w=390,h=780)=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,isMobile:true,hasTouch:true,colorScheme:'light'});
await c.route(/googleapis/,r=>r.fulfill({contentType:'text/css',body:css}));await c.route(/telegram\.org/,r=>r.fulfill({contentType:'text/javascript',body:''}));
const p=await c.newPage();return{b,c,p}};
