// Business-day cutoffs use Maldives time (UTC+05), independent of server timezone.
export const businessDay = (iso = new Date().toISOString()) => new Date(new Date(iso).getTime()+5*3600000).toISOString().slice(0,10);
function monthBounds(month){
 if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Choose a valid month.');
 const localStart=new Date(`${month}-01T00:00:00Z`);
 const start=new Date(localStart.getTime()-5*3600000).toISOString();
 localStart.setUTCMonth(localStart.getUTCMonth()+1);
 const end=new Date(localStart.getTime()-5*3600000).toISOString();
 return [start,end];
}
export function staffActivity(db,employeeNumber,month){
 const [start,end]=monthBounds(month);
 const orders=db.prepare(`SELECT * FROM orders WHERE employee_number=? AND created_at>=? AND created_at<?
  ORDER BY created_at DESC,id DESC`).all(employeeNumber,start,end);
 const summary={total:0,paid:0,outstanding:0};
 const methods={cash:{total:0,paid:0,outstanding:0},salary:{total:0,paid:0,outstanding:0}};
 for(const order of orders){
  if(order.status==='Rejected')continue;
  const method=order.payment_method==='Salary deduction'?methods.salary:methods.cash;
  const status=order.payment_status==='Paid'?'paid':'outstanding';
  summary.total+=order.total;
  summary[status]+=order.total;
  method.total+=order.total;
  method[status]+=order.total;
 }
 return {month,orders,summary,methods};
}
export function staffTrends(db,employeeNumber,lastMonth){
 const [monthStart,end]=monthBounds(lastMonth);
 const months=new Map();
 const date=new Date(new Date(monthStart).getTime()+5*3600000);
 date.setUTCMonth(date.getUTCMonth()-11);
 const start=new Date(date.getTime()-5*3600000).toISOString();
 for(let i=0;i<12;i++){
  const month=date.toISOString().slice(0,7);
  months.set(month,{month,cash:0,salary:0,salaryPending:0});
  date.setUTCMonth(date.getUTCMonth()+1);
 }
 const rows=db.prepare(`SELECT substr(datetime(substr(created_at,1,19),'+5 hours'),1,7) AS month,
  SUM(CASE WHEN payment_method='Cash at collection' THEN total ELSE 0 END) AS cash,
  SUM(CASE WHEN payment_method='Salary deduction' THEN total ELSE 0 END) AS salary,
  SUM(CASE WHEN payment_method='Salary deduction' AND payment_status!='Paid' THEN total ELSE 0 END) AS salaryPending
  FROM orders WHERE employee_number=? AND status!='Rejected' AND created_at>=? AND created_at<? GROUP BY month`).all(employeeNumber,start,end);
 for(const row of rows) months.set(row.month,row);
 return [...months.values()];
}
export function report(db,date,month){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Choose a valid date and month.');
 const start=new Date(date+'T00:00:00+05:00');const end=new Date(start.getTime()+86400000);
 const cashEvents=db.prepare("SELECT * FROM payment_events WHERE method='Cash at collection' AND created_at>=? AND created_at<? ORDER BY id DESC").all(start.toISOString(),end.toISOString());
 const collected=cashEvents.filter(x=>x.action==='Paid').reduce((a,x)=>a+x.amount,0),reversed=-cashEvents.filter(x=>x.action==='Unpaid').reduce((a,x)=>a+x.amount,0);
 const salaryOrders=db.prepare("SELECT * FROM orders WHERE payment_method='Salary deduction' AND status NOT IN ('Awaiting approval','Rejected') AND created_at>=? AND created_at<? ORDER BY id").all(...monthBounds(month));
 const employees=new Map();for(const o of salaryOrders){const row=employees.get(o.employee_number)||{number:o.employee_number,name:o.employee_name,orders:0,gross:0,settled:0,outstanding:0};row.orders++;row.gross+=o.total;row[o.payment_status==='Paid'?'settled':'outstanding']+=o.total;employees.set(row.number,row);}
 return {date,month,timezone:'Indian/Maldives',cash:{collected,reversed,net:collected-reversed,events:cashEvents},salary:{employees:[...employees.values()],gross:salaryOrders.reduce((a,x)=>a+x.total,0),settled:salaryOrders.filter(x=>x.payment_status==='Paid').reduce((a,x)=>a+x.total,0),outstanding:salaryOrders.filter(x=>x.payment_status!=='Paid').reduce((a,x)=>a+x.total,0)},legacyCashCount:db.prepare("SELECT COUNT(*) AS n FROM orders WHERE payment_method='Cash at collection' AND payment_status='Paid' AND paid_at IS NULL").get().n};
}
export function csv(rows){return '\uFEFF'+rows.map(row=>row.map(value=>{let s=String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');}
