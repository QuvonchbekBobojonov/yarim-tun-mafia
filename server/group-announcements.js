const LIFETIME = 5 * 60 * 1000;
const VOTING_REMINDER_MS = 10_000;

export function groupAnnouncements(room, previous, round, at, botUsername) {
  if (!room.groupKey) return [];
  const [chat, thread] = room.groupKey.split(':');
  const chatId = Number(chat);
  if (!Number.isSafeInteger(chatId) || chatId >= 0) return [];
  let text;
  const votingDeadline = previous === 'discussion' ? room.deadline : null;

  if (previous === 'lobby' || (previous === 'ended' && room.phase === 'night')) {
    text = '🎭 Yarim Tun boshlandi! ' + room.players.length + ' o‘yinchi.\n\n🌙 1-raund: tun boshlandi. Tungi amallar uchun 35 soniya.';
  } else if (previous === 'discussion') {
    text = '🗳 ' + round + '-raund: ovoz berish boshlandi!';
  } else {
    const result = room.event?.playerName ? room.event.playerName + ' o‘yindan chiqdi.' : 'Hech kim o‘yindan chiqmadi.';
    const winner = room.winner === 'mafia' ? 'Mafiya g‘alaba qildi!' : 'Shahar g‘alaba qildi!';
    if (previous === 'night') {
      text = '🌅 ' + round + '-raund tuni tugadi. ' + result;
      text += room.phase === 'ended'
        ? '\n\n🏆 O‘yin tugadi. ' + winner
        : '\n\n☀️ Kun boshlandi. Muhokama uchun 90 soniya.';
    } else if (previous === 'voting') {
      text = '🗳 ' + round + '-raund yakunlandi. ' + result;
      text += room.phase === 'ended'
        ? '\n\n🏆 O‘yin tugadi. ' + winner
        : '\n\n🌙 ' + room.round + '-raund: tun boshlandi. Tungi amallar uchun 35 soniya.';
    } else return [];
  }

  const notice = {
    id: [room.code, room.match, round, previous].join(':'),
    groupKey: room.groupKey,
    expires: votingDeadline ?? at + LIFETIME,
    body: {
      chat_id: chatId,
      ...(thread ? { message_thread_id: Number(thread) } : {}),
      ...(votingDeadline === null ? {} : { votingDeadline }),
      text,
      reply_markup: { inline_keyboard: [[{
        text: 'O‘yinga qaytish',
        url: 'https://t.me/' + botUsername + '?startapp=room_' + room.code + '&mode=fullscreen'
      }]] }
    }
  };
  if (votingDeadline === null) return [notice];

  const due = votingDeadline - VOTING_REMINDER_MS;
  return [
    { ...notice, expires: due },
    {
      ...notice, id: notice.id + ':reminder', due,
      body: { ...notice.body, text: '⏳ ' + round + '-raund: ovoz berish tugayapti!' }
    }
  ];
}

export function openGroupAnnouncements(db, send, now) {
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_group_announcements (
    id TEXT PRIMARY KEY, group_key TEXT NOT NULL, body TEXT NOT NULL,
    due_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
  )`);
  const insert = db.prepare(`INSERT OR IGNORE INTO telegram_group_announcements
    (id, group_key, body, due_at, expires_at) VALUES (?, ?, ?, ?, ?)`);
  const next = db.prepare(`SELECT item.* FROM telegram_group_announcements AS item
    WHERE item.due_at <= ? AND NOT EXISTS (
      SELECT 1 FROM telegram_group_announcements AS older
      WHERE older.group_key = item.group_key AND older.rowid < item.rowid
    )
    ORDER BY item.rowid LIMIT 1`);
  const remove = db.prepare('DELETE FROM telegram_group_announcements WHERE id = ?');
  const expire = db.prepare('DELETE FROM telegram_group_announcements WHERE expires_at <= ?');
  const defer = db.prepare('UPDATE telegram_group_announcements SET due_at = ?, attempts = attempts + 1 WHERE id = ?');
  let running;
  let stopped = false;

  function enqueue(notice) {
    const time = now();
    if (notice.expires <= time) return;
    insert.run(notice.id, notice.groupKey, JSON.stringify(notice.body), notice.due ?? time, notice.expires);
  }

  async function deliver() {
    expire.run(now());
    while (!stopped) {
      const item = next.get(now());
      if (!item) return;
      const sentAt = now();
      if (item.expires_at <= sentAt) {
        remove.run(item.id);
        continue;
      }
      try {
        const { votingDeadline, ...body } = JSON.parse(item.body);
        if (votingDeadline) {
          body.text += '\nOvoz berish uchun ' + Math.ceil((votingDeadline - sentAt) / 1000) + ' soniya qoldi.';
        }
        await send('sendMessage', body);
        remove.run(item.id);
      } catch (error) {
        if (error.status === 400 || error.status === 403) remove.run(item.id);
        else {
          const delay = Math.max((error.retryAfter ?? 0) * 1000, Math.min(2000 * 2 ** item.attempts, 30_000));
          defer.run(now() + delay, item.id);
        }
      }
    }
  }

  function flush() {
    if (stopped || running) return;
    running = deliver().catch(() => console.error('Telegram announcements queue could not be processed.'))
      .finally(() => { running = undefined; });
  }

  const timer = setInterval(flush, 1000);
  timer.unref();
  return {
    enqueue, flush,
    async close() {
      stopped = true;
      clearInterval(timer);
      await running;
    }
  };
}
