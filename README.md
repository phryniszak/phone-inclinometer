# phone-inclinometer

An Android phone as an inclinometer: a web page reads the phone's orientation
sensor and streams it to a Node.js program on a PC. Meant for measuring the
joint angles of a robot arm.

Page: https://phryniszak.github.io/phone-inclinometer/

## Use

Needs Node.js 22 or newer on the PC and Chrome on Android.

1. Open the page on the phone and press **Start**. It shows a code such as
   `K7QF-M2XD-9T4B`.
2. On the PC:

   ```
   npm install
   npm start K7QF-M2XD-9T4B
   ```

The phone keeps its code and the PC remembers the last one typed, so later
`npm start` is enough. Several PCs or programs can use the same code at once;
several codes on one command line receive from several phones. The page also
works without a PC, as a plain inclinometer.

At present the angle is that of an upright phone turning like a clock hand:
0 degrees with the top edge up, positive counter-clockwise as you look at the
screen.

## How it connects

Phone and receivers join the same [Trystero](https://github.com/dmotz/trystero)
room. Public Nostr relays carry only the encrypted introduction; the samples go
from the phone to each receiver directly over WebRTC. Starting needs internet
on both sides, and phone and PC should be on the same network, one that lets
its Wi-Fi devices talk to each other.

The code is random. Its first group names the room, the rest is the password.
Anyone who has the code can receive; **New code** on the phone locks them out.

## Development

- `npm test` tests the angle maths and the codes.
- `npm run vendor` rebuilds `docs/vendor/trystero.js` after an update of
  `trystero`, so that page and receiver run the same version.
