# Meet Liquid — iOS 26 Google Meet Clone (React + Firebase + WebRTC)

## Ishga tushirish (Setup)

1. Kutubxonalarni o'rnating:
   ```bash
   npm install
   ```

2. `.env.example` faylidan nusxa olib `.env` yarating va Firebase ma'lumotlaringizni kiriting (yoki ilova ichidagi **Firebase** tugmasi orqali brauzerning o'zida saqlang).

3. Serverni ishga tushiring:
   ```bash
   npm run dev
   ```

## Xususiyatlar
- **iOS 26 Liquid Glass UI**: Mobil, iPad va Kompyuter (PC) ekranlariga moslashgan dizayn.
- **Real Kamera, Mikrofon va Ekran Ulashish (Screen Share)**: `getUserMedia` va `getDisplayMedia` (hamda iframe/mobil uchun zaxira Interaktiv Taqdimot Doskasi `canvas.captureStream`).
- **WebRTC Multi-Peer Aloqa**: Bir xil xona kodiga kirgan boshqa oyna yoki qurilmalarga yuzingiz, ovozingiz va ekraningizni real vaqtda uzatadi (Firebase Firestore signaling + mahalliy BroadcastChannel sinxronizatsiyasi).
- **Firebase Auth**: Google, Telefon raqam (SMS OTP) va Email/Parol orqali kirish.
- **Haftalik Kalendar va Uchrashuvlar Tarixi**: Qachon uchrashuv bo'lib o'tgani, davomiyligi va rejalashtirilgan uchrashuvlar.
- **AI Yordamchi & Jonli Subtitr**: Uchrashuv xulosasi, kun tartibi va real vaqtda ovozli subtitrlar.
