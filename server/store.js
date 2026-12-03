import { DatabaseSync } from 'node:sqlite';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import {migrateBeverageMenu} from './menu-migration.js';
export function hashPin(pin) { const salt=randomBytes(16).toString('hex'); return `${salt}:${scryptSync(pin,salt,32).toString('hex')}`; }
export function checkPin(pin, stored) { const [salt,hash]=stored.split(':'); const a=scryptSync(pin,salt,32); const b=Buffer.from(hash,'hex'); return a.length===b.length && timingSafeEqual(a,b); }
export function createStore(filename, demo=false) {
 if(filename!==':memory:') mkdirSync(path.dirname(filename),{recursive:true});
 const db=new DatabaseSync(filename); db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS employees(number TEXT PRIMARY KEY,name TEXT NOT NULL,phone TEXT NOT NULL,pin TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS menu(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,description TEXT NOT NULL,category TEXT NOT NULL,price INTEGER NOT NULL,available INTEGER NOT NULL DEFAULT 1,image TEXT NOT NULL DEFAULT '',tag TEXT NOT NULL DEFAULT '');
 CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT,employee_number TEXT NOT NULL,employee_name TEXT NOT NULL,items TEXT NOT NULL,total INTEGER NOT NULL,note TEXT NOT NULL,payment_method TEXT NOT NULL,payment_status TEXT NOT NULL DEFAULT 'Unpaid',status TEXT NOT NULL DEFAULT 'Received',created_at TEXT NOT NULL,request_id TEXT UNIQUE NOT NULL,notification_status TEXT NOT NULL DEFAULT 'Not configured');`);
 // Additive migrations preserve existing employees and orders.
 const employeeColumns=new Set(db.prepare('PRAGMA table_info(employees)').all().map(x=>x.name));
 if(!employeeColumns.has('active')) db.exec('ALTER TABLE employees ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
 const orderColumns=new Set(db.prepare('PRAGMA table_info(orders)').all().map(x=>x.name));
 for(const column of ['paid_at','paid_by']) if(!orderColumns.has(column)) db.exec(`ALTER TABLE orders ADD COLUMN ${column} TEXT`);
 if(!orderColumns.has('rejection_reason'))db.exec("ALTER TABLE orders ADD COLUMN rejection_reason TEXT NOT NULL DEFAULT ''");
 if(!orderColumns.has('version'))db.exec('ALTER TABLE orders ADD COLUMN version INTEGER NOT NULL DEFAULT 0');
 db.exec("UPDATE orders SET status='Awaiting approval' WHERE status='Received'");
 db.exec(`CREATE TABLE IF NOT EXISTS order_events(
  id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),
  from_status TEXT NOT NULL,to_status TEXT NOT NULL,actor_username TEXT NOT NULL,
  actor_name TEXT NOT NULL,created_at TEXT NOT NULL,reason TEXT NOT NULL DEFAULT ''
 ); CREATE INDEX IF NOT EXISTS order_events_order ON order_events(order_id,id);`);
 db.exec(`CREATE TABLE IF NOT EXISTS team_accounts(username TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','chef')),password TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE IF NOT EXISTS payment_events(id INTEGER PRIMARY KEY AUTOINCREMENT,order_id INTEGER NOT NULL REFERENCES orders(id),employee_number TEXT NOT NULL,employee_name TEXT NOT NULL,method TEXT NOT NULL,amount INTEGER NOT NULL,action TEXT NOT NULL,actor_username TEXT NOT NULL,actor_name TEXT NOT NULL,created_at TEXT NOT NULL,reason TEXT NOT NULL DEFAULT '');
 CREATE INDEX IF NOT EXISTS payment_events_created ON payment_events(created_at);
 CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
 CREATE INDEX IF NOT EXISTS orders_employee_created ON orders(employee_number,created_at);
 CREATE TABLE IF NOT EXISTS telegram_outbox(
  id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),event TEXT NOT NULL,
  mode TEXT NOT NULL,chat_id TEXT NOT NULL,message TEXT NOT NULL,state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,next_attempt_at INTEGER NOT NULL,UNIQUE(order_id,event)
 );
 CREATE INDEX IF NOT EXISTS telegram_outbox_pending ON telegram_outbox(mode,state,next_attempt_at);`);
 const outboxColumns=new Set(db.prepare('PRAGMA table_info(telegram_outbox)').all().map(x=>x.name));
 if(!outboxColumns.has('last_error'))db.exec("ALTER TABLE telegram_outbox ADD COLUMN last_error TEXT NOT NULL DEFAULT ''");
 migrateBeverageMenu(db);
 if(demo){
  const previous=db.prepare("SELECT name,phone,pin FROM employees WHERE number='1001'").get();
  if(!db.prepare('SELECT 1 FROM employees LIMIT 1').get()){
   db.prepare("INSERT INTO employees(number,name,phone,pin) VALUES(?,?,?,'')").run('1001','Alex Morgan','+9607001001');
  }else if(previous?.name==='Alex Morgan'&&!previous.phone&&previous.pin&&checkPin('1234',previous.pin)){
   db.prepare("UPDATE employees SET phone=?,pin='' WHERE number='1001'").run('+9607001001');
  }
 }
 return db;
}
export function submitOrder(db,employee,body){
 if(typeof body.requestId!=='string'||body.requestId.length<8||body.requestId.length>100) throw new Error('Invalid order reference.');
 const existing=db.prepare('SELECT * FROM orders WHERE request_id=?').get(body.requestId);
 if(existing){if(existing.employee_number!==employee.number) throw new Error('Invalid order reference.'); return existing;}
 if(!Array.isArray(body.items)||body.items.length<1||body.items.length>40) throw new Error('Choose at least one item (maximum 40).');
 if(!['Cash at collection','Salary deduction'].includes(body.paymentMethod)) throw new Error('Choose a valid payment method.');
 if(typeof body.note!=='string'||body.note.length>500) throw new Error('Notes must be under 500 characters.');
 let total=0; const seen=new Set();
 const items=body.items.map(x=>{if(!Number.isInteger(x.id)||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>20||seen.has(x.id)) throw new Error('Invalid item quantity.');seen.add(x.id); const item=db.prepare('SELECT * FROM menu WHERE id=? AND available=1').get(x.id); if(!item) throw new Error('An item is no longer available. Refresh your menu.');total+=item.price*x.quantity;return {id:item.id,name:item.name,price:item.price,quantity:x.quantity};});
 const result=db.prepare("INSERT INTO orders(employee_number,employee_name,items,total,note,payment_method,created_at,request_id,status) VALUES(?,?,?,?,?,?,?,?,'Awaiting approval')").run(employee.number,employee.name,JSON.stringify(items),total,body.note.trim(),body.paymentMethod,new Date().toISOString(),body.requestId);
 return db.prepare('SELECT * FROM orders WHERE id=?').get(result.lastInsertRowid);
}
