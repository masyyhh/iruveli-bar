import React,{useState,useEffect,useCallback} from 'react';
import {createRoot} from 'react-dom/client';
import {LayoutGrid,ShoppingBasket,Plus,Minus,Check,ChevronRight,X,LogOut,CookingPot,ReceiptText,SlidersHorizontal,UsersRound,Upload,CheckCircle2,PanelLeftOpen,PanelLeftClose,ShieldCheck,MapPin,ChartNoAxesCombined,CircleUserRound,ContactRound} from 'lucide-react';
import {AccountSettings,TeamAccounts,EmployeeActions,FinanceReports,TelegramOutbox} from './AccountScreens';
import './style.css';
import {BeverageMenu} from './BeverageMenu';
import {beverageCategories, foodCategories} from '../shared/menu';
const portals={
 staff:{path:'/employee',label:'Employee',home:'orders'},
 chef:{path:'/counter',label:'Counter',home:'kitchen'},
 admin:{path:'/admin',label:'Administrator',home:'reports'},
};

function getPortal(path){
 const route=path.replace(/\/$/,'');
 if(route==='/chef'||route==='/chef/sign-in')return 'chef';
 return Object.keys(portals).find(role=>[portals[role].path,portals[role].path+'/sign-in'].includes(route));
}

function App(){
 const [mobileNav,setMobileNav]=useState(false);
 const [path,setPath]=useState(window.location.pathname);
 const [checkingSession,setCheckingSession]=useState(()=>Boolean(sessionStorage.getItem('staffbar-session')));
 const [afterLogin,setAfterLogin]=useState(null);
 const portal=getPortal(path);
 const [menuType,setMenuType]=useState('food');
 const [view,setView]=useState(()=>portals[getPortal(window.location.pathname)]?.home||'menu'),[menu,setMenu]=useState([]),[config,setConfig]=useState({currency:'USD'}),[category,setCategory]=useState('All items'),[search,setSearch]=useState(''),[cart,setCart]=useState({}),[session,setSession]=useState(()=>{try{return JSON.parse(sessionStorage.getItem('staffbar-session'));}catch{return null;}}),[modal,setModal]=useState(null),[orders,setOrders]=useState([]),[error,setError]=useState(''),[toast,setToast]=useState(''),[busy,setBusy]=useState(false),[employeeList,setEmployeeList]=useState([]),[orderRef,setOrderRef]=useState(()=>crypto.randomUUID());
 const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:config.currency}).format(n/100);
 const api=useCallback(async (url,options={})=>{const r=await fetch('/api'+url,{...options,headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session.token}`} : {}),...options.headers}});const data=await r.json();if(!r.ok){if(r.status===401&&!url.startsWith('/login')){setSession(current=>{if(current?.token!==session?.token)return current;sessionStorage.removeItem('staffbar-session');return null;});}throw new Error(data.error||'Unable to complete request.');}return data;},[session]);
 const refreshMenu=()=>api('/menu').then(setMenu);
 useEffect(()=>{Promise.all([refreshMenu(),api('/config').then(setConfig)]).catch(e=>setError(e.message));},[]);
 useEffect(()=>{
  let cancelled=false;
  if(!checkingSession)return;
  if(!session){setCheckingSession(false);return;}
  api('/session').then(user=>{
   if(cancelled)return;
   const verified={token:session.token,user};
   sessionStorage.setItem('staffbar-session',JSON.stringify(verified));
   setSession(verified);
  }).catch(error=>{
   if(cancelled)return;
   sessionStorage.removeItem('staffbar-session');
   setSession(null);setError(error.message);
  })
   .finally(()=>{if(!cancelled)setCheckingSession(false);});
  return ()=>{cancelled=true;};
 },[api,checkingSession,session]);
 useEffect(()=>{
  if(!session||checkingSession){setOrders([]);return;}
  let cancelled=false;
  const load=()=>api('/orders').then(result=>{if(!cancelled)setOrders(result);})
   .catch(e=>{if(!cancelled)setError(e.message);});
  load();
  const timer=setInterval(load,5000);
  return ()=>{cancelled=true;clearInterval(timer);};
 },[api,checkingSession,session]);
 useEffect(()=>{
  function syncPath(){
   const next=window.location.pathname;
   setPath(next);
   setView(portals[getPortal(next)]?.home||'menu');
   setAfterLogin(null);setMobileNav(false);setError('');setModal(null);
  }
  window.addEventListener('popstate',syncPath);
  return ()=>window.removeEventListener('popstate',syncPath);
 },[]);
 useEffect(()=>{if(view==='employees'&&session?.user.role==='admin')api('/employees').then(setEmployeeList).catch(e=>setError(e.message));},[view,session]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),4000);return()=>clearTimeout(t);},[toast]);
 useEffect(()=>{if(!modal)return;function key(e){if(e.key==='Escape'&&!busy)setModal(null);if(e.key==='Tab'){const nodes=[...document.querySelectorAll('.modal button:not(:disabled), .modal input, .modal select, .modal textarea')];const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}}document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[modal,busy]);
 const cartItems=menu.filter(x=>cart[x.id]).map(x=>({...x,quantity:cart[x.id]}));const total=cartItems.reduce((a,x)=>a+x.price*x.quantity,0),count=cartItems.reduce((a,x)=>a+x.quantity,0);
 function change(id,n){setCart(old=>({...old,[id]:Math.max(0,Math.min(20,(old[id]||0)+n))}));setOrderRef(crypto.randomUUID());}
 function goTo(nextPath,nextView,{replace=false}={}){
  if(window.location.pathname!==nextPath)window.history[replace?'replaceState':'pushState'](null,'',nextPath);
  setPath(nextPath);setView(nextView);setMobileNav(false);setModal(null);setError('');
 }
 function openSignIn(role,next=portals[role].home){
  setAfterLogin({role,next});
  goTo(portals[role].path+'/sign-in',portals[role].home);
 }
 async function logout(){
  try{await api('/logout',{method:'POST'});}catch{}
  sessionStorage.removeItem('staffbar-session');
  setSession(null);setOrders([]);setEmployeeList([]);setCart({});setAfterLogin(null);
  goTo('/','menu',{replace:true});
 }
 function navigate(next){
  const role=session?.user.role;
  if(next==='menu'){goTo('/','menu');return;}
  if(next==='orders'&&role!=='staff'){openSignIn('staff');return;}
  if(next==='kitchen'&&role!=='admin'&&role!=='chef'){openSignIn('chef');return;}
  if(['manage','employees','team','reports'].includes(next)&&role!=='admin'){openSignIn('admin',next);return;}
  if(!role){openSignIn('staff',next);return;}
  goTo(portals[role].path,next);
 }
 function checkout(){
  if(session?.user.role==='staff')setModal({type:'checkout'});
  else openSignIn('staff','checkout');
 }
 async function login(e){
  e.preventDefault();setBusy(true);setError('');
  const form=new FormData(e.currentTarget);
  try{
   const data=await api('/login/'+(portal==='chef'?'counter':portal),{method:'POST',body:JSON.stringify(Object.fromEntries(form))});
   setOrders([]);setEmployeeList([]);setSession(data);
   sessionStorage.setItem('staffbar-session',JSON.stringify(data));
   const next=afterLogin?.role===portal?afterLogin.next:portals[portal].home;
   setAfterLogin(null);
   if(next==='checkout'){
    goTo('/','menu',{replace:true});
    setModal({type:'checkout'});
   }else{
    goTo(portals[portal].path,next,{replace:true});
   }
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 async function placeOrder(e){e.preventDefault();setBusy(true);setError('');const f=new FormData(e.currentTarget);try{const order=await api('/orders',{method:'POST',body:JSON.stringify({items:cartItems.map(x=>({id:x.id,quantity:x.quantity})),note:f.get('note')||'',paymentMethod:f.get('payment'),requestId:orderRef})});setOrders(old=>[order,...old.filter(x=>x.id!==order.id)]);setCart({});setOrderRef(crypto.randomUUID());setModal({type:'success',order});}catch(e){setError(e.message);refreshMenu();}finally{setBusy(false);}}
 async function updateOrder(id,data){if(data.payment_status==='Unpaid'&&!data.reason){setError('');setModal({type:'reverse',id});return;}try{await api('/orders/'+id,{method:'PATCH',body:JSON.stringify(data)});setOrders(await api('/orders'));setToast('Order updated');setModal(null);}catch(e){setError(e.message);}}
 async function saveItem(e){e.preventDefault();setBusy(true);setError('');const f=new FormData(e.currentTarget);const item={name:f.get('name'),description:f.get('description'),category:f.get('category'),price:Math.round(Number(f.get('price'))*100),available:f.get('available')?1:0,image:f.get('image')||'',tag:f.get('tag')||''};try{await api(modal.item?'/menu/'+modal.item.id:'/menu',{method:modal.item?'PUT':'POST',body:JSON.stringify(item)});await refreshMenu();setModal(null);setToast('Menu updated');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function addEmployee(e){
  e.preventDefault();
  setBusy(true);
  setError('');
  const fields=Object.fromEntries(new FormData(e.currentTarget));
  try{
   const employee=await api('/employees',{method:'POST',body:JSON.stringify(fields)});
   setEmployeeList(list=>[...list.filter(existing=>existing.number!==employee.number),employee]
    .sort((first,second)=>first.name.localeCompare(second.name)));
   setModal(null);
   setToast('Employee added');
  }catch(error){
   setError(error.message);
  }finally{
   setBusy(false);
  }
 }
 async function importEmployees(e){e.preventDefault();setBusy(true);try{const file=new FormData(e.currentTarget).get('file');if(!file?.size)throw new Error('Choose a CSV file.');const r=await api('/employees/import',{method:'POST',body:JSON.stringify({csv:await file.text()})});setEmployeeList(await api('/employees'));setToast(`${r.count} employees imported`);setError('');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function showPayments(id){try{setModal({type:'history',id,events:await api('/orders/'+id+'/payments')});}catch(e){setError(e.message);}}
 const active=orders.filter(x=>x.status!=='Collected');
 if(checkingSession)return <main className="portal-shell"><p role="status">Checking your session…</p></main>;
 const role=session?.user.role;
 const signInPage=portal&&path.replace(/\/$/,'').endsWith('/sign-in');
 if(portal&&(signInPage||role!==portal))return <main className="portal-shell">
  <a href="/" className="portal-back" onClick={e=>{e.preventDefault();navigate('menu');}}>Back to menu</a>
  <section className="settings-form portal-card" aria-labelledby="portal-title">
   <img className="brand-logo" src="/logo.svg" alt="Sun Siyam"/>
   <h1 id="portal-title">{portals[portal].label} sign in</h1>
   <p className="subtitle">{portal==='staff'?'Use your employee number and registered phone number.':'Use your assigned username and password.'}</p>
   {error&&<div className="error" role="alert">{error}</div>}
   <form onSubmit={login} key={portal}>
    {portal==='staff'?<label>Employee number<input name="number" autoComplete="username" required maxLength={30}/></label>:
     <label>Username<input name="username" autoComplete="username" required maxLength={30}/></label>}
    {portal==='staff'?<label>Phone number<input name="phone" type="tel" autoComplete="tel" required maxLength={32}
     placeholder="Include the country code if registered"/></label>:
     <label>Password<input name="pin" type="password" autoComplete="current-password" required maxLength={128}/></label>}
    <button className="primary full" disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
    {portal==='chef'&&config.demo&&['localhost','127.0.0.1','[::1]'].includes(window.location.hostname)&&
     <button className="secondary full" type="button" disabled={busy} onClick={event=>{
      const form=event.currentTarget.form;
      form.elements.namedItem('username').value='counter';
      form.elements.namedItem('pin').value='staffbar-chef';
      form.requestSubmit();
     }}>Use demo Counter login</button>}
   </form>
   <nav className="portal-links" aria-label="Other sign-in pages">
    {Object.entries(portals).filter(([key])=>key!==portal).map(([key,entry])=>
     <a key={key} href={entry.path+'/sign-in'} onClick={e=>{e.preventDefault();openSignIn(key);}}>{entry.label} sign in</a>)}
   </nav>
  </section>
 </main>;
 return <><header className="topbar"><a className="brand" href="#" onClick={e=>{e.preventDefault();navigate('menu');}}><img className="brand-logo" src="/logo.svg" alt="Sun Siyam"/><span>Raalhu Bar<small>SUN SIYAM IRU VELI</small></span></a><nav aria-label="Main navigation"><button className={view==='menu'?'nav active':'nav'} onClick={()=>navigate('menu')}>Our menu</button><button className={view==='orders'?'nav active':'nav'} onClick={()=>navigate('orders')}>My orders {session?.user.role==='staff'&&active.length>0&&<span className="nav-count">{active.length}</span>}</button></nav><button className="mobile-nav-toggle" aria-label={mobileNav?'Close navigation':'Open navigation'} aria-controls="main-sidebar" aria-expanded={mobileNav} onClick={()=>setMobileNav(!mobileNav)}>{mobileNav?<PanelLeftClose size={20}/>:<PanelLeftOpen size={20}/>}</button><div className="header-right"><span className="location"><span className="live-dot"/> Team bar</span>{session?<button className="avatar" title="Sign out" onClick={logout}>{session.user.name.split(' ').map(x=>x[0]).slice(0,2).join('')}<LogOut size={14}/></button>:<button className="signin" onClick={()=>openSignIn('staff')}>Staff sign in <ChevronRight size={15}/></button>}</div></header>
 <div className="app-layout">{mobileNav&&<button className="mobile-nav-backdrop" aria-label="Dismiss navigation" onClick={()=>setMobileNav(false)}/>}<aside id="main-sidebar" className={mobileNav?"sidebar mobile-open":"sidebar"}><div><p className="eyebrow">RAALHU BAR</p><button className={view==='menu'?'side-link selected':'side-link'} onClick={()=>navigate('menu')}><LayoutGrid size={19}/> Our menu</button><button className={view==='orders'?'side-link selected':'side-link'} onClick={()=>navigate('orders')}><ReceiptText size={19}/> My orders</button><div className="side-divider"/>{(!session||session.user.role==='staff')?<><button className="side-link" onClick={()=>openSignIn('chef')}><CookingPot size={19}/> Counter sign in</button><button className="side-link" onClick={()=>openSignIn('admin')}><ShieldCheck size={19}/> Admin sign in</button></>:<><p className="eyebrow">WORKSPACE</p><button className={view==='kitchen'?'side-link selected':'side-link'} onClick={()=>navigate('kitchen')}><CookingPot size={19}/> Counter dashboard</button>{session?.user.role!=='chef'&&<><button className={view==='manage'?'side-link selected':'side-link'} onClick={()=>navigate('manage')}><SlidersHorizontal size={19}/> Manage menu</button><button className={view==='employees'?'side-link selected':'side-link'} onClick={()=>navigate('employees')}><UsersRound size={19}/> Employees</button><button className={view==='team'?'side-link selected':'side-link'} onClick={()=>navigate('team')}><ContactRound size={19}/> Team accounts</button><button className={view==='reports'?'side-link selected':'side-link'} onClick={()=>navigate('reports')}><ChartNoAxesCombined size={19}/> Finance reports</button></>}</>}{session&&<button className={view==='account'?'side-link selected':'side-link'} onClick={()=>navigate('account')}><CircleUserRound size={19}/> My account</button>}</div></aside>
 <main>
 {error&&!modal&&<div className="error" role="alert">{error}<button aria-label="Dismiss error" onClick={()=>setError('')}><X size={16}/></button></div>}
 {view==='menu'&&<BeverageMenu menuType={menuType} setMenuType={setMenuType} menu={menu} category={category} setCategory={setCategory} search={search} setSearch={setSearch} cart={cart} change={change} currency={config.currency}/>}
 {view==='orders'&&session?.user.role==='staff'&&<StaffOrders key={session.user.number}
  api={api} money={money} active={active} initialMonth={config.businessDate?.slice(0,7)}
  onBrowse={()=>navigate('menu')}/>}
 {view==='kitchen'&&['chef','admin'].includes(role)&&<section className="workspace"><p className="eyebrow green">ORDER MANAGEMENT</p><h1>Counter dashboard</h1><p className="subtitle">Live orders · refreshes every 5 seconds</p><div className="stats">{['Received','Preparing','Ready'].map(s=><div key={s}><span>{s}</span><strong>{orders.filter(x=>x.status===s).length}</strong></div>)}</div><div className="order-list">{active.length===0&&<div className="large-empty"><CookingPot size={42}/><h3>All caught up.</h3><p>New orders will appear here.</p></div>}{[...active].reverse().map(o=><Order key={o.id} order={o} money={money} admin update={updateOrder} role={session?.user.role} history={showPayments}/>)}</div>{orders.some(o=>o.status==='Collected')&&<><h2 className="past-title">Collected orders</h2><div className="order-list">{orders.filter(o=>o.status==='Collected').map(o=><Order key={o.id} order={o} money={money} admin update={updateOrder} role={session?.user.role} history={showPayments}/>)}</div></>}</section>}
 {view==='manage'&&role==='admin'&&<section className="workspace"><div className="section-heading"><div><p className="eyebrow green">FRESHEN THINGS UP</p><h1>Manage menu</h1></div><button className="primary" onClick={()=>{setError('');setModal({type:'item'});}}><Plus size={18}/> Add item</button></div><p className="subtitle">Add food or drinks, set prices in USD, and pause items when they sell out.</p><div className="admin-menu">{menu.map(item=><div className="admin-item" key={item.id}><div><h3>{item.name}</h3><span>{item.category} · {money(item.price)} · {item.available?'Available':'Sold out'}</span></div><button className="secondary" onClick={()=>{setError('');setModal({type:'item',item});}}>Edit item</button></div>)}</div></section>}
 {view==='employees'&&session?.user.role==='admin'&&<section className="workspace">
 <div className="section-heading">
  <div><p className="eyebrow green">OUR PEOPLE</p><h1>Employees</h1></div>
  <button className="primary" onClick={()=>{setError('');setModal({type:'employee'});}}><Plus size={18}/> Add employee</button>
 </div>
 <p className="subtitle">Add one employee or import a CSV to enable staff sign in.</p><form className="import-box" onSubmit={importEmployees}><Upload size={25}/><h3>Import employees from CSV</h3><p>Required columns: <code>number,name,phone</code>. Imports update the registered phone number for existing employees.</p><label>Employee CSV file<input name="file" type="file" accept=".csv,text/csv" required/></label><button disabled={busy} className="primary">{busy?'Importing…':'Import directory'}</button></form><div className="employee-table"><div className="employee-row table-head"><span>Employee</span><span>Employee no.</span><span>Phone / access</span></div>{employeeList.map(e=><div className="employee-row" key={e.number}><strong>{e.name}</strong><span>{e.number}</span><div><span>{e.phone||'Not set'}</span><EmployeeActions employee={e} api={api} onError={setError} onUpdate={async()=>{setEmployeeList(await api('/employees'));setToast('Employee access updated; existing sessions ended');}}/></div></div>)}</div></section>}
 {view==='account'&&session&&<AccountSettings api={api} session={session} onError={setError} onChanged={()=>{sessionStorage.removeItem('staffbar-session');setSession(null);goTo('/','menu',{replace:true});setToast('Updated successfully. Please sign in again.');}}/>}
 {view==='team'&&session?.user.role==='admin'&&<TeamAccounts api={api} onError={setError} onNotice={setToast}/>}
 {view==='reports'&&session?.user.role==='admin'&&<><FinanceReports api={api} money={money} onError={setError} session={session}/>{config.telegramMode&&config.telegramMode!=='off'&&<TelegramOutbox api={api} mode={config.telegramMode}/>}</>}
 <footer className="page-footer"><span>© {new Date().getFullYear()} Raalhu Bar</span><span>Sun Siyam Iru Veli Team Bar.</span></footer></main>
 {view==='menu'&&<aside className="cart-panel"><div className="cart-title"><h2>Your order <span>{count}</span></h2><ShoppingBasket size={20}/></div><div className="pickup-note"><span className="pickup-icon"><MapPin size={18}/></span><div><strong>Pick up at the bar</strong><span>Order ahead. Collect when ready.</span></div></div>{count===0?<div className="empty-cart"><div className="bag-illustration"><ShoppingBasket size={45} strokeWidth={1.3}/><span>+</span></div><h3>Your order starts here</h3><p>Add food or drinks from the menu<br/>to start your order.</p><span className="empty-line"/></div>:<div className="cart-items">{cartItems.map(x=><div className="cart-item" key={x.id}><div><strong>{x.name}</strong><span>{money(x.price)}</span></div><div className="quantity"><button aria-label={`Remove ${x.name}`} onClick={()=>change(x.id,-1)}><Minus size={13}/></button><span>{x.quantity}</span><button aria-label={`Add ${x.name}`} onClick={()=>change(x.id,1)}><Plus size={13}/></button></div></div>)}</div>}<div className="cart-summary"><div><span>Subtotal</span><strong>{money(total)}</strong></div><div className="total-row"><strong>Total</strong><strong>{money(total)}</strong></div><button className="primary checkout" disabled={!count} onClick={checkout}>Review order <span>{count>0?`${count} item${count>1?'s':''}`:'Add items to start'}</span></button><p><CheckCircle2 size={13}/> Review your order before submitting</p></div></aside>}
 </div>{count>0&&view==='menu'&&<button className="mobile-cart primary" onClick={checkout}><ShoppingBasket size={20}/><span>Review order · {count} item{count===1?'':'s'}</span><strong>{money(total)}</strong></button>}
 {toast&&<div className="toast" role="status"><CheckCircle2 size={18}/>{toast}</div>}
 {modal&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!busy){setModal(null);setError('');}}}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="close" disabled={busy} aria-label="Close dialog" onClick={()=>{setModal(null);setError('');}}><X size={20}/></button>{error&&<div className="error" role="alert">{error}</div>}
 {modal.type==='checkout'&&<form onSubmit={placeOrder}><p className="eyebrow green">ONE LAST LOOK</p><h2 id="modal-title">Review your order</h2><p className="subtitle">Ordering for {session?.user.name} · #{session?.user.number}</p>{cartItems.map(x=><div className="checkout-line" key={x.id}><span>{x.quantity} × {x.name}</span><strong>{money(x.quantity*x.price)}</strong></div>)}<div className="checkout-line total-row"><strong>Total</strong><strong>{money(total)}</strong></div><label>Payment method<select name="payment"><option>Cash at collection</option><option>Salary deduction</option></select></label><label>Anything we should know?<textarea name="note" maxLength={500} placeholder="Allergies, preferences, or special requests" rows={3}/></label><button className="primary full" disabled={busy||!count}>{busy?'Submitting…':`Submit order · ${money(total)}`}</button></form>}
 {modal.type==='success'&&<div className="success"><span className="success-icon"><Check size={36}/></span><p className="eyebrow green">ORDER CONFIRMED</p><h2 id="modal-title">Order submitted!</h2><p>Your order <strong>#{String(modal.order.id).padStart(4,'0')}</strong> is with the counter.</p><div className="success-detail"><span>Pick up at the staff bar</span><strong>{money(modal.order.total)}</strong><span>{modal.order.payment_method} · Unpaid</span></div>{modal.order.notification_status==='Telegram preview'&&<p className="muted">Telegram preview recorded. Track pickup in My orders.</p>}
 {modal.order.notification_status==='Telegram queued'&&<p className="muted">Telegram confirmation queued. Track pickup in My orders.</p>}<button className="primary full" onClick={()=>{navigate('orders');}}>Track my order</button></div>}
 {modal.type==='employee'&&session?.user.role==='admin'&&<form onSubmit={addEmployee}>
  <h2 id="modal-title">Add employee</h2>
  <p className="subtitle">The employee uses their employee number and registered phone number to sign in.</p>
  <label>Full name<input autoFocus name="name" required maxLength={100}/></label>
  <label>Employee number<input name="number" required maxLength={30} autoComplete="off"/></label>
  <label>Phone number<input name="phone" type="tel" required maxLength={32} placeholder="+9607771234"/></label>
  <button className="primary full" disabled={busy}>{busy?'Adding…':'Add employee'}</button>
 </form>}
 {modal.type==='item'&&<form onSubmit={saveItem}><p className="eyebrow green">ON THE MENU</p><h2 id="modal-title">{modal.item?'Edit menu item':'Add something good'}</h2><label>Item name<input autoFocus name="name" required maxLength={100} defaultValue={modal.item?.name}/></label><label>Description<textarea name="description" maxLength={300} defaultValue={modal.item?.description||''}/></label><div className="form-grid"><label>Category<select name="category" defaultValue={modal.item?.category||'Signature Mocktails'}><optgroup label="Food">{foodCategories.map(x=><option key={x}>{x}</option>)}</optgroup><optgroup label="Drinks">{[...beverageCategories,'Drinks'].map(x=><option key={x}>{x}</option>)}</optgroup></select></label><label>Price ({config.currency})<input name="price" type="number" required min="0" max="100000" step="0.01" defaultValue={(modal.item?.price||0)/100}/></label></div><label>Unsplash photo ID (optional)<input name="image" pattern="photo-[\w-]+" placeholder="photo-1568901346375-23c9450c58cd" defaultValue={modal.item?.image||''}/></label><label>Badge (optional)<input name="tag" maxLength={30} placeholder="e.g. Staff favorite" defaultValue={modal.item?.tag||''}/></label><label className="checkbox"><input name="available" type="checkbox" defaultChecked={modal.item?!!modal.item.available:true}/>Available to order</label><button className="primary full" disabled={busy}>{busy?'Saving…':'Save menu item'}</button></form>}
 {modal.type==='reverse'&&<form onSubmit={e=>{e.preventDefault();updateOrder(modal.id,{payment_status:'Unpaid',reason:new FormData(e.currentTarget).get('reason')});}}><p className="eyebrow green">PAYMENT CORRECTION</p><h2 id="modal-title">Reverse payment</h2><p className="subtitle">The original payment stays in the audit trail. The reversal records your name, the time, and this reason.</p><label>Reason<textarea autoFocus name="reason" required maxLength={300}/></label><button className="primary full">Record reversal</button></form>}
 {modal.type==='history'&&<><h2 id="modal-title">Payment history · #{String(modal.id).padStart(4,'0')}</h2><p className="subtitle">Receipts and reversals are retained for reconciliation.</p>{!modal.events.length&&<p className="subtitle">No recorded payment events. Older paid orders may predate payment tracking.</p>}{modal.events.map(e=><div className="audit-event" key={e.id}><strong>{e.action==='Paid'?'Payment recorded':'Payment reversed'} · {money(e.amount)}</strong><p>{e.actor_name} ({e.actor_username})</p><p>{new Date(e.created_at).toLocaleString('en-GB',{timeZone:'Indian/Maldives',dateStyle:'medium',timeStyle:'short'})} · Maldives time</p>{e.reason&&<p>Reason: {e.reason}</p>}</div>)}</>}
 </section></div>}
 </>;
}
function StaffOrders({api,money,active,initialMonth,onBrowse}){
 const [selectedMonth,setSelectedMonth]=useState('');
 const [activity,setActivity]=useState(null);
 const [error,setError]=useState('');
 const month=selectedMonth||initialMonth||new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Indian/Maldives',year:'numeric',month:'2-digit',
 }).format(new Date());
 useEffect(()=>{
  let cancelled=false;
  async function refresh(){
   try{
    const result=await api('/orders/activity?month='+encodeURIComponent(month));
    if(!cancelled){setActivity(result);setError('');}
   }catch(e){
    if(!cancelled)setError(e.message);
   }
  }
  setError('');
  refresh();
  const timer=setInterval(refresh,5000);
  return ()=>{cancelled=true;clearInterval(timer);};
 },[api,month]);
 const current=activity?.month===month?activity:null;
 const monthOrderIds=new Set(current?.orders.map(order=>order.id));
 const otherActive=active.filter(order=>!monthOrderIds.has(order.id));
 return <section className="workspace">
  <h1>My orders</h1>
  <form className="report-heading" onSubmit={event=>{
   event.preventDefault();
   setSelectedMonth(new FormData(event.currentTarget).get('month'));
  }}>
   <div><h2>Monthly spending</h2><p>Totals use the month each order was placed, in Maldives time.</p></div>
   <label>Order month<input key={month} name="month" type="month" defaultValue={month} max={initialMonth}
    required pattern="[0-9]{4}-(0[1-9]|1[0-2])" placeholder="YYYY-MM"/></label>
   <button className="secondary">View month</button>
  </form>
  {error&&<p className="error" role="alert">{error}</p>}
  {!current&&!error&&<p className="subtitle" role="status">Loading orders…</p>}
  {current&&<>
   <div className="payment-groups">
    <PaymentSummary title="Cash at collection" amounts={current.methods.cash} money={money} paidLabel="Paid" balanceLabel="Cash due"/>
    <PaymentSummary title="Salary deduction" amounts={current.methods.salary} money={money} paidLabel="Settled" balanceLabel="Pending salary deduction"/>
   </div>
   <SpendingTrend trends={current.trends} money={money}/>
   <h2 className="past-title">Order history</h2>
   {current.orders.length>0?['Cash at collection','Salary deduction'].map(method=>{
    const orders=current.orders.filter(order=>order.payment_method===method);
    if(!orders.length)return null;
    return <section className="history-group" key={method}>
     <h3>{method}</h3>
     <div className="order-list">{orders.map(order=><Order key={order.id} order={order} money={money}/>)}</div>
    </section>;
   }):<div className="large-empty">
    <p>No orders in this month.</p>
    <button className="primary" onClick={onBrowse}>Browse the menu</button>
   </div>}
  </>}
  {otherActive.length>0&&<>
   <h2 className="past-title">Other active orders</h2>
   <div className="order-list">{otherActive.map(order=><Order key={order.id} order={order} money={money}/>)}</div>
  </>}
 </section>;
}
function PaymentSummary({title,amounts,money,paidLabel,balanceLabel}){
 return <section className="payment-summary">
  <h3>{title}</h3>
  <dl>
   <div><dt>Total ordered</dt><dd>{money(amounts.total)}</dd></div>
   <div><dt>{paidLabel}</dt><dd>{money(amounts.paid)}</dd></div>
   <div className="payment-balance"><dt>{balanceLabel}</dt><dd>{money(amounts.outstanding)}</dd></div>
  </dl>
 </section>;
}

function SpendingTrend({trends,money}){
 const formatMonth=new Intl.DateTimeFormat(undefined,{month:'short',year:'2-digit',timeZone:'UTC'});
 const label=month=>formatMonth.format(new Date(month+'-01T00:00:00Z'));
 const peak=Math.max(...trends.map(point=>point.cash+point.salary));
 const max=peak||1;
 const series=[['cash','Cash ordered'],['settled','Salary settled'],['pending','Salary pending']];
 return <section className="spending-trend">
  <h2>12-month spending trend</h2>
  <p className="subtitle">{label(trends[0].month)} to {label(trends.at(-1).month)} · {money(0)} to {money(peak)}</p>
  <div className="trend-scroll" aria-hidden="true">
   <div className="trend-chart">
    {trends.map(point=><div className="trend-column" key={point.month}>
     <div className="trend-track" title={label(point.month)+': '+money(point.cash+point.salary)}>
      <span className="trend-pending" style={{height:(point.salaryPending/max*100)+'%'}}/>
      <span className="trend-settled" style={{height:((point.salary-point.salaryPending)/max*100)+'%'}}/>
      <span className="trend-cash" style={{height:(point.cash/max*100)+'%'}}/>
     </div>
     <span className="trend-month">{label(point.month)}</span>
    </div>)}
   </div>
  </div>
  <ul className="trend-legend">{series.map(([name,title])=><li key={name}><span className={'trend-'+name}/>{title}</li>)}</ul>
  <details>
   <summary>View monthly amounts</summary>
   <div className="table-scroll"><table>
    <caption className="sr-only">Spending by order month</caption>
    <thead><tr><th scope="col">Month</th>{series.map(([name,title])=><th scope="col" key={name}>{title}</th>)}</tr></thead>
    <tbody>{trends.map(point=><tr key={point.month}>
     <th scope="row">{label(point.month)}</th><td>{money(point.cash)}</td>
     <td>{money(point.salary-point.salaryPending)}</td><td>{money(point.salaryPending)}</td>
    </tr>)}</tbody>
   </table></div>
  </details>
 </section>;
}
function Order({order:o,money,admin,update,role,history}){const states=['Received','Preparing','Ready','Collected'];const next=states[states.indexOf(o.status)+1];return <article className="order-card"><div className="order-heading"><div><strong>Order #{String(o.id).padStart(4,'0')}</strong><p>{o.employee_name} · Employee {o.employee_number}</p></div><span className={'status '+o.status.toLowerCase()}>{o.status}</span></div><div className="progress-track">{states.map((s,i)=><div key={s} className={i<=states.indexOf(o.status)?'done':''}><span>{i<states.indexOf(o.status)?<Check size={12}/>:i+1}</span><small>{s}</small></div>)}</div>{o.items.map(x=><div className="order-item" key={x.id}><span>{x.quantity} × {x.name}</span><strong>{money(x.price*x.quantity)}</strong></div>)}{o.note&&<p className="order-note">Note: {o.note}</p>}<div className="order-meta"><span>{new Date(o.created_at).toLocaleString([], {timeZone:'Indian/Maldives',dateStyle:'medium',timeStyle:'short'})}</span><strong>{money(o.total)}</strong></div><div className="payment-line"><span>{o.payment_method} · <strong>{o.payment_status}</strong></span>{admin&&(role==='admin'||(o.payment_method==='Cash at collection'&&o.payment_status==='Unpaid'))&&<button className="text-button" onClick={()=>update(o.id,{payment_status:o.payment_status==='Paid'?'Unpaid':'Paid'})}>Mark {o.payment_status==='Paid'?'unpaid':'paid'}</button>}</div>{o.paid_at&&<p className="payment-audit">Paid: {o.paid_by} · {new Date(o.paid_at).toLocaleString('en-GB',{timeZone:'Indian/Maldives'})} (Maldives)</p>}{admin&&<button className="text-button" onClick={()=>history(o.id)}>Payment history</button>}{admin&&next&&<button className="primary full" onClick={()=>update(o.id,{status:next})}>{next==='Preparing'?'Start preparing':next==='Ready'?'Mark ready':'Mark collected'}</button>}</article>}
createRoot(document.getElementById('root')).render(<App/>);
