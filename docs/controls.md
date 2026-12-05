# Controls

Every key binding is defined in [`src/input/keymap.ts`](../src/input/keymap.ts), and every one can
be rebound in Settings (`,`). On macOS, `Ctrl` shortcuts use `⌘` instead. Many of the newer
buildings start with no key of their own; bind any of them in Settings.

[← Back to the README](../README.md)

## Keyboard and mouse

| Action                     | Keys / mouse                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pan                        | Drag with right or middle mouse (or left with the Pan tool), `W A S D` / arrow keys, edge-scroll                                                                    |
| Zoom (3 levels)            | Mouse wheel, `E` / `Q`, `+` / `-`                                                                                                                                   |
| Rotate the map             | `'` clockwise, `;` anticlockwise, or the ⟳ ⟲ buttons: four quarter turns go all the way round; the compass shows north                                              |
| Tools                      | `H` pan, `I` query (click a tile), `R` road, `B` bulldoze, `Esc` cancel                                                                                             |
| Zones (drag a rectangle)   | `Z` residential, `X` commercial, `C` industrial                                                                                                                     |
| Utilities                  | `L` power line (drag), `P` coal power station, `U` water pump (next to water, touching a road or water pipe); 21 more plants and pumps in the Power and Water menus |
| Underground                | `Shift+I` water pipe, `Shift+S` power cable, `\` road tunnel, `` ` `` rail tunnel (drag), `/` underground view on or off                                            |
| Services (next to a road)  | `F` fire station, `O` police station, `N` clinic, `M` hospital, `K` school                                                                                          |
| Leisure venues             | `V` football stadium, `Y` ice rink (unlocked by population)                                                                                                         |
| Parks and landmarks        | `Shift+P` small park, `Shift+Y` plaza, `Shift+K` large park, `Shift+T` monument, `Shift+R` clock tower, `Shift+E` observation wheel                                 |
| Transport                  | `J` rail, `Shift+J` station, `Shift+U` bus stop, `Shift+M` motorway, `Shift+N` junction, `{` traffic lights, `}` roundabout, `\|` speed camera, `~` speed camera van, crossings and central reservations (no key), `Shift+A` airport, `[` `]` bridge type                                     |
| Land (click or drag)       | `Shift+F` raise land (raised water becomes land), `Shift+O` lower land (lowered below water level becomes water), `#` rock face                                     |
| Tunnels                    | `.` tunnel entrance (click a road or rail tile at the foot of a rock face), then lay a road or rail tunnel from it underground                                      |
| Disasters                  | `Shift+G` flood wall (drag), `Shift+D` disasters menu                                                                                                               |
| Panels                     | `Shift+B` budget, `Shift+V` advisors, `Shift+H` next heatmap, `Ctrl/⌘+S` save and load, `,` settings                                                                |
| Move a panel or dialog     | Drag it by its grip (⠿), title or background; a focused grip moves with the arrow keys (`Home` puts it back)                                                        |
| Undo / redo (while paused) | `Ctrl/⌘+Z`, `Ctrl/⌘+Shift+Z` or `Ctrl+Y`                                                                                                                            |
| Speed                      | `Space` pause/resume, `0` pause, `1` 1x, `2` 2x, `3` 4x                                                                                                             |
| See-through / edge-scroll  | `T` / `G`                                                                                                                                                           |
| Explore in 3D              | Drag the Explorer pin onto the map, or click it to start in the middle of the screen; from the keyboard focus it, `Enter`, arrow keys to move the tile cursor, `Enter` to start, `Esc` to cancel |

## Explore (3D)

Explore has controls of its own (fixed, not rebindable). The map's shortcuts wait while you
explore. With a gamepad (standard layout) everything also works from the pad.

| Action                         | Keyboard and mouse                                                   | Gamepad                          |
| ------------------------------ | -------------------------------------------------------------------- | -------------------------------- |
| Walk / run                     | `W A S D` (or `↑` `↓`), hold `Shift` to run, `R` to keep running on or off | Left stick, hold `B` to run, click the left stick to keep running |
| Look round                     | Mouse after clicking the view (pointer lock), or `←` `→` (on foot)   | Right stick                      |
| Camera: behind or first-person | `V`; mouse wheel moves the camera in and out                         | `Y`                              |
| Get in / out of a vehicle      | `E` beside it                                                        | `A`                              |
| Drive                          | `W` accelerate, `S` brake and reverse, `A` `D` or `←` `→` steer, `Space` handbrake | Right trigger, left trigger, left stick, `B` handbrake |
| Horn                           | Hold `H` while driving (a train too)                                 | Click the right stick            |
| Drive a tank (the tank museum) | `E` beside any of the eight tanks; drive as any vehicle (it turns on the spot with `A` `D`). The turret turns to wherever you look, and `H` fires the gun (smoke and a recoil; it reloads in a couple of seconds) | As driving; click the right stick to fire |
| Row a boat (a boating lake)    | `E` beside a rowing boat at the jetty or a swan pedalo on the bank (a swan is pushed off into the water); `W` `S` row forward and back, `A` `D` steer. Boats stay on the water; get out with `E` at the bank or the jetty | As driving |
| Jet skis and speedboats (the watersports lake) | `E` beside one at the jetty or on the water; drive as any vehicle. They stay on the water; get out with `E` at the bank or the jetty | As driving |
| Tow a trailer (a farm)         | Drive the farm's tractor: the trailer parked behind it comes along in tow | As driving |
| Blue lights and siren (police car, ambulance, fire engine) | `L` lights on and off, `N` steps the siren through the British tones (wail, yelp, two-tone, phaser, rumbler) and then off; the siren brings the lights on and lights off stops it. Or use the **Lights** and **Siren** buttons by the speedometer (**Siren** steps the same way and names the tone) | D-pad up for the lights, down steps the siren |
| Fly a plane (at the airport)   | `E` beside it; `W` / `S` throttle up and down, `↑` / `↓` nose up and down, `A` `D` or `←` `→` bank (steer on the ground), `Space` wheel brakes. Roll fast enough, raise the nose to take off; touch down gently to land. From idle on the ground, `S` eases it backwards | Triggers throttle, left stick pitch and bank, `B` brakes |
| Fly a helicopter               | `E` beside it (an Air ambulance base's pad, or the airport's police helicopter), or on the pavement beside a Police headquarters or Hospital for the one on its roof (**up to the helicopter on the roof**); getting out on a roof brings you down to the ground beside the Building; when the rotor is up to speed `↑` / `↓` climb and descend, `W` / `S` fly forwards and back, `A` `D` or `←` `→` turn | Triggers climb and descend, left stick forwards and turn |
| Fly the rocket or a balloon (the rocket pad, the balloon field) | `E` beside it; they fly as a helicopter does: `↑` fires the rocket's engines or the balloon's burner to climb, `↓` to come down, `W` / `S` forwards and back, `A` `D` turn. The rocket roars out flame and smoke. Biplanes at the aerodrome fly as the airport's plane does | Triggers climb and descend, left stick forwards and turn |
| Drive a train                  | `E` beside it, `W` forward, `S` back, hold `Q` / `Z` for the left or right branch at the next points | Triggers, bumpers for the branch |
| Go on a ride                   | `E` at an observation wheel's boarding platform, or by a funfair's carousel, roller coaster, drop tower or helter-skelter; look round as it carries you (`V` for the view from your seat), and `E` to get off once it stops (the carousel any time). If the coaster's train is out, you wait on the platform for it (`E` leaves the queue) | `A`, right stick to look |
| Ride the miniature railway, the zip wire or a water slide | `E` on the railway's platform to wait for the train and ride a lap; `E` at the foot of the zip wire's tower or the water park's slide tower to climb up and go down (hanging from the zip line, or on your back down the flume into the pool) | `A` |
| Swim (a lido or water park pool) | Walk into the pool and you swim: `W A S D` swim the crawl, hold `Shift` to swim flat out, stop to tread water. `E` gets into a rubber ring to float about in (`E` again to get out of it). Ponds and streams are shallow: you wade through them with a splash | Left stick, hold `B` to swim fast, `A` |
| Ride a horse                   | `E` beside a horse or pony (two wait by the racecourse) to get on; `W A S D` walk on, hold `Shift` to gallop, anywhere in the city; `E` to get off, and it waits there | Left stick, hold `B` to gallop, `A` |
| Go inside a Building           | Walk up to its wall, facing it, and `E` (**go into the Nightclub**). Inside, `E` by a seat sits down, on a dance floor dances, at a bar, till or desk buys or asks, by an exhibit or a screen looks; `E` again or a move key stops; `E` at the door goes back out | `A` |
| Watch a show (circus, football) | Walk into the big top's entrance to go in; at the stadium `E` at its wall. Climb the stands' stairs on foot and `E` by a free seat to sit and watch the acts in the ring or the match; a move key stands you up | `A` |
| Ice skate (the ice rink)       | Go in, walk through the gate onto the ice and the skates go on: `W A S D` push off the way you want to go and carve round towards it, let go to glide, push the other way to stop, hold `Shift` to sprint. The boards bounce you off; walk off through the gate | Left stick, hold `B` to sprint |
| Skate, skateboard or scoot (a skate park) | `E` by the skateboard, kick scooter or rollerskates lying at the park to take them; `W A S D` push off and carve round, let go to roll on, push the other way to brake, hold `Shift` to push hard. Ramps speed you up going down and slow you going up. `E` puts them down where you stand | Left stick, hold `B` to push hard, `A` |
| Open a gate (the dog park)     | `E` at the dog park's inner gate opens it (and `E` again shuts it); people walking through open it and it swings shut behind them | `A` |
| Go-karts, dodgems, quads and monster trucks | `E` beside a kart in the pits, a dodgem on its track, a quad or dirt bike in the motocross pits or a monster truck in its arena; the karts going round bump off yours and queue behind one another rather than drive through | As driving |
| Chat to someone                | `E` beside a Visitor standing or sitting at a Building (**chat**): they answer | `A`                              |
| Explorer panel                 | `O`                                                                  | `Start`                          |
| Back to the map                | `Esc` (press twice when the mouse is captured), or **Back to the map** | `Back`                         |
| Speed in km/h or mph           | Click the speedometer                                                | —                                |

While you fly a plane, helicopter, rocket or balloon, a card in the bottom-right corner lists the keys that fly it
(hidden on narrow screens and with touch controls; **Controls** has the full list).

### Touch

On a touch screen (or as soon as you touch the 3D view) Explore shows on-screen controls, a
twin-stick layout clear of the screen's notch and rounded corners. Every button is at least 48
pixels across.

| Action                         | Touch                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| Start Explore                  | Drag the Explorer pin onto the map with a finger (a tap starts in the middle of the screen) |
| Walk                           | Put a thumb down on the left half of the screen and push; the stick appears under it  |
| Run                            | **Run** button (on or off)                                                            |
| Look round                     | Drag on the right half of the screen                                                  |
| Camera: behind or first-person | **1st** / **3rd** button                                                              |
| Get in / out of a vehicle      | The big button, which says what it will do (**Get in**, **Get out**, **Drive the train**, **Get off**) |
| Drive                          | Left stick: up accelerates, down brakes and reverses, sideways steers; hold **Brake** for the handbrake |
| Horn                           | Hold **Horn** while driving (in a tank the button says **Fire** and fires the gun)    |
| Blue lights and siren (police car, ambulance, fire engine) | **Lights** and **Siren** buttons, beside the others while driving one; **Siren** steps through the tones, then off |
| Fly                            | Left stick: up and down raise and lower a plane's nose (or fly a helicopter forwards and back), sideways banks or turns; hold **Faster** / **Slower** for a plane's throttle (**Brake** on the ground), or **Up** / **Down** to climb and descend in a helicopter |
| Drive a train                  | Left stick up and down; hold **Left** or **Right** for the branch at the next points  |
| Explorer panel, back to the map | **Explorer** and **Back to the map** at the top                                      |

## Mouse

- **Left click** uses the current tool; **drag** lays roads, rail, pipes and power lines, and
  paints zones in a rectangle.
- With the **Pan** or **Query** tool (the one a city opens with), a **left drag** pans the map; a
  Query click that does not move the map shows the tile's details.
- **Right or middle drag** pans the map with any tool; the **wheel** zooms.
- When a tool cannot build where the cursor is, the reason and how to fix it follow the cursor.

## Panels

The tool menu is docked to the left edge, full height: the tool groups run down its rail, and the
chosen group's tools are always shown beside them (the ↑ and ↓ keys move along the groups). The
map and the rest of the interface sit to its right. Its right edge makes the list wider, and its ×
hides it (a small **Tools** button brings it back).

Every other menu, panel and dialog can be moved by its grip (⠿) and resized from its bottom-right
corner. Where each panel was left is remembered between visits.

See also: [How to play](how-to-play.md).
