// Build a separate React tree for each program. The shell entry is never imported.
import { build } from 'esbuild';
import { mkdir, readFile,writeFile,copyFile,cp,readdir } from 'node:fs/promises';
import {createElement} from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const apps=JSON.parse(await readFile('products/addons.json','utf8'));
const adapters={tracker:'Tracker',sdk_studio:'SDK',scenarios:'Scenarios'};
const art={
 document:['FileText','2563eb','4f46e5'],photo:['Image','fc476e','ad1684'],
 radio:['Radio','fd237a','8126df'],film:['Clapperboard','9941f0','4430db'],
 phone:['Smartphone','00b0e3','4753ef'],edit:['NotebookPen','ffad24','db6211'],
 calendar:['CalendarDays','ff344c','f0782f'],calc:['Calculator','00bab8','0474b7'],
 game:['Gamepad2','5775ff','8828dc'],bolt:['Zap','ffba0b','df660d'],
 history:['Timer','19c978','00804b'],code:['CodeXml','119efa','1e42bd'],
 box:['Boxes','d32dfa','631ad1'],shield:['ShieldCheck','03c690','087b83']
};
const cssName=(await readdir('dist/assets')).find(x=>/^index-.*\.css$/.test(x));
if(!cssName) throw Error('Run npm run build first');
const css=await readFile('dist/assets/'+cssName,'utf8')+'\n'+await readFile('src/standalone/app.css','utf8');
const selection=process.argv.slice(2);
for(const a of apps){
 if(selection.length&&!selection.includes(a.id))continue;
 const dir='build/desktop/'+a.id;
 const web=dir+'/web';
 await mkdir(web,{recursive:true});
 const adapter=adapters[a.id];
 const component=adapter?'import Program from "./standalone/'+adapter+'";':
 'import { '+a.entry+' as Content } from "./components/'+a.entry+'";'+
 'function Program({isDark}){return <Content isDark={isDark} lang="ru" kernelBase="" isDarkTheme={isDark} onNotify={notify} onPushToast={notify}/>;}';
 const contents='import {mount,notify} from "./standalone/runtime";'+component+'mount(Program,'+JSON.stringify(a.name)+','+JSON.stringify(a.desktopVersion)+');';
 const result=await build({stdin:{contents,resolveDir:'src',loader:'tsx'},bundle:true,format:'esm',minify:true,jsx:'automatic',target:'es2022',outfile:web+'/app.js',metafile:true,define:{'process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false'}});
 if('src/App.tsx' in result.metafile.inputs||!('src/components/'+a.entry+'.tsx' in result.metafile.inputs))throw Error('Wrong program: '+a.id);
 const bundledCssPath=web+'/app.css';
 const extraCss=bundledCssPath in result.metafile.outputs?'\n'+await readFile(bundledCssPath,'utf8'):'';
 const [glyph,c1,c2]=art[a.icon];
 const svg=renderToStaticMarkup(createElement(icons[glyph],{size:154,color:'#fff',strokeWidth:1.8}));
 await writeFile(dir+'/icon.html','<style>body{margin:0;display:grid;place-items:center;width:256px;height:256px;border-radius:62px;background:linear-gradient(138deg,#'+c1+',#'+c2+');background-clip:padding-box}html{background:transparent}</style>'+svg);
 await copyFile('src/standalone/index.html',web+'/index.html');
 const width={calculator:395,notes_canvas:730,calendar:760,luma_vpn:780,connect20:850,broadcast_studio:1180,cut_studio:1140}[a.id]||950;
 await writeFile(web+'/app.css',css+'\n:root{--luma-accent:#'+c1+';--min-width:'+width+'px;--min-height:'+(a.id==='calculator'?565:620)+'px;}'+extraCss);
 if(a.id==='cut_studio'){await cp('dist/segment',web+'/segment',{recursive:true});await cp('public/cut-demo',web+'/cut-demo',{recursive:true});}
 if(a.id==='connect20'){
  await mkdir(web+'/dist',{recursive:true});
  await copyFile('LumaConnect_Android/LumaConnect_H26.12.11.apk',web+'/dist/LumaConnect_H26.12.11.apk');
 }
}
