require('dotenv').config();
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const PREFIX = process.env.PREFIX || '!';
const MAX_FILE_MB = Math.max(5, Number(process.env.MAX_FILE_MB || 60));
const MAX_BYTES = MAX_FILE_MB * 1024 * 1024;
const TIMEOUT = Math.max(30000, Number(process.env.DOWNLOAD_TIMEOUT_MS || 300000));
const TMP = path.join(os.tmpdir(), 'chamidu-md');
const DATA_DIR = path.join(__dirname, 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const defaults = { autoReact: false, antiLink: false, welcome: true, autoReplies: {} };
function loadSettings() {
  try { return { ...defaults, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) }; }
  catch { return { ...defaults, autoReplies: {} }; }
}
let settings = loadSettings();
function saveSettings() {
  const temp = SETTINGS_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(settings, null, 2));
  fs.renameSync(temp, SETTINGS_FILE);
}
const client = new Client({
  authStrategy: new LocalAuth({ clientId: 'chamidu-md' }),
  puppeteer: { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] }
});
const active = new Set();

function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    execFile('yt-dlp', args, { timeout: TIMEOUT, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message || 'yt-dlp failed').slice(-900)));
      resolve({ stdout, stderr });
    });
  });
}
function parsePublicUrl(value) {
  let u;
  try { u = new URL(value); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
      /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '::1') return null;
  return u;
}
async function download(url, mode) {
  const id = crypto.randomUUID();
  const template = path.join(TMP, id + '.%(ext)s');
  const common = ['--no-playlist', '--no-warnings', '--restrict-filenames', '--max-filesize', MAX_FILE_MB + 'M', '-o', template];
  const format = mode === 'audio'
    ? ['-x', '--audio-format', 'mp3', '--audio-quality', '5']
    : ['-f', 'best[filesize<' + MAX_BYTES + ']/best[filesize_approx<' + MAX_BYTES + ']', '--merge-output-format', 'mp4'];
  await runYtDlp([...common, ...format, url]);
  const candidates = fs.readdirSync(TMP).filter(n => n.startsWith(id + '.'));
  if (!candidates.length) throw new Error('No output file was created.');
  const file = path.join(TMP, candidates[0]);
  if (fs.statSync(file).size > MAX_BYTES) {
    fs.unlinkSync(file);
    throw new Error('File exceeds ' + MAX_FILE_MB + ' MB.');
  }
  return file;
}
function isGroup(chat) { return Boolean(chat && chat.isGroup); }
function senderId(msg) { return msg.author || msg.from; }
function isAdmin(chat, msg) {
  if (!isGroup(chat)) return false;
  const p = chat.participants.find(x => x.id._serialized === senderId(msg));
  return Boolean(p && (p.isAdmin || p.isSuperAdmin));
}
async function requireGroupAdmin(msg, chat) {
  if (!isGroup(chat)) { await msg.reply('මෙම command එක group එකක පමණයි.'); return false; }
  if (!isAdmin(chat, msg)) { await msg.reply('මෙම command එක භාවිතා කරන්න group admin කෙනෙක් විය යුතුයි.'); return false; }
  return true;
}
function menu() {
  return [
    '╭─「 CHAMIDU-MD BOT 」', '│',
    '│ ' + PREFIX + 'help / menu - Commands',
    '│ ' + PREFIX + 'ping - Bot status',
    '│ ' + PREFIX + 'dl <URL> - Video download',
    '│ ' + PREFIX + 'mp3 <URL> - Audio download',
    '│ ' + PREFIX + 'sticker - Reply to image/video',
    '│ ' + PREFIX + 'autoreact on/off',
    '│ ' + PREFIX + 'replyadd word|reply',
    '│ ' + PREFIX + 'replydel word | ' + PREFIX + 'replies',
    '│ ' + PREFIX + 'antilink on/off (group admin)',
    '│ ' + PREFIX + 'welcome on/off (group admin)',
    '│ ' + PREFIX + 'kick @user / promote @user / demote @user',
    '│ ' + PREFIX + 'tagall / groupinfo / admins',
    '│', '╰─ No external API key required for these features.'
  ].join('\n');
}
async function quotedMedia(msg) {
  if (!msg.hasQuotedMsg) return null;
  const quoted = await msg.getQuotedMessage();
  return quoted.downloadMedia();
}
async function handleCommand(msg, chat, command, arg) {
  if (command === 'help' || command === 'menu') return msg.reply(menu());
  if (command === 'ping') return msg.reply('🏓 Pong! CHAMIDU-MD is online.');
  if (command === 'autoreact') {
    const v = arg.toLowerCase();
    if (!['on', 'off'].includes(v)) return msg.reply('Usage: ' + PREFIX + 'autoreact on/off');
    settings.autoReact = v === 'on'; saveSettings();
    return msg.reply('Auto react ' + v.toUpperCase() + ' ✅');
  }
  if (command === 'replyadd') {
    const i = arg.indexOf('|');
    if (i < 1 || !arg.slice(i + 1).trim()) return msg.reply('Usage: ' + PREFIX + 'replyadd keyword|reply text');
    const key = arg.slice(0, i).trim().toLowerCase();
    settings.autoReplies[key] = arg.slice(i + 1).trim(); saveSettings();
    return msg.reply('Auto reply saved for: ' + key);
  }
  if (command === 'replydel') {
    const key = arg.toLowerCase().trim();
    if (!settings.autoReplies[key]) return msg.reply('එම keyword එක හමු වුණේ නැහැ.');
    delete settings.autoReplies[key]; saveSettings();
    return msg.reply('Auto reply removed: ' + key);
  }
  if (command === 'replies') {
    const keys = Object.keys(settings.autoReplies);
    return msg.reply(keys.length ? 'Saved auto replies:\n' + keys.map((k, i) => (i + 1) + '. ' + k).join('\n') : 'Auto replies නැහැ.');
  }
  if (command === 'sticker') {
    const media = await quotedMedia(msg);
    if (!media || !media.mimetype || (!media.mimetype.startsWith('image/') && !media.mimetype.startsWith('video/')))
      return msg.reply('Image/video එකකට reply කරලා ' + PREFIX + 'sticker යවන්න.');
    if (media.data.length > 12 * 1024 * 1024) return msg.reply('Media file එක විශාල වැඩියි.');
    return client.sendMessage(msg.from, media, { sendMediaAsSticker: true, stickerAuthor: 'CHAMIDU-MD', stickerName: 'CHAMIDU-MD' });
  }
  if (command === 'antilink' || command === 'welcome') {
    if (!await requireGroupAdmin(msg, chat)) return;
    const v = arg.toLowerCase();
    if (!['on', 'off'].includes(v)) return msg.reply('Usage: ' + PREFIX + command + ' on/off');
    settings[command === 'antilink' ? 'antiLink' : 'welcome'] = v === 'on'; saveSettings();
    return msg.reply(command + ' ' + v.toUpperCase() + ' ✅');
  }
  if (command === 'groupinfo') {
    if (!isGroup(chat)) return msg.reply('Group එකකදී භාවිතා කරන්න.');
    return msg.reply('📌 ' + chat.name + '\n👥 Members: ' + chat.participants.length + '\n🛡️ Admins: ' + chat.participants.filter(p => p.isAdmin || p.isSuperAdmin).length);
  }
  if (command === 'admins') {
    if (!isGroup(chat)) return msg.reply('Group එකකදී භාවිතා කරන්න.');
    const admins = chat.participants.filter(p => p.isAdmin || p.isSuperAdmin);
    return chat.sendMessage('🛡️ Group admins:\n' + admins.map((p, i) => (i + 1) + '. @' + p.id.user).join('\n'), { mentions: admins.map(p => p.id._serialized) });
  }
  if (command === 'tagall') {
    if (!await requireGroupAdmin(msg, chat)) return;
    const members = chat.participants;
    return chat.sendMessage('📢 Attention everyone!\n' + members.map(p => '@' + p.id.user).join(' '), { mentions: members.map(p => p.id._serialized) });
  }
  if (['kick', 'promote', 'demote'].includes(command)) {
    if (!await requireGroupAdmin(msg, chat)) return;
    let ids = msg.mentionedIds || [];
    if (!ids.length && msg.hasQuotedMsg) {
      const q = await msg.getQuotedMessage();
      ids = [q.author || q.from];
    }
    if (!ids.length) return msg.reply('User කෙනෙක් mention කරලා ' + PREFIX + command + ' යවන්න.');
    const bot = client.info.wid._serialized;
    if (!chat.participants.some(p => p.id._serialized === bot && (p.isAdmin || p.isSuperAdmin)))
      return msg.reply('Bot එක group admin කරලා නැහැ.');
    if (ids.includes(bot)) return msg.reply('Bot account එකට මෙම action එක කරන්න බැහැ.');
    const targets = ids.filter(id => chat.participants.some(p => p.id._serialized === id));
    if (!targets.length) return msg.reply('Mention කළ user group එකේ නැහැ.');
    if (command === 'kick') await chat.removeParticipants(targets);
    if (command === 'promote') await chat.promoteParticipants(targets);
    if (command === 'demote') await chat.demoteParticipants(targets);
    return msg.reply('✅ ' + command + ' action එක request කළා.');
  }
  if (command === 'dl' || command === 'mp3') {
    const parsed = parsePublicUrl(arg);
    if (!parsed) return msg.reply('❌ Valid public HTTP/HTTPS URL එකක් දෙන්න.');
    if (active.has(msg.from)) return msg.reply('⏳ මේ chat එකේ download එකක් දැනටමත් සිදුවෙනවා.');
    active.add(msg.from);
    let file;
    try {
      await msg.reply('⏬ Download පටන් ගත්තා...');
      file = await download(parsed.toString(), command === 'mp3' ? 'audio' : 'video');
      await client.sendMessage(msg.from, MessageMedia.fromFilePath(file), { caption: command === 'mp3' ? '🎵 MP3 ready.' : '🎬 Video ready.' });
    } catch (e) {
      console.error('Download failed:', e.message);
      await msg.reply('❌ Download එක අසාර්ථකයි. Link එක support නොවීම, timeout හෝ yt-dlp/FFmpeg ගැටලුවක් විය හැක.');
    } finally {
      if (file && fs.existsSync(file)) fs.unlink(file, () => {});
      active.delete(msg.from);
    }
  }
}
client.on('qr', qr => {
  console.log('\nScan with WhatsApp > Linked devices:\n');
  qrcode.generate(qr, { small: true });
});
client.on('authenticated', () => console.log('WhatsApp authenticated.'));
client.on('auth_failure', e => console.error('Authentication failed:', e));
client.on('ready', () => console.log('✅ CHAMIDU-MD is ready.'));
client.on('disconnected', reason => console.warn('WhatsApp disconnected:', reason));
client.on('message', async msg => {
  try {
    if (msg.fromMe) return;
    const chat = await msg.getChat();
    const body = (msg.body || '').trim();
    if (isGroup(chat) && settings.antiLink && /https?:\/\/\S+/i.test(body) && !isAdmin(chat, msg)) {
      await msg.delete(true);
      return msg.reply('🔗 Links are disabled in this group.');
    }
    if (settings.autoReact && !body.startsWith(PREFIX)) await msg.react('❤️').catch(() => {});
    if (!body.startsWith(PREFIX)) {
      const key = body.toLowerCase();
      if (settings.autoReplies[key]) await msg.reply(settings.autoReplies[key]);
      return;
    }
    const parts = body.slice(PREFIX.length).trim().split(/\s+/);
    await handleCommand(msg, chat, (parts.shift() || '').toLowerCase(), parts.join(' '));
  } catch (e) {
    console.error('Message handler error:', e);
    await msg.reply('❌ Command එක ක්‍රියාත්මක කිරීමේදී දෝෂයක් ඇතිවුණා.').catch(() => {});
  }
});
client.on('group_join', async notification => {
  try {
    if (!settings.welcome) return;
    const chat = await notification.getChat();
    if (!isGroup(chat)) return;
    const ids = notification.recipientIds || [];
    const names = ids.map(id => '@' + id.split('@')[0]).join(', ');
    await chat.sendMessage('👋 Welcome ' + (names || 'to the group') + '!\nPlease read the group rules.', { mentions: ids });
  } catch (e) { console.error('Welcome handler:', e.message); }
});
async function shutdown() {
  console.log('\nClosing CHAMIDU-MD...');
  await client.destroy().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
client.initialize().catch(e => {
  console.error('WhatsApp client initialization failed:', e);
  process.exit(1);
});
