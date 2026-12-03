import express from 'express';
import {menuCategories} from '../shared/menu.js';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {businessDay,report,csv,staffActivity,staffTrends} from './reports.js';
import {parse} from 'csv-parse/sync';
import {createStore,checkPin,hashPin,submitOrder} from './store.js';
import {createTelegram,telegramConfig} from './telegram.js';
import {transitionOrder} from './order-workflow.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const production=process.env.NODE_ENV==='production';
const adminPassword=process.env.ADMIN_PASSWORD || (production ? '' : 'staffbar-demo');
if(!adminPassword || (production && adminPassword.length<12)) throw new Error('Set ADMIN_PASSWORD to at least 12 characters in production.');
const db=createStore(process.env.DB_PATH||path.join(root,'.data/staffbar.sqlite'),!production&&process.env.SEED_DEMO!=='false');
const demo=!production&&process.env.SEED_DEMO!=='false';
const telegramSettings=telegramConfig({...process.env,TELEGRAM_MODE:process.env.TELEGRAM_MODE||(demo?'preview':'off')});
const telegram=createTelegram(db,telegramSettings);
if(telegramSettings.mode==='live'){
 const send=()=>telegram.deliver().catch(()=>console.error('Telegram queue processing failed.'));
 setInterval(send,5000).unref();
}
const adminUsername=process.env.ADMIN_USERNAME||'admin';
if(!/^[-a-z0-9_]{3,30}$/.test(adminUsername))throw new Error('ADMIN_USERNAME must be 3–30 lowercase letters, numbers, hyphens or underscores.');
if(!db.prepare("SELECT username FROM team_accounts WHERE role='admin'").get())db.prepare('INSERT INTO team_accounts(username,name,role,password) VALUES(?,?,?,?)').run(adminUsername,process.env.ADMIN_NAME||'Administrator','admin',hashPin(adminPassword));
if(demo&&!db.prepare('SELECT 1 FROM team_accounts WHERE username=?').get('counter')){
 const previous=db.prepare('SELECT name,role,password FROM team_accounts WHERE username=?').get('chef');
 if(!previous){
  db.prepare('INSERT INTO team_accounts(username,name,role,password) VALUES(?,?,?,?)')
   .run('counter','Demo Counter','chef',hashPin('staffbar-chef'));
 }else if(previous.name==='Demo Chef'&&previous.role==='chef'&&checkPin('staffbar-chef',previous.password)){
  db.prepare('UPDATE team_accounts SET username=?,name=? WHERE username=?').run('counter','Demo Counter','chef');
 }
}
if(demo)db.prepare("UPDATE team_accounts SET name='Demo Counter' WHERE username='counter' AND role='chef' AND name='Demo Chef'").run();
const app=express();
if(process.env.TRUST_LOOPBACK_PROXY==='true'){
 if((process.env.HOST||'127.0.0.1')!=='127.0.0.1')throw new Error('Bind to 127.0.0.1 when trusting a loopback proxy.');
 app.set('trust proxy','loopback');
}
app.disable('x-powered-by');app.use(express.json({limit:'1mb'}));
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');if(req.path.startsWith('/api'))res.setHeader('Cache-Control','no-store');next();});
const sessions=new Map(),attempts=new Map();
setInterval(()=>{const now=Date.now();for(const [k,v]of sessions)if(v.expires<now)sessions.delete(k);for(const[k,v]of attempts)if(v.until<now)attempts.delete(k);},60000).unref();
function revoke(role,identity){for(const [key,value]of sessions)if((role==='staff'?value.role==='staff'&&value.number===identity:value.role!=='staff'&&value.username===identity))sessions.delete(key);}
function auth(roles){return(req,res,next)=>{const s=sessions.get(req.headers.authorization?.replace(/^Bearer /,''));if(!s||s.expires<Date.now())return res.status(401).json({error:'Please sign in to continue.'});const account=s.role==='staff'?db.prepare('SELECT * FROM employees WHERE number=?').get(s.number):db.prepare('SELECT * FROM team_accounts WHERE username=?').get(s.username);if(!account?.active||(s.role!=='staff'&&account.role!==s.role))return res.status(401).json({error:'Your account is no longer active. Please sign in.'});if(roles&&!(Array.isArray(roles)?roles:[roles]).includes(s.role))return res.status(403).json({error:'Your role does not have access to this action.'});req.user=s;next();};}
function employeePhone(value){
 if(typeof value!=='string'||value.length>32||!/^\+?[0-9 ().-]+$/.test(value.trim()))return null;
 const digits=value.replace(/\D/g,'');
 return /^\d{7,15}$/.test(digits)?(value.trim().startsWith('+')?'+':'')+digits:null;
}
function publicOrder(x){
 const notifications=db.prepare('SELECT id,event,mode,state,attempts,last_error FROM telegram_outbox WHERE order_id=? ORDER BY id').all(x.id);
 const events=db.prepare('SELECT from_status,to_status,actor_name,created_at,reason FROM order_events WHERE order_id=? ORDER BY id').all(x.id);
 return {...x,items:JSON.parse(x.items),request_id:undefined,notifications,events};
}
app.get('/api/config',(req,res)=>res.json({currency:process.env.CURRENCY||'USD',demo,telegramMode:telegramSettings.mode,businessDate:businessDay()}));
app.get('/api/menu',(req,res)=>res.json(db.prepare('SELECT * FROM menu ORDER BY id').all()));
app.post(['/api/login','/api/login/:portal'],(req,res)=>{
 const key=req.ip;const attempt=attempts.get(key);if(attempt&&attempt.count>=10&&attempt.until>Date.now())return res.status(429).json({error:'Too many attempts. Try again in 15 minutes.'});
 const {role:legacyRole,number,phone,pin,username}=req.body??{};
 const portal=req.params.portal??legacyRole;
 const role=portal==='counter'?'chef':portal;
 const legacyTeam=!req.params.portal&&role==='team';
 let account;
 if(role==='staff'&&typeof number==='string'&&number.length<=32){
  const supplied=employeePhone(phone);
  const employee=db.prepare('SELECT number,name,phone FROM employees WHERE number=? AND active=1').get(number.trim());
  const registered=employeePhone(employee?.phone);
  if(supplied&&registered&&supplied.replace(/^\+/,'')===registered.replace(/^\+/,''))account=employee;
 }else if(typeof pin==='string'&&pin.length<=128&&typeof username==='string'&&username.length<=32){
  const identity=username.trim().toLowerCase();
  if(legacyTeam)account=db.prepare('SELECT * FROM team_accounts WHERE username=? AND active=1').get(identity);
  else if(role==='admin'||role==='chef')account=db.prepare('SELECT * FROM team_accounts WHERE username=? AND role=? AND active=1').get(identity,role);
  if(account&&!checkPin(pin,account.password))account=null;
 }
 if(!account){attempts.set(key,{count:(attempt?.count||0)+1,until:Date.now()+900000});return res.status(401).json({error:'Sign-in details are incorrect or the account is inactive.'});}
 attempts.delete(key);sessions.delete(req.headers.authorization?.replace(/^Bearer /,''));
 const token=randomBytes(32).toString('hex');const user={role:role==='staff'?'staff':account.role,...(role==='staff'?{number:account.number}:{username:account.username}),name:account.name,expires:Date.now()+12*3600000};sessions.set(token,user);res.json({token,user});
});
app.get('/api/session',auth(),(req,res)=>res.json(req.user));
app.post('/api/logout',auth(),(req,res)=>{sessions.delete(req.headers.authorization?.replace(/^Bearer /,''));res.json({ok:true});});
app.get('/api/orders',auth(),(req,res)=>{const rows=req.user.role!=='staff'?db.prepare("SELECT * FROM orders WHERE status NOT IN ('Collected','Rejected') OR id IN (SELECT id FROM orders WHERE status IN ('Collected','Rejected') ORDER BY id DESC LIMIT 200) ORDER BY id DESC").all():db.prepare('SELECT * FROM orders WHERE employee_number=? ORDER BY id DESC LIMIT 50').all(req.user.number);res.json(rows.map(publicOrder));});
app.get('/api/orders/activity',auth('staff'),(req,res)=>{
 const currentMonth=businessDay().slice(0,7);
 const month=req.query.month??currentMonth;
 if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month<'1900-01'||month>currentMonth)return res.status(400).json({error:'Choose a valid month up to the current month.'});
 const activity=staffActivity(db,req.user.number,month);
 res.json({...activity,orders:activity.orders.map(publicOrder),trends:staffTrends(db,req.user.number,month)});
});
app.post('/api/orders',auth('staff'),(req,res)=>{
 db.exec('BEGIN IMMEDIATE');
 try{
  const existing=db.prepare('SELECT 1 FROM orders WHERE request_id=?')
   .get(typeof req.body?.requestId==='string'?req.body.requestId:'');
  const order=submitOrder(db,req.user,req.body??{});
  const result=existing?order:telegram.received(order);
  db.exec('COMMIT');
  res.status(201).json(publicOrder(result));
 }catch(e){
  db.exec('ROLLBACK');
  res.status(400).json({error:e.message});
 }
});
app.get('/api/orders/:id',auth(),(req,res)=>{
 const order=db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
 if(!order||(req.user.role==='staff'&&order.employee_number!==req.user.number))return res.status(404).json({error:'Order not found.'});
 res.json(publicOrder(order));
});
app.get('/api/telegram/outbox',auth('admin'),(req,res)=>{
 res.json(db.prepare(`SELECT id,order_id,event,mode,message,state,attempts,last_error FROM telegram_outbox
  ORDER BY id DESC LIMIT 100`).all());
});
app.post('/api/telegram/outbox/:id/retry',auth('admin'),(req,res)=>{
 try{telegram.retry(req.params.id);res.json({ok:true});}
 catch(error){res.status(error.status||400).json({error:error.message});}
});
app.patch('/api/orders/:id',auth(['admin','chef']),(req,res)=>{
 db.exec('BEGIN IMMEDIATE');
 try{
  const order=db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if(!order)throw Object.assign(new Error('Order not found.'),{status:404});
  const body=req.body??{};
  const {payment_status=order.payment_status,reason=''}=body;
  if(!['Paid','Unpaid'].includes(payment_status)||typeof reason!=='string'||reason.length>300)throw Object.assign(new Error('Invalid order update.'),{status:400});
  const paymentChanged=payment_status!==order.payment_status;
  if(paymentChanged&&req.user.role==='chef'&&(order.payment_method!=='Cash at collection'||payment_status==='Unpaid'))throw Object.assign(new Error('Only administrators can settle salary deductions or reverse payments.'),{status:403});
  if(paymentChanged&&payment_status==='Unpaid'&&!reason.trim())throw Object.assign(new Error('Enter a reason for reversing the payment.'),{status:400});
  const changed=transitionOrder(db,order,body,req.user);
  if(paymentChanged&&payment_status==='Paid'&&['Awaiting approval','Rejected'].includes(changed.status))throw Object.assign(new Error('Only approved orders can be marked paid.'),{status:400});
  if(paymentChanged){
   const now=new Date().toISOString();
   db.prepare('INSERT INTO payment_events(order_id,employee_number,employee_name,method,amount,action,actor_username,actor_name,created_at,reason) VALUES(?,?,?,?,?,?,?,?,?,?)').run(order.id,order.employee_number,order.employee_name,order.payment_method,payment_status==='Paid'?order.total:-order.total,payment_status,req.user.username,req.user.name,now,reason.trim());
   db.prepare('UPDATE orders SET payment_status=?,paid_at=?,paid_by=? WHERE id=?').run(payment_status,payment_status==='Paid'?now:null,payment_status==='Paid'?`${req.user.name} (${req.user.username})`:null,order.id);
  }
  if(changed.status!==order.status)telegram.changed(changed);
  db.exec('COMMIT');res.json({ok:true});
 }catch(error){db.exec('ROLLBACK');res.status(error.status||400).json({error:error.message});}
});
app.get('/api/orders/:id/payments',auth(['admin','chef']),(req,res)=>res.json(db.prepare('SELECT * FROM payment_events WHERE order_id=? ORDER BY id DESC').all(req.params.id)));
function menuInput(body){const {name,description,category,price,available,image='',tag=''}=body;if(typeof name!=='string'||!name.trim()||name.length>100||typeof description!=='string'||description.length>300||!menuCategories.includes(category)||!Number.isInteger(price)||price<0||price>10000000||![0,1].includes(available)||typeof image!=='string'||(image&&!/^photo-[\w-]+$/.test(image))||typeof tag!=='string'||tag.length>30)throw new Error('Check item details, category and price.');return[name.trim(),description.trim(),category,price,available,image,tag];}
app.post('/api/menu',auth('admin'),(req,res)=>{try{const data=menuInput(req.body);const r=db.prepare('INSERT INTO menu(name,description,category,price,available,image,tag) VALUES(?,?,?,?,?,?,?)').run(...data);res.status(201).json({id:Number(r.lastInsertRowid)});}catch(e){res.status(400).json({error:e.message});}});
app.put('/api/menu/:id',auth('admin'),(req,res)=>{try{const data=menuInput(req.body);const r=db.prepare('UPDATE menu SET name=?,description=?,category=?,price=?,available=?,image=?,tag=? WHERE id=?').run(...data,req.params.id);if(!r.changes)return res.status(404).json({error:'Item not found.'});res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}});
app.get('/api/employees',auth('admin'),(req,res)=>res.json(db.prepare('SELECT number,name,phone,active FROM employees ORDER BY name').all()));
app.post('/api/employees',auth('admin'),(req,res)=>{
 const {number,name,phone}=req.body??{};
 const employeeNumber=typeof number==='string'?number.trim():'';
 const employeeName=typeof name==='string'?name.trim():'';
 const normalizedPhone=employeePhone(phone);
 if(!/^[-\w]{1,30}$/.test(employeeNumber)||!employeeName||employeeName.length>100||!normalizedPhone){
  return res.status(400).json({error:'Enter a valid employee number, name and phone number with 7–15 digits.'});
 }
 const added=db.prepare(`INSERT INTO employees(number,name,phone,pin) VALUES(?,?,?,'')
  ON CONFLICT(number) DO NOTHING RETURNING number,name,phone,active`).get(employeeNumber,employeeName,normalizedPhone);
 if(!added)return res.status(409).json({error:'That employee number already exists.'});
 res.status(201).json(added);
});
app.post('/api/employees/import',auth('admin'),(req,res)=>{
 try{
  if(typeof req.body?.csv!=='string')throw new Error('Provide a CSV file.');
  const rows=parse(req.body.csv,{columns:true,skip_empty_lines:true,trim:true,bom:true});
  if(!rows.length||rows.length>2000)throw new Error('Import 1–2000 employees at a time.');
  const numbers=new Set();
  for(const row of rows){
   const phone=employeePhone(row.phone);
   if(!/^[-\w]{1,30}$/.test(row.number||'')||!row.name||row.name.length>100||!phone||numbers.has(row.number)){
    throw new Error('Each row needs a unique employee number, name and phone number with 7–15 digits.');
   }
   row.phone=phone;
   numbers.add(row.number);
  }
  const upsert=db.prepare(`INSERT INTO employees(number,name,phone,pin) VALUES(?,?,?,'')
   ON CONFLICT(number) DO UPDATE SET name=excluded.name,phone=excluded.phone,pin=''`);
  db.exec('BEGIN');
  try{
   for(const row of rows)upsert.run(row.number,row.name,row.phone);
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  for(const row of rows)revoke('staff',row.number);
  res.json({count:rows.length});
 }catch(e){res.status(400).json({error:e.message});}
});
app.post('/api/account/password',auth(['admin','chef']),(req,res)=>{
 const {current,newPassword}=req.body??{};
 const account=db.prepare('SELECT password FROM team_accounts WHERE username=?').get(req.user.username);
 if(typeof current!=='string'||current.length>128||!checkPin(current,account.password))return res.status(400).json({error:'Current password is incorrect.'});
 if(typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128||newPassword===current){
  return res.status(400).json({error:'Choose a different password with 12–128 characters.'});
 }
 db.prepare('UPDATE team_accounts SET password=? WHERE username=?').run(hashPin(newPassword),req.user.username);
 revoke(req.user.role,req.user.username);
 res.json({ok:true});
});
app.patch('/api/employees/:number',auth('admin'),(req,res)=>{
 const {active,phone}=req.body??{};
 const employee=db.prepare('SELECT active,phone FROM employees WHERE number=?').get(req.params.number);
 if(!employee)return res.status(404).json({error:'Employee not found.'});
 const normalizedPhone=phone===undefined?employee.phone:employeePhone(phone);
 if((active!==undefined&&![0,1].includes(active))||(phone!==undefined&&!normalizedPhone)||
    (active===undefined&&phone===undefined)){
  return res.status(400).json({error:'Choose an account status or enter a phone number with 7–15 digits.'});
 }
 db.prepare("UPDATE employees SET active=?,phone=?,pin='' WHERE number=?")
  .run(active??employee.active,normalizedPhone,req.params.number);
 revoke('staff',req.params.number);
 res.json({ok:true});
});
app.get('/api/team',auth('admin'),(req,res)=>res.json(db.prepare('SELECT username,name,role,active FROM team_accounts ORDER BY name').all()));
app.post('/api/team',auth('admin'),(req,res)=>{
 const {username,name,role,password}=req.body;
 if(typeof username!=='string'||!/^[-a-z0-9_]{3,30}$/.test(username)||typeof name!=='string'||!name.trim()||name.length>100||!['chef','admin'].includes(role)||typeof password!=='string'||password.length<12||password.length>128)return res.status(400).json({error:'Use a unique lowercase username (3–30 letters/numbers), name, role and password of 12–128 characters.'});
 if(db.prepare('SELECT username FROM team_accounts WHERE username=?').get(username))return res.status(409).json({error:'That username is already in use.'});
 db.prepare('INSERT INTO team_accounts(username,name,role,password) VALUES(?,?,?,?)').run(username,name.trim(),role,hashPin(password));res.status(201).json({ok:true});
});
app.patch('/api/team/:username',auth('admin'),(req,res)=>{
 const account=db.prepare('SELECT * FROM team_accounts WHERE username=?').get(req.params.username);if(!account)return res.status(404).json({error:'Account not found.'});
 const {active,password}=req.body;
 if((active!==undefined&&![0,1].includes(active))||(password!==undefined&&(typeof password!=='string'||password.length<12||password.length>128))||(active===undefined&&password===undefined))return res.status(400).json({error:'Choose a valid status or a password with 12–128 characters.'});
 if(active===0&&(account.username===req.user.username||(account.role==='admin'&&db.prepare("SELECT COUNT(*) AS n FROM team_accounts WHERE role='admin' AND active=1").get().n<=1)))return res.status(400).json({error:'You cannot deactivate yourself or the last active administrator.'});
 db.prepare('UPDATE team_accounts SET active=?,password=? WHERE username=?').run(active??account.active,password?hashPin(password):account.password,account.username);revoke('team',account.username);res.json({ok:true});
});
app.get('/api/reports',auth('admin'),(req,res)=>{try{res.json(report(db,req.query.date||businessDay(),req.query.month||businessDay().slice(0,7)));}catch(e){res.status(400).json({error:e.message});}});
app.get('/api/reports/export',auth('admin'),(req,res)=>{try{
 const r=report(db,req.query.date||businessDay(),req.query.month||businessDay().slice(0,7));const type=req.query.type;if(!['cash','salary'].includes(type))throw new Error('Choose cash or salary export.');
 const rows=type==='cash'?[['Order','Employee number','Employee','Action','Amount','Currency','Recorded by','Username','UTC time','Maldives time','Reason'],...r.cash.events.map(x=>[x.order_id,x.employee_number,x.employee_name,x.action,(x.amount/100).toFixed(2),process.env.CURRENCY||'USD',x.actor_name,x.actor_username,x.created_at,new Date(new Date(x.created_at).getTime()+5*3600000).toISOString().replace('Z','+05:00'),x.reason])]:[['Employee number','Employee','Orders','Gross','Already settled','Outstanding deduction','Currency','Month','Allowance handling'],...r.salary.employees.map(x=>[x.number,x.name,x.orders,(x.gross/100).toFixed(2),(x.settled/100).toFixed(2),(x.outstanding/100).toFixed(2),process.env.CURRENCY||'USD',r.month,'No automatic allowance adjustment'])];
 res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition',`attachment; filename="staffbar-${type}-${type==='cash'?r.date:r.month}.csv"`);res.send(csv(rows));
 }catch(e){res.status(400).json({error:e.message});}});

app.use('/api',(req,res)=>res.status(404).json({error:'API route not found.'}));
app.use(express.static(path.join(root,'dist')));app.get('/{*path}',(req,res)=>res.sendFile(path.join(root,'dist/index.html')));
app.use((err,req,res,next)=>{console.error(err.message);res.status(err.status||500).json({error:err.status===400?'Invalid request.':'Something went wrong. Please try again.'});});
app.listen(Number(process.env.PORT)||3001,process.env.HOST||'127.0.0.1',()=>console.log(`Staff Bar API: http://${process.env.HOST||'127.0.0.1'}:${process.env.PORT||3001}`));
