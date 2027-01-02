// Owner utilities that remain after the AI, secretary and post tools were removed:
// the command-prefix panel, the deployment check, and the Telegram-only stubs.
// `handleWaifuCommand` returns true when it consumed the command.
import { store, say, sendRich, toast, isOwner, audit, getBotUsername, editPanel } from './core.js';
import { btn } from './ui.js';

/** Rich card with a plain-text fallback. */
async function sendCard(chatId, markdown, keyboard) {
  return sendRich(chatId, markdown, keyboard).catch(() => say(chatId, markdown));
}

/** Fiona's "Command prefixes" owner panel. */
function prefixControlPanel(on) {
  const body = [
    `<b>Prefix-free commands:</b> ${on ? '🟢 On' : '⚪ Off'}`,
    '',
    'When on, words like <code>play song</code> or <code>start</code> work in groups and private chats. Ordinary messages starting with command names may trigger actions.',
    '',
    'When off, use a prefix such as <code>/play song</code>. Your choice is saved across restarts.',
  ].join('\n');
  return {
    body: `#### ⌨️ Command prefixes\n<blockquote>${body}</blockquote>`,
    keyboard: {
      inline_keyboard: [
        [
          btn(on ? '✓ On' : 'Turn on', 'prefix:on', { style: 'success' }),
          btn(on ? 'Turn off' : '✓ Off', 'prefix:off', { style: 'danger' }),
        ],
        [
          btn('🔄 Refresh', 'prefix:refresh', { style: 'primary' }),
          btn('🏠 Owner tools', 'nav:home', { style: 'primary' }),
        ],
      ],
    },
  };
}

async function showPrefixControls(chatId) {
  const on = (await store.metaGet('plaincmd').catch(() => null)) === '1';
  const panel = prefixControlPanel(on);
  await sendCard(chatId, panel.body, panel.keyboard);
}



export async function handleWaifuCommand(name, args, message, user, _group) {
  const chat = message.chat;
  const chatId = chat?.id;
  if (!chatId || !user) return false;

  if (name === 'doctor') {
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const findings = [];
    findings.push(['ok', `Bot identity · ${await getBotUsername().catch(() => '') || 'unknown'}`]);
    const ownerOk = await isOwner(store, user.id);
    findings.push([ownerOk ? 'ok' : 'warn', ownerOk ? 'Owner id · configured' : 'Owner id · missing (set owner_id)']);
    const lines = findings.map(([level, text]) => (
      level === 'warn' ? `⚠️ ${text}` : `✅ ${text}`
    ));
    lines.push('Read-only local preflight only. It does not verify credentials, network, or scan for leaked secrets.');
    await say(chatId, `#### 🩺 Deployment check\n<blockquote>${lines.join('\n')}</blockquote>`);
    return true;
  }

  if (name === 'prefixcontrol') {
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
    if (!['on', 'off', 'status'].includes(action)) {
      await say(chatId, '#### ⌨️ Command prefixes\n<blockquote>Use <code>/prefixcontrol</code>, <code>/prefixcontrol on</code>, or <code>/prefixcontrol off</code>.</blockquote>');
      return true;
    }
    if (action === 'on' || action === 'off') {
      await store.metaSet('plaincmd', action === 'on' ? '1' : '0').catch(() => undefined);
    }
    await showPrefixControls(chatId);
    return true;
  }

  if (name === 'eval') {
    await say(chatId, '#### 🧪 Eval\n<blockquote>Arbitrary code execution is not available on Telegram Serverless. Use the owner tools (<code>/owner</code>, <code>/export</code>, <code>/gencode</code>) instead.</blockquote>');
    return true;
  }
  if (name === 'musiccontrol') {
    await say(chatId, '#### 🎵 Music\n<blockquote>Voice-chat playback needs an MTProto userbot and cannot run on the Bot API Serverless runtime. The collection half of the bot is unaffected.</blockquote>');
    return true;
  }
  return false;
}

/** Owner-only prefix-free command toggle callbacks. */
export async function handleWaifuCallback(callback, chatId, user, data) {
  if (data === 'prefix:on' || data === 'prefix:off' || data === 'prefix:refresh') {
    if (!(await isOwner(store, user.id))) { await toast(callback, 'This owner panel is private.', true); return true; }
    if (data !== 'prefix:refresh') {
      await store.metaSet('plaincmd', data === 'prefix:on' ? '1' : '0').catch(() => undefined);
      await audit('Prefix-free commands', `${data === 'prefix:on' ? 'on' : 'off'} · by ${user.id}`).catch(() => undefined);
    }
    const on = (await store.metaGet('plaincmd').catch(() => null)) === '1';
    const panel = prefixControlPanel(on);
    await editPanel(callback, chatId, panel.body, panel.keyboard);
    await toast(callback, data === 'prefix:refresh' ? 'Setting saved.' : '✅ Setting saved.');
    return true;
  }
  return false;
}

/** Prefix-free command support (owner toggle, private chats only). */
const PLAIN_COMMANDS = ['balance', 'bal', 'daily', 'spin', 'collection', 'harem', 'profile', 'me', 'quests',
  'achievements', 'badges', 'top', 'rank', 'shop', 'market', 'inv', 'help', 'menu', 'sips',
  'streak', 'weekly', 'premium', 'hclaim', 'sets', 'value', 'jackpot', 'exchange', 'referrals'];

export async function plainCommandName(text) {
  if (!text || text.startsWith('/')) return null;
  if ((await store.metaGet('plaincmd').catch(() => null)) !== '1') return null;
  const token = text.trim().split(/\s+/)[0].toLowerCase();
  return PLAIN_COMMANDS.includes(token) ? token : null;
}

