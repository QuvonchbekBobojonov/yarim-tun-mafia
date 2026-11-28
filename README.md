# Yarim Tun

O‘zbek tilidagi, 5–10 kishilik Mafia o‘yini. Bir partiyada tun, yozishma orqali muhokama va ovoz berish bosqichlari bor. Ilovaga Telegram guruh qo‘ng‘irog‘idan qaytganda server o‘yinning joriy holatini yuboradi.

Guruhda o‘ynash uchun botni guruhga qo‘shing va `/start` deb yozing. Bot guruhga xona kodi va qo‘shilish tugmasini yuboradi. Buyruqni yuborgan o‘yinchi xona egasi bo‘ladi. O‘yin boshlanishi, tun va kun almashishi, ovoz berish boshlanishi, raund natijasi hamda g‘olib haqidagi xabarlar o‘sha guruh yoki mavzuga yuboriladi. Ovoz berish xabarida qolgan vaqt ko‘rsatiladi va tugashiga 10 soniya qolganda eslatma yuboriladi. Rollar va ovozlar har bir o‘yinchining Telegram Mini App oynasida boshqariladi.

**Jonli davrada** rejimi bir joyga yig‘ilgan 5–10 o‘yinchi uchun. **Jonli xona yaratish** orqali do‘stlaringizga kod yoki taklif yuboring. Har kim o‘z telefonida rolini ko‘radi va ovoz beradi. Boshlovchi vaqtni sozlaydi, pauza qiladi, 15 soniya qo‘shadi yoki keyingi bosqichga o‘tadi. **Diktorni yoqish** tugmasi o‘zbekcha ovozni boshlovchining telefonida yoqadi. **Bitta telefonda** usulida kartalarni navbat bilan oching va tun hamda ovoz natijalarini qo‘lda belgilang.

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
