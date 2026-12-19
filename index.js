require('dotenv').config();

const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const PREFIX = process.env.PREFIX || '!';
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB || 60);
const MAX_BYTES = MAX_FILE_MB * 1024 * 1024;
const TIMEOUT = Number(process.env.DOWNLOAD_TIMEOUT_MS || 300000);
const TMP = path.join(os.tmpdir(), 'wa-downloader-bot');
fs.mkdirSync(TMP, { recursive: true });

const client = new Client({
  authStrategy: new LocalAuth({ clientId: 'wa-downloader-bot' }),
  puppeteer: { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] }
});

const active = new Set();

function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    execFile('yt-dlp', args, { timeout: TIMEOUT, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message || 'yt-dlp failed').slice(-1200)));
      resolve({ stdout, stderr });
    });
  });
}

function parseUrl(value) {
  let parsed;
  try { parsed = new URL(value); } catch { return null; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  if (!parsed.hostname || parsed.username || parsed.password) return null;
  return parsed;
}

async function download(url, mode) {
  const id = crypto.randomUUID();
  const template = path.join(TMP, `${id}.%(ext)s`);
  const common = ['--no-playlist', '--no-warnings', '--restrict-filenames', '-o', template];
  const format = mode === 'audio'
    ? ['-x', '--audio-format', 'mp3', '--audio-quality', '5']
    : ['-f', 'best[filesize<60M]/best[filesize_approx<60M]', '--merge-output-format', 'mp4'];

  await runYtDlp([...common, ...format, url]);
  const candidates = fs.readdirSync(TMP).filter(name => name.startsWith(id + '.'));
  if (!candidates.length) throw new Error('No output file was created.');
  const file = path.join(TMP, candidates[0]);
  const stat = fs.statSync(file);
  if (stat.size > MAX_BYTES) {
    fs.unlinkSync(file);
    throw new Error(`File is larger than ${MAX_FILE_MB} MB.`);
  }
  return file;
}

client.on('qr', qr => {
  console.log('\nScan this QR from WhatsApp > Linked devices:\n');
  qrcode.generate(qr, { small: true });
});
client.on('authenticated', () => console.log('WhatsApp authenticated.'));
client.on('auth_failure', message => console.error('Authentication failed:', message));
client.on('ready', () => console.log('✅ WA Downloader Bot is ready.'));
client.on('disconnected', reason => console.warn('WhatsApp disconnected:', reason));

client.on('message', async msg => {
  const body = (msg.body || '').trim();
  if (!body.startsWith(PREFIX)) return;
  const [command, ...rest] = body.slice(PREFIX.length).trim().split(/\s+/);
  const arg = rest.join(' ');

  if (command === 'help') {
    return msg.reply(
      '🤖 WA Downloader Bot\n\n' +
      `${PREFIX}help - Commands\n` +
      `${PREFIX}ping - Bot status\n` +
      `${PREFIX}dl <URL> - Download video\n` +
      `${PREFIX}mp3 <URL> - Download audio as MP3\n\n` +
      `Maximum file size: ${MAX_FILE_MB} MB`
    );
  }
  if (command === 'ping') return msg.reply('🏓 pong — bot online.');
  if (!['dl', 'mp3'].includes(command)) return;

  const parsed = parseUrl(arg);
  if (!parsed) return msg.reply('❌ Valid HTTP/HTTPS URL එකක් දෙන්න.');

  const chatId = msg.from;
  if (active.has(chatId)) return msg.reply('⏳ මේ chat එකේ download එකක් දැනටමත් සිදුවෙනවා. ටිකක් ඉන්න.');
  active.add(chatId);
  let file;
  try {
    await msg.reply('⏬ Download පටන් ගත්තා. කරුණාකර රැඳී සිටින්න...');
    file = await download(parsed.toString(), command === 'mp3' ? 'audio' : 'video');
    const media = MessageMedia.fromFilePath(file);
    await client.sendMessage(chatId, media, {
      caption: command === 'mp3' ? '🎵 MP3 download complete.' : '🎬 Video download complete.'
    });
  } catch (error) {
    console.error('Download error:', error.message);
    const detail = error.message.includes('larger than') ? error.message : 'Link එක support නොවීම, timeout වීම හෝ yt-dlp/ffmpeg ගැටලුවක් විය හැක.';
    await msg.reply(`❌ Download එක අසාර්ථකයි. ${detail}`);
  } finally {
    if (file && fs.existsSync(file)) fs.unlink(file, () => {});
    active.delete(chatId);
  }
});

process.on('SIGINT', async () => {
  console.log('\nClosing bot...');
  await client.destroy().catch(() => {});
  process.exit(0);
});

client.initialize().catch(error => {
  console.error('Client initialization failed:', error);
  process.exit(1);
});
