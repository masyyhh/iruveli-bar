import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore,submitOrder} from './store.js';
import {businessDay,report,csv,staffActivity,staffTrends} from './reports.js';
const employee={number:'1001',name:'Test Employee'};
function order(db,paymentMethod='Cash at collection'){const o=submitOrder(db,employee,{requestId:crypto.randomUUID(),items:[{id:1,quantity:1}],note:'',paymentMethod});db.prepare("UPDATE orders SET status='Preparing' WHERE id=?").run(o.id);return o;}
function event(db,o,action,at){db.prepare('INSERT INTO payment_events(order_id,employee_number,employee_name,method,amount,action,actor_username,actor_name,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(o.id,o.employee_number,o.employee_name,o.payment_method,action==='Paid'?o.total:-o.total,action,'chef_ahmed','Ahmed',at);}
test('cash reconciliation uses payment time with Maldives midnight boundaries and signed reversals',()=>{const db=createStore(':memory:');const o=order(db);event(db,o,'Paid','2026-12-01T18:59:59.999Z');event(db,o,'Paid','2026-12-01T19:00:00.000Z');event(db,o,'Unpaid','2026-12-02T18:59:59.999Z');event(db,o,'Paid','2026-12-02T19:00:00.000Z');const r=report(db,'2026-12-02','2026-12');assert.equal(r.cash.events.length,2);assert.equal(r.cash.collected,300);assert.equal(r.cash.reversed,300);assert.equal(r.cash.net,0);assert.equal(businessDay('2026-12-01T19:00:00Z'),'2026-12-02');db.close();});
test('monthly report includes all orders, groups employees and excludes cash without applying allowances',()=>{const db=createStore(':memory:');for(let i=0;i<205;i++){const o=order(db,'Salary deduction');db.prepare('UPDATE orders SET created_at=?,payment_status=? WHERE id=?').run(i===0?'2026-11-30T18:59:59Z':'2026-11-30T19:00:00Z',i===1?'Paid':'Unpaid',o.id);}order(db);const r=report(db,'2026-12-01','2026-12');assert.equal(r.salary.employees.length,1);assert.equal(r.salary.employees[0].orders,204);assert.equal(r.salary.gross,204*300);assert.equal(r.salary.settled,300);assert.equal(r.salary.outstanding,203*300);db.close();});
test('invalid report dates are rejected and CSV escapes formulas and quotes',()=>{const db=createStore(':memory:');for(const date of ['2026-02-30','invalid','2026-13-01'])assert.throws(()=>report(db,date,'2026-12'));assert.throws(()=>report(db,'2026-12-01','2026-13'));assert.equal(csv([['=SUM(A1)','a"b','Hello, world']]),'\uFEFF"\'=SUM(A1)","a""b","Hello, world"');db.close();});
test('staff spending includes all orders in the Maldives month, including collected orders',()=>{
 const db=createStore(':memory:');
 try{
  const update=db.prepare('UPDATE orders SET created_at=?,payment_status=?,status=? WHERE id=?');
  update.run('2026-11-30T18:59:59.999Z','Paid','Collected',order(db).id);
  for(let i=0;i<51;i++){
   const item=order(db,i===0?'Cash at collection':'Salary deduction');
   update.run('2026-11-30T19:00:00.000Z',i===0?'Paid':'Unpaid','Collected',item.id);
  }
  update.run('2026-12-31T19:00:00.000Z','Paid','Collected',order(db).id);
  const activity=staffActivity(db,employee.number,'2026-12');
  assert.equal(activity.orders.length,51);
  assert.deepEqual(activity.summary,{total:15300,paid:300,outstanding:15000});
  assert.deepEqual(activity.methods,{cash:{total:300,paid:300,outstanding:0},salary:{total:15000,paid:0,outstanding:15000}});
  const trends=staffTrends(db,employee.number,'2026-12');
  assert.equal(trends.length,12);
  assert.deepEqual(trends[0],{month:'2026-01',cash:0,salary:0,salaryPending:0});
  assert.deepEqual({...trends[10]},{month:'2026-11',cash:300,salary:0,salaryPending:0});
  assert.deepEqual({...trends[11]},{month:'2026-12',cash:300,salary:15000,salaryPending:15000});
 }finally{db.close();}
});

test('rejected orders do not add employee debt or salary deductions; pending approval is excluded from payroll',()=>{
 const db=createStore(':memory:');
 try{
  const accepted=order(db,'Salary deduction');
  const rejected=order(db,'Salary deduction');
  const pending=order(db,'Salary deduction');
  db.prepare("UPDATE orders SET status='Rejected' WHERE id=?").run(rejected.id);
  db.prepare("UPDATE orders SET status='Awaiting approval' WHERE id=?").run(pending.id);
  const month=businessDay().slice(0,7);
  assert.equal(staffActivity(db,employee.number,month).summary.total,accepted.total+pending.total);
  assert.equal(staffTrends(db,employee.number,month).at(-1).salary,accepted.total+pending.total);
  assert.equal(report(db,businessDay(),month).salary.gross,accepted.total);
 }finally{db.close();}
});
