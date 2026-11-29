AB LIVE GIZSMART  -  version 1.9.0 (see CHANGELOG.txt)
================

MAKE THE .EXE (once)
1. Install Node.js LTS from https://nodejs.org (only needed to build).
2. Unzip this folder, double-click build-exe.bat.
3. When it finishes, the "dist" folder opens with:
   - AB-Live-GizSmart-1.9.0-win-x64.exe        (installer, adds a Start menu shortcut, updates itself)
   - AB-Live-GizSmart-1.9.0-win-portable.exe   (single file, runs from anywhere)
Windows SmartScreen may warn because the exe isn't code-signed: More info > Run anyway.
Windows Firewall may ask once: allow it on Private networks if other PCs should open the output.

EASIER: DOWNLOAD IT READY-MADE
GitHub builds GizSmart for you: https://github.com/TheTex141/ABLive-GizSmart/releases
Install the "win-x64.exe" one and it keeps itself up to date (see UPDATES below).

FONTS
- Gibson is a licensed font, so it isn't in the public GitHub repo. To have GitHub's builds include it,
  zip the Gibson .ttf files, base64 it, and save it as the repository secret GIZSMART_FONTS_ZIP_BASE64
  (Settings > Secrets and variables > Actions). Or add the fonts once in the app: Design layout > Fonts >
  Add font. Fonts you add are kept through updates.

UPDATES
- GizSmart checks the Releases page when it starts and every 6 hours. A new version downloads in
  the background and installs when you close GizSmart, so it never interrupts the venue. Or press
  "Restart to update" in the header (98 mode: Help > Check for updates...) to do it now.
  Settings, layout, bookings and fonts are kept.
- The portable .exe can't replace itself: it tells you a new version is out and opens the download.
- Click the version number (top left) to check now or turn automatic updates off.
- Publishing a new version (for whoever maintains it): bump "version" in package.json, commit, and push
  a tag like v1.9.1. GitHub Actions builds it and puts it on the Releases page; every installed copy
  picks it up from there.

Want to try it first? Double-click run-test.bat (opens in your browser).

SIZE AND FULL SCREEN
- The app zooms itself to fit its window: maximise it or press F11 for full screen and
  everything scales up to fill it. Ctrl + and Ctrl - fine-tune the size, Ctrl 0 resets.
- The layout designer does the same. The public output always fits its own screen.

CONTROL
- Switch rows on/off and tick the games on offer. A game on several rows stays on
  until ALL its rows are off.
- Rows & games: each row's games and its Gizmo PC numbers (e.g. 57-76). Limit a game to
  some PCs like the sheet: "AOE2 (21-24 only)". Below that, the games list SECTIONS
  (Couch Games, Co-op Party Games, 18+ Games, FPS Games). Apply only goes through when
  the error check is clean.

BOOKINGS
- The Bookings tab is a seat map. Right-click a desk or couch: Book..., Reserve...,
  Add time, Change name, End. Click a seat to see its details; Shift-click or drag
  a box to pick several.
- The Details and Reservations panels beside the map minimise with their - button (or click
  the header): the other one then fills the side. "Hide side panel" gives the map the full width.
- Booked seats always show as in use on the public screen. "Show booking countdowns on
  the public screen" only decides whether the time left shows there too.
- RESERVATIONS: right-click > Reserve... (or select seats and press + Reserve). Type the
  name and the game to be played. The seats get a purple dashed outline and an R and
  stay held until you Check in or Cancel. Check in opens the Book dialog with the name
  filled in, so you pick the time when they arrive. Reservations never show on the
  public screen. Booking a reserved seat warns you first.
- Book any PC or couch for a set time, with an optional name. +15/+30/+60 or End.
- PCs already in a Gizmo session show Gizmo's own time left.
- Bookings are private to the app unless "Show bookings on the public screen" is on.
- Sell in Gizmo: fill in the "Sell time through Gizmo" command on the Gizmo tab first
  (see GIZMO below). If Gizmo refuses a sale, the app asks before booking it locally.

OUTPUT SCREEN
- Output tab: pick a monitor, Go live. Shift+Esc on that screen closes it.
- Design layout opens the designer:
  Seat map: tools at the top. Desk / Couch / Label / Screen / Key / Erase.
  Drag with Desk to lay a row; each seat takes "Next PC" then counts up.
  Select: click or drag a box, Shift-click to add. Drag to move, arrows nudge,
  R rotates, Del removes, Ctrl+Z undo. "Build from rows" makes a starting layout.
  The map check warns about doubled PC numbers or seats that match no row.
  ZONES (Z): drag out a coloured box behind seats, or press "Colour rows" for one box per
  row. Pick colour, strength, outline and label in the side panel. Zones show on the
  public screen and on the Bookings map, and grey out when their row is off.
  FRONT DESK (F) and BARRIER (B): add shapes to close areas off. Drag the corner handle
  to stretch a barrier, R to rotate; choose belt, rope or fence and its colours.
  COPY / PASTE: Ctrl+C, Ctrl+V, Ctrl+D (duplicate) or the toolbar buttons. Pasted desks
  get new PC numbers counting on from the highest on the map - set their row after.
  Games list: Sections, Per row (each row's games, PC numbers, closed rows marked),
  or A to Z. Also on the main Output tab as a quick switch.
  Also: background colour/photo, games list style (Free Play poster or dark),
  colours, columns, logo, fonts (Gibson built in, add more with "Add font"),
  and timers (Gizmo countdowns, app bookings, names, flash when nearly done).
- WAIT TIMES WEB PAGE: Output tab > Wait times web page. Each row shows Free now (and how
  many), the estimated wait (e.g. ~20 min, next seat free about 14:35), Full - ask at the
  desk (in use with no known end time), or Closed. The wait counts Gizmo session times, app
  bookings and couch timers, and parties already reserved on that row go first.
  - Open it on phones / tablets / a TV on the venue Wi-Fi: scan the QR code or type the
    address shown (http://<this PC>:4848/wait). Add ?tv=1 to the address for a big screen.
  - Live screen shows: "Wait times" puts it on the output monitor instead of the seat map.
  - Options: title, rounding (5 min default), changeover time, show games, couches, closed rows.
  - Phones can't open it? Allow GizSmart through Windows Firewall on Private networks.
- SEATS LIKE THE BOOKINGS PAGE: Output tab > Seats on screen > "Same as the Bookings page". The
  live screen then draws the seat map exactly like Bookings (same colours and states: green free,
  red Gizmo session / booked, grey unavailable). "Names" and "Time left" turn the player names
  and countdowns on or off. Reservations never show on the live screen.
- GIZMO SESSIONS ON THE LIVE SCREEN: Design layout > "Preset: Gizmo look" makes the seats look
  like the Bookings screen: green outlined = free, red = in a Gizmo session (with its countdown
  and the player's name), grey = unavailable. Or set Seat map > Seat look and Timers yourself.
- PICTURE BANNER: Design layout > Event box > "Add picture" and choose your PNG (or JPG). Drag
  it on the screen to place it, drag its red corner (or the Size slider) to resize. It shows on
  top of the live screen at that spot. Show from / Remove at, Linked game and the Show the event
  box switch work for pictures too. Add more than one if you like.
- EVENT BOX (tournaments, sign-ups): Design layout > Event box > Add event. Fill in the
  top line (e.g. TODAY - 12:30PM), a game logo picture, big text (TOURNAMENT), sign-up
  text, a QR code link (the app makes the QR code) or your own QR picture, and small print.
  - Where: right or left of the games list, under it, or over the seat map. Width slider.
  - Linked game: the box only shows while that game is available (its rows are up). With
    no picture, the game's name shows in big letters instead.
  - Show from / Remove at: the event comes on and goes off by itself at those times.
    "Remove in 1 hour" is a quick end time. "Clear finished" deletes ended events.
  - Several events: Carousel (slides across), Fade or Swap instantly, every N seconds.
  - Remove it: untick "Show this one" or "Remove this one" for one event, or untick
    "Show the event box" on the Output tab to take the whole box off the screen.
- App logo: Output tab > App logo.

GIZMO
- READ THE GIZMO ADMIN PAGE (easiest - no Web API set-up needed). Gizmo tab, top card:
  1. Admin page address: the address you open Gizmo in (e.g. http://gizmo.local/).
     Username and password: your Gizmo admin login, so GizSmart can log in by itself.
  2. Save, then Open Gizmo window. Log in if it asks, and go to the page with the PC boxes.
     It stays logged in. You can hide the window: it keeps reading in the background.
  3. Tick "Use the Gizmo page for PC status". The preview shows every PC: green free,
     red in use (with time left), grey unavailable. The seat maps and the live screen follow it.
     All PCs must be on screen in that window: if some are cut off, lower "Page zoom".
  4. Wrong colours? Use Teach it: press "This is a busy PC" and click a busy PC box in the
     Gizmo window, then the same for a free one and an unavailable one.
  SELLING THROUGH THE PAGE:
  1. Press "Record selling steps". In the Gizmo window, sell time to ONE PC exactly as you
     normally do: click the PC, right-click, Sell, type the minutes, Payment, Pay. Then press
     "Stop recording". (Record on a spare PC and cancel at the end if you like.)
  2. Check the steps. The step where you typed the minutes should say "type the booking minutes".
  3. Keep "Stop before the last step" on to check each sale and take the payment yourself,
     or turn it off to let GizSmart click Pay too.
  4. Tick "Sell through the Gizmo page when I book". Now Book... > "Sell the time in Gizmo too"
     selects the PCs in Gizmo (Ctrl-click for several), right-clicks, Sell, types the minutes
     and goes on to payment, in the Gizmo window, as one sale.
  Too fast for Gizmo? "Pause between steps" (0.3 to 5 seconds) slows every click, and each
  step in the list has "wait first" for an extra wait before just that step (e.g. payment).
  5. "Run a test sale" tries it on one PC. If Gizmo changes its screens, record the steps again.
  STOPPING A SESSION THROUGH THE PAGE: Gizmo tab > "Record stop-session steps", then in the
  Gizmo window end the session on one busy PC as you normally do (click the PC, right-click,
  Stop, Yes). Stop recording. Tick "End the Gizmo session too...". Then right-click a busy seat
  in Bookings > "End session in Gizmo" (several seats = one go), and "End booking" also ends
  the Gizmo session. "Run a test stop" tries it on one PC.
  SESSIONS NOT SHOWING? Gizmo tab > "Check why sessions aren't showing" goes through every
  step (reading the page, busy PCs seen, setting on, PC numbers in rows and on the seat map,
  live screen timers) and marks the one that's wrong.
  If it can't read the PCs, press "Save page snapshot" and send the file (no passwords in it).
- WEB API (the older way):
- QUICK SETUP: Gizmo tab > paste your Gizmo API documentation address into
  "Command list address" (e.g. http://gizmo.local/doc/), enter the operator username
  and password, press "Read command list", then "Save & connect". It fills in the
  Web API address and the hosts list command (e.g. /api/v3/hosts) for you, and uses
  Gizmo's login token automatically if the server needs one.
- If "gizmo.local" can't be reached from this PC, use the Gizmo server's IP address.
- Long host lists that Gizmo sends in pages are read in full.
- MATCH GIZMO'S PC DETAILS (Gizmo tab): if PCs show the wrong state, or busy PCs and
  their time left don't show:
  1. Press "Find session data automatically". It tries the commands on your Gizmo that
     might hold live PC data and lists the ones that line up with your PCs. Press Use on
     each one you need - they add up. On Gizmo v3 that is usually:
       - the PC list with extra details (hosts?Expand=HostComputer...) for online/offline
       - the active user sessions list for who's logged in
       - the per-customer usage time command for time left (press Find again after
         adding the sessions list so it can test it)
  2. Check the preview table against Gizmo; change any line that's wrong.
  3. Save matches.
  Still wrong? Press "Save diagnostics file" and send the file (no passwords in it).
- SELLING (optional - booking in the app works without it):
  1. Gizmo tab > Sell time through Gizmo > "Find commands on my Gizmo" (uses the same
     command list). Press Use on the one that adds time / starts a session / orders
     time. Commands under "options" are settings, not sales.
  2. Check the path and body it filled in, then Preview request (nothing is charged).
  3. Turn on "Sell when booking" and Save & connect. The Book dialog then has
     "Sell the time in Gizmo too".
  If Find commands can't read the list, open your Web API address in a browser and copy
  the command in by hand, using {hostId} {pc} {minutes} {seconds} {username} {productId}.

Settings, layout and bookings are saved in %APPDATA%\AB Live GizSmart
To rename the app: change "productName" in package.json and the titles in public/*.html.
