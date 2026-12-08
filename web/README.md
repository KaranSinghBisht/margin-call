# The site and the phone line

```sh
pnpm install
pnpm dev           # http://localhost:3000
pnpm typecheck && pnpm lint && pnpm test
pnpm rehearse <wallet>   # simulates the guard on a real Phoenix account; signs and sends nothing
pnpm watch         # every phone once a minute, and real money close to its line every 15 seconds; needs WATCH_SECRET
```

Nothing needs a key except real phone calls, real trades and free-form questions. `.env.example` explains each setting.

The voice on the site is recorded. After changing a sentence in `src/core` or the replay's numbers, record what's missing:

```sh
pnpm exec tsx scripts/voice/lines.ts > /tmp/lines.json
python scripts/voice/record.py /tmp/lines.json
```
