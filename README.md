# CHAMIDU-MD V3

WhatsApp companion-device bot using Baileys pairing-code login.

## Requirements
- Node.js 20+
- Python 3 + yt-dlp
- FFmpeg (for MP3 conversion and video merging)

## Install
```bash
npm install
python -m pip install -U yt-dlp
```
Install FFmpeg and ensure it is on PATH.

## Start and pair
```bash
npm start
```
Enter your own WhatsApp number at the terminal prompt with country code, digits only (Sri Lanka: 94 followed by the number without its leading 0). The bot prints a temporary pairing code. On your phone open WhatsApp > Linked Devices > Link a Device > Link with phone number instead, then enter the code. Never share the code or session folder.

After pairing, credentials are saved in `session/`; subsequent starts reconnect automatically. Keep this folder on persistent private storage. Do not upload it to GitHub.

## Commands
- `!menu`, `!help`, `!ping`
- `!dl URL` video download
- `!mp3 URL` audio download
- Reply to an image with `!sticker`
- `!autoreact on/off`
- `!replyadd keyword|reply`, `!replydel keyword`, `!replies`
- Group admins: `!antilink on/off`, `!welcome on/off`, `!tagall`, `!kick @user`, `!promote @user`, `!demote @user`
- `!groupinfo`, `!admins`

## Environment
Optional `.env`: `PREFIX=!`, `MAX_FILE_MB=60`, `DOWNLOAD_TIMEOUT_MS=300000`, `PHONE_NUMBER=` (digits only; otherwise prompt appears).

## Notes
This is an unofficial WhatsApp Web companion integration. WhatsApp can change or restrict unofficial clients, and pairing may be rate-limited or unavailable. Use only an account you control. Pairing codes are short-lived and must remain private. GitHub Actions only checks syntax/dependency installation; it is not a 24/7 host. For stable operation use a private machine/server with persistent storage. Download only media you own or have permission to download.
