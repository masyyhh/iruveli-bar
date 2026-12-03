import {orderReference} from '../shared/orders.js';

export function telegramConfig(env) {
 const mode=env.TELEGRAM_MODE||'off';
 if(!['off','preview','live'].includes(mode))throw new Error('Choose TELEGRAM_MODE=off, preview or live.');
 const base=env.APP_URL||env.RENDER_EXTERNAL_URL||(!env.NODE_ENV||env.NODE_ENV!=='production'?'http://127.0.0.1:'+(env.PORT||3001):'');
 let appUrl='';
 if(base){
  let url;try{url=new URL(base);}catch{throw new Error('APP_URL must be an absolute app URL.');}
  if(url.origin.length>512||!['http:','https:'].includes(url.protocol)||url.username||url.password||
     (url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw new Error('Use an HTTPS APP_URL (HTTP is allowed for localhost).');
  appUrl=url.origin;
 }
 const config={mode,appUrl,staffChats:new Map(),chefChat:'',token:''};
 if(mode!=='live')return config;
 if(!appUrl)throw new Error('Set APP_URL to your public HTTPS URL for Telegram order links.');
 let staff;
 try{staff=JSON.parse(env.TELEGRAM_STAFF_CHATS||'{}');}catch{throw new Error('TELEGRAM_STAFF_CHATS must be a JSON object.');}
 if(!staff||typeof staff!=='object'||Array.isArray(staff))throw new Error('TELEGRAM_STAFF_CHATS must be a JSON object.');
 for(const [number,chat]of Object.entries(staff)){
  if(!/^[-\w]{1,30}$/.test(number)||typeof chat!=='string'||!/^[1-9]\d{0,15}$/.test(chat))throw new Error('Map employee numbers to private Telegram chat IDs written as strings.');
  config.staffChats.set(number,chat);
 }
 if(new Set(config.staffChats.values()).size!==config.staffChats.size)throw new Error('Each employee must use a separate private Telegram chat.');
 config.chefChat=env.TELEGRAM_CHEF_CHAT||'';config.token=env.TELEGRAM_BOT_TOKEN||'';
 if(!/^\d+:[A-Za-z0-9_-]+$/.test(config.token)||!/^-?[1-9]\d{0,15}$/.test(config.chefChat)||[...config.staffChats.values()].includes(config.chefChat))throw new Error('Telegram live mode requires a bot token and a separate counter chat ID.');
 return config;
}

export function createTelegram(db,config,fetchMessage=fetch){
 const preview=config.mode==='preview';
 const insert=db.prepare(`INSERT INTO telegram_outbox(order_id,event,mode,chat_id,message,state,next_attempt_at)
  VALUES(?,?,?,?,?,?,?) ON CONFLICT(order_id,event) DO NOTHING`);
 const activeEmployee=db.prepare('SELECT active FROM employees WHERE number=?');
 const staffChat=number=>preview?'preview-staff':config.staffChats.get(number);
 const counterChat=()=>preview?'preview-kitchen':config.chefChat;
 const enqueue=(order,event,chat,message)=>{
  if(config.mode!=='off'&&chat)insert.run(order.id,event,config.mode,chat,message,preview?'preview':'queued',Date.now());
 };
 const link=(order,portal)=>config.appUrl?`${config.appUrl}/${portal}?order=${order.id}`:'';
 function received(order){
  if(config.mode==='off')return order;
  const ref=orderReference(order.id),items=JSON.parse(order.items);
  enqueue(order,'confirmation',staffChat(order.employee_number),`Order submitted—waiting for counter approval.\nSun Siyam Iru Veli order ${ref}.\n${link(order,'employee')}`);
  const details=[`New order ${ref}`,`Name: ${order.employee_name}`,`ER no.: ${order.employee_number}`,
   ...items.map(item=>`${item.quantity} × ${item.name}`),order.note?`Note: ${order.note}`:'',
   `Payment: ${order.payment_method}`].filter(Boolean).join('\n');
  // Split unusually long item lists into bounded messages without losing items.
  // Each part has a unique event key, so repeat submissions cannot duplicate it.
  const chunks=[];let chunk='';
  for(const char of details){if(chunk.length+char.length>3000){chunks.push(chunk);chunk='';}chunk+=char;}
  if(chunk)chunks.push(chunk);
  chunks.forEach((text,index)=>enqueue(order,index===0?'kitchen':`kitchen-${index+1}`,counterChat(),`${text}\nOpen order: ${link(order,'counter')}`));
  const status=preview?'Telegram preview':'Telegram queued';
  db.prepare('UPDATE orders SET notification_status=? WHERE id=?').run(status,order.id);
  return {...order,notification_status:status};
 }
 function changed(order){
  const ref=orderReference(order.id);
  if(order.status==='Preparing')enqueue(order,'preparing',staffChat(order.employee_number),`Your order ${ref} has been approved and is being prepared.`);
  if(order.status==='Rejected')enqueue(order,'rejected',staffChat(order.employee_number),`Your order ${ref} was rejected.\nReason: ${order.rejection_reason}`);
  if(order.status==='Ready')enqueue(order,'pickup',staffChat(order.employee_number),`Your order ${ref} is ready to collect. Please collect it at the bar.`);
 }
 const isCounter=event=>event==='kitchen'||event.startsWith('kitchen-');
 function recipient(job){return isCounter(job.event)?counterChat():staffChat(job.employee_number);}
 function retry(id){
  const job=db.prepare('SELECT q.*,o.employee_number FROM telegram_outbox q JOIN orders o ON o.id=q.order_id WHERE q.id=?').get(id);
  if(!job)throw Object.assign(new Error('Notification not found.'),{status:404});
  if(job.mode!=='live'||config.mode!=='live'||job.state!=='failed')throw Object.assign(new Error('Only failed live messages can be retried.'),{status:409});
  if(recipient(job)!==job.chat_id||(!isCounter(job.event)&&!activeEmployee.get(job.employee_number)?.active))throw Object.assign(new Error('The recipient changed or is inactive. Check Telegram settings before retrying.'),{status:409});
  const result=db.prepare("UPDATE telegram_outbox SET state='queued',attempts=0,last_error='',next_attempt_at=? WHERE id=? AND state='failed'").run(Date.now(),job.id);
  if(!result.changes)throw Object.assign(new Error('This message has already changed. Refresh its status.'),{status:409});
 }
 let running=false;
 async function deliver(){
  if(config.mode!=='live'||running)return;
  running=true;
  try{
   const jobs=db.prepare(`SELECT q.*,o.employee_number FROM telegram_outbox q JOIN orders o ON o.id=q.order_id
    WHERE q.mode='live' AND q.state='queued' AND q.next_attempt_at<=? ORDER BY q.id LIMIT 20`).all(Date.now());
   const finish=db.prepare('UPDATE telegram_outbox SET state=?,attempts=?,next_attempt_at=?,last_error=? WHERE id=?');
   for(const job of jobs){
    if(recipient(job)!==job.chat_id||(!isCounter(job.event)&&!activeEmployee.get(job.employee_number)?.active)){
     finish.run('skipped',job.attempts,Date.now(),'Recipient changed or inactive',job.id);continue;
    }
    let shouldRetry=true,retryAfter=0,error='Connection failed or timed out';
    try{
     const response=await fetchMessage('https://api.telegram.org/bot'+config.token+'/sendMessage',{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
      body:JSON.stringify({chat_id:job.chat_id,text:job.message,protect_content:true}),
     });
     const result=await response.json();
     if(response.ok&&result.ok===true){finish.run('sent',job.attempts+1,Date.now(),'',job.id);continue;}
     const code=result.error_code||response.status;
     shouldRetry=code===429||code>=500;retryAfter=Number(result.parameters?.retry_after)||0;
     error=code===401?'Bot token rejected':code===403?'Bot blocked or cannot access chat':code===400?'Check chat ID and bot access':code===429?'Telegram rate limit; retry scheduled':'Telegram temporarily unavailable';
    }catch{}
    const attempts=job.attempts+1,delay=Math.max(5*2**attempts,retryAfter)*1000;
    finish.run(shouldRetry&&attempts<5?'queued':'failed',attempts,Date.now()+delay,error,job.id);
   }
  }finally{running=false;}
 }
 return {received,changed,ready:order=>changed({...order,status:'Ready'}),deliver,retry};
}
