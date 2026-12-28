type Plan = 'basic' | 'premium'
type Checkout = { destroy(): void; mount(element: HTMLElement): void }
type StripeClient = { createEmbeddedCheckoutPage(options: {clientSecret: string; onComplete(): void}): Promise<Checkout> }
type Session = {id: string; publicKey: string; clientSecret: string}
type SessionStatus = {paid: boolean; expired: boolean}
declare global { interface Window { Stripe?: (key: string) => StripeClient } }
export function wireCheckout(box: HTMLDialogElement, params: Record<string, string>){
const notice=box.querySelector<HTMLElement>('#notice')!
const mount=box.querySelector<HTMLElement>('#checkout')!
let version=0
let checkout: Checkout | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let loading: Promise<void> | null = null
function clear(){
 version++
 clearTimeout(timer)
 checkout?.destroy()
 checkout=null
 mount.replaceChildren()
}
function sdk(){
 if(window.Stripe)return Promise.resolve()
 if(!loading)loading=new Promise<void>((resolve,reject)=>{
  const tag=document.createElement('script')
  tag.src='https://js.stripe.com/endive/stripe.js'
  tag.onload=()=>resolve()
  tag.onerror=()=>{loading=null;reject(Error())}
  document.head.append(tag)
 })
 return loading
}
function errorText(e: unknown): string | undefined {
 return e instanceof Error && 'info' in e && typeof e.info === 'string' ? e.info : undefined
}
async function api<T>(route: 'session' | 'status',body: object): Promise<T>{
 const config=await fetch(new URL('checkout-config.json',document.baseURI),{cache:'no-store'})
 const serverOrigin: unknown=config.ok?(await config.json()).apiOrigin:null
 if(typeof serverOrigin!=='string'){
  throw Object.assign(Error(),{info:'O pagamento ainda está sendo configurado.'})
 }
 const r=await fetch(serverOrigin+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)})
 const json=await r.json()
 if(!r.ok)throw Object.assign(Error(),{info:json.error})
 return json as T
}
function message(text: string,action?: (() => void) | null,label=""){
 notice.hidden=false
 notice.replaceChildren(document.createTextNode(text))
 if(action){
  const btn=document.createElement('button')
  btn.className='main'
  btn.textContent=label
  btn.onclick=action
  notice.append(btn)
 }
}
async function status(id: string,v: number,plan: Plan,n=0){
 if(v!==version)return
 checkout?.destroy()
 checkout=null
 message('Conferindo o pagamento com a Stripe…')
 try{
  const result=await api<SessionStatus>('status',{id})
  if(v!==version)return
  if(result.paid)return message('Pagamento confirmado pela Stripe. Seu acesso será enviado para o número informado.')
  if(result.expired)return message('A sessão expirou.',()=>start(plan),'Reiniciar')
  message('Aguardando confirmação da Stripe. Não repita o pagamento.',n>=10?()=>status(id,v,plan):null,'Consultar novamente')
  if(n<10)timer=setTimeout(()=>status(id,v,plan,n+1),3000)
 }catch{if(v===version)message('Confirmação indisponível. Confira o status antes de tentar pagar novamente.',()=>status(id,v,plan),'Consultar status')}
}
async function start(p: Plan){
 clear()
 const v=version
 box.querySelector('#heading')!.textContent=p==='basic'?'Básico · R$ 10,00':'Premium · R$ 16,90'
 if(!box.open)box.showModal()
 box.scrollTop=0
 message('Preparando o checkout seguro…')
 try{
  const session=await api<Session>('session',{plan:p,tracking:params})
  if(v!==version)return
  await sdk()
  if(v!==version)return
  const stripe=window.Stripe!(session.publicKey)
  const ui=await stripe.createEmbeddedCheckoutPage({clientSecret:session.clientSecret,onComplete:()=>status(session.id,v,p)})
  if(v!==version){ui.destroy();return}
  checkout=ui
  notice.hidden=true
  ui.mount(mount)
 }catch(e){
  if(v===version)message(errorText(e)||'Não foi possível carregar o checkout. Verifique sua conexão e tente novamente.',()=>start(p),'Tentar novamente')
 }
}
box.addEventListener('close',clear)
document.querySelector<HTMLButtonElement>('#buy')!.onclick=()=>start('basic')
document.querySelector<HTMLButtonElement>('#buy2')!.onclick=()=>start('premium')
}
