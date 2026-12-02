import assert from 'node:assert/strict';
import test from 'node:test';
import {createStore,submitOrder} from './store.js';
import {createTelegram,telegramConfig} from './telegram.js';

test('live Telegram worker targets opted-in staff, retries rate limits, and skips preview jobs', async()=>{
 const db=createStore(':memory:',true);
 try {
  const body={items:[{id:1,quantity:1}],note:'',paymentMethod:'Cash at collection'};
  const order=number=>submitOrder(db,{number,name:'Test'},{...body,requestId:crypto.randomUUID()});
  const preview=createTelegram(db,telegramConfig({TELEGRAM_MODE:'preview'}));
  preview.received(order('1001'));
  const config=telegramConfig({TELEGRAM_MODE:'live',TELEGRAM_BOT_TOKEN:'123:fake-token',
   TELEGRAM_STAFF_CHATS:'{"1001":"12345"}',TELEGRAM_CHEF_CHAT:'-54321'});
  const calls=[];
  const telegram=createTelegram(db,config,async(url,request)=>{
   assert.equal(new URL(url).hostname,'api.telegram.org');
   calls.push(JSON.parse(request.body));
   return calls.length===1?new Response(JSON.stringify({ok:false,error_code:429,parameters:{retry_after:30}}),{status:429}):
    new Response(JSON.stringify({ok:true}));
  });
  telegram.received(order('other'));
  const eligible=order('1001');
  telegram.received(eligible);
  const firstAttempt=Date.now();
  await telegram.deliver();
  assert.deepEqual(calls.map(message=>message.chat_id),['12345','-54321']);
  assert.ok(calls.every(message=>message.protect_content&&!message.text.includes('Test')));
  const queued=db.prepare("SELECT * FROM telegram_outbox WHERE state='queued'").get();
  assert.equal(queued.event,'confirmation');
  assert.equal(queued.attempts,1);
  assert.ok(queued.next_attempt_at>=firstAttempt+30000);
  db.prepare("UPDATE telegram_outbox SET next_attempt_at=0 WHERE state='queued'").run();
  telegram.ready(eligible);
  telegram.ready(eligible);
  await telegram.deliver();
  assert.deepEqual(calls.map(message=>message.chat_id),['12345','-54321','12345','12345']);
  assert.match(calls.at(-1).text,/ready/);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM telegram_outbox WHERE state='sent'").get().count,3);
 } finally {db.close();}
});
