# Loom Aperture (G1185)

A 2D HTML5 Canvas puzzle game set in a medieval weaving loft. Turn the iris, blade and focus rings of the
apertures hung on the loom until your projection exactly matches the target silhouette, then capture it
before the light fades and the move budget runs out.

Plain HTML, CSS and JavaScript. No build step, no dependencies, no asset files: all art is drawn on Canvas
and all sound is synthesised with the Web Audio API.

## Files

```
index.html           page, menus, HUD markup
style.css            interface styling
game.js              the whole game (rules, sound, drawing, input, loop)
tests/logic.test.js  rule tests, run with Node
README.md
```

## Run it

Open `index.html` in a browser, or serve the folder:

```bash
npx serve .          # or: python3 -m http.server
node tests/logic.test.js
```

## Deploy

- **Vercel:** import the repository, framework preset "Other", no build command, output directory `.`.
- **GitHub Pages:** Settings, Pages, deploy from the main branch root.

The game launches directly from `index.html`.

## How it plays

Every aperture has three rings. Each is a dial that wraps around.

| Ring | Where | What it changes |
| --- | --- | --- |
| Iris | centre | how wide the blades open: the size of the shape (one step past fully open snaps shut) |
| Blades | middle ring | the angle of the shape |
| Focus | outer ring | sharpness; a blurred shape never counts as a match |

Rules, as implemented in `Logic` in `game.js`:

1. Each level starts with a fixed move budget (22 in level 1, 15 in level 2).
2. Every valid turn of a ring costs one move.
3. Capture succeeds only on an exact match: same size, same angle and sharp focus on every aperture.
   A closed aperture casts nothing, so only "closed" has to match there.
4. An exact match refunds moves: +2 in level 1, +4 in level 2.
5. A wrong capture costs one move and refunds nothing. The message says whether the shape or the focus is off.
6. Light fades continuously (200 seconds in level 1, 170 in level 2). In level 1 it waits for your first turn.
7. You win by capturing every silhouette (3 in level 1, 4 in level 2).
8. You lose when the light reaches zero, or when you have no moves left and the projection does not match.
   If your last move completes the match, you can still capture.

Level 2 adds:

- **Weft links.** A coloured thread joins two apertures and carries one ring. Turning that ring on either
  aperture also turns it on the other, for a single move.
- **Warp knots.** Orange tangles travel along dotted paths and rest on the loom frame between visits.
  A knotted aperture cannot be turned (trying costs 4% light but no move) and does not follow its links.
  The ring around a knot shows how long until it moves on.

## Controls

| Key | Action |
| --- | --- |
| A / D or Left / Right | previous / next aperture |
| E | switch to the next aperture |
| W / S or Up / Down | choose a ring |
| Space | turn the chosen ring one step |
| Shift + Space | turn it back one step |
| Enter | capture the silhouette |
| R | restart the level |
| Esc | pause |
| Mouse | click an aperture or ring to select it; click the selected ring again to turn it; right-click turns it back. Turn, Turn back, Capture, Pause and Restart also have buttons. |

## Code structure (`game.js`)

1. Config and level data (`LEVELS`)
2. `Logic`: pure rules with separate state for aperture positions (iris, blade angle, focus), moves, light,
   knots and targets; plus a solver used by the tests
3. `Store`: progress and sound settings in LocalStorage
4. `Sound`: ambient music and effects
5. `Renderer`: Canvas drawing, scaled to the window
6. `Game`: screens, HUD, keyboard and mouse input, one `requestAnimationFrame` loop

Progress (level 2 unlock, stars) and sound settings are saved in LocalStorage under `loom-aperture:v1`.
Fonts load from Google Fonts with serif fallbacks, so the game also works offline.
