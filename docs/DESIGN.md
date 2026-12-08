# Design

**The one idea:** the whole site is one world made of pixels. A city at night, a giant phone ringing in the middle of it, and three rooms
where people aren't looking at their positions. Wherever a picture ends, it dissolves into dots instead of fading. The same ordered
pattern does that everywhere (`web/src/ui/dots/`).

## The front page, top to bottom

| Part | What you see | Code |
|---|---|---|
| First screen | The city and the ringing phone. Each lit window is one of the 332 wallets liquidated that night | `ui/flyover/world/`, `ui/night/Intro.tsx` |
| The night | "Play the night SOL crashed": the real sky over New York from 11 PM to noon, with the price line flying across it. The phone rings, you answer, and the choice changes the morning | `ui/night/`, `ui/sky/` |
| The flyover | Scrolling tears the first screen open. 56 cubes for 56 SOL, then the sleeper, the coder and the gamer, the price falling in ten-minute candles, and the three calls | `ui/flyover/` |
| Waking up | The same room the next day, with what the account was worth with and without the call | `ui/flyover/Waking.tsx` |
| The break-in | A thief tries our key. Every refusal names the test that tried it for real | `ui/home/Thief.tsx` |
| Plans | Three plans, with what isn't built marked as planned | `ui/plans/` |
| Ending and footer | The three rooms again, and a footer that answers like a phone menu | `ui/home/Ending.tsx`, `ui/shell/Footer.tsx` |

The dashboard is one screen in daylight colours: a summary, the trade ticket, each position as a hill of dots that sinks towards the
line where the phone rings, and the phone itself always on the right.

## What is real in the picture

| Thing on screen | Where it comes from |
|---|---|
| Sky colour | the sun's height over New York at that minute |
| Stars | Yale Bright Star Catalogue, placed by sidereal time |
| Moon, Venus, Jupiter, Mars | NASA JPL Horizons positions for that night |
| Price line | Phoenix's SOL mark price, one point a minute |
| Lit windows | one per wallet liquidated on Phoenix that night. In the replay, each goes dark at the minute it happened |
| The account | made up, and labelled so. Its numbers come from running Phoenix's real programs |

## Colour

The page starts at night and ends in daylight.

| Name | Colour | Use |
|---|---|---|
| Night | `#071033` | the sky and the first screen |
| Ground | `#050a22` | the darkest dot, and below the liquidation price |
| Ink | `#142050` | text and panels in daylight |
| Morning | `#eaf3fa` | the page under the first screen, and the dashboard |
| Window | `#ffd27a` | lit windows, the phone, and the key you press |
| Answer | `#1f9d55` | only the answer button |
| Danger | `#c8323c` | hanging up, and whatever went wrong |

## Type

One family, Commissioner, in two voices. Flared (`FLAR 100`) is the voice on the phone: headlines and captions. Plain (`FLAR 0`)
is the interface: labels, buttons, prices. Text is mostly 14, 17 or 21 pixels; titles and headlines grow with the window, up to 92.

## Rules

- Corners are square, and edges are stepped like pixels. Nothing is rounded.
- Things move because time is passing, because you scrolled, or because you pressed something.
- Words say what happens. No slogans, no labels above headings, no all caps.
- Reduced motion gets a still frame at each step: the camera cuts from place to place instead of flying.
- Everything spoken is also written on the screen, so it works without sound, and it works with a keyboard.
