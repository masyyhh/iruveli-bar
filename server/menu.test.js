import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createStore, submitOrder} from './store.js';
import {migrateBeverageMenu} from './menu-migration.js';

test('complete beverage menu has every category, distinct tea choices and fractional prices',()=>{
 const db=createStore(':memory:');
 const rows=db.prepare('SELECT * FROM menu').all();
 assert.equal(rows.length,71);
 assert.equal(new Set(rows.map(x=>x.category)).size,18);
 const expected={'Oreo Milkshake':350,'Jack and Coke':450,'Iced Lemon Tea':150,'Beefeater':250,'Red Wine':1500,'White Wine':1500,'Rosé Wine':1500};
 for(const [name,price] of Object.entries(expected)) assert.equal(rows.find(x=>x.name===name)?.price,price,name);
 for(const name of ['Green Tea','English Breakfast','Earl Grey','Chamomile','Peppermint'])assert.equal(rows.find(x=>x.name===name)?.price,100,name);
 const wine=rows.find(x=>x.name==='Rosé Wine');
 const order=submitOrder(db,{number:'test',name:'Test'},{requestId:crypto.randomUUID(),items:[{id:wine.id,quantity:2}],note:'',paymentMethod:'Cash at collection'});
 assert.equal(order.total,3000);
 db.close();
});

test('migration replaces demo items, preserves custom items and order snapshots, and runs once',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'raalhu-menu-'));const file=path.join(dir,'test.sqlite');
 try {
  let db=createStore(file);
  db.exec("DELETE FROM menu; DELETE FROM app_migrations;");
  db.prepare('INSERT INTO menu(name,description,category,price,image,tag) VALUES(?,?,?,?,?,?)').run('Grilled chicken burger','Flame-grilled chicken, crisp lettuce & our house sauce.','Meals',6500,'photo-1568901346375-23c9450c58cd','Bestseller');
  const demo=db.prepare('SELECT id FROM menu').get();
  const before=submitOrder(db,{number:'test',name:'Test'},{requestId:crypto.randomUUID(),items:[{id:demo.id,quantity:1}],note:'',paymentMethod:'Salary deduction'});
  db.prepare('INSERT INTO menu(name,description,category,price) VALUES(?,?,?,?)').run('Custom drink','Keep this','Drinks',500);
  migrateBeverageMenu(db);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM menu').get().n,72);
  assert.equal(db.prepare('SELECT id FROM menu WHERE id=?').get(demo.id),undefined);
  assert.equal(db.prepare("SELECT price FROM menu WHERE name='Custom drink'").get().price,500);
  assert.equal(db.prepare('SELECT total FROM orders WHERE id=?').get(before.id).total,6500);
  assert.equal(JSON.parse(db.prepare('SELECT items FROM orders WHERE id=?').get(before.id).items)[0].name,'Grilled chicken burger');
  db.prepare("UPDATE menu SET price=425,available=0 WHERE name='Shift Starter'").run();db.close();
  db=createStore(file);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM menu').get().n,72);
  const edited=db.prepare("SELECT * FROM menu WHERE name='Shift Starter'").get();assert.equal(edited.price,425);assert.equal(edited.available,0);
  db.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});
