# WA Downloader Bot

WhatsApp bot that downloads user-authorized media links using `whatsapp-web.js` and `yt-dlp`.

## Features
- QR-based WhatsApp Web login
- `!help`, `!ping`, `!dl <URL>`, `!mp3 <URL>`
- Per-chat download lock
- Download timeout and file-size checks
- Temporary file cleanup
- Environment-based configuration

## Requirements
- Node.js 18+
- Python 3 and `yt-dlp`
- FFmpeg (required for audio conversion and some video merges)

Install yt-dlp:
```bash
python -m pip install -U yt-dlp
```
Install FFmpeg using your operating system package manager and ensure `ffmpeg` is on PATH.

## Setup
```bash
git clone https://github.com/viboda-chamidu/Chamidu-Md.git
cd Chamidu-Md
npm install
cp .env.example .env
npm start
```
Scan the terminal QR code using WhatsApp > Linked Devices > Link a device.

## Commands
| Command | Description |
|---|---|
| `!help` | Show commands |
| `!ping` | Check bot status |
| `!dl https://...` | Download video |
| `!mp3 https://...` | Download audio as MP3 |

Configure `.env`: `MAX_FILE_MB=60`, `DOWNLOAD_TIMEOUT_MS=300000`, `PREFIX=!`.

## Important
This project uses an unofficial WhatsApp Web client library. It may stop working after WhatsApp changes and may carry account restrictions risk. Use responsibly and consider a separate test number. Keep `.wwebjs_auth/` private: it contains login session data. Never commit `.env` or session files.

Only download media you own or have permission to download. Respect copyright and each platform's terms.

## Hosting
The bot needs a persistent Node.js process and persistent storage for its WhatsApp session. GitHub Actions is not a 24/7 host; use a suitable always-on host or your own machine/server.
