# CHAMIDU-MD WhatsApp Bot

A no-external-API-key WhatsApp bot built with whatsapp-web.js.

## Included
- QR login and persistent LocalAuth session
- Help/menu and ping
- Video and MP3 downloads via yt-dlp + FFmpeg
- Create a sticker by replying to an image/video with `!sticker`
- Exact-keyword auto replies: `!replyadd hello|Hi there!`, `!replydel hello`, `!replies`
- Auto reaction toggle: `!autoreact on/off`
- Group welcome toggle: `!welcome on/off`
- Anti-link toggle: `!antilink on/off` (admins' links are allowed)
- Group info, admin list, tag all
- Admin-only kick, promote and demote (bot must also be a group admin)
- Settings persist in `data/settings.json`

## Requirements
- Node.js 18+
- Python 3 and yt-dlp
- FFmpeg (required for MP3 conversion and some video merges)

Install:
```bash
npm install
python -m pip install -U yt-dlp
```
Install FFmpeg for your OS and ensure `ffmpeg` is on PATH.

## Run
```bash
cp .env.example .env
npm start
```
Scan the terminal QR using WhatsApp > Linked devices.

## Commands
| Command | Description |
|---|---|
| `!menu`, `!help` | Show commands |
| `!ping` | Bot status |
| `!dl URL` | Download video |
| `!mp3 URL` | Download audio as MP3 |
| `!sticker` | Reply to an image/video to make a sticker |
| `!autoreact on/off` | Toggle ❤️ reactions |
| `!replyadd word|reply` | Add exact-match auto reply |
| `!replydel word` | Remove an auto reply |
| `!replies` | List saved auto-reply keywords |
| `!welcome on/off` | Toggle group welcome (admin) |
| `!antilink on/off` | Toggle link blocking (admin) |
| `!groupinfo` | Group details |
| `!admins` | Mention group admins |
| `!tagall` | Mention group members (admin) |
| `!kick @user` | Remove member (admin) |
| `!promote @user` | Promote member (admin) |
| `!demote @user` | Demote member (admin) |

## Environment
Create `.env` from `.env.example`: `PREFIX=!`, `MAX_FILE_MB=60`, `DOWNLOAD_TIMEOUT_MS=300000`.

## WhatsApp limitations
AI chat/AI agent, image search, and online TTS need external services or a local speech engine, so they are not included. Status-seen automation, deleted-message recovery, View Once recovery, and guaranteed channel reactions are not provided: this library does not expose reliable supported access for them.

## Hosting and safety
Requires an always-running Node.js process and persistent storage for `.wwebjs_auth/` and `data/settings.json`. GitHub Actions is not a 24/7 host. Keep session data private; never commit `.env` or `.wwebjs_auth/`. This unofficial WhatsApp Web library may break after WhatsApp changes or carry account restrictions risk. Only download media you own or are allowed to download, and follow platform terms.
