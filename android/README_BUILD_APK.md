# Panduan Build APK Hotspot Monitor Pro (Non-Root Android)

Proyek Android Studio ini siap dikompilasi menjadi file `.apk`.

## Langkah Build di Android Studio (Lokal)

1. Build aplikasi web dengan path relatif agar dapat dimuat dari `file:///android_asset/`:
   ```bash
   npm install
   npx vite build --base=./
   ```
2. Salin seluruh isi folder `dist/` ke dalam `android/app/src/main/assets/` (pastikan ada `index.html`).
3. Buka folder `android/` di **Android Studio Hedgehog / Jellyfish / Ladybug** (JDK 17).
4. Tunggu **Gradle Sync** selesai.
5. Pilih menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
6. File APK hasil build tersedia di `android/app/build/outputs/apk/debug/app-debug.apk`.

## Langkah Build Otomatis via GitHub Actions

Jika repository ini di-push ke GitHub, workflow `.github/workflows/build-apk.yml` akan otomatis:
- Menjalankan `npm ci && npx vite build --base=./`
- Menyalin `dist/` ke `android/app/src/main/assets/`
- Menjalankan Gradle `assembleDebug`
- Mengunggah artifact **HotspotMonitorPro-debug-apk** di tab **Actions**.
