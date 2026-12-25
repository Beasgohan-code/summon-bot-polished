# Summon Bot commands

Prices can be written plain (`50000`) or compact (`50k`, `2m`, `1b`).

## Player

| Command | What it does |
| --- | --- |
| `/start` | Home panel (referral: `/start <user id>` pays both sides once) |
| `/start secretary` | Deep link that opens the personal secretary panel |
| `/help` `/menu` | Illustrated help, by topic |
| `/ping` | Latency probe |
| `/balance` `/bal` | Wallet + premium status |
| `/profile` `/me` | Stats card (shows your favourite character) |
| `/collection` `/harem` | Album grouped by series, ×copies, pagination; `/collection 2` page, `/collection legendary` or `/collection <series>` filters |
| `/fav <card id>` | Favourite a card (`/fav` shows current, `/fav clear` removes) |
| `/hmode` | Pick the rarity filter your album opens with |
| `/daily` | Daily coins + streak bonus + 10% surprise gear drop (❄️ Streak Freeze auto-saves a missed day) |
| *(Mini App 🎮 Games)* | Quiz Rush, Memory Match, Lucky Reel, daily calendar, achievement coin rewards, collector levels (Lv 3/5/8/12/17/23/30) |
| *(catch combo)* | Catching within 10 minutes of your last catch pays a combo bonus (+10🪙 per combo, up to +100🪙); duplicate catches +25🪙, every 10th catch +500🪙 milestone |
| `/spin` | Weighted daily spin (50–2,500🪙, premium boosts coins) |
| `/streak` | Current / best streak |
| `/quests` | Today's three quests with claim buttons |
| `/achievements` `/badges` | Badge shelf |
| `/top` | Richest collectors + top catchers |
| `/rank` | Your leaderboard positions (coins + catches, gap to the player above) |
| `/ctop` | Top catchers in this group (lifetime) |
| `/topgroups` | Busiest groups leaderboard |
| `/sips <text>` | Paginated catalogue search with page buttons |
| `/auctionstats` | Your auction wins/sales/escrow/net profit |
| `/stats` | Global totals + your wealth rank |
| `/check <name>` `/search` `/find` `/info` | Character lookup (name or alias) |
| `/shop` | Buy a random character by rarity (Premium −10%) |
| `/market` | Gear shop: bombs, shields, tickets, boosts, ❄️ Streak Freeze (items expire in 24h — freeze lasts 7 days; premium free) |
| `/inv` `/inventory` | Your gear inventory with time left |
| `/marketlist` | Player listings with Buy buttons |
| `/sellcard <card id> <price>` | List a card on the market |
| `/cancellisting <id>` | Withdraw a listing |
| `/sell <name\|id>` | Sell ONE spare copy at 10% of rarity value — your last copy is protected (same rule on the Sell button, Mini App album & /sellall) |
| `/sellall` | Preview, confirm, then sell every duplicate (keeps 1 each) |
| `/bomb`, `/steal`, `/skipticket <1\|2\|3>` | Reply to a user: steal their card / coins, or spend a ticket (reset daily, bomb shield, steal shield) |
| `/auction` | Browse live auctions; `/auction <card id> <start price>` starts one (24h) |
| `/bid <auction id> <amount>` | Bid — escrowed, anti-snipe extends late bids |
| `/mybids` | Your auctions + where you're winning |
| `/cancelauction <id>` | Cancel your no-bid auction |
| `/auctionhistory` | Your finished auctions |
| `/gift <card id> <@user\|id>` | Gift a card (or reply to the receiver) |
| `/pay <amount> <@user\|id>` | Send coins |
| `/trade <your card> <@user\|id> <their card>` | Card-for-card offer with Accept/Reject buttons |
| `/wishlist` `/wish <name>` `/unwish` | Track characters; catching one pings you |
| `/redeem <code>` | Redeem a Summon code |
| `/premium` `/buypremium` | Silver 60⭐ / Gold 120⭐ / Diamond 240⭐, 30 days |
| `/nguess` | Who-is-this quiz poll (1,500🪙) |
| `/hclaim` `/claim` | Free claims with a daily quota (1 free, up to 4 👑 premium; premium draws high rarities only) |
| `/claimlist` | Spawn chances per rarity |
| `/cancel` | Abort a pending reply flow |

## Catching (in groups)

Just type the character's exact name when one is alive — or use
`/summon <name>` (`/guess` `/grab` `/collect` `/hunt` do the same).
`/checkspawn` tells you how long the current one has left. Seasonal rarities
flood chat in their season — Valentine (Feb 1–14), Summer/Rainy (Jun–Sep),
Halloween/Festival (Oct), Christmas (Dec 1–25), New Year (Dec 26–Jan 7),
Winter (Dec–Feb) — spawn weights multiply up to ×6, shown live in `/rarity`.
Inline mode: `@botname <part of a name>` searches the catalogue anywhere.

## Group staff (admins / sudo / owner)

| Command | Notes |
| --- | --- |
| `/addchar` | Reply to a photo: `Name \| Series \| Rarity \| alias` (image URL as first field also works) |
| `/updatechar` `/delchar` | Edit / remove characters (cards included) |
| `/spawn` | Force a spawn now |
| `/chance <rarity> <weight>` `/chancelist` | Per-chat rarity weights (0 disables) |
| `/setspawn <n>` | Messages between spawns (default 100) |
| `/changetime` `/ctime <seconds>` | How long a spawn stays alive (default 120) |
| `/kill c <character id>` / `/kill b <amount>` / `/kill f` | Reply to a user: remove that character / deduct coins / wipe all their data (`f` is owner-only) |
| `/ginfo` | Members tracked, spawn settings, what's alive |
| `/setwelcome <text>` | Join message; `{name} {username} {chat}` placeholders, `clear` removes |
| `/ban` `/unban` `/kick` | Reply or `@user|id`, optional reason |
| `/warn` `/warns` `/unwarn` `/setwarns <n>` | Auto-ban at the limit (default 3) |
| `/mute <@user> [10m\|2h\|1d]` `/unmute` | Timed mutes |
| `/pin` | Pin the replied message |
| `/purge [n]` | Delete recent messages (needs delete rights, <48h) |
| `/lock` `/unlock` | Freeze the chat for non-admins |
| `/tagall [note]` | Mention tracked members (60s cooldown) |
| `/sudolist` `/addsudo` `/rmsudo` | Sudo tiers: `moderate spawn chars economy` flags |
| `/givemoney` `/rmmoney` | Adjust balances (economy sudo+) |
| `/setclaim <rarity> <weight>` `/claimweights` | Owner: tune `/hclaim` rarity weights (0 disables) |
| `/allowclaim` | Owner: restrict `/hclaim` to this group (`/allowclaim off` clears) |
| `/add c\|b <amount> [target]` | Credit coins/Stars (negative deducts); `/add <name> <series> <rarity 1-18> <url>` adds a character |
| `/findani <series>` `/maxupdate <ids> <field> <value>` | List series ids, then bulk-edit name/series/rarity/image |
| `/rdelete <rarity>` | Owner: confirm, then permanently delete a whole rarity + all copies |
| `/transferall <from> <to>` `/backtransfer <id>` | Owner: move a whole collection, revertible for 1h |
| `/event <1-10>` `/event off` | Owner: global coin multiplier for catch/daily/spin payouts |
| `/listbackups` | Backup history (auto + manual) |

## Owner

| Command | Notes |
| --- | --- |
| `/owner` | Live console: users, groups, cards, premium, listings |
| `/gencode <coins> [uses]` / `/gencode char:<name>` | Mint `/redeem` codes with copy button |
| `/broadcast` | DM-only; next message goes to every user |
| `/export` `/backup` | Full JSON dump of the game database |
| `/transfer <card id> <user>` | Move any card to anyone |
| `/unpremium <user>` | Revoke premium |
| `/refund <charge id>` | Refund a Stars payment + revoke its premium |
| `/sublink` | 120⭐/30d subscription invite for `PREMIUM_CHAT_ID` |

## New in Summon Bot

| Command | What it does |
| --- | --- |
| `/sets` | Series progress; `/sets <series>` claims the completion bonus (2,500🪙 per character) |
| `/value` `/networth` | Album buy-back value at 40% rates |
| `/jackpot` `/jackpot roll` | Dice jackpot: 3 dice, 16+ wins 2,000🪙, else 5× score (2 plays/day) |
| `/weekly` | 2,000🪙 every week (premium-boosted) |
| `/exchange <stars>` | Convert Telegram Stars to coins (1⭐ = 1,000🪙, min 100⭐) |
| `/bio` | Put `@bot` in your bio first: +8⭐ and +20,000🪙, once |
| `/pincharacter` `/hunpin` `/pinlist` | Pin up to 10 showcase characters |
| `/tour` | 4-step guided tour |
| `/rarity` | Catalogue: prices, weights, counts for all 18 rarities |
| `/wlang <code>` | Set your language (en, hi, es, …) |
| `/referrals` `/ref` | Invite link — you and your friend each get 1,000🪙 + 25⭐ |
| `/summon <name>` | Same as `/guess` — catch the live spawn by name |

## Owner (private chat with the bot)

| Command | What it does |
| --- | --- |
| `/claimowner` | First-run bootstrap: claim ownership (only works before an owner exists) |
| `/owner` | Panel: users/groups/characters/cards/premium counts |
| `/gencode <coins> [uses] [character]` | Mint a `SUMMON-XXXXXX` redeem code |
| `/drawjackpot` | Legacy notice — the jackpot is dice-based now (`/jackpot roll`) |
| `/broadcast` | Then send the message to deliver it to every user |
| `/export` `/backup` | Download a JSON dump of the database |
| `/addsudo` `/rmsudo` | Sudo flags: moderate / spawn / chars / economy |
| `/transfer <card id> <user id>` | Move a card to another player |
| `/unpremium <user>` | Remove premium |
| `/refund <charge id>` | Mark a Stars payment refunded |
| `/setemoji <key> <id>` / `/delemoji <key>` | Premium custom emoji for button icons/text (owner needs Telegram Premium) |
| `/setlog <chat id>` / `/setsupport <url>` / `/setwebapp <url>` | Audit channel, support link, Mini App URL |
| `/setowner <user id>` | Transfer ownership |
| `/settings` | Owner: every runtime setting in one card; tap one, then type its value (secrets are hidden and the message is deleted) |
| `/set <key> <value>` | Owner: save one setting in a single message. Keys: `owner_id`, `log_channel_id`, `support_url`, `webapp_url`, `claim_group`, `event_mult`, `ai:url`, `ai:model`, `ai:key`. Use `clear` to remove a value |
| `/synccommands` | Refresh the bot command menu |
| `/backupstatus` `/startbackup` `/stopbackup` | Daily 04:00 UTC auto-backup to your DM (on by default) |
| `/blocklist` `/removeblocklist` / `/addblocklistgc` `/removeblocklistgc` | Bot-wide bans + groups the bot refuses to stay in |
| `/list` `/groups` | Download user / group lists as JSON |
| `/removeall <user id>` | Preview, then wipe every trace of a user's data (confirm to run) |
| `/sublink` | Subscription invite link for your premium chat (run inside it) |

## Waifu plugin suite (Fiona parity)

| Command | What it does |
| --- | --- |
| `/wordseek` `/new` `/new4` `/new5` `/new6` | Start a group word puzzle (4, 5 or 6 letters). Difficulty rises with the group's solve count |
| *(guess in chat)* | Any dictionary word of the right length is a guess — 🟩 right spot · 🟨 wrong spot · 🟥 absent, 30 guesses max |
| `/hint` | Reveal one letter (−5 points); also available as the board's **💡 Hint** button |
| `/wordend` | End the current puzzle and reveal the word |
| `/leaderboard [today\|week\|month\|year\|all]` | Score table for the group or globally (`global` scope, optional 4/5/6 length filter) |
| `/myscore` `/myscore 5` | Your all-time points (optionally for one length) |
| `/suggestword <word>` | Suggest a 4–6 letter word; the owner reviews the queue in private |
| `/couple` | Today's playful pair — reply to a member to pair with someone specific |
| `/mycouple` | Your own daily partner |
| `/hug` `/kiss` `/cuddle` | Consent-first invitations: only the recipient can accept or pass |
| `/pat` `/highfive` `/slap` `/bonk` `/kickk` `/poke` `/wave` | Lighthearted reactions — reply to a member or use `/pat @username` |
| `/waifus` `/neko` `/shinobu` `/megumin` `/bully` `/cry` `/awoo` `/lick` `/smug` `/yeet` `/blush` `/smile` `/handhold` `/nom` `/bite` `/glomp` `/happy` `/wink` `/dance` `/cringe` | SFW anime image of the day |
| `/font` `/fonts` | Browse the 34 Unicode styles with a paged button picker (9 per page) |
| `/style <name> <text>` | Apply one style directly, e.g. `/style bold Hello` |
| `/stickerid` | A sticker's `file_id` and `file_unique_id` |
| `/stickerinfo` `/stinfo` | Format, dimensions, emoji, pack and IDs, with an **Open sticker pack** button |
| `/getsticker` `/stickerfile` | Export the original sticker file (WebP / TGS / WebM) |
| `/getvidsticker` `/getvideo` | Export a video sticker's file |
| `/q` `/qr` | Quote a replied-to message as a card |
| `/mmf top;bottom [-back color]` | Caption a replied-to photo or static sticker (hex colour or colour name) |
| `/ask <question>` `/chat` | One-shot assistant answer (groups need `/chatbot on`); replies to a message also work |
| `/agent <question>` | Read-only research mode |
| `/tginfo [user\|chat\|@username]` | The Telegram identity fields a bot can see |
| `/aimemory on\|off\|clear` | Optional private conversation memory |
| `/secretary` | Private control panel: groups, personal DMs, memory, tone, language, typing, quote, sticker pack, quick replies, stats, test chat |
| `/secretary on\|off\|status` | Personal assistant opt-in (auto-replies in your DMs) |
| `/secretary business on\|off\|status` | Telegram Business (personal DM) secretary |
| `/secretary business memory on\|off\|clear\|status` | Short-lived business memory (10 min) |
| `/secretary ask @username <message>` | Ask an opted-in person's secretary |
| `/chatbot on\|off` | Group assistant switch — opens the **Chatbot · Control center** panel |
| `/automation on\|off` | Group automation switch — rename the group, rewrite the description or set the photo from chat |
| `/aiapi status\|url\|key\|model` | Owner: configure the assistant provider (OpenAI-compatible endpoint) |
| `/post` | Post composer — draft text (or let the AI write it), image, buttons and destination, preview it, then publish after an explicit confirmation. Publishing needs you and the bot to be admins of the target group/channel. |
| `/plugins` `/plugin` | Owner: plugin manager (table + toggle/info buttons); `/plugins start\|stop\|reload\|info <name>` from the CLI |
| `/prefixcontrol on\|off` | Owner: prefix-free commands |
| `/doctor` | Owner: read-only deployment preflight |

## Rich UI notes

- **Every panel is the same card.** Commands and buttons alike open with the
  spaced-out eyebrow, a `## Emoji Title` heading, and a body of tables,
  callouts and lists. Classic HTML panels are converted automatically, so
  raw tags never reach the chat, and a panel keeps its look when it is
  edited in place.
- Rich messages use the Bot API 10.x rich endpoint; they fall back to classic
  formatting automatically when the runtime or the client cannot render them.
- Premium emoji appear only when the bot owner has Telegram Premium and an
  id is configured (`/setemoji`); otherwise the normal emoji is always shown.
- Fiona "Nyxa" parity (round 3): 18 rarities, tiered premium claims, gear
  warfare (bombs/shields/steal), dice jackpot, weekly payouts, Stars wallet,
  bio/referral bonuses, pins, onboarding tour, owner claim weights, blocklists
  and scheduled backups — all on Telegram's official Serverless runtime. The
  original bot's music/voice-chat half needs an MTProto userbot and cannot run
  on the Bot API, so it is intentionally not included.
