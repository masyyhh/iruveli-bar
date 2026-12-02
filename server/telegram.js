import {foodCategories} from '../shared/menu.js';

const eligibleCategories = new Set([
 ...foodCategories, 'Signature Mocktails', 'Zero Proof Classics', 'Smoothies', 'Milkshakes',
 'Fresh Squeezed Juices', 'Soft Drinks', 'Iced Coffee and Tea', 'Coffee', 'Classic Tea',
]);

export function telegramConfig(env) {
 const mode = env.TELEGRAM_MODE || 'off';
 if (!['off', 'preview', 'live'].includes(mode)) throw new Error('Choose TELEGRAM_MODE=off, preview or live.');
 const config = {mode, staffChats: new Map(), chefChat: '', token: ''};
 if (mode !== 'live') return config;

 let staff;
 try { staff = JSON.parse(env.TELEGRAM_STAFF_CHATS || '{}'); }
 catch { throw new Error('TELEGRAM_STAFF_CHATS must be a JSON object.'); }
 if (!staff || typeof staff !== 'object' || Array.isArray(staff)) {
  throw new Error('TELEGRAM_STAFF_CHATS must be a JSON object.');
 }
 for (const [number, chat] of Object.entries(staff)) {
  if (!/^[-\w]{1,30}$/.test(number) || typeof chat !== 'string' || !/^[1-9]\d{0,15}$/.test(chat)) {
   throw new Error('Map employee numbers to private Telegram chat IDs written as strings.');
  }
  config.staffChats.set(number, chat);
 }
 if (new Set(config.staffChats.values()).size !== config.staffChats.size) {
  throw new Error('Each pilot employee must use a separate private Telegram chat.');
 }
 config.chefChat = env.TELEGRAM_CHEF_CHAT || '';
 config.token = env.TELEGRAM_BOT_TOKEN || '';
 if (!/^\d+:[A-Za-z0-9_-]+$/.test(config.token) ||
     !/^-?[1-9]\d{0,15}$/.test(config.chefChat) ||
     config.staffChats.size === 0 || [...config.staffChats.values()].includes(config.chefChat)) {
  throw new Error('Telegram live mode requires a bot token, distinct chef chat ID and at least one staff chat.');
 }
 return config;
}

export function createTelegram(db, config, fetchMessage = fetch) {
 const preview = config.mode === 'preview';
 const status = preview ? 'Telegram preview' : 'Telegram queued';
 const insert = db.prepare(`INSERT INTO telegram_outbox(order_id,event,mode,chat_id,message,state,next_attempt_at)
  VALUES(?,?,?,?,?,?,?) ON CONFLICT(order_id,event) DO NOTHING`);
 const find = db.prepare("SELECT mode,chat_id FROM telegram_outbox WHERE order_id=? AND event='confirmation'");
 const itemCategory = db.prepare('SELECT category FROM menu WHERE id=?');
 const activeEmployee = db.prepare('SELECT active FROM employees WHERE number=?');
 const enqueue = (order, event, chat, message) => {
  if (chat) insert.run(order.id, event, config.mode, chat, message, preview ? 'preview' : 'queued', Date.now());
 };
 const orderNumber = order => '#'+String(order.id).padStart(4,'0');
 const staffChat = number => preview ? 'preview-staff' : config.staffChats.get(number);

 function received(order) {
  if (config.mode === 'off' || !staffChat(order.employee_number)) return order;
  const items = JSON.parse(order.items);
  if (!items.length || items.some(item => !eligibleCategories.has(itemCategory.get(item.id)?.category))) return order;
  const reference = orderNumber(order);
  enqueue(order, 'confirmation', staffChat(order.employee_number), 'Raalhu Bar received order '+reference+'. Follow its status in My orders.');
  enqueue(order, 'kitchen', preview ? 'preview-kitchen' : config.chefChat, 'New Raalhu Bar order '+reference+'. Open the counter dashboard to review it.');
  if (!find.get(order.id)) return order;
  db.prepare('UPDATE orders SET notification_status=? WHERE id=?').run(status,order.id);
  return {...order,notification_status:status};
 }

 function ready(order) {
  if (config.mode === 'off') return;
  const previous = find.get(order.id);
  const chat = staffChat(order.employee_number);
  if (previous?.mode === config.mode && previous.chat_id === chat) {
   enqueue(order, 'pickup', chat, 'Raalhu Bar order '+orderNumber(order)+' is ready. Please collect it at the bar.');
  }
 }

 let running = false;
 async function deliver() {
  if (config.mode !== 'live' || running) return;
  running = true;
  try {
   const jobs = db.prepare(`SELECT q.*,o.employee_number FROM telegram_outbox q JOIN orders o ON o.id=q.order_id
    WHERE q.mode='live' AND q.state='queued' AND q.next_attempt_at<=? ORDER BY q.id LIMIT 10`).all(Date.now());
   const finish = db.prepare('UPDATE telegram_outbox SET state=?,attempts=?,next_attempt_at=? WHERE id=?');
   for (const job of jobs) {
    const chat = job.event === 'kitchen' ? config.chefChat : staffChat(job.employee_number);
    if (chat !== job.chat_id || (job.event !== 'kitchen' && !activeEmployee.get(job.employee_number)?.active)) {
     finish.run('skipped',job.attempts,Date.now(),job.id);
     continue;
    }
    let retry = true;
    let retryAfter = 0;
    try {
     const response = await fetchMessage('https://api.telegram.org/bot'+config.token+'/sendMessage',{
      method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(8000),
      body:JSON.stringify({chat_id:job.chat_id,text:job.message,protect_content:true}),
     });
     const result = await response.json();
     if (response.ok && result.ok === true) {
      finish.run('sent',job.attempts+1,Date.now(),job.id);
      continue;
     }
     const code = result.error_code || response.status;
     retry = code === 429 || code >= 500;
     retryAfter = Number(result.parameters?.retry_after) || 0;
    } catch {
     // Transient transport failure. Keep credentials and provider payloads out of logs.
    }
    const attempts = job.attempts+1;
    const delay = Math.max(5 * 2**attempts,retryAfter)*1000;
    finish.run(retry && attempts<5 ? 'queued' : 'failed',attempts,Date.now()+delay,job.id);
   }
  } finally {
   running = false;
  }
 }

 return {received,ready,deliver};
}
