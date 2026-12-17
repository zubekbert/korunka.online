import http from 'node:http';
import { WebSocketServer } from 'ws';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const adminPassword = process.env.ADMIN_PASSWORD || 'koleda';
const dataDir = process.env.DATA_DIR || path.join(root, 'data');
const uploadDir = path.join(dataDir, 'uploads');
fs.mkdirSync(dataDir,{recursive:true}); fs.mkdirSync(uploadDir,{recursive:true});
const stateFile = path.join(dataDir,'state.json');
let state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile,'utf8')) : { tracks:[], current:0, playing:false, position:0, changedAt:Date.now() };
function save(){ fs.writeFileSync(stateFile,JSON.stringify(state,null,2)); }
function position(){ return state.playing ? state.position + (Date.now()-state.changedAt)/1000 : state.position; }
function snapshot(){ return {...state, position:position(), serverNow:Date.now()}; }
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mp3':'audio/mpeg','.m4a':'audio/mp4','.wav':'audio/wav','.ogg':'audio/ogg','.flac':'audio/flac','.aac':'audio/aac','.opus':'audio/ogg'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/state'){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});return res.end(JSON.stringify(snapshot()));}
 if(url.pathname.startsWith('/uploads/')){const f=path.basename(decodeURIComponent(url.pathname.slice(9)));const p=path.join(uploadDir,f);if(!fs.existsSync(p)){res.writeHead(404);return res.end();}res.writeHead(200,{'content-type':mime[path.extname(p).toLowerCase()]||'application/octet-stream','accept-ranges':'bytes','cache-control':'public,max-age=31536000,immutable'});return fs.createReadStream(p).pipe(res);}
 let p=url.pathname==='/admin'?path.join(root,'public','admin.html'):path.join(root,'public',url.pathname==='/'?'index.html':url.pathname.slice(1));
 if(!p.startsWith(path.join(root,'public'))||!fs.existsSync(p)){res.writeHead(404);return res.end('Nenalezeno');}
 res.writeHead(200,{'content-type':mime[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(res);
});
const wss=new WebSocketServer({server,maxPayload:140*1024*1024});
function broadcast(){const msg=JSON.stringify({type:'state',state:snapshot()});for(const c of wss.clients)if(c.readyState===1)c.send(msg);}
wss.on('connection',ws=>{ws.send(JSON.stringify({type:'state',state:snapshot()}));ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return;}
 if(m.type==='admin-auth'){ws.admin=m.password===adminPassword;ws.send(JSON.stringify({type:'auth',ok:ws.admin}));return;}
 if(m.type==='play'&&ws.admin){state.position=position();state.playing=true;state.changedAt=Date.now();}
 else if(m.type==='pause'&&ws.admin){state.position=position();state.playing=false;state.changedAt=Date.now();}
 else if(m.type==='seek'&&ws.admin&&Number.isFinite(m.position)){state.position=Math.max(0,m.position);state.changedAt=Date.now();}
 else if(m.type==='select'&&Number.isInteger(m.index)&&m.index>=0&&m.index<state.tracks.length){state.current=m.index;state.position=0;state.changedAt=Date.now();state.playing=true;}
 else if(m.type==='add-track'&&ws.admin&&m.track?.url&&m.track?.title){state.tracks.push({title:String(m.track.title).slice(0,200),url:String(m.track.url).slice(0,1000)});if(state.tracks.length===1){state.current=0;state.position=0;state.changedAt=Date.now();state.playing=true;}}
 else if(m.type==='delete-track'&&ws.admin&&Number.isInteger(m.index)){state.tracks.splice(m.index,1);if(state.current>=state.tracks.length)state.current=Math.max(0,state.tracks.length-1);state.position=0;state.changedAt=Date.now();}
 else if(m.type==='upload'&&ws.admin&&m.name&&m.data){try{const ext=path.extname(String(m.name)).toLowerCase();if(!['.mp3','.m4a','.wav','.ogg','.flac','.aac','.opus'].includes(ext))throw Error('Nepodporovaný formát');const buf=Buffer.from(m.data,'base64');if(buf.length>100*1024*1024)throw Error('Soubor má přes 100 MB');const filename=crypto.randomUUID()+ext;fs.writeFileSync(path.join(uploadDir,filename),buf);state.tracks.push({title:path.basename(m.name,ext),url:'/uploads/'+filename});if(state.tracks.length===1){state.current=0;state.position=0;state.changedAt=Date.now();state.playing=true;}}catch(e){ws.send(JSON.stringify({type:'error',message:e.message}));return;}}
 else if((['play','pause','seek'].includes(m.type)&&ws.admin)||m.type==='select'||(m.type==='add-track'&&ws.admin)||(m.type==='delete-track'&&ws.admin)||(m.type==='upload'&&ws.admin)){save();broadcast();}
 });});
server.listen(port,'0.0.0.0',()=>console.log(`Vánoční poslech běží na http://localhost:${port} (admin heslo: ${adminPassword})`));
