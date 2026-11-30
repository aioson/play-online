// Calls the core exactly as the panel's internal-api does.
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('/opt/aioson/play-online/.env','utf8').split('\n').filter(l=>l&&!l.startsWith('#')&&l.includes('=')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^"|"$/g,'')]}));
const [,, proc, input, method='POST'] = process.argv;
const base = `http://127.0.0.1:${env.INTERNAL_API_PORT||5181}/trpc/${proc}`;
const url = method==='GET' ? `${base}?input=${encodeURIComponent(input)}` : base;
const r = await fetch(url,{method,headers:{'content-type':'application/json','x-internal-auth':env.INTERNAL_API_SECRET,'x-actor-user':'local-778d4532ca32'},...(method==='POST'?{body:input}:{})});
console.log(r.status,(await r.text()).slice(0,700));
