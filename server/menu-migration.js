import {beverageMenu} from '../shared/menu.js';

// Exact demo fingerprints prevent removal of administrator-created or edited items.
const demoItems = [
 ['Grilled chicken burger','Flame-grilled chicken, crisp lettuce & our house sauce.','Meals',6500,'photo-1568901346375-23c9450c58cd','Bestseller'],
 ['Chicken fried rice','Wok-tossed rice, tender chicken, vegetables & egg.','Meals',5500,'photo-1603133872878-684f208fb84b','Staff favorite'],
 ['Club sandwich','Toasted layers of chicken, egg, lettuce & tomato.','Meals',4500,'photo-1528735602780-2552fd46c7af',''],
 ['Vegetable noodles','Stir-fried noodles with colorful garden vegetables.','Meals',4500,'photo-1512621776951-a57141f2eefd','Vegetarian'],
 ['Golden french fries','Crispy golden fries with a little sea salt.','Snacks',2500,'photo-1573080496219-bb080dd4f877',''],
 ['Fresh watermelon juice','Freshly blended watermelon. A little tropical refresh.','Drinks',2000,'photo-1613478223719-2ab802602423','Fresh'],
 ['Iced coffee','Fresh coffee over ice with creamy milk.','Drinks',2500,'photo-1517701604599-bb29b565090c',''],
 ['Chocolate brownie','Rich chocolate, a soft center & a well-earned treat.','Desserts',2000,'photo-1606313564200-e75d5e30476c',''],
];

export function migrateBeverageMenu(db) {
 db.exec('CREATE TABLE IF NOT EXISTS app_migrations(name TEXT PRIMARY KEY)');
 const version='raalhu-beverage-menu-v1';
 if(db.prepare('SELECT name FROM app_migrations WHERE name=?').get(version)) return;
 db.exec('BEGIN');
 try {
  const remove=db.prepare('DELETE FROM menu WHERE name=? AND description=? AND category=? AND price=? AND image=? AND tag=?');
  for(const item of demoItems) remove.run(...item);
  const insert=db.prepare('INSERT INTO menu(name,description,category,price) VALUES(?,?,?,?)');
  for(const item of beverageMenu) insert.run(item.name,item.description,item.category,item.price);
  db.prepare('INSERT INTO app_migrations(name) VALUES(?)').run(version);
  db.exec('COMMIT');
 } catch(error) { db.exec('ROLLBACK'); throw error; }
}
