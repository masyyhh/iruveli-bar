import React,{useState,useEffect} from 'react';
import {Download,Plus,ShieldCheck,KeyRound} from 'lucide-react';
export function AccountSettings({api,session,onChanged,onError}){
 const [busy,setBusy]=useState(false);const staff=session.user.role==='staff';
 async function change(e){e.preventDefault();const f=new FormData(e.currentTarget);if(f.get('next')!==f.get('confirm'))return onError('The new entries do not match.');setBusy(true);try{await api('/account/password',{method:'POST',body:JSON.stringify({current:f.get('current'),newPassword:f.get('next')})});onChanged();}catch(e){onError(e.message);}finally{setBusy(false);}}
 if(staff)return <section className="workspace narrow">
  <h1>My account</h1>
  <p className="subtitle">{session.user.name} · Employee {session.user.number}</p>
  <p>Ask an administrator to update your registered phone number.</p>
 </section>;
 return <section className="workspace narrow">
  <h1>Account settings</h1>
  <p className="subtitle">{session.user.name} · {session.user.username} · {session.user.role==='chef'?'Counter':'Administrator'}</p>
  <form className="settings-form" onSubmit={change}>
   <KeyRound size={26}/>
   <h2>Change password</h2>
   <p className="subtitle">Use 12–128 characters. Updating this will sign you out on all devices.</p>
   <label>Current password<input type="password" name="current" required autoComplete="current-password" maxLength={128}/></label>
   <label>New password<input type="password" name="next" required autoComplete="new-password" minLength={12} maxLength={128}/></label>
   <label>Confirm new password<input type="password" name="confirm" required autoComplete="new-password" minLength={12} maxLength={128}/></label>
   <button className="primary full" disabled={busy}>{busy?'Updating…':'Update password'}</button>
  </form>
 </section>;
}
export function TeamAccounts({api,onError,onNotice}){
 const [accounts,setAccounts]=useState([]),[editing,setEditing]=useState(null),[creating,setCreating]=useState(false),[busy,setBusy]=useState(false);
 async function load(){setAccounts(await api('/team'));}
 useEffect(()=>{load().catch(e=>onError(e.message));},[]);
 async function toggle(a){setBusy(true);try{await api('/team/'+a.username,{method:'PATCH',body:JSON.stringify({active:a.active?0:1})});await load();onNotice('Account updated');}catch(e){onError(e.message);}finally{setBusy(false);}}
 async function submit(e){e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);try{await api(editing?'/team/'+editing.username:'/team',{method:editing?'PATCH':'POST',body:JSON.stringify(editing?{password:f.get('password')}:{username:f.get('username'),name:f.get('name'),role:f.get('role'),password:f.get('password')})});await load();setEditing(null);setCreating(false);onNotice(editing?'Password reset; existing sessions ended':'Team account created');}catch(e){onError(e.message);}finally{setBusy(false);}}
 return <section className="workspace"><div className="section-heading"><div><p className="eyebrow green">THE BAR TEAM</p><h1>Team accounts</h1></div><button className="primary" onClick={()=>{setCreating(!creating);setEditing(null);}}><Plus size={17}/> Add account</button></div><p className="subtitle">Named accounts make every payment traceable. Counter users handle orders and cash collection. Administrators manage employees, menu, accounts and finance.</p>{(creating||editing)&&<form className="settings-form compact-form" onSubmit={submit}><h2>{editing?`Reset password · ${editing.name}`:'Create a team account'}</h2>{!editing&&<><label>Full name<input name="name" required maxLength={100}/></label><label>Username<input name="username" required pattern="[-a-z0-9_]{3,30}" minLength={3} maxLength={30} autoComplete="off" placeholder="e.g. chef_ahmed"/></label><label>Role<select name="role"><option value="chef">Counter</option><option value="admin">Administrator</option></select></label></>}<label>{editing?'New password':'Initial password'}<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label><div className="button-row"><button className="primary" disabled={busy}>{busy?'Saving…':'Save account'}</button><button type="button" className="secondary" onClick={()=>{setCreating(false);setEditing(null);}}>Cancel</button></div></form>}<div className="admin-menu">{accounts.map(a=><div className="admin-item" key={a.username}><div><h3>{a.name} <span className="inline-badge">{a.role==='chef'?'Counter':'Administrator'}</span></h3><span>{a.username} · {a.active?'Active':'Inactive'}</span></div><div className="button-row"><button className="secondary" disabled={busy} onClick={()=>{setEditing(a);setCreating(false);}}>Reset password</button><button className="secondary" disabled={busy} onClick={()=>toggle(a)}>{a.active?'Deactivate':'Reactivate'}</button></div></div>)}</div></section>;
}
export function EmployeeActions({employee:e,api,onUpdate,onError}){
 const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false);
 async function update(data){setBusy(true);try{await api('/employees/'+encodeURIComponent(e.number),{method:'PATCH',body:JSON.stringify(data)});setEditing(false);await onUpdate();}catch(e){onError(e.message);}finally{setBusy(false);}}
 return <div className="employee-actions">
  <span className={'account-status '+(e.active?'':'inactive')}>{e.active?'Active':'Inactive'}</span>
  <button className="secondary" disabled={busy} onClick={()=>update({active:e.active?0:1})}>{e.active?'Deactivate':'Reactivate'}</button>
  <button className="text-button" disabled={busy} onClick={()=>setEditing(!editing)}>{e.phone?'Edit phone':'Add phone'}</button>
  {editing&&<form className="employee-phone-form" onSubmit={event=>{
   event.preventDefault();
   update({phone:new FormData(event.currentTarget).get('phone')});
  }}>
   <label>Phone number<input name="phone" aria-label={'Phone number for '+e.name} type="tel"
    required maxLength={32} defaultValue={e.phone}/></label>
   <button className="primary" disabled={busy}>Save</button>
  </form>}
 </div>;
}
export function FinanceReports({api,money,onError,session}){
 const [date,setDate]=useState(()=>new Date(Date.now()+5*3600000).toISOString().slice(0,10)),[month,setMonth]=useState(()=>new Date(Date.now()+5*3600000).toISOString().slice(0,7)),[data,setData]=useState(null),[loading,setLoading]=useState(false);
 useEffect(()=>{let cancelled=false;setLoading(true);api(`/reports?date=${date}&month=${month}`).then(r=>{if(!cancelled)setData(r);}).catch(e=>{if(!cancelled){setData(null);onError(e.message);}}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[date,month]);
 async function download(type){try{const r=await fetch(`/api/reports/export?date=${date}&month=${month}&type=${type}`,{headers:{Authorization:`Bearer ${session.token}`}});if(!r.ok){const e=await r.json();throw new Error(e.error);}const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download=`staffbar-${type}-${type==='cash'?date:month}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){onError(e.message);}}
 const ready=data&&!loading;
 return <section className="workspace"><p className="eyebrow green">EVERY PAYMENT, ACCOUNTED FOR</p><h1>Payment reconciliation</h1><p className="subtitle">All reporting dates use Maldives time (UTC+05:00). Payment tracking does not process payroll or move money.</p><div className="report-heading"><div><h2>Daily cash</h2><p>Receipts and reversals recorded on the selected day.</p></div><label>Business date<input type="date" value={date} onChange={e=>e.target.value&&setDate(e.target.value)} required/></label><button className="secondary" disabled={!ready} onClick={()=>download('cash')}><Download size={16}/> Export cash CSV</button></div>{loading&&<p className="subtitle" role="status">Loading reports…</p>}{ready&&<><div className="stats finance-stats"><div><span>Cash collected</span><strong>{money(data.cash.collected)}</strong></div><div><span>Reversed</span><strong>{money(data.cash.reversed)}</strong></div><div><span>Net cash</span><strong>{money(data.cash.net)}</strong></div></div>{data.legacyCashCount>0&&<p className="demo-note">{data.legacyCashCount} older paid cash order(s) have no recorded collector or payment time. These are excluded from dated receipts; verify against your previous records.</p>}<div className="table-scroll"><table><thead><tr><th>Order / employee</th><th>Action</th><th>Amount</th><th>Recorded by</th><th>Time (Maldives)</th><th>Reason</th></tr></thead><tbody>{data.cash.events.map(e=><tr key={e.id}><td>#{String(e.order_id).padStart(4,'0')}<small>{e.employee_name} · {e.employee_number}</small></td><td>{e.action==='Paid'?'Cash received':'Reversal'}</td><td>{money(e.amount)}</td><td>{e.actor_name}<small>{e.actor_username}</small></td><td>{new Date(e.created_at).toLocaleString('en-GB',{timeZone:'Indian/Maldives',dateStyle:'medium',timeStyle:'short'})}</td><td>{e.reason||'—'}</td></tr>)}{!data.cash.events.length&&<tr><td colSpan={6} className="table-empty">No cash transactions on this day.</td></tr>}</tbody></table></div></>}
 <div className="report-heading salary-heading"><div><h2>Monthly salary deductions</h2><p>Orders placed in the selected month, grouped by employee.</p></div><label>Order month<input type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)} required/></label><button className="secondary" disabled={!ready} onClick={()=>download('salary')}><Download size={16}/> Export salary CSV</button></div><p className="demo-note">Allowances are unchanged. No allowance credit is applied automatically. Outstanding amounts require finance review before payroll; already settled amounts are shown separately to help avoid repeat deductions.</p>{ready&&<><div className="stats finance-stats"><div><span>Gross salary orders</span><strong>{money(data.salary.gross)}</strong></div><div><span>Already settled</span><strong>{money(data.salary.settled)}</strong></div><div><span>Outstanding</span><strong>{money(data.salary.outstanding)}</strong></div></div><div className="table-scroll"><table><thead><tr><th>Employee</th><th>Employee no.</th><th>Orders</th><th>Gross</th><th>Settled</th><th>Outstanding</th></tr></thead><tbody>{data.salary.employees.map(e=><tr key={e.number}><td>{e.name}</td><td>{e.number}</td><td>{e.orders}</td><td>{money(e.gross)}</td><td>{money(e.settled)}</td><td><strong>{money(e.outstanding)}</strong></td></tr>)}{!data.salary.employees.length&&<tr><td colSpan={6} className="table-empty">No salary-deduction orders in this month.</td></tr>}</tbody></table></div></>}</section>;
}

export function TelegramOutbox({api,mode}){
 const [jobs,setJobs]=useState(null),[error,setError]=useState(''),[open,setOpen]=useState(false),[retrying,setRetrying]=useState(null);
 useEffect(()=>{
  if(!open)return;
  let active=true;
  async function refresh(){try{const rows=await api('/telegram/outbox');if(active)setJobs(rows);}catch(e){if(active)setError(e.message);}}
  refresh();const timer=setInterval(refresh,5000);
  return()=>{active=false;clearInterval(timer);};
 },[api,open]);
 async function retry(id){
  setRetrying(id);setError('');
  try{await api('/telegram/outbox/'+id+'/retry',{method:'POST'});setJobs(await api('/telegram/outbox'));}
  catch(e){setError(e.message);}finally{setRetrying(null);}
 }
 return <details className="workspace" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Telegram notifications · {mode==='preview'?'Preview mode':'Live mode'}</summary>
  <p className="subtitle">All orders notify the counter. Connected employees receive confirmation, approval/rejection, and pickup messages. Sent means Telegram accepted the message, without a read receipt. Retrying only resends the message; a previous uncertain delivery may produce a duplicate.</p>
  {error&&<p role="alert" className="error">{error}</p>}
  {!jobs&&!error&&open&&<p role="status">Loading notifications…</p>}
  {jobs?.length===0&&<p>No notifications yet.</p>}
  {jobs?.length>0&&<div className="table-scroll"><table>
   <thead><tr><th>Order / message</th><th>Event</th><th>Status</th><th>Attempts this run</th><th>Action</th></tr></thead>
   <tbody>{jobs.map(job=><tr key={job.id}>
    <td>#{String(job.order_id).padStart(3,'0')} · <span className="notification-message">{job.message}</span></td><td>{job.event}</td><td>{job.state}{job.last_error&&<p>{job.last_error}</p>}</td><td>{job.attempts}</td>
    <td>{job.state==='failed'&&job.mode==='live'&&mode==='live'&&<button className="secondary" disabled={retrying!==null} onClick={()=>retry(job.id)}>{retrying===job.id?'Queuing…':'Retry message'}</button>}</td>
   </tr>)}</tbody>
  </table></div>}
 </details>;
}
