import assert from 'node:assert/strict';
import test from 'node:test';
import {createStore,submitOrder} from './store.js';
import {createTelegram,telegramConfig} from './telegram.js';
const settings={TELEGRAM_MODE:'live',APP_URL:'https://example.com',TELEGRAM_BOT_TOKEN:'123:fake-token',TELEGRAM_STAFF_CHATS:'{"1001":"12345"}',TELEGRAM_CHEF_CHAT:'-54321'};
const makeOrder=(db,number='1001',items=[{id:1,quantity:1}])=>submitOrder(db,{number,name:'Test Employee'},{items,note:'No sugar',paymentMethod:'Cash at collection',requestId:crypto.randomUUID()});

test('all orders alert the counter, including alcohol and staff without Telegram; connected staff receive lifecycle messages',async()=>{
 const db=createStore(':memory:',true);
 try{
  const calls=[],telegram=createTelegram(db,telegramConfig(settings),async(url,request)=>{
   assert.equal(new URL(url).hostname,'api.telegram.org');calls.push(JSON.parse(request.body));return new Response(JSON.stringify({ok:true}));
  });
  const gin=db.prepare("SELECT id FROM menu WHERE name='Beefeater'").get();
  const alcohol=makeOrder(db,'other',[{id:gin.id,quantity:2}]);
  telegram.received(alcohol);telegram.received(alcohol);
  const order=makeOrder(db);telegram.received(order);
  telegram.changed({...order,status:'Preparing'});telegram.changed({...order,status:'Ready'});telegram.changed({...order,status:'Ready'});
  await telegram.deliver();
  assert.deepEqual(calls.map(x=>x.chat_id),['-54321','12345','-54321','12345','12345']);
  assert.match(calls[0].text,/Name: Test Employee/);assert.match(calls[0].text,/ER no.: other/);
  assert.match(calls[0].text,/2 × Beefeater/);assert.match(calls[0].text,new RegExp('https://example.com/counter\\?order='+alcohol.id));
  assert.match(calls[1].text,/waiting for counter approval/);assert.match(calls[3].text,/approved.*prepared/);assert.match(calls[4].text,/ready to collect/);
  assert.ok(calls.every(x=>x.protect_content));
  const rejected=makeOrder(db);telegram.received(rejected);telegram.changed({...rejected,status:'Rejected',rejection_reason:'Counter closed'});
  await telegram.deliver();assert.match(calls.at(-1).text,/rejected[\s\S]*Counter closed/);
 }finally{db.close();}
});

test('worker retries rate limits and manual retries only resend failed messages without changing orders',async()=>{
 const db=createStore(':memory:',true);
 try{
  const order=makeOrder(db),calls=[];let failing=true;
  const telegram=createTelegram(db,telegramConfig(settings),async(url,request)=>{
   calls.push(JSON.parse(request.body));
   if(failing)return new Response(JSON.stringify({ok:false,error_code:429,parameters:{retry_after:30}}),{status:429});
   return new Response(JSON.stringify({ok:true}));
  });
  const preview=createTelegram(db,telegramConfig({TELEGRAM_MODE:'preview'}));preview.received(makeOrder(db));
  telegram.received(order);const started=Date.now();await telegram.deliver();
  let job=db.prepare("SELECT * FROM telegram_outbox WHERE mode='live' AND event='confirmation'").get();
  assert.equal(job.attempts,1);assert.ok(job.next_attempt_at>=started+30000);assert.equal(job.state,'queued');
  assert.throws(()=>telegram.retry(job.id));
  for(let i=0;i<4;i++){db.prepare("UPDATE telegram_outbox SET next_attempt_at=0 WHERE mode='live'").run();await telegram.deliver();}
  job=db.prepare('SELECT * FROM telegram_outbox WHERE id=?').get(job.id);assert.equal(job.state,'failed');assert.equal(job.attempts,5);
  const before=db.prepare('SELECT * FROM orders WHERE id=?').get(order.id);
  failing=false;telegram.retry(job.id);assert.throws(()=>telegram.retry(job.id));await telegram.deliver();
  assert.equal(db.prepare('SELECT state FROM telegram_outbox WHERE id=?').get(job.id).state,'sent');
  assert.deepEqual(db.prepare('SELECT * FROM orders WHERE id=?').get(order.id),before);
  assert.equal(db.prepare('SELECT count(*) AS n FROM payment_events').get().n,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM order_events').get().n,0);
  assert.throws(()=>telegram.retry(job.id));
 }finally{db.close();}
});

test('permanent failures and changed recipients are surfaced without exposing tokens',async()=>{
 const db=createStore(':memory:',true);
 try{
  const telegram=createTelegram(db,telegramConfig(settings),async()=>new Response(JSON.stringify({ok:false,error_code:403,description:'secret token'}),{status:403}));
  telegram.received(makeOrder(db));await telegram.deliver();
  const job=db.prepare("SELECT * FROM telegram_outbox WHERE event='confirmation'").get();
  assert.equal(job.state,'failed');assert.equal(job.last_error,'Bot blocked or cannot access chat');
  const changed=createTelegram(db,telegramConfig({...settings,TELEGRAM_STAFF_CHATS:'{"1001":"99999"}'}));
  assert.throws(()=>changed.retry(job.id),/recipient changed/i);
  db.prepare('UPDATE employees SET active=0 WHERE number=?').run('1001');assert.throws(()=>telegram.retry(job.id));
 }finally{db.close();}
});

test('live configuration requires a usable order-link origin and allows counter-only notifications',()=>{
 assert.equal(telegramConfig({...settings,TELEGRAM_STAFF_CHATS:'{}'}).staffChats.size,0);
 assert.equal(telegramConfig({...settings,APP_URL:'',RENDER_EXTERNAL_URL:'https://demo.onrender.com',NODE_ENV:'production'}).appUrl,'https://demo.onrender.com');
 assert.throws(()=>telegramConfig({...settings,APP_URL:'',NODE_ENV:'production',RENDER_EXTERNAL_URL:''}),/APP_URL/);
 for(const APP_URL of ['ftp://example.com','http://example.com','https://user:pass@example.com'])assert.throws(()=>telegramConfig({...settings,APP_URL}));
 assert.throws(()=>telegramConfig({...settings,TELEGRAM_STAFF_CHATS:'{"1001":"-123"}'}));
});

test('long counter alerts preserve all item details in bounded messages, each with the order link',()=>{
 const db=createStore(':memory:',true);
 try{
  const items=[];
  for(let i=0;i<40;i++){
   const name=String(i)+' '+('🫖'.repeat(40));
   const row=db.prepare("INSERT INTO menu(name,description,category,price,available) VALUES(?,'','Drinks',100,1)").run(name);
   items.push({id:Number(row.lastInsertRowid),quantity:1});
  }
  const order=makeOrder(db,'1001',items);
  const telegram=createTelegram(db,telegramConfig(settings));telegram.received(order);telegram.received(order);
  const jobs=db.prepare("SELECT * FROM telegram_outbox WHERE event LIKE 'kitchen%' ORDER BY id").all();
  assert.ok(jobs.length>1);assert.ok(jobs.every(job=>job.message.length<=4096&&job.message.includes('/counter?order='+order.id)));
  const contents=jobs.map(job=>job.message.replace(/\nOpen order:.*$/,'')).join('');
  for(const item of JSON.parse(order.items))assert.ok(contents.includes(item.name));
 }finally{db.close();}
});
