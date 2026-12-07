# Design

**The one idea:** the first screen is the real sky over New York on the night of December 3, 2026, from 11 PM to noon. The
price line flies across it. The dark ground is the liquidation price. Press 1 and the ground falls away.

## What is real in the picture

| Thing on screen | Where it comes from |
|---|---|
| Sky colour | the sun's height over New York at that minute |
| Stars | Yale Bright Star Catalogue, placed by sidereal time |
| Moon, Venus, Jupiter, Mars | NASA JPL Horizons positions for that night |
| Price line | Phoenix's SOL mark price, one point a minute |
| Lit windows | one per wallet liquidated on Phoenix that night. Its column is the time it first happened, and it goes dark at that minute |
| The account | made up, and labelled so. Its numbers come from running Phoenix's real programs |

## Colour

Colours come from the sky, so the page starts at night and ends in daylight.

| Name | Night | Day | Use |
|---|---|---|---|
| Zenith | `#071033` | `#3f8ddb` | top of the sky |
| Horizon | `#22397c` | `#e6f1f8` | just above the ground; peach `#ffc48a` at sunrise |
| Ground | `#050a22` | `#142050` | below the liquidation price |
| Window | `#ffd27a` | | lit windows, and the key you press |
| Answer | `#1f9d55` | | only the answer button |
| Morning | `#eaf3fa` | | the sections under the first screen |

## Type

One family, Commissioner, in two voices. Flared (`FLAR 100`) is the voice on the phone: headline and captions. Plain (`FLAR 0`)
is the interface: labels, buttons, prices. Sizes: 14, 17, 21, 28, 40, 64, 88.

## Layout

Left aligned. The chart is the scenery, full width, in the lower part of the screen. Words sit in the empty sky: before the call
on the left, during the call to the right of the price line, where the future is still blank.

## Rules

- One big movement: the ground falling. Everything else moves only because time is passing or because you pressed something.
- The keypad keys are round because phone keys are. Nothing else is a pill or a card.
- Words say what happens. No slogans, no labels above headings, no all caps.
- Text contrast is at least 4.5:1 in every sky. Reduced motion gets a still frame at each step. Works with a keyboard and
  without sound.
