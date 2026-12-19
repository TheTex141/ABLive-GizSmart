# AB Live GizSmart

> 🌐 **ablive.tech/software/gizsmart** · [Product page](https://ablive.tech/software/gizsmart/) · part of [AB LIVE Software](https://ablive.tech/software/) by [Alex Bloch](https://ablive.tech/)

GizSmart is the booking and game-availability app for **Gizmo** venues, on Windows and macOS.
- You choose which games are on offer, row by row. When a row of PCs goes down, its games come off the list. A game that's on several rows stays on until all of them are down.
- It drives a **live screen** on any monitor: your seat map, the games list, event banners and wait times.
- It **reads Gizmo**, so busy PCs show with their time left, and it can **sell time or stop sessions in Gizmo** for you.

## Using it
1. **Rows & games:** for each row, give its Gizmo PC numbers (e.g. `57-76`) and its games. To limit a game to some PCs, write it like `AOE2 (21-24 only)`. Below that are the games list **sections** (Couch Games, Co-op Party Games, 18+ Games, FPS Games). Apply only goes through once the error check is clean.
2. **Control:** switch rows on or off and tick the games on offer.
3. **Bookings:** a seat map of the venue.
   - Right-click a desk or couch for **Book…**, **Reserve…**, add time, change the name, **End**, or **End session in Gizmo**.
   - Click a seat to see its details. Shift-click or drag a box to pick several.
   - The Details and Reservations panels minimise with their **−** button, and the other one then fills the side. **Hide side panel** gives the map the full width.
   - **Reservations** take a name and a game. The seats get a purple dashed outline and an **R**, and stay held until you **Check in**. Check in opens Book with the name already filled in. Reservations never show on the live screen.
4. **Output:** pick a monitor and press **Go live**. Shift+Esc on that screen closes it.
   - **Seats on screen › Same as the Bookings page** draws the seats exactly like Bookings: green free, red in use, grey unavailable. **Names** and **Time left** turn the player names and countdowns on or off.
   - **Live screen shows › Wait times** puts the wait-times page on the monitor instead of the seat map.
5. **Gizmo:** connect to your Gizmo. See [Gizmo](#gizmo) below.

The app scales to fit its window. Maximise it, or press **F11** for full screen. Ctrl + and Ctrl − fine-tune the size, and Ctrl 0 resets it.

## Live screen designer
Output › **Design layout**.
- **Seat map:** use the tools at the top: Desk, Couch, Label, Screen, Key, Zone (Z), Front desk (F), Barrier (B) and Erase.
  - Drag with Desk to lay out a row. Each seat takes the **Next PC** number, then counts up.
  - To select, click or drag a box, and Shift-click to add more. Drag to move, use the arrow keys to nudge, R to rotate, Del to remove and Ctrl+Z to undo. Ctrl+C, Ctrl+V and Ctrl+D copy, paste and duplicate; pasted desks are numbered on from the highest PC on the map.
  - **Zones** are coloured boxes behind seats. **Colour rows** makes one per row.
  - **Barriers** can be a belt, rope or fence. Stretch one with its corner handle.
- **Games list:** Sections, Per row, or A to Z.
- **Event box:** a tournament or sign-up panel with a heading, game logo, big text, sign-up text, a QR code and small print.
  - It can sit beside or under the games list, or over the seat map.
  - It can come on and go off at set times, and it can be linked to a game so it only shows while that game is available.
  - Several events take turns as a carousel.
  - **Add picture** places your own PNG banner anywhere on the screen. Drag it into place and resize it with its corner.
- **Also:** background colour or photo, Free Play poster or dark style, colours, columns, logo, fonts (Barlow Condensed built in, add more with **Add font**), and timers.
- **Presets:** Free Play, AB Live dark and Gizmo look.

## Wait times page
Output › **Wait times web page**.
- Each row shows one of:
  - **Free now**, with how many seats are free.
  - An estimated wait, e.g. *~20 min, next seat free about 14:35*.
  - **Full** (ask at the desk), when every seat is in use and no end time is known.
  - **Closed**.
- The estimate uses Gizmo session times, app bookings and couch timers, and parties already reserved on that row go first.
- Open it on phones, tablets or a TV on the venue Wi-Fi: scan the QR code, or go to `http://<this PC>:4848/wait`. Add `?tv=1` to the address for a big screen.
- If phones can't open it, allow GizSmart through Windows Firewall on Private networks.

## Gizmo
### Read the Gizmo admin page (recommended)
On the Gizmo tab, top card:
1. Enter the admin page address (e.g. `http://gizmo.local/`) and your Gizmo admin username and password, so GizSmart can log in by itself. Press **Save**, then **Open Gizmo window**.
2. Go to the page with the PC boxes. The window stays logged in and keeps reading even when it's hidden. Every PC must be on screen in that window, so lower **Page zoom** if some are cut off.
3. Tick **Use the Gizmo page for PC status**. The seat maps and the live screen then follow Gizmo.
4. If the colours are wrong, use **Teach it**: press "This is a busy PC" and click a busy box in the Gizmo window, then do the same for a free one and an unavailable one.

**Selling through the page:**
1. Press **Record selling steps**, then sell time to one PC in the Gizmo window the way you normally do (PC, right-click, Sell, minutes, Payment, Pay). Press **Stop recording**.
2. Check that the step where you typed the minutes says *type the booking minutes*.
3. Tick **Sell through the Gizmo page when I book**. **Book… › Sell the time in Gizmo too** then repeats your steps with the booked PCs and minutes, as one sale.

Some extra controls:
- **Stop before the last step** (on by default) leaves the payment for you to check and take.
- **Pause between steps** and each step's **wait first** slow things down for a slow Gizmo.
- **Run a test sale** tries it on one PC.

**Stopping sessions:** **Record stop-session steps** works the same way. Once it's set up, **End session in Gizmo** on the seat menu (and End booking, if ticked) repeats your stop steps.

**Sessions not showing?** **Check why sessions aren't showing** goes through each step and marks the one that's wrong. **Save page snapshot** saves a support file, with no passwords in it.

### Web API (the older way)
- Paste the Gizmo API documentation address (e.g. `http://gizmo.local/doc/`) into **Command list address**, enter the operator login, and press **Read command list**, then **Save & connect**.
- If PCs show the wrong state, **Match Gizmo's PC details** › **Find session data automatically** finds the right commands on your Gizmo.
- **Save diagnostics file** saves a support file, with no passwords in it.

## Updates
GizSmart checks this repo's [Releases page](https://github.com/TheTex141/ABLive-GizSmart/releases) when it starts and every 6 hours. Click the version number (top left) to check now, or to turn automatic checks and downloads off.
- **Windows installer:** downloads the new version in the background and installs it **when you close GizSmart**, or straight away with **Restart to update**. It never restarts on its own, so it can't interrupt the venue. Settings, layout, bookings and fonts are kept.
- **Windows portable and Mac:** these show that a new version is out and open the right download with one click.

## Design and fonts
GizSmart uses the **AB LIVE design pack**, the same as AB LIVE HUD and RouteBridge:
- a near-black broadcast canvas with a blue studio glow and AB LIVE red accents;
- **Barlow Condensed** for headings, **Barlow** for text and **JetBrains Mono** for data.

The fonts are bundled in `public/fonts`, so everything works offline. They're under the SIL Open Font Licence (`public/fonts/OFL-*.txt`), which lets them ship in the app and sit in this public repo. You can add any other font in the live screen designer: Design layout › Fonts › **Add font**. Fonts you add are kept through updates.

## Building
```
npm install
npm start          # run it
npm test           # every script parses + the server serves the pages and API
npm run dist:win   # installer + portable .exe (on Windows)
npm run dist:mac   # universal .dmg (on a Mac)
```
- **Downloads:** the latest installers are on the [Releases page](https://github.com/TheTex141/ABLive-GizSmart/releases/latest).
- **Publishing:** every push to `main` builds both platforms. When the version in `package.json` goes up, a new release is published automatically, and installed copies update to it.
- **Building locally:** on Windows without GitHub, unzip the project and double-click `build-exe.bat`.
- **Signing:** see [SIGNING.md](SIGNING.md) to remove the "unknown publisher" warnings.

| Platform | File | Runs on |
|---|---|---|
| Windows | `…-win-x64.exe` (installer, updates itself) or `…-win-portable.exe` | Windows 10/11, 64-bit |
| macOS | `…-mac-universal.dmg` | Every Mac: Apple Silicon and Intel |

Settings, layout and bookings are saved in `%APPDATA%\AB Live GizSmart` on Windows and `~/Library/Application Support/AB Live GizSmart` on a Mac.
