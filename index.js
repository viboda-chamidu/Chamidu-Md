require('dotenv').config();
const makeWASocket = require('@whiskeysockets/baileys').default;
const { useMultiFileAuthState, DisconnectReason, downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const readline = require('node:readline');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const PREFIX = process.env.PREFIX || '!';
const MAX_FILE_MB = Math.max(5, Number(process.env.MAX_FILE_MB || 60));
const MAX_BYTES = MAX_FILE_MB * 1024 * 1024;
const TIMEOUT = Math.max(30000, Number(process.env.DOWNLOAD_TIMEOUT_MS || 300000));
const AUTH_DIR = process.env.AUTH_DIR || './session';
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
const active = new Set();
let sock;
let pairingRequested = false;
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = prompt => new Promise(resolve => rl.question(prompt, resolve));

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
const isGroup = jid => jid.endsWith('@g.us');
const senderOf = msg => msg.key.participant || msg.key.remoteJid;
async function groupMeta(jid) { return sock.groupMetadata(jid); }
function isAdmin(meta, jid) {
  const p = meta.participants.find(x => x.id === jid);
  return Boolean(p && (p.admin === 'admin' || p.admin === 'superadmin'));
}
function menu() {
  return [
    '╭─「 CHAMIDU-MD BOT 」','│',
    '│ ' + PREFIX + 'help / menu - Commands',
    '│ ' + PREFIX + 'ping - Bot status',
    '│ ' + PREFIX + 'dl <URL> - Video download',
    '│ ' + PREFIX + 'mp3 <URL> - Audio download',
    '│ ' + PREFIX + 'sticker - Reply to image',
    '│ ' + PREFIX + 'autoreact on/off',
    '│ ' + PREFIX + 'replyadd word|reply',
    '│ ' + PREFIX + 'replydel word | ' + PREFIX + 'replies',
    '│ ' + PREFIX + 'antilink on/off (group admin)',
    '│ ' + PREFIX + 'welcome on/off (group admin)',
    '│ ' + PREFIX + 'kick @user / promote @user / demote @user',
    '│ ' + PREFIX + 'tagall / groupinfo / admins',
    '│','╰─ Pair Code Login | No external API key'
  ].join('\n');
}
async function reply(jid, text, quoted) {
  return sock.sendMessage(jid, { text }, quoted ? { quoted } : {});
}
async function requireGroupAdmin(msg, jid) {
  if (!isGroup(jid)) { await reply(jid, 'මෙම command එක group එකක පමණයි.', msg); return null; }
  const meta = await groupMeta(jid);
  if (!isAdmin(meta, senderOf(msg))) { await reply(jid, 'මෙම command එක භාවිතා කරන්න group admin කෙනෙක් විය යුතුයි.', msg); return null; }
  return meta;
}
async function quotedImage(msg) {
  const context = msg.message?.extendedTextMessage?.contextInfo;
  if (!context?.quotedMessage) return null;
  const quoted = {
    key: { remoteJid: msg.key.remoteJid, id: context.stanzaId, participant: context.participant },
    message: context.quotedMessage
  };
  const type = Object.keys(context.quotedMessage)[0];
  if (!['imageMessage'].includes(type)) return null;
  return downloadMediaMessage(quoted, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage });
}
async function handleCommand(msg, command, arg) {
  const jid = msg.key.remoteJid;
  if (command === 'help' || command === 'menu') return reply(jid, menu(), msg);
  if (command === 'ping') return reply(jid, '🏓 Pong! CHAMIDU-MD is online.', msg);
  if (command === 'autoreact') {
    const v = arg.toLowerCase();
    if (!['on', 'off'].includes(v)) return reply(jid, 'Usage: ' + PREFIX + 'autoreact on/off', msg);
    settings.autoReact = v === 'on'; saveSettings();
    return reply(jid, 'Auto react ' + v.toUpperCase() + ' ✅', msg);
  }
  if (command === 'replyadd') {
    const i = arg.indexOf('|');
    if (i < 1 || !arg.slice(i + 1).trim()) return reply(jid, 'Usage: ' + PREFIX + 'replyadd keyword|reply text', msg);
    settings.autoReplies[arg.slice(0, i).trim().toLowerCase()] = arg.slice(i + 1).trim(); saveSettings();
    return reply(jid, 'Auto reply saved.', msg);
  }
  if (command === 'replydel') {
    const key = arg.toLowerCase().trim();
    if (!settings.autoReplies[key]) return reply(jid, 'එම keyword එක හමු වුණේ නැහැ.', msg);
    delete settings.autoReplies[key]; saveSettings();
    return reply(jid, 'Auto reply removed.', msg);
  }
  if (command === 'replies') {
    const keys = Object.keys(settings.autoReplies);
    return reply(jid, keys.length ? 'Saved auto replies:\n' + keys.map((k,i)=>(i+1)+'. '+k).join('\n') : 'Auto replies නැහැ.', msg);
  }
  if (command === 'sticker') {
    const media = await quotedImage(msg);
    if (!media) return reply(jid, 'Image එකකට reply කරලා ' + PREFIX + 'sticker යවන්න.', msg);
    if (media.length > 12 * 1024 * 1024) return reply(jid, 'Media file එක විශාල වැඩියි.', msg);
    return sock.sendMessage(jid, { sticker: media }, { quoted: msg });
  }
  if (command === 'antilink' || command === 'welcome') {
    const meta = await requireGroupAdmin(msg, jid); if (!meta) return;
    const v = arg.toLowerCase();
    if (!['on','off'].includes(v)) return reply(jid, 'Usage: ' + PREFIX + command + ' on/off', msg);
    settings[command === 'antilink' ? 'antiLink' : 'welcome'] = v === 'on'; saveSettings();
    return reply(jid, command + ' ' + v.toUpperCase() + ' ✅', msg);
  }
  if (command === 'groupinfo' || command === 'admins') {
    if (!isGroup(jid)) return reply(jid, 'Group එකකදී භාවිතා කරන්න.', msg);
    const meta = await groupMeta(jid);
    if (command === 'groupinfo') return reply(jid, '📌 ' + meta.subject + '\n👥 Members: ' + meta.participants.length + '\n🛡️ Admins: ' + meta.participants.filter(p=>p.admin).length, msg);
    const admins = meta.participants.filter(p=>p.admin);
    return sock.sendMessage(jid, { text: '🛡️ Group admins:\n' + admins.map((p,i)=>(i+1)+'. @'+p.id.split('@')[0]).join('\n'), mentions: admins.map(p=>p.id) }, { quoted: msg });
  }
  if (command === 'tagall') {
    const meta = await requireGroupAdmin(msg, jid); if (!meta) return;
    return sock.sendMessage(jid, { text: '📢 Attention everyone!\n' + meta.participants.map(p=>'@'+p.id.split('@')[0]).join(' '), mentions: meta.participants.map(p=>p.id) }, { quoted: msg });
  }
  if (['kick','promote','demote'].includes(command)) {
    const meta = await requireGroupAdmin(msg, jid); if (!meta) return;
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    if (!mentioned.length) return reply(jid, 'User කෙනෙක් mention කරලා command එක යවන්න.', msg);
    const botJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';
    if (!isAdmin(meta, botJid)) return reply(jid, 'Bot එක group admin කරලා නැහැ.', msg);
    const action = command === 'kick' ? 'remove' : command;
    await sock.groupParticipantsUpdate(jid, mentioned, action);
    return reply(jid, '✅ ' + command + ' action එක request කළා.', msg);
  }
  if (command === 'dl' || command === 'mp3') {
    const parsed = parsePublicUrl(arg);
    if (!parsed) return reply(jid, '❌ Valid public HTTP/HTTPS URL එකක් දෙන්න.', msg);
    if (active.has(jid)) return reply(jid, '⏳ මේ chat එකේ download එකක් දැනටමත් සිදුවෙනවා.', msg);
    active.add(jid); let file;
    try {
      await reply(jid, '⏬ Download පටන් ගත්තා...', msg);
      file = await download(parsed.toString(), command === 'mp3' ? 'audio' : 'video');
      const buffer = fs.readFileSync(file);
      if (command === 'mp3') await sock.sendMessage(jid, { audio: buffer, mimetype: 'audio/mpeg', fileName: path.basename(file) }, { quoted: msg });
      else await sock.sendMessage(jid, { video: buffer, mimetype: 'video/mp4', fileName: path.basename(file), caption: '🎬 Video ready.' }, { quoted: msg });
    } catch (e) {
      console.error('Download failed:', e.message);
      await reply(jid, '❌ Download එක අසාර්ථකයි. Link එක support නොවීම, timeout හෝ yt-dlp/FFmpeg ගැටලුවක් විය හැක.', msg);
    } finally {
      if (file && fs.existsSync(file)) fs.unlink(file,()=>{});
      active.delete(jid);
    }
  }
}
async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, markOnlineOnConnect: false });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
    if (qr && !state.creds.registered && !pairingRequested) {
      pairingRequested = true;
      try {
        let number = (process.env.PHONE_NUMBER || '').replace(/\D/g, '');
        if (!number) number = (await ask('WhatsApp number with country code (digits only, e.g. 947XXXXXXXX): ')).replace(/\D/g, '');
        if (number.length < 8 || number.length > 15) throw new Error('Invalid phone number format.');
        const code = await sock.requestPairingCode(number);
        console.log('\nYour WhatsApp Pairing Code: ' + code + '\n');
        console.log('WhatsApp > Linked Devices > Link a Device > Link with phone number instead.');
        console.log('Enter this code on your own phone. Do not share it with anyone.\n');
      } catch (e) {
        pairingRequested = false;
        console.error('Pairing code request failed:', e.message);
      }
    }
    if (connection === 'open') {
      console.log('✅ CHAMIDU-MD connected to WhatsApp.');
      rl.close();
    }
    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;
      if (status === DisconnectReason.loggedOut) {
        console.error('Logged out. Remove your local session folder and pair again if you choose.');
        process.exit(1);
      }
      console.log('Connection closed. Reconnecting...');
      setTimeout(() => start().catch(console.error), 3000);
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        if (!msg.message || msg.key.fromMe) continue;
        const jid = msg.key.remoteJid;
        if (jid === 'status@broadcast') continue;
        const body = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || msg.message.videoMessage?.caption || '';
        const text = body.trim();
        const group = isGroup(jid);
        if (group && settings.antiLink && /https?:\/\/\S+/i.test(text)) {
          const meta = await groupMeta(jid);
          if (!isAdmin(meta, senderOf(msg))) {
            await sock.sendMessage(jid, { delete: msg.key });
            await reply(jid, '🔗 Links are disabled in this group.', msg);
            continue;
          }
        }
        if (settings.autoReact && text && !text.startsWith(PREFIX)) await sock.sendMessage(jid, { react: { text: '❤️', key: msg.key } }).catch(()=>{});
        if (!text.startsWith(PREFIX)) {
          const answer = settings.autoReplies[text.toLowerCase()];
          if (answer) await reply(jid, answer, msg);
          continue;
        }
        const parts = text.slice(PREFIX.length).trim().split(/\s+/);
        await handleCommand(msg, (parts.shift() || '').toLowerCase(), parts.join(' '));
      } catch (e) { console.error('Message handler error:', e); }
    }
  });
  sock.ev.on('group-participants.update', async update => {
    try {
      if (!settings.welcome || update.action !== 'add') return;
      const names = update.participants.map(id=>'@'+id.split('@')[0]).join(', ');
      await sock.sendMessage(update.id, { text: '👋 Welcome ' + names + '!\nPlease read the group rules.', mentions: update.participants });
    } catch (e) { console.error('Welcome handler:', e.message); }
  });
}
async function shutdown() {
  console.log('\nClosing CHAMIDU-MD...');
  rl.close();
  if (sock) sock.end(undefined);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
start().catch(e => { console.error('Startup failed:', e); process.exit(1); });
