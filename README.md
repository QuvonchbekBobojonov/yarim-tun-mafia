# Yarim Tun — Mafia

**5–10 do‘st uchun o‘zbekcha Mafia o‘yini.** Yashirin rol oling, tongda gumondorlarni muhokama qiling va ovoz bering.

**[Telegramda o‘ynash · @mofia_game](https://t.me/mofia_game)** · [O‘yin sahifasini ko‘rish](https://mafia.boostme.uz/)

[![Yarim Tun illyustratsiyasi — yomg‘irli ko‘cha va tungi shahar chiroqlari](assets/telegram-welcome.jpg)](https://t.me/mofia_game)

## Telefonda qanday ko‘rinadi?

Telefon o‘lchamidagi brauzerda olingan haqiqiy o‘yin skrinshotlari. Kutish xonasi va ovoz berishda sinov o‘yinchilari qatnashgan.

| Bosh ekran | Kutish xonasi | Ovoz berish |
| :---: | :---: | :---: |
| <img src="assets/screenshots/bosh-ekran.jpg" width="224" alt="Yarim Tun bosh ekrani, xona yaratish va kod bilan kirish tugmalari"> | <img src="assets/screenshots/kutish-xonasi.jpg" width="224" alt="Kutish xonasi, taklif kodi, o‘yinchilar va o‘yinni boshlash tugmasi"> | <img src="assets/screenshots/ovoz-berish.jpg" width="224" alt="Ovoz berish bosqichi, sanoq taymeri va tanlash mumkin bo‘lgan o‘yinchilar"> |

## Qanday o‘ynaladi?

| Rejim | Boshlash |
| --- | --- |
| **Telegram Mini App** | Botda **O‘yinni ochish** tugmasini bosing. Xona yarating va do‘stlaringizga taklif havolasi yoki xona kodini yuboring. |
| **Telegram guruhi** | Botni guruhga qo‘shing va `/start` yozing. Bot xona kodi va qo‘shilish tugmasini yuboradi. |
| **Ekranlar** | Botga `/screens` yuboring: bosh ekran, kutish xonasi va ovoz berish ko‘rinishlari albomda chiqadi. |
| **Jonli davrada** | Har kim o‘z telefonida yashirin rol olishi uchun **Jonli xona yaratish**ni tanlang. **Bitta telefonda** rejimida kartalarni navbat bilan oching va raund natijalarini qo‘lda belgilang. |

Raund **35 soniya tun**, **90 soniya muhokama** va **30 soniya ovoz berish**dan iborat. Tirik o‘yinchilar Mini App ichida yozishishi yoki Telegram guruh qo‘ng‘irog‘ida gaplashishi mumkin. Ilovaga qaytgan o‘yinchi joriy bosqich va qolgan vaqtni ko‘radi.

Guruh boti o‘yin boshlanishi, tun va kun almashishi, ovoz berish, raund natijasi va g‘olib haqida xabar beradi. Ovoz berish tugashiga 10 soniya qolganda eslatma yuboradi. Jonli davrada boshlovchi vaqtni sozlaydi, taymerni pauza qiladi, 15 soniya qo‘shadi yoki navbatdagi bosqichga o‘tadi. O‘zbekcha diktorni boshlovchi o‘z telefonida yoqishi mumkin.

## Rol kartalari

| Mafiya | Detektiv | Shifokor | Tinch aholi |
| :---: | :---: | :---: | :---: |
| <img src="public/art/mafia.webp" width="144" alt="Mafiya portreti"> | <img src="public/art/detective.webp" width="144" alt="Detektiv portreti"> | <img src="public/art/doctor.webp" width="144" alt="Shifokor portreti"> | <img src="public/art/citizen.webp" width="144" alt="Tinch aholi portreti"> |
| Tunda nishon tanlaydi | Gumondorni tekshiradi | Bir o‘yinchini himoya qiladi | Muhokama qiladi va ovoz beradi |

5–7 o‘yinchiga bitta, 8–10 o‘yinchiga ikkita Mafiya tushadi. Har partiyada bittadan Detektiv va Shifokor bo‘ladi. Barcha Mafiya a’zolari o‘yindan chiqsa, shahar yutadi. Tirik Mafiya a’zolari soni boshqa tirik o‘yinchilar soniga tenglashsa yoki oshsa, Mafiya yutadi.

## O‘yin animatsiyasi

<img src="public/art/motion/rain.gif" width="640" alt="Yarim Tun bosh sahifasidagi yomg‘ir animatsiyasi">

## Texnik tuzilma

Interfeys React va TypeScript’da yozilgan. Node.js serveri Telegram sessiyalarini tekshiradi, o‘yin qoidalari va taymerlarni boshqaradi hamda har bir o‘yinchiga WebSocket orqali uning holatini yuboradi. Xonalar va partiyalar SQLite’da saqlanadi.

## Mahalliy sinov

Node.js 24 bilan:

```sh
npm ci
npm test
npm run dev
```

`http://localhost:4173` manzilida xona yarating. Har bir o‘yinchi uchun alohida brauzer profili yoki alohida brauzer oching. Mahalliy rejimda kirish uchun ism yetarli. O‘yin holati `data/yarim-tun.sqlite` faylida saqlanadi. Server qayta boshlanganda mahalliy sessiyalar ham saqlanishi kerak bo‘lsa, barqaror `SESSION_SECRET` qiymatini server muhitiga kiriting.

## VPS va Telegram

1. Domenning DNS yozuvini VPS’ga yo‘naltiring. SSH terminalida `bash scripts/configure-vps.sh https://game.example.com` buyrug‘ini bajaring va BotFather bergan bot API tokenini yashirin so‘rovga kiriting. Skript tokenni Telegram orqali tekshiradi va egasigina o‘qiy oladigan `.env` faylini yaratadi.
2. Mavjud HTTPS proksisi bo‘lsa, `docker compose up -d --build` buyrug‘ini bajaring. Domen orqali `127.0.0.1:14173` manziliga HTTPS va WebSocket so‘rovlarini yo‘naltiring. Port boshqa dasturda band bo‘lsa, `.env` ichida `GAME_HOST_PORT` qiymatini va proksi manzilini birga o‘zgartiring.
3. VPS’dagi 80 va 443 portlari bo‘sh bo‘lsa, Caddy bilan `docker compose -f compose.yaml -f compose.caddy.yaml up -d --build` buyrug‘ini ishlating. Caddy HTTPS sertifikatini oladi.
4. Ochiq HTTPS manzil ishga tushgach, `node --env-file=.env scripts/setup-telegram.js` orqali bot menyusiga **O‘yinni ochish** tugmasini va shaxsiy chatdagi `/start` javobi uchun webhook’ni sozlang. BotFather’da botning **Main Mini App** sozlamasiga shu HTTPS manzilini kiriting. Bu taklif havolalaridagi `?startapp=room_KOD` parametrini ishga tushiradi.
5. Bot menyusi va taklif havolasi orqali haqiqiy Telegram hisoblaridan 5 kishilik partiyani tekshiring. Android va iOS’da qayta ulanish, yozishma va Telegram guruh qo‘ng‘irog‘idan ilovaga qaytishni sinang.

`/healthz` server ishga tushganini ko‘rsatadi. SQLite o‘yin ma’lumotlari Docker’ning `yarim-tun-data` volume’ida saqlanadi. Yangilashda shu volume’ni saqlang.
