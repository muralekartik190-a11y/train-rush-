# Train Chase

Train Chase is a two-level keyboard game built with HTML, CSS, and Canvas. It
has no runtime dependencies.

## Run the game

Open `index.html` in a modern browser. Choose Level 1 or Level 2 from the start
screen. Level 2 is a longer course with moving hazards and two targets to
collect before the finish.

## Controls

| Action | Keys |
| --- | --- |
| Move | Left/Right arrows or A/D |
| Shift lanes | W/S or Down arrow |
| Jump | Space or Up arrow |
| Restart the current level | R |
| Pause or resume | P |
| Continue after Level 1 | Enter |
| Return to the start screen | Escape (also works from the pause dialog) |

Touch-enabled devices also show on-screen controls while a level is active.

Use the **SOUND** button to mute or unmute audio.
Gameplay also pauses automatically when the browser window loses focus.
It also pauses when the page is hidden, such as when switching browser tabs.

## Tests

Run the built-in Node.js tests from the repository root:

```sh
node --test
```
