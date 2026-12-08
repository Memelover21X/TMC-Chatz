# TMC-Chatz 💬

A group chat for hanging out: like Teams, without the meetings. It runs entirely on
**Cloudflare Workers**, with **Durable Objects** handling the realtime chat. No
servers to manage, and it fits in the free plan.

## What it does

- Pick a nickname, an emoji face and a colour. No accounts, no passwords.
- Channels (`#general`, `#memes`, `#random`, `#gaming`, `#music`), and anyone can add new ones.
- Realtime messages over WebSockets, with history (the last 500 messages per channel are kept).
- Emoji reactions, "X is typing…", and a list of who's online.
- Fun commands: `/roll [sides]`, `/flip`, `/shrug`, `/tableflip`, `/unflip`, `/lenny`, `/me does a thing`, `/party` 🎉
- `**bold**`, `_italic_`, `` `code` ``, clickable links, and image or GIF links show up inline.
- `@name` mentions get highlighted, and emoji-only messages show up big.
- Works on mobile too.

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:8787 in two browser windows and talk to yourself.

## Put it on Cloudflare

1. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up
2. Log in from the terminal:
   ```bash
   npx wrangler login
   ```
3. Deploy:
   ```bash
   npm run deploy
   ```

Wrangler prints your URL (something like `https://tmc-chatz.<your-subdomain>.workers.dev`).
Send that to your friends and you're done.

### Or deploy straight from GitHub

In the Cloudflare dashboard go to **Workers & Pages → Create → Import a repository**,
pick this repo, and leave the build settings as they are (the deploy command is `npx wrangler deploy`).
After that, every push to the main branch redeploys it automatically.

### Custom domain (optional)

In the dashboard open the `tmc-chatz` worker, then **Settings → Domains & Routes → Add → Custom domain**.

## How it's built

```
public/          the frontend (plain HTML/CSS/JS, no build step)
src/index.js     the Worker, plus two Durable Objects:
                   ChatRoom     one per channel: sockets, messages, reactions
                   ChannelList  remembers which channels exist
wrangler.toml    Cloudflare config
```

## Heads up

There are no logins, so anyone with the link can join and pick any name. That's fine
for friends, but don't share the link publicly. If you want to lock it down, the
easiest option is to put **Cloudflare Access** in front of it (Zero Trust → Access → Applications),
which is free for up to 50 users.
