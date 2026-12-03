import {orderStates} from '../shared/orders.js';

function fail(status,message){throw Object.assign(new Error(message),{status});}

// Called inside the order/payment/outbox transaction. Version checking prevents
// a stale approval or rejection from overwriting another counter user's action.
export function transitionOrder(db,order,body,actor){
 const {status,expectedVersion,rejectionReason=''}=body;
 if(status===undefined)return order;
 if(![...orderStates,'Rejected'].includes(status))fail(400,'Invalid order status.');
 if(!Number.isInteger(expectedVersion))fail(400,'Refresh the order before changing its status.');
 if(expectedVersion!==order.version)fail(409,'This order changed. Review its latest status and try again.');
 if(status===order.status)return order;
 const next={
  'Awaiting approval':['Preparing','Rejected'],Preparing:['Ready'],Ready:['Collected'],Collected:[],Rejected:[],
 };
 if(!next[order.status]?.includes(status))fail(400,'Approve or reject a pending order, then move it forward one step at a time.');
 if(typeof rejectionReason!=='string'||rejectionReason.length>300||
    (status==='Rejected'&&!rejectionReason.trim()))fail(400,'Enter a rejection reason (1–300 characters).');
 if(status==='Rejected'&&order.payment_status==='Paid')fail(400,'An administrator must reverse the payment before rejecting this order.');
 const reason=status==='Rejected'?rejectionReason.trim():'';
 const changed=db.prepare('UPDATE orders SET status=?,rejection_reason=?,version=version+1 WHERE id=? AND version=?')
  .run(status,reason,order.id,expectedVersion);
 if(!changed.changes)fail(409,'This order changed. Refresh and try again.');
 db.prepare(`INSERT INTO order_events(order_id,from_status,to_status,actor_username,actor_name,created_at,reason)
  VALUES(?,?,?,?,?,?,?)`).run(order.id,order.status,status,actor.username,actor.name,new Date().toISOString(),reason);
 return {...order,status,rejection_reason:reason,version:order.version+1};
}
