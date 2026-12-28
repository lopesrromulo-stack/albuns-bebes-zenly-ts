import http from 'node:http'
import {readFile, mkdir,writeFile} from 'node:fs/promises'
import {randomUUID, createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import Stripe from 'stripe'
const env=process.env
const catalog={
 basic:{amount:1000,name:'Pacote Básico — Álbuns do Bebê',price:env.STRIPE_PRICE_BASIC},
 premium:{amount:1690,name:'Pacote Premium — Álbuns do Bebê',price:env.STRIPE_PRICE_PREMIUM}
}
const pk=env.STRIPE_PUBLISHABLE_KEY||''
const sk=env.STRIPE_SECRET_KEY||''
const signedWebhook=env.STRIPE_WEBHOOK_SECRET||''
const siteOrigin=env.APP_ORIGIN||''
const deliveryUrl=env.DELIVERY_WEBHOOK_URL||''
const deliveryToken=env.DELIVERY_WEBHOOK_TOKEN||''
const root=new URL('./dist/',import.meta.url)
const logDir=resolve(env.ORDERS_DIR||fileURLToPath(new URL('./orders/',import.meta.url)))
const client=/^pk_live_\w+$/.test(pk)&&/^(sk|rk)_live_\w+$/.test(sk)?
 new Stripe(sk,{apiVersion:'2026-12-16.endive',timeout:12000,maxNetworkRetries:1}):null
const liveId=/^cs_live_[a-zA-Z0-9]+$/
const httpsUrl=value=>{
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url:null}
 catch{return null}
}
const project='album-bebes-v1'
export function valid(s){
 const plan=s?.metadata?.plan
 return s?.livemode===true&&liveId.test(s.id)&&s?.metadata?.project===project&&Object.hasOwn(catalog,plan)&&
 s.currency==='brl'&&s.amount_total===catalog[plan].amount&&s.mode==='payment'
}
export function payload(plan,tracking={}){
 const item=catalog[plan]
 const line=item.price?{price:item.price}:{price_data:{currency:'brl',unit_amount:item.amount,product_data:{name:item.name}}}
 const metadata={project,plan}
 for(const k of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','fbclid','gclid']){
  if(typeof tracking?.[k]==='string')metadata[k]=tracking[k].slice(0,200)
 }
 return {mode:'payment',ui_mode:'embedded_page',redirect_on_completion:'never',
  locale:'pt-BR',phone_number_collection:{enabled:true},
  billing_address_collection:'auto',allow_promotion_codes:false,submit_type:'auto',adaptive_pricing:{enabled:false},
  line_items:[{...line,quantity:1}],metadata}
}
async function notifyDelivery(order){
 const r=await fetch(deliveryUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{
  'Content-Type':'application/json','Authorization':'Bearer '+deliveryToken,'Idempotency-Key':order.id
 },body:JSON.stringify(order)})
 if(!r.ok)throw Error('delivery_failed')
}
const inFlight=new Map()
async function fulfill(s,deliver){
 if(!valid(s)||s.payment_status!=='paid')return
 let job=inFlight.get(s.id)
 if(!job){
  job=deliverOnce(s,deliver)
  inFlight.set(s.id,job)
 }
 try{await job}finally{if(inFlight.get(s.id)===job)inFlight.delete(s.id)}
}
async function deliverOnce(s,deliver){
 await mkdir(logDir,{recursive:true,mode:0o700})
 const file=resolve(logDir,createHash('sha256').update(s.id).digest('hex')+'.json')
 const alreadyDelivered=await readFile(file,'utf8').then(()=>true,e=>{
  if(e.code==='ENOENT')return false
  throw e
 })
 if(alreadyDelivered)return
 const phone=s.customer_details?.phone
 if(!phone)throw Error('missing_delivery_phone')
 const order={id:s.id,plan:s.metadata.plan,amount:s.amount_total,currency:s.currency,phone}
 await deliver(order)
 try{await writeFile(file,JSON.stringify({plan:order.plan,amount:order.amount,recorded:new Date().toISOString()}),{flag:'wx',mode:0o600})}
 catch(e){if(e.code!=='EEXIST')throw e}
}
async function raw(req){
 const parts=[]
 let length=0
 for await(const chunk of req){length+=chunk.length;if(length>262144)throw Error('size');parts.push(chunk)}
 return Buffer.concat(parts)
}
export function server(stripe=client,publicKey=pk,secret=signedWebhook,{origin=siteOrigin,deliver=notifyDelivery}={}){
 return http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))}
  try{
   const path=new URL(req.url,'http://localhost').pathname
   const browserApi=path==='/api/session'||path==='/api/status'
   if(browserApi){
    res.setHeader('Vary','Origin')
    if(req.headers.origin===origin){
     res.setHeader('Access-Control-Allow-Origin',origin)
     if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','POST')
      res.setHeader('Access-Control-Allow-Headers','Content-Type')
      return res.writeHead(204).end()
     }
    }else if(req.method==='OPTIONS')return send(403,{})
   }
   if(req.method==='GET'){
    const file=path==='/'?'index.html':path.slice(1)
    if(!/^(index\.html|checkout-config\.json|assets\/[\w-]+\.(js|css)|images\/[\w-]+\.(jpg|png|svg))$/.test(file))return send(404,{})
    const body=await readFile(new URL(file,root)).catch(()=>null)
    if(!body)return send(404,{})
    res.setHeader('Content-Type',({html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',json:'application/json',css:'text/css; charset=utf-8',jpg:'image/jpeg',png:'image/png',svg:'image/svg+xml'})[file.split('.').pop()])
    return res.end(body)
   }
   if(req.method!=='POST')return send(405,{})
   if(!stripe)return send(503,{error:'O checkout está indisponível no momento.'})
   if(path==='/api/webhook'){
    if(!secret)return send(503,{})
    let event
    try{event=stripe.webhooks.constructEvent(await raw(req),req.headers['stripe-signature'],secret)}
    catch{return send(400,{})}
    if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type))await fulfill(event.data.object,deliver)
    return send(200,{received:true})
   }
   if(req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))return send(403,{})
   let data
   try{data=JSON.parse(await raw(req))}catch{return send(400,{})}
   if(path==='/api/session'){
    const plan=data?.plan
    if(!Object.hasOwn(catalog,plan))return send(400,{})
    const s=await stripe.checkout.sessions.create(payload(plan,data.tracking),{idempotencyKey:randomUUID()})
    if(!valid(s)||s.metadata.plan!==plan||!s.client_secret)return send(409,{error:'Confira o preço em reais do pacote no catálogo Stripe.'})
    return send(200,{id:s.id,clientSecret:s.client_secret,publicKey,
     paymentMethods:(s.payment_method_types||[]).filter(method=>['card','pix'].includes(method))})
   }
   if(path==='/api/status'&&liveId.test(data?.id)){
    const s=await stripe.checkout.sessions.retrieve(data.id)
    if(!valid(s))return send(404,{})
    return send(200,{paid:s.payment_status==='paid',expired:s.status==='expired'})
   }
   return send(404,{})
  }catch(e){
   const details = [
    [e.type, /^Stripe[A-Za-z]+Error$/],
    [e.code, /^[a-z][a-z0-9_]{1,70}$/],
    [e.param, /^[a-z][a-z0-9_\[\].]{1,100}$/],
    [e.requestId, /^req_[a-zA-Z0-9]+$/]
   ].filter(([value, pattern])=>typeof value==='string'&&pattern.test(value))
    .map(([value])=>value).join(' · ')
   console.error('Falha do checkout',details||e.name)
   return send(502,{error:'Não foi possível concluir esta operação. Tente novamente em instantes.'})
  }
 })
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const port=Number(env.PORT||8080)
 const originUrl=httpsUrl(siteOrigin)
 const invalid=[]
 if(!originUrl||originUrl.origin!==siteOrigin)invalid.push('APP_ORIGIN (origem HTTPS)')
 if(!client)invalid.push('STRIPE_PUBLISHABLE_KEY e STRIPE_SECRET_KEY (produção)')
 if(!/^whsec_\w+$/.test(signedWebhook))invalid.push('STRIPE_WEBHOOK_SECRET')
 if(!httpsUrl(deliveryUrl)||!deliveryToken)invalid.push('DELIVERY_WEBHOOK_URL e DELIVERY_WEBHOOK_TOKEN')
 if(!Number.isInteger(port)||port<1||port>65535)invalid.push('PORT')
 for(const item of Object.values(catalog))if(item.price&&!/^price_\w+$/.test(item.price))invalid.push('IDs dos preços da Stripe')
 if(invalid.length){
  console.error('Configuração incompleta:',invalid.join(', '))
  process.exitCode=1
 }else{
  server().listen(port,env.BIND_HOST||'0.0.0.0',()=>console.log('Stripe em produção. Porta',port))
 }
}
