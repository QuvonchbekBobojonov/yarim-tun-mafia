import { callTelegram, PLAY_BUTTON, WEBHOOK_PATH, webhookSecret } from '../server/telegram.js';

const env = process.env;
const token = env.TELEGRAM_BOT_TOKEN;
const username = env.TELEGRAM_BOT_USERNAME?.replace(/^@/, '');
const appUrl = env.PUBLIC_URL;

async function main() {
  if (!token || !username || !appUrl || new URL(appUrl).protocol !== 'https:') {
    throw new Error('Set TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME and HTTPS PUBLIC_URL.');
  }
  const [health, bot] = await Promise.all([
    fetch(new URL('/healthz', appUrl), { signal: AbortSignal.timeout(10_000) }),
    callTelegram(token, 'getMe')
  ]);
  if (!health.ok || (await health.json()).ok !== true) throw new Error('The public game health check failed.');
  if (bot.username?.toLowerCase() !== username.toLowerCase()) throw new Error('Bot username does not match the token.');
  if (!process.argv.includes('--check')) {
    const url = new URL(WEBHOOK_PATH, appUrl).href;
    const current = await callTelegram(token, 'getWebhookInfo');
    if (current.url && current.url !== url) throw new Error('The bot already has another webhook.');
    // Confirm the live deployment has the handler before Telegram sends it updates.
    const probe = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': webhookSecret(token) },
      body: '{}',
      signal: AbortSignal.timeout(10_000)
    });
    if (probe.status !== 200) throw new Error('The public Telegram webhook did not accept a test request.');
    await callTelegram(token, 'setWebhook', { url, secret_token: webhookSecret(token), allowed_updates: ['message'] });
    await callTelegram(token, 'setChatMenuButton', {
      menu_button: { type: 'web_app', text: PLAY_BUTTON, web_app: { url: appUrl } }
    });
    const scope = { type: 'all_group_chats' };
    const commands = await callTelegram(token, 'getMyCommands', { scope });
    const groupCommands = [
      { command: 'start', description: 'Guruhda Mafia xonasini ochish' },
      { command: 'mafia', description: 'Mafia xonasiga kirish' },
      { command: 'screens', description: 'O‘yin ekranlarini ko‘rish' }
    ];
    await callTelegram(token, 'setMyCommands', {
      scope, commands: [...groupCommands, ...commands.filter(item => !groupCommands.some(entry => entry.command === item.command))]
    });
    const privateScope = { type: 'all_private_chats' };
    const privateCommands = [
      { command: 'start', description: 'Yarim Tun o‘yinini ochish' },
      { command: 'help', description: 'Xona ochish va qo‘shilish bo‘yicha yordam' },
      { command: 'rules', description: 'Mafia qoidalarini ko‘rish' },
      { command: 'screens', description: 'O‘yin ekranlarini ko‘rish' },
      { command: 'privacy', description: 'Maxfiylik ma’lumoti' }
    ];
    const existing = await callTelegram(token, 'getMyCommands', { scope: privateScope });
    await callTelegram(token, 'setMyCommands', {
      scope: privateScope,
      commands: [...privateCommands, ...existing.filter(item => !privateCommands.some(entry => entry.command === item.command))]
    });
  }
  console.log('Bot: @' + bot.username + ' | App: ' + appUrl);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
