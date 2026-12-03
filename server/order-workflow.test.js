import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore,submitOrder} from './store.js';
import {transitionOrder} from './order-workflow.js';
const actor={username:'counter_1',name:'Counter One'};
function newOrder(db){return submitOrder(db,{number:'2001',name:'Ahmed'},{requestId:crypto.randomUUID(),items:[{id:1,quantity:1}],note:'',paymentMethod:'Cash at collection'});}

test('approval, ready, collection and audit are forward-only; stale decisions cannot change the winner',()=>{
 const db=createStore(':memory:');
 try{
  let order=newOrder(db);assert.equal(order.status,'Awaiting approval');
  assert.throws(()=>transitionOrder(db,order,{status:'Preparing'},actor));
  assert.throws(()=>transitionOrder(db,order,{status:'Ready',expectedVersion:0},actor));
  order=transitionOrder(db,order,{status:'Preparing',expectedVersion:0},actor);
  assert.throws(()=>transitionOrder(db,order,{status:'Rejected',expectedVersion:0,rejectionReason:'Closed'},actor),error=>error.status===409);
  const repeated=transitionOrder(db,order,{status:'Preparing',expectedVersion:1},actor);assert.equal(repeated.version,1);
  order=transitionOrder(db,order,{status:'Ready',expectedVersion:1},actor);
  order=transitionOrder(db,order,{status:'Collected',expectedVersion:2},actor);
  assert.throws(()=>transitionOrder(db,order,{status:'Preparing',expectedVersion:3},actor));
  const events=db.prepare('SELECT * FROM order_events WHERE order_id=? ORDER BY id').all(order.id);
  assert.deepEqual(events.map(event=>event.to_status),['Preparing','Ready','Collected']);
  assert.ok(events.every(event=>event.actor_username===actor.username&&event.actor_name===actor.name&&Number.isFinite(Date.parse(event.created_at))));
 }finally{db.close();}
});

test('rejection requires a reason, is final, and cannot silently abandon a recorded payment',()=>{
 const db=createStore(':memory:');
 try{
  const order=newOrder(db);
  for(const rejectionReason of ['', ' ', 'x'.repeat(301),null])assert.throws(()=>transitionOrder(db,order,{status:'Rejected',expectedVersion:0,rejectionReason},actor));
  assert.throws(()=>transitionOrder(db,{...order,payment_status:'Paid'},{status:'Rejected',expectedVersion:0,rejectionReason:'Sold out'},actor));
  const rejected=transitionOrder(db,order,{status:'Rejected',expectedVersion:0,rejectionReason:' Sold out '},actor);
  assert.equal(rejected.rejection_reason,'Sold out');
  assert.throws(()=>transitionOrder(db,rejected,{status:'Preparing',expectedVersion:1},actor));
  assert.equal(db.prepare('SELECT count(*) AS n FROM order_events').get().n,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM payment_events').get().n,0);
 }finally{db.close();}
});
