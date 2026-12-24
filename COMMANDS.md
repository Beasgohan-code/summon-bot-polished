# Summon Bot commands

Prices can be written plain (`50000`) or compact (`50k`, `2m`, `1b`).

## Player

| Command | What it does |
| --- | --- |
| `/start` | Home panel (referral: `/start <user id>` pays both sides once) |
| `/help` `/menu` | Illustrated help, by topic |
| `/ping` | Latency probe |
| `/balance` `/bal` | Wallet + premium status |
| `/profile` `/me` | Stats card (shows your favourite character) |
| `/collection` `/harem` | Album grouped by series, ×copies, pagination; `/collection 2` page, `/collection legendary` or `/collection <series>` filters |
| `/fav <card id>` | Favourite a card (`/fav` shows current, `/fav clear` removes) |
| `/hmode` | Pick the rarity filter your album opens with |
| `/daily` | Daily coins + streak bonus |
| `/spin` | Roll the dice once a day |
| `/streak` | Current / best streak |
| `/quests` | Today's three quests with claim buttons |
| `/achievements` `/badges` | Badge shelf |
| `/top` | Richest collectors + top catchers |
| `/stats` | Global totals + your wealth rank |
| `/check <name>` `/search` `/find` `/info` | Character lookup (name or alias) |
| `/shop` | Buy a random character by rarity (Premium −10%) |
| `/market` | Player listings with Buy buttons |
| `/sellcard <card id> <price>` | List a card on the market |
| `/cancellisting <id>` | Withdraw a listing |
| `/sell <card id>` | Sell back at 40% of rarity value |
| `/sellall` | Confirm, then sell every duplicate (keeps 1 each) |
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
| `/hclaim` `/claim` | One free random claim every 24h |
| `/claimlist` | Spawn chances per rarity |
| `/cancel` | Abort a pending reply flow |

## Catching (in groups)

Just type the character's exact name when one is alive — or use
`/summon <name>` (`/guess` `/grab` `/collect` `/hunt` do the same).
`/checkspawn` tells you how long the current one has left.
Inline mode: `@botname <part of a name>` searches the catalogue anywhere.

## Group staff (admins / sudo / owner)

| Command | Notes |
| --- | --- |
| `/addchar` | Reply to a photo: `Name \| Series \| Rarity \| alias` (image URL as first field also works) |
| `/updatechar` `/delchar` | Edit / remove characters (cards included) |
| `/spawn` | Force a spawn now |
| `/chance <rarity> <weight>` `/chancelist` | Per-chat rarity weights (0 disables) |
| `/setspawn <n>` | Messages between spawns (default 100) |
| `/changetime <seconds>` | How long a spawn stays alive (default 120) |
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
| `/jackpot` | Jackpot pot status; `/jackpot join` buys a 1,000🪙 ticket |
| `/referrals` `/ref` | Your referral count + invite link (you +2,000🪙, friend +500🪙) |
| `/summon <name>` | Same as `/guess` — catch the live spawn by name |

## Owner (private chat with the bot)

| Command | What it does |
| --- | --- |
| `/claimowner` | First-run bootstrap: claim ownership (only works before an owner exists) |
| `/owner` | Panel: users/groups/characters/cards/premium counts |
| `/gencode <coins> [uses] [character]` | Mint a `SUMMON-XXXXXX` redeem code |
| `/drawjackpot` | Draw the current jackpot round (min 2 entries) |
| `/broadcast` | Then send the message to deliver it to every user |
| `/export` `/backup` | Download a JSON dump of the database |
| `/addsudo` `/rmsudo` | Sudo flags: moderate / spawn / chars / economy |
| `/transfer <card id> <user id>` | Move a card to another player |
| `/unpremium <user>` | Remove premium |
| `/refund <charge id>` | Mark a Stars payment refunded |
| `/setemoji <key> <id>` / `/delemoji <key>` | Premium custom emoji for button icons/text (owner needs Telegram Premium) |
| `/setlog <chat id>` / `/setsupport <url>` / `/setwebapp <url>` | Audit channel, support link, Mini App URL |
| `/setowner <user id>` | Transfer ownership |
| `/synccommands` | Refresh the bot command menu (33 commands) |
| `/sublink` | Subscription invite link for your premium chat (run inside it) |

## Rich UI notes

- `/start`, `/top` and `/stats` use Bot API rich messages in private chats
  (headings/tables); they fall back to classic formatting automatically.
- Premium emoji appear only when the bot owner has Telegram Premium and an
  id is configured (`/setemoji`); otherwise the normal emoji is always shown.
