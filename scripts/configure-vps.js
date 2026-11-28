import { writeFile } from 'node:fs/promises';

async function configure() {
  const publicUrl = new URL(process.argv[2]);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (publicUrl.protocol !== 'https:' || publicUrl.username || publicUrl.password || publicUrl.pathname !== '/'
    || publicUrl.search || publicUrl.hash) throw new Error('HTTPS manzilini tekshiring.');
  if (!token || !/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)) throw new Error('Bot API tokenini tekshiring.');
  const reply = await fetch('https://api.telegram.org/bot' + token + '/getMe', {
    method: 'POST', signal: AbortSignal.timeout(12_000)
  });
  if (!reply.ok) throw new Error('Telegram tokenni tasdiqlamadi.');
  const data = await reply.json();
  const username = data.result?.username;
  if (!data.ok || !data.result.is_bot || !/^[A-Za-z0-9_]+$/.test(username ?? '')) {
    throw new Error('Telegram bot username’ini tekshira olmadi.');
  }
  await writeFile('.env', [
    'PUBLIC_HOST=' + publicUrl.hostname,
    'PUBLIC_URL=' + publicUrl.origin,
    'TELEGRAM_BOT_USERNAME=' + username,
    'TELEGRAM_BOT_TOKEN=' + token,
    ''
  ].join('\n'), { flag: 'wx', mode: 0o600 });
  console.log('Tayyor: @' + username + '. Koddagi sozlamalarni saqlash muvaffaqiyatli yakunlandi.');
}

configure().catch(error => {
  console.error(error.code === 'EEXIST' ? '.env mavjud, fayl saqlandi.' : error.message);
  process.exitCode = 1;
});
