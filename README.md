# phone-inclinometer

An Android phone as an inclinometer: a web page reads the phone's orientation
sensor and streams it to Node.js programs on one or more PCs, which turn it into
an angle, show it live and log it to CSV. Meant for measuring the joint angles of a robot arm.

Page: https://phryniszak.github.io/phone-inclinometer/

## Use

Needs Node.js 22 or newer on the PC and Chrome on Android.

1. Open the page on the phone. It starts by itself and shows a code such as
   `K7QF-M2XD-9T4B`.
2. On the PC:

   ```
   npm install
   node receiver/receive.js K7QF-M2XD-9T4B --csv run1.csv
   ```

3. Open http://localhost:8770 for the live plot. Ctrl+C ends the recording.

The phone keeps its code and the PC remembers the last one typed, so later
`node receiver/receive.js` (or `npm start`) is enough. Several receivers can use
the same code at once; several codes on one command line receive from several
phones. The page also works without a PC, as a plain inclinometer.

| Option | |
|---|---|
| `--csv FILE` | write every sample to a new file; an existing file is not touched |
| `--json` | print every sample as a line of JSON, for use by other programs |
| `--port N` | port of the live plot, on this PC only (default 8770, 0 = no plot) |
| `--no-save` | don't remember the codes and settings |

With `npm start`, options need an extra `--`: `npm start -- --csv run1.csv`.

### Install as an app

**Install app** at the bottom of the page puts it on the phone's home screen,
where it opens without Chrome's address bar. If the button isn't there, use
Chrome's menu: **Add to home screen**, then **Install**. The app is the same
page: it keeps the code, updates itself and still needs internet to start.

## Mounting and settings

The phone sends the sensor's own values and nothing else. What they mean is
decided by each receiver, so two receivers may read the same phone differently.
Press **Settings** in the live plot; the PC keeps them for each phone's code.

- **Side** (default): the phone is upright, flat against the side of the link,
  and turns like a clock hand. 0 degrees = top edge up, positive =
  counter-clockwise as you look at the screen.
- **Face**: the phone lies on the link. 0 degrees = level, positive = top edge
  raised.

Both cover 360 degrees. In Side mounting, a link face that isn't parallel to
the link's axis makes no difference.

**Direction** reverses the sign. **Present angle is ... Set** makes the angle
read as a value you know, e.g. 90 at a reference position. Give each phone a
**name** when you use more than one.

The page on the phone shows the slope of the phone's edges, for its own screen
only: **pitch** for the long edge (positive = top raised) and **roll** for the
short edge (positive = right side raised), each from -90 to 90 degrees. With the
other one near 0, pitch equals the Face angle.

## CSV columns

One row per sample as the phone measured it, not averaged.

| Column | |
|---|---|
| `time` | PC time of the measurement, Unix seconds |
| `name` | name of the phone, or the first group of its code |
| `angle` | degrees, with direction and set angle applied, -180 to 180 |
| `raw` | degrees, without them |
| `qx, qy, qz, qw` | what the phone sent: orientation, phone to world, world z up |
| `gap` | 1 if samples are missing before this row, or more than 0.1 s passed |

`angle` and `raw` follow from the orientation columns and the settings,
so a log made with wrong settings can be corrected afterwards.

The receiver keeps asking the phone for its clock and converts its time stamps
to PC time, so a log can be lined up with others made on the same PC. Android's
sensor clock runs on while the phone sleeps and the page's clock doesn't; the
receiver finds the difference from the samples themselves, which makes `time`
late by the shortest time a sample takes from sensor to page.

## Limits

- Chrome rounds orientation to 0.1 degrees, which adds up to 0.12 degrees of
  error to the angle (0.04 typical), and gives at most 60 samples/s. The error
  of the phone's own sensor comes on top: compare it with a reference.
- The angle comes from accelerometer and gyroscope combined. Strong
  acceleration or vibration disturbs it. The compass isn't used.
- Chrome stops the sensor while the page is in the background or the screen is
  off. The page keeps the screen on.

## How it connects

Phone and receivers join the same [Trystero](https://github.com/dmotz/trystero)
room. Public Nostr relays carry only the encrypted introduction; the samples go
from the phone to each receiver directly over WebRTC. Starting needs internet
on both sides, and phone and PC should be on the same network, one that lets
its Wi-Fi devices talk to each other.

The code is random. Its first group names the room, the rest is the password.
Anyone who has the code can receive; **New code** on the phone locks them out.

Messages (Trystero actions):

| Action | Direction | Content |
|---|---|---|
| `hello` | receiver to phone | `{role: 'receiver'}`, asks for samples |
| `source` | phone to receiver | `{format, sensor, values, frequency}`, says what the samples are |
| `sample` | phone to receiver | `{n, t, s, v}`: number, the sensor's time stamp, the page's clock on reading it (both ms), sensor values |
| `clock` | receiver to phone | request; the answer is the phone's time in ms |

## Development

- `npm test`: angle maths, codes, settings, clock matching, gaps, CSV.
- `npm run check-link`: two simulated phones and the real receiver over the
  public relays, about 25 s.
- `docs/icon.svg` is the icon; the two PNG files are the same picture at 192
  and 512 pixels, for `docs/manifest.webmanifest`.
- `npm run stamp`: after any change to the scripts in `docs/`, so that browsers
  fetch them anew. `npm test` complains if it was forgotten.
- `npm run vendor`: rebuilds `docs/vendor/trystero.js` after an update of
  `trystero`, so that page and receiver run the same version.
