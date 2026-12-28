import {test} from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import {mkdtemp, readdir} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.ORDERS_DIR=await mkdtemp(join(tmpdir(),'album-stripe-'))
const {server,valid,payload}=await import('./server.mjs')
import {rm} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
const sdk=new Stripe('sk_test_fake')
const secret='whsec_example'
const id='cs_live_'+randomUUID().replaceAll('-','')
const base={id,mode:'payment',payment_status:'unpaid',livemode:true,currency:'brl',client_secret:'mock',amount_total:1000,metadata:payload('basic').metadata}
test('catálogo e modo incorporado',()=>{
 for(const [plan,amount] of [['basic',1000],['premium',1690]]){
  const p=payload(plan)
  assert.equal(p.ui_mode,'embedded_page')
  assert.equal(p.redirect_on_completion,'never')
  assert.equal(Object.hasOwn(p,'payment_method_types'),false)
  if(!p.line_items[0].price)assert.equal(p.line_items[0].price_data.unit_amount,amount)
  assert.ok(valid({...base,metadata:p.metadata,amount_total:amount}))
 }
 for(const change of [{currency:'usd'},{amount_total:999},{livemode:false},{metadata:{}}])assert.ok(!valid({...base,...change}))
})
test('servidor, status, webhook e idempotência',async t=>{
 const fake={checkout:{sessions:{create:async()=>base,retrieve:async()=>base}},webhooks:sdk.webhooks}
 const deliveries=[]
 const url='http://127.0.0.1:18427'
 const app=server(fake,'pk_live_fake',secret,{origin:url,deliver:async order=>{deliveries.push(order)}})
 await new Promise(resolve=>app.listen(18427,'127.0.0.1',resolve))
 t.after(async()=>{app.close();await rm(process.env.ORDERS_DIR,{recursive:true,force:true})})
 const post=(path,data,sig='')=>fetch(url+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:url,'Stripe-Signature':sig},body:JSON.stringify(data)})
 assert.equal((await fetch(url+'/.env')).status,404)
 assert.equal((await fetch(url+'/checkout-config.json')).status,200)
 const preflight=await fetch(url+'/api/session',{method:'OPTIONS',headers:{Origin:url,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Content-Type'}})
 assert.equal(preflight.status,204)
 assert.equal(preflight.headers.get('access-control-allow-origin'),url)
 const foreign=await fetch(url+'/api/session',{method:'OPTIONS',headers:{Origin:'https://outra-origem.example'}})
 assert.equal(foreign.status,403)
 assert.equal(foreign.headers.get('access-control-allow-origin'),null)
 assert.equal((await post('session',{plan:'other'})).status,400)
 assert.equal((await post('session',{plan:'basic',amount:1})).status,200)
 assert.equal((await (await post('status',{id})).json()).paid,false)
 const event={type:'checkout.session.completed',data:{object:{...base,payment_status:'paid',customer_details:{phone:'+5511999999999'}}}}
 assert.equal((await post('webhook',event,'invalid')).status,400)
 const sig=sdk.webhooks.generateTestHeaderString({payload:JSON.stringify(event),secret})
 for(let i=0;i<2;i++)assert.equal((await post('webhook',event,sig)).status,200)
 assert.equal(deliveries.length,1)
 assert.equal(deliveries[0].amount,1000)
 assert.equal((await readdir(process.env.ORDERS_DIR)).length,1)
})
