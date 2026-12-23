# phone-inclinometer

An Android phone as an inclinometer: a web page reads the phone's orientation
sensor and streams it to a Node.js program on a PC. Meant for measuring the
joint angles of a robot arm.

Page: https://phryniszak.github.io/phone-inclinometer/

## Use

Needs Node.js 22 or newer on the PC and Chrome on Android.

```
npm install
npm start
```

Scan the QR code with the phone and press **Start**. The page also works
without a PC, as a plain inclinometer.

At present the angle is that of an upright phone turning like a clock hand:
0 degrees with the top edge up, positive counter-clockwise as you look at the
screen.

## How it connects

Page and receiver join the same [Trystero](https://github.com/dmotz/trystero)
room. Public Nostr relays carry only the encrypted introduction; the samples go
from the phone to the PC over WebRTC. Starting needs internet on both sides.

Room and password are random, made on the first start and kept in `.room.json`
(not committed). Anyone who has the link can join the room; delete the file to
get a new one.

## Development

- `npm test` tests the angle maths.
- `npm run vendor` rebuilds `docs/vendor/trystero.js` after an update of
  `trystero`, so that page and receiver run the same version.
