// Run with Node's --env-file option after pilot recipients message the bot.
const token = process.env.TELEGRAM_BOT_TOKEN || '';
if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) {
 console.error('Set TELEGRAM_BOT_TOKEN in a local environment file.');
 process.exit(1);
}
try {
 const response = await fetch('https://api.telegram.org/bot'+token+'/getUpdates',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({allowed_updates:['message']}),signal:AbortSignal.timeout(8000),
 });
 const data = await response.json();
 if (!response.ok || !data.ok) throw new Error();
 const chats = new Map();
 for (const entry of data.result) {
  const chat = entry.message?.chat;
  if (chat) chats.set(String(chat.id),chat.type);
 }
 if (!chats.size) console.log('No recent messages. Ask a tester to send /start to the bot, then rerun.');
 for (const [id,type] of chats) console.log(type+' '+id);
} catch {
 console.error('Unable to read bot updates. Check the token, network, and whether a webhook is already configured.');
 process.exitCode=1;
}
