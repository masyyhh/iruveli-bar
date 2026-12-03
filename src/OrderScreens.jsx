import React,{useEffect,useState,useRef} from 'react';
import {CookingPot,Clock3,Bell,PackageCheck,XCircle,Volume2,VolumeX,Check} from 'lucide-react';
import {orderStates,orderLabel,orderReference,terminalOrder} from '../shared/orders.js';
import {TelegramOutbox} from './AccountScreens';

export function Order({order:o,money,admin,update,role,history}){
 const [busy,setBusy]=useState(false),[rejecting,setRejecting]=useState(false),[reason,setReason]=useState('');
 const [error,setError]=useState('');
 const index=orderStates.indexOf(o.status),next=orderStates[index+1];
 async function act(data){
  setBusy(true);setError('');
  try{await update(o.id,{...data,...(data.status?{expectedVersion:o.version}:{})});setRejecting(false);setReason('');}
  catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const itemCount=o.items.reduce((sum,item)=>sum+item.quantity,0);
 const rejected=o.status==='Rejected';
 const StatusIcon={ 'Awaiting approval':Clock3,Preparing:CookingPot,Ready:Bell,Collected:PackageCheck,Rejected:XCircle }[o.status]||Clock3;
 const statusHint={
  'Awaiting approval':admin?'Review the items, then approve or reject.':'The counter is reviewing your order.',
  Preparing:admin?'When everything is prepared, let the employee know.':'Your order is being prepared.',
  Ready:admin?'Keep this order open until it is handed over.':'Your order is ready. Please collect it at the bar.',
  Collected:'Collected and completed.',Rejected:o.rejection_reason,
 }[o.status];
 return <article className={'order-card'+(rejected?' rejected-order':'')}>
  <div className="order-heading"><div><strong>Order {orderReference(o.id)}</strong><p>{o.employee_name} · ER no. {o.employee_number}</p></div>
   <span className={'status '+(rejected?'rejected':o.status==='Awaiting approval'?'received':o.status.toLowerCase())}>{orderLabel(o.status)}</span></div>
  <div className={'order-status-note '+(rejected?'is-rejected':o.status==='Ready'?'is-ready':'')}><StatusIcon size={19}/><p>{statusHint}</p></div>
  <div className="order-items-label">{itemCount} {itemCount===1?'item':'items'}</div>
  {o.items.map(x=><div className="order-item" key={x.id}><span className="order-item-name"><span className="order-quantity">{x.quantity}×</span>{x.name}</span><strong>{money(x.price*x.quantity)}</strong></div>)}
  {o.note&&<p className="order-note">Note: {o.note}</p>}
  <div className="order-meta"><span>{new Date(o.created_at).toLocaleString([], {timeZone:'Indian/Maldives',dateStyle:'medium',timeStyle:'short'})}</span><strong>{money(o.total)}</strong></div>
  <div className="payment-line"><span>{o.payment_method} · <strong>{rejected?'Not charged':o.payment_status}</strong></span>
   {admin&&o.status!=='Rejected'&&(o.status!=='Awaiting approval'||o.payment_status==='Paid')&&(role==='admin'||(o.payment_method==='Cash at collection'&&o.payment_status==='Unpaid'))&&
    <button className="text-button" disabled={busy} onClick={()=>act({payment_status:o.payment_status==='Paid'?'Unpaid':'Paid'})}>Mark {o.payment_status==='Paid'?'unpaid':'paid'}</button>}</div>
  {o.paid_at&&<p className="payment-audit">Paid: {o.paid_by} · {new Date(o.paid_at).toLocaleString('en-GB',{timeZone:'Indian/Maldives'})} (Maldives)</p>}
  {admin&&<button className="text-button" onClick={()=>history(o.id)}>Payment history</button>}
  {error&&<p className="error" role="alert">{error}</p>}
  {admin&&o.status==='Awaiting approval'&&<div className="decision-actions">
   <button className="primary" disabled={busy} onClick={()=>act({status:'Preparing'})}><Check size={16}/>{busy?'Saving…':'Approve order'}</button>
   <button className="secondary danger-text" disabled={busy} onClick={()=>setRejecting(!rejecting)}><XCircle size={16}/> Reject</button>
  </div>}
  {admin&&rejecting&&o.status==='Awaiting approval'&&<form className="rejection-form" onSubmit={e=>{e.preventDefault();act({status:'Rejected',rejectionReason:reason});}}>
   <label>Rejection reason<select value={['Item unavailable','Counter closed'].includes(reason)?reason:'Other'} onChange={e=>setReason(e.target.value==='Other'?'':e.target.value)}>
    <option>Other</option><option>Item unavailable</option><option>Counter closed</option></select></label>
   <label>Message to employee<textarea required maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} rows={3}/></label>
   <p>This reason will be sent to the employee.</p>
   <div className="button-row"><button className="primary" disabled={busy||!reason.trim()}>Confirm rejection</button><button className="secondary" type="button" disabled={busy} onClick={()=>setRejecting(false)}>Cancel</button></div>
  </form>}
  {admin&&!['Awaiting approval','Rejected'].includes(o.status)&&next&&<button className="primary full order-next-action" disabled={busy} onClick={()=>act({status:next})}>
   {next==='Ready'?<Bell size={17}/>:<PackageCheck size={17}/>}{busy?'Saving…':next==='Ready'?'Ready to collect':'Confirm collected'}</button>}

 </article>;
}

export function LinkedOrder({id,api,onClose,...props}){
 const [order,setOrder]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  let cancelled=false;
  setOrder(null);setError('');
  const refresh=()=>api('/orders/'+id).then(data=>{if(!cancelled){setOrder(data);setError('');}}).catch(e=>{if(!cancelled)setError(e.message);});
  refresh();const timer=setInterval(refresh,5000);
  return()=>{cancelled=true;clearInterval(timer);};
 },[id,api]);
 async function update(...args){await props.update(...args);setOrder(await api('/orders/'+id));}
 return <section className="linked-order" aria-label="Linked order">
  <div className="section-heading"><h2>Order {orderReference(id)}</h2><button className="secondary" onClick={onClose}>Close order</button></div>
  {error&&<p className="error" role="alert">{error}</p>}
  {!error&&!order&&<p role="status">Loading order…</p>}
  {order&&<Order {...props} update={update} order={order} api={api}/>}
 </section>;
}

export function CounterDashboard({orders,money,update,role,history,api,telegramMode,linkedId,onCloseLink}){
 const [tab,setTab]=useState('active'),[sound,setSound]=useState(false),[interacting,setInteracting]=useState(false),[displayIds,setDisplayIds]=useState(()=>orders.map(o=>o.id));
 const audio=useRef(null),lastSeen=useRef(null);
 useEffect(()=>{if(!interacting)setDisplayIds(orders.map(o=>o.id));},[orders,interacting]);
 useEffect(()=>{
  const newest=Math.max(0,...orders.map(o=>o.id));
  if(lastSeen.current!==null&&newest>lastSeen.current&&sound&&audio.current?.state==='running'){
   const ctx=audio.current,osc=ctx.createOscillator(),gain=ctx.createGain();
   osc.connect(gain);gain.connect(ctx.destination);osc.frequency.value=740;
   gain.gain.setValueAtTime(.08,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.25);
   osc.start();osc.stop(ctx.currentTime+.25);
  }
  lastSeen.current=newest;
 },[orders,sound]);
 useEffect(()=>()=>{audio.current?.close();},[]);
 async function toggleSound(){
  if(sound){setSound(false);return;}
  try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
   if(!audio.current)audio.current=new Audio();await audio.current.resume();setSound(true);
  }catch{}
 }
 const newCount=orders.filter(o=>!displayIds.includes(o.id)).length;
 const tabs=[['active','All active'],['Awaiting approval','Awaiting approval'],['Preparing','Preparing'],['Ready','Ready to collect'],['history','History']];
 const sorted=orders.filter(o=>!interacting||displayIds.includes(o.id)).sort((a,b)=>b.id-a.id);
 const visible=sorted.filter(o=>tab==='active'?!terminalOrder(o.status):tab==='history'?terminalOrder(o.status):o.status===tab);
 const props={money,admin:true,update,role,history,api};
 return <section className="workspace counter-workspace"><div className="counter-heading"><div><p className="eyebrow green">ORDERS & PICKUP</p><h1>Counter dashboard</h1><p className="subtitle">Review, prepare, and hand over. New orders appear first.</p></div>
  <button className={'sound-toggle'+(sound?' enabled':'')} aria-pressed={sound} onClick={toggleSound}>{sound?<Volume2 size={17}/>:<VolumeX size={17}/>}<span>Sound {sound?'on':'off'}</span></button></div>
  {interacting&&newCount>0&&<p role="status">{newCount} new order(s) waiting. <button className="text-button" onClick={()=>setInteracting(false)}>Show newest orders</button></p>}
  {linkedId&&<LinkedOrder key={linkedId} id={linkedId} {...props} onClose={onCloseLink}/>}
  <div className="stats">{orderStates.slice(0,3).map(status=><div key={status}><span>{orderLabel(status)}</span><strong>{orders.filter(o=>o.status===status).length}</strong></div>)}</div>
  <div className="order-tabs" role="tablist" aria-label="Order status">{tabs.map(([id,label])=><button key={id} id={'tab-'+id.replaceAll(' ','-')} role="tab" aria-selected={tab===id} aria-controls="counter-orders" className={tab===id?'selected':''} onClick={()=>setTab(id)}>
   {label} <span>{sorted.filter(o=>id==='active'?!terminalOrder(o.status):id==='history'?terminalOrder(o.status):o.status===id).length}</span></button>)}</div>
  <div id="counter-orders" onFocusCapture={()=>setInteracting(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setInteracting(false);}} role="tabpanel" aria-labelledby={'tab-'+tab.replaceAll(' ','-')}>
   {visible.length===0?<div className="large-empty"><CookingPot size={42}/><h3>No orders in this view.</h3><p>New orders appear at the top automatically.</p></div>:
    <div className="order-list">{visible.map(o=><Order key={o.id} {...props} order={o}/>)}</div>}
  </div>
  <p className="counter-footnote">Updates automatically every 5 seconds.</p>
  {role==='admin'&&telegramMode&&telegramMode!=='off'&&<TelegramOutbox api={api} mode={telegramMode}/>}
 </section>;
}
