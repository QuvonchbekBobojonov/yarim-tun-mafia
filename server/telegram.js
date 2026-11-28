import { createHmac, timingSafeEqual } from 'node:crypto';

export const WEBHOOK_PATH = '/api/telegram/webhook';
export const PLAY_BUTTON = 'O‘yinni ochish';
const SCREENSHOTS = [
  ['bosh-ekran.jpg', '🏙 Bosh ekran'],
  ['kutish-xonasi.jpg', '👥 Kutish xonasi'],
  ['ovoz-berish.jpg', '🗳 Ovoz berish']
].map(([file, caption]) => ({
  type: 'photo',
  media: 'https://raw.githubusercontent.com/QuvonchbekBobojonov/yarim-tun-mafia/main/assets/screenshots/' + file,
  caption
}));

export function webhookSecret(botToken) {
  return createHmac('sha256', botToken).update('yarim-tun/start-webhook/v1').digest('hex');
}

export async function callTelegram(botToken, method, body = {}) {
  const response = await fetch('https://api.telegram.org/bot' + botToken + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000)
  });
  const data = await response.json();
  if (!response.ok || !data.ok) {
    const status = data.error_code ?? response.status;
    throw Object.assign(new Error('Telegram ' + method + ' failed (' + status + ').'), {
      status, retryAfter: data.parameters?.retry_after
    });
  }
  return data.result;
}

export function installTelegramWebhook(app, db, { botToken, botUsername, legacyBotUsername, origin, send, groupRoom }) {
  const secret = Buffer.from(webhookSecret(botToken));
  const pending = new Map();
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_start_replies (
    update_id INTEGER PRIMARY KEY, replied_at INTEGER NOT NULL
  )`);
  const handled = db.prepare('SELECT 1 FROM telegram_start_replies WHERE update_id = ?');
  const markHandled = db.prepare('INSERT INTO telegram_start_replies VALUES (?, ?)');
  const prune = db.prepare('DELETE FROM telegram_start_replies WHERE replied_at < ?');
  const handles = new Set([botUsername, legacyBotUsername].filter(Boolean).map(name => name.toLowerCase()));

  async function reply(updateId, body) {
    try {
      if (body.album) await send('sendMediaGroup', { chat_id: body.chat_id, media: body.album });
      if (body.message) await send('sendMessage', body.message);
      else if (!body.album) await send('sendMessage', body);
    } catch (error) {
      if (error.status !== 403) throw error;
    }
    markHandled.run(updateId, Date.now());
  }

  function responseTo(message, commandText, argument) {
    const chatId = message?.chat?.id;
    if (!Number.isSafeInteger(chatId) || message.from?.is_bot) return null;
    const [command, target, extra] = commandText.split('@');
    if (extra !== undefined || (target !== undefined && !handles.has(target))) return null;
    const play = { text: PLAY_BUTTON, web_app: { url: origin } };
    if (message.chat.type === 'private' && command === '/start') {
      return {
        chat_id: chatId,
        text: '🌙 Yarim Tun’ga xush kelibsiz!\n\nDo‘stlaringiz bilan Mafia o‘ynash uchun xona yarating yoki xona kodi bilan qo‘shiling. O‘yin 5–10 kishiga mo‘ljallangan.',
        reply_markup: { inline_keyboard: [
          [play],
          [{ text: 'Guruhga qo‘shish', url: 'https://t.me/' + botUsername + '?startgroup=mafia' }]
        ] }
      };
    }
    if (message.chat.type === 'private' && command === '/help') {
      return {
        chat_id: chatId,
        text: '🌙 Yarim Tun’ni qanday o‘ynash mumkin?\n\n'
          + 'Xona yarating yoki do‘stingiz yuborgan kodni kiriting. Xonaga 5–10 kishi yig‘ilgach, xona egasi o‘yinni boshlaydi.\n\n'
          + '👥 Telegram guruhida: botni qo‘shing va /start deb yozing.\n'
          + '🎙 Bir joyda yig‘ilsangiz: «Jonli davrada» rejimini tanlang.\n\n'
          + '/rules — o‘yin qoidalari\n/privacy — maxfiylik ma’lumoti',
        reply_markup: { inline_keyboard: [[play]] }
      };
    }
    if (message.chat.type === 'private' && command === '/rules') {
      return {
        chat_id: chatId,
        text: '📖 Yarim Tun qoidalari\n\n'
          + '🌙 Tun: Mafiya nishon tanlaydi, Shifokor himoya qiladi, Detektiv bir o‘yinchini tekshiradi.\n'
          + '☀️ Kun: tirik o‘yinchilar muhokama qiladi va ovoz beradi. Teng ovozda hech kim chiqmaydi.\n\n'
          + 'Mafiya a’zolari qolmasa, shahar yutadi. Mafiya soni boshqa tirik o‘yinchilar soniga tenglashsa yoki oshsa, Mafiya yutadi.',
        reply_markup: { inline_keyboard: [[play]] }
      };
    }
    if (message.chat.type === 'private' && command === '/privacy') {
      return {
        chat_id: chatId,
        text: '🔒 Maxfiylik ma’lumoti\n\nYarim Tun Telegram hisobingiz va xonadagi o‘yin holatini sessiya hamda o‘yin ishlashi uchun ishlatadi.',
        reply_markup: { inline_keyboard: [[{ text: 'To‘liq ma’lumot', url: new URL('/privacy.html', origin).href }]] }
      };
    }
    if (command === '/screens' && ['private', 'group', 'supergroup'].includes(message.chat.type)) {
      return {
        chat_id: chatId,
        album: SCREENSHOTS,
        message: {
          chat_id: chatId,
          text: '🌙 Yarim Tun telefonda shunday ko‘rinadi. O‘yinni ochib, do‘stlaringiz bilan boshlang.',
          reply_markup: { inline_keyboard: [[play]] }
        }
      };
    }
    const opensRoom = command === '/mafia' || (command === '/start' && (!argument || argument === 'mafia'));
    if (!['group', 'supergroup'].includes(message.chat.type) || message.sender_chat
      || !Number.isSafeInteger(message.from?.id) || !opensRoom) return null;
    const threadId = message.is_topic_message && Number.isSafeInteger(message.message_thread_id)
      ? message.message_thread_id : null;
    const name = [message.from.first_name, message.from.last_name].filter(value => typeof value === 'string')
      .join(' ').trim().slice(0, 64) || 'O‘yinchi';
    const room = groupRoom(chatId + ':' + (threadId ?? ''), { id: 'tg-' + message.from.id, name });
    const url = 'https://t.me/' + botUsername + '?startapp=room_' + room.code + '&mode=fullscreen';
    const title = room.created ? '🌙 Yarim Tun xonasi ochildi!' : room.open ? '🌙 Yarim Tun xonasi tayyor.' : '🌙 Yarim Tun partiyasi davom etyapti.';
    return {
      chat_id: chatId,
      ...(threadId === null ? {} : { message_thread_id: threadId }),
      text: title + (room.open ? '\n\n5–10 kishi yig‘ilgach, xona egasi o‘yinni boshlaydi.' : '\n\nIshtirokchilar shu tugma orqali o‘z joyiga qaytishi mumkin.')
        + '\nXona kodi: ' + room.code,
      reply_markup: { inline_keyboard: [[{ text: room.open ? 'Xonaga qo‘shilish' : PLAY_BUTTON, url }]] }
    };
  }

  app.post(WEBHOOK_PATH, async (req, res) => {
    const provided = Buffer.from(req.get('X-Telegram-Bot-Api-Secret-Token') ?? '');
    if (provided.length !== secret.length || !timingSafeEqual(provided, secret)) return res.sendStatus(403);

    const { message, update_id: updateId } = req.body ?? {};
    const [command = '', argument] = typeof message?.text === 'string' ? message.text.trim().toLowerCase().split(/\s+/, 2) : [];
    if (!Number.isSafeInteger(updateId) || handled.get(updateId)) return res.sendStatus(200);
    try {
      if (!pending.has(updateId)) {
        const body = responseTo(message, command, argument);
        if (!body) return res.sendStatus(200);
        pending.set(updateId, reply(updateId, body));
      }
      await pending.get(updateId);
      return res.sendStatus(200);
    } catch {
      console.error('Telegram command reply failed; Telegram can retry the update.');
      return res.sendStatus(503);
    } finally {
      pending.delete(updateId);
    }
  });

  return () => prune.run(Date.now() - 2 * 24 * 60 * 60 * 1000);
}
