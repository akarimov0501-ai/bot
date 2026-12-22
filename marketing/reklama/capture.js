const {chromium}=require('playwright');const {css}=require('./lib');
const T={def:{mode:'light',primary_color:'#1A6B72',background_color:'#EEF2F5',card_color:'#FFFFFF',text_color:'#102542'},
rose:{mode:'dark',primary_color:'#E11D48',background_color:'#0B0F17',card_color:'#151B28',text_color:'#F8FAFC'},
xurmo:{mode:'light',primary_color:'#228B3B',background_color:'#F7FAF5',card_color:'#FFFFFF',text_color:'#112217'},
ocean:{mode:'light',primary_color:'#0284C7',background_color:'#F1F5F9',card_color:'#FFFFFF',text_color:'#0F172A'},
amber:{mode:'dark',primary_color:'#F59E0B',background_color:'#14110F',card_color:'#211C18',text_color:'#FAFAF9'},
mint:{mode:'light',primary_color:'#059669',background_color:'#ECFDF5',card_color:'#FFFFFF',text_color:'#064E3B'},
violet:{mode:'dark',primary_color:'#8B5CF6',background_color:'#131129',card_color:'#1E1B42',text_color:'#EDE9FE'},
noir:{mode:'dark',primary_color:'#FAFAFA',background_color:'#09090B',card_color:'#141418',text_color:'#FAFAFA'}};
const cfg=t=>({min_prep_hours:3,delivery_fee:15000,free_delivery_threshold:200000,theme_config:{theme:{...T[t],border_radius:'md',layout:'grid_2'},
branding:{logo_url:'/demo/logo-madina.svg',hero_banner_url:'/demo/hero-patisserie.svg',promo_banners:[{id:1,title:'Bayram tortlariga 20% chegirma',image_url:'/demo/promo-newyear.svg',link_category_id:1},{id:2,title:'Shahar ichida bepul yetkazish',image_url:'/demo/promo-delivery.svg',link_category_id:2}]},
texts:{hero_title:'Madina Tortlari',hero_subtitle:'Har kuni yangi, tabiiy va halol pishiriqlar',announcement:"Shahar bo'ylab yetkazib beramiz!",add_to_cart_label:'Savatga',checkout_label:'Buyurtma berish',footer_note:''},
sections_order:['hero','announcement','promos','categories','products','info','footer']}});
(async()=>{const b=await chromium.launch();
const mk=async t=>{const c=await b.newContext({viewport:{width:390,height:700},deviceScaleFactor:3,isMobile:true,hasTouch:true,locale:'uz-UZ'});
await c.route(/googleapis/,r=>r.fulfill({contentType:'text/css',body:css}));await c.route(/telegram\.org/,r=>r.fulfill({contentType:'text/javascript',body:''}));await c.route(/\/api\/v1\//,r=>r.abort());
await c.addInitScript(v=>{Math.random=()=>0.0534;localStorage.setItem('shop-config-madina-tortlari',v)},JSON.stringify(cfg(t)));
const p=await c.newPage();p.setDefaultTimeout(5000);await p.goto('http://127.0.0.1:4173/shop/madina-tortlari?role=buyer');await p.waitForTimeout(1200);return p};
const J=n=>({path:`shots/${n}.jpg`,type:'jpeg',quality:94});
const themes=async()=>{await Promise.all(Object.keys(T).slice(1).map(async t=>{const p=await mk(t);await p.screenshot(J('t_'+t));await p.close()}))};
const flow=async()=>{const p=await mk('def');await p.screenshot(J('t_def'));
const Y=580,N=30;for(let i=0;i<=N;i++){const u=i/N,e=u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;await p.evaluate(y=>scrollTo({top:y,behavior:'instant'}),Y*e);await p.waitForTimeout(40);await p.screenshot(J('s_'+String(i).padStart(2,'0')))}
const btn=n=>p.locator(`button[aria-label^="${n}"]`).first();
console.log('b1',await btn('Medovik 1 kg — Savatga').boundingBox());await btn('Medovik 1 kg — Savatga').evaluate(e=>e.click());await p.waitForTimeout(700);await p.screenshot(J('f1'));
console.log('b2',await btn('Smetannik — Savatga').boundingBox());await btn('Smetannik — Savatga').evaluate(e=>e.click());await p.waitForTimeout(700);await p.screenshot(J('f2'));
const bar=p.getByRole('button',{name:/Savatni ko/});console.log('bar',await bar.boundingBox());await bar.click();await p.waitForTimeout(800);
console.log('dlg',await p.locator('[role=dialog]').boundingBox());await p.screenshot(J('f3'));
const co=p.getByRole('button',{name:/buyurtma berish/i}).last();console.log('co',await co.boundingBox());await co.click();await p.waitForTimeout(800);
console.log('dlg2',await p.locator('[role=dialog]').last().boundingBox());
const D=p.locator('[role=dialog]').last();
await D.locator('button',{hasText:'Yetkazib berish'}).click();await p.waitForTimeout(300);
await D.getByLabel('Ismingiz').fill('Nilufar');await D.getByLabel('Telefon raqamingiz').fill('+998 90 123 45 67');
console.log(await D.locator('input,textarea').evaluateAll(a=>a.map(x=>x.placeholder+'|'+x.type+'|'+x.value+'|'+x.id)));
const ad=D.locator('input[placeholder*="ko\'cha" i],textarea[placeholder*="ko\'cha" i],input[placeholder*="manzil" i]').first();await ad.fill("Mustaqillik ko'chasi 24").catch(e=>console.log('ad',e.message.slice(0,100)));
await p.evaluate(()=>{document.activeElement.blur();document.querySelectorAll('[role=dialog] *').forEach(e=>{if(e.scrollTop)e.scrollTop=0})});
await p.addStyleTag({content:'::-webkit-datetime-edit{opacity:0}'});await p.waitForTimeout(300);await p.screenshot(J('f4'));
const sb=p.getByRole('button',{name:/buyurtma berish/i}).last();console.log('sb',await sb.boundingBox());await sb.click();await p.waitForTimeout(1000);await p.screenshot(J('f5'));console.log('dlg3',await p.locator('[role=dialog]').last().boundingBox())};
await Promise.all([process.argv[2]?0:themes(),flow()]);await b.close()})()
