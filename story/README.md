# Writing the story

The story lives in `story/story.txt`, a plain text file. It has **rules** that
watch the town, and **branches** of dialogue that the rules start. Reload the
game after editing it. Any mistakes are listed at the bottom of the screen
when it loads, with their line numbers.

A branch is told once per town. To hear it again, run `cmd.story.reset()`
in the browser console (it forgets what the story unlocked too),
`cmd.story.play('IntroDialogue')` to tell one straight away, or
`cmd.story.run('hour 19 hold')` to try a few lines without putting them in
the file, or `cmd.story.goto('IntroDialogue')` to start over at it, the branches of the
rules before it taken as told (one being told just then is broken off). `cmd.story.times()` shows how long each took.

## Rules

```
if house > 5 trigger IntroDialogue
```

Every couple of seconds the rules are checked in the order they're written.
The first one that holds, for a branch that hasn't been told yet, starts it.
While a branch is being told, the rules wait.

Conditions can use:

- numbers and the town's counts (below)
- `>` `<` `>=` `<=` `==` (or `=`) `!=`
- `and`, `or`, `not`, and brackets
- `+` `-` `*` `/`
- `seen(Branch)`, which is true once that branch has been told

```
if church >= 1 and not seen(Bells) trigger Bells
if (park + square) >= 3 or residents > 400 trigger Greenery
```

Names aren't case sensitive and accents don't matter. `-`, `.` and spaces
count as `_`, and an `_amount` or `_count` on the end is ignored. So
`block_wide_amount`, `Block.Wide` and `block-wide` all mean the same.

Put spaces around a minus: `residents - 5`. Written as `residents-5`, it reads as
one name.

### Told by the clock

```
if seen(Rano) trigger Pole at 10:00 when grain_area >= 3
```

The `if` says when it's the scene's turn; `at` the hour it starts; `when`
what has to be built by then. Its turn come, the day runs on, and at ten the
scene starts – if a field is sown. If not, the clock stops at ten and the
Build menu beats on what's wanted (the tiles of the names in `when`:
`grain_area` the grain, `statek` the farm, `footpath_water` the footpath)
till it's there; then the clock goes on and the scene starts. Before the
hour, with what it needs built, the clock beside the town's name can be
clicked to wind on to it. Either part may be left out. A scene's own `hour`
lines then leave out `hold`, or the clock would never get on.

How long the day is: `day 8 minutes` in `unlocks.txt` (the game's own day
is half an hour).

### What you can count

| Name | What |
|---|---|
| `house`, `block`, `block_wide`, `jednota`, `hospoda`, `school`, `church`, `pit`, `jzd`, … | how many there are, by type id (as in `structures/`; one size each) |
| `residential`, `business`, `industrial`, `park`, `square`, `services`, `mine`, `farm`, `heritage`, … | how many there are, by tag (every home, every shop and office…) |
| `residents`, `jobs` | people living and working in town |
| `buildings` | everything built (ruins too) |
| `ruins` | buildings burnt down and not cleared away (a burnt house counts as no `house`) |
| `roads`, `lanes`, `streets`, `footpaths`, `railways`, `fences` | how long, in dots |
| `bridges` | crossings over water |
| `footpath_water` | footpath dots that come down to a pond or a lake (not the river): a path drawn to the water |
| `trees` | trees and other nature on the map |
| `fields`, `field_area`, `largest_field` | crop fields (grain, potatoes, meadow): how many, grid squares sown in all, and in the biggest |
| `grain_area`, `potatoes_area`, `meadow_area` | grid squares of each crop (a new map may have a wild meadow already; a dab of the brush is about one square) |
| `walking`, `cycling`, `driving`, `trains`, `buses` | out and about right now |
| `minutes` | how long the town has been running (game time) |
| `photos` | photographs taken |

Plus anything the story itself `set`s (see below). A name the story doesn't
know counts as 0, and is listed as a mistake when the game loads.

## Branches

```
::IntroDialogue::
Grandma: So in this village there were five houses and not much else.
The wind blows over the meadow.
> Ask about the geese -> Geese
> Say goodbye -> Goodbye
::
```

| Line | What it does |
|---|---|
| `::Name::` | starts a branch (a line of just `::` ends it; the next `::Name::` does too) |
| `Speaker: text` | a line of dialogue, in a bubble over the scene's building (see below) |
| `en: text` (on the line under) | the line above in English, for who plays in English (without it they read it as it is); under narration, a choice, `chronicle:` and `end:` too. Names stay as they are |
| `Speaker @place: text` | …over that building instead, for this line |
| `at place` | where the lines after it are said: a name picked or a house number (`at nowhere`: none) |
| `dots` / `dots place` | three dots over that building (or where the lines are said); the story waits till the player clicks them or the building |
| `text` | narration, nobody speaking: at the bottom of the screen |
| `~crowd` / `~calm` | lines come by themselves, one over the other, without waiting / they wait again |
| `> text -> Branch` | a choice; choices one after another are offered together (`*` works too) |
| `-> Branch` | go on in another branch |
| `if condition -> Branch` | …only if the condition holds |
| `set name = value` | remember a number (`set asked = asked + 1`) for later conditions |
| `set tutorials = true` | show the hints for a first game: the new dot bigger, how to turn a building and draw another look (over the dock, the first time one is in hand), the clock's time when it first shows (`src/ui/tips.js`, each once a town) |
| `chronicle: text` | write a line in the town's chronicle (the book by the town's name) |
| `end with photo: text` | not the end yet: the next photo drawn has a **Konec** button, which ends the game as `end: text` does |
| `end` / `end: text` | the game ends: a closing sheet with the town's name and that line (the showcase then starts again, for the next visitor) |
| `unlock name` / `lock name` | what may be built, and which buttons show (see below) |
| `allow name 2` | open it, and at most two of it standing (ruins don't count; the next `unlock` or `lock` of it ends the limit) |
| `allow only statek 1` | `only`: that one size alone – `statek`, `house` or `hospoda` by itself is the small and the large together (the large alone: `statek-large`, `house-wide`, `hospoda-wide`). A count in a condition (`statek >= 1`) is that one size only, so open only what the story counts |
| `scheme name` | switch the colour scheme (`scheme Black pen`) |
| `hour 19` / `hour 19:30 hold` | the day turned on to that hour over a few seconds (the light, the shadows and the lamps through the hours between) and on from there; `hold`: it stays at that hour till the next `hour` (while a scene is talked the day stands anyway: `hour` alone goes on when the talk ends, `hold` stays) |
| `time runs` | the day goes on while this scene is talked (by default it stands till the talk ends) |
| `weather mist` / `weather mist hold` | the weather now (fair, mist, cloudy, rain, storm), then its usual course; `hold`: it stays so till the next `weather` |
| `pick name = …` | choose a building and remember it as `name` (see below) |
| `home milada = house "Milada" "Dům Milady"` | the next house built is Milada's, remembered as `milada` (as `pick`); homes are taken in the order named. Pointed at once built, the house tells the second name over its roof; while it waits the Build menu's tile reads the second name. Erased, it waits again. `… "Statek Bohouše" decay 3`: it stands let go from the moment it's built (as `decay`) |
| `spot name = meadow` | a place out on the map, remembered as `name`: `meadow`, `grain`, `potatoes` or `field` (beside the biggest, on open ground at its edge), or `water` (a bank, a pond's before a river's); `… near place`: the one nearest that building; or `by place`: open ground just beside that building (`spot breh = by rybnicek`), or beside the newest of a kind (`spot breh = by pond` – for what has no house number: a pond, a park, a well); `water near footpath`: the bank where a footpath comes down to a pond or a lake; `lane near place`: where a single-track lane ends, the end furthest from that building (where the player drew it out into the fields). `at name` then has the speakers stand there (see below) |
| `send places -> place` | the people of those buildings go there, stay a while and come home |
| `go who to place` | one of the story's people (a `home` name) walks from where they are – out of their door – to a building or a spot; `… with light`: a lamp in hand, a round of light about them at night. The story waits till they're there |
| `light out who` | their lamp goes out, and they're lost in the dark (gone from the map) |
| `drunk who` / `sober who` | from now on they walk as one who's had too much – reeling from one side of the way to the other, slower and uneven, now and then stopping a moment – till `sober who` (a `home` name) |
| `ignite place` | the building catches fire (`ignite place for 2 minutes`: and burns down then) |
| `put out place` | the fire there is put out, the building stays |
| `burn place` | the building burns down |
| `decay place 2` | the building is let go: 1 neglected, 2 derelict, 3 falling down; 0 mended |
| `radio place` / `radio` / `radio off` | a song from a radio in that building, heard near it (`radio`: in a home at random; `off`: quiet again) |
| `bark place` / `bark` / `bark off` | a dog barks at that building, about 17 seconds, heard from its side of the screen and in a silence too (`bark`: nowhere in particular; `off`: hushed) |
| `silence` / `sound` | everything out there goes quiet – the birds, the rain, the wind, the radio, and nothing rings or plays by itself – over a moment / it all comes back; the voices are still heard. A silence lasts till `sound`, from one branch into the next |
| `bells` / `bells off` / `bells off 10` | the church bells now, a peal of about forty seconds dying away (heard in a silence too); `off`: whatever is ringing dies away over 5 seconds, or as many as given – say at the start of the next scene, so they don't ring on through it |
| `hooves` | a herd tramples by, unseen, about 9 seconds (heard in a silence too) |
| `rooks over place` / `rooks on place` / `rooks off` | a flock of rooks comes and wheels slowly over a building or a spot until `rooks off`; `on`: after a few rounds they come down and sit – along the roof's ridge and on its chimney (a spot: on the ground, pecking), one now and then up for a round and back |
| `vision 0.4` / `vision off` | the edges of the picture blur and darken, as eyes do when something is wrong – `0` none, `1` as strong as in a dream; it creeps in (or back) over a few seconds, and a later `vision` changes it from where it is |
| `dream herd` / `wake` | a dream: the edge of the picture closes in, blurred, nobody is about – only the animals – and then `herd` deer come out of the dark one by one all round the middle of the view (the scene's place), faint and then clear, and stand there looking at it (`cmd.dream('herd', { run: true })`: a great herd runs across the land instead); `fire` every house catches and burns, nobody coming; `fields` the fields burn; `flood` the water comes up over the land in steps. Another `dream` joins it; `wake` ends it, the picture pale a moment and all as it was (nothing burnt) |
| `tracks from statek to auto` / `tracks off` | a car's tyre tracks in the mud from a building (out of its yard) or a spot to another, a gentle bend in them, till `tracks off` |
| `car at auto` / `car at auto stuck` / `car off` | a car left standing there – at the tracks' end, nosed their way, if they end there, or at a lane's end along it; shown even while cars are locked. `stuck`: sunk in a ditch, leaning, nobody in it |
| `drive from statek with lights` | a car drives off from there out into the fields, away from the village, its lights on at night; some way out they go out and it's gone. Its tracks stay at the gate (`tracks off`) |
| `days 3` | three days on, at once, the hour kept: the picture goes pale a moment, as a page turned (the funeral some days after) |
| `wait 6` | nothing is said for 6 seconds |
| `songs off` / `songs on` | whether a radio plays now and then by itself, on the hour (off in the showcase from the start) |
| `announce` | the song from the village loudspeakers, heard all over the village – only while one stands (Obecní rozhlas) |
| `# …` | a comment |

`{name}` in any line is replaced by that number, and `{town}` by the town's
name: `{residents} people live in {town} now.`

Branches you reach with `->` or a choice count as told too, so `seen(Geese)`
is true once someone picked that choice.

### Where it's said

What people say shows in bubbles over the building where it happens, the
speaker's name inside, stacked like a chat: each speaker at a house keeps a
lane (two on the sides, a third in the middle, four in four), the newest
line lowest, older ones above and paler, and a tail from the last of a
speaker's run down to the roof. A building off the screen keeps its bubbles
at the edge on its side, their tails pointing out towards it.

```
narrator Děda

::Naves::
pick chalupa = oldest house
pick hudak = nearest house to chalupa
Děda: Naproti bydleli Hudákovi.
at hudak
Hudák: No pozri. Pražský panáček.
Jarka @chalupa: Ty jsi ten od Marie? Umíš plavat?
Mirek @chalupa: Trochu.
::
```

`narrator Name` (outside the branches, once) is whoever tells the story
rather than being in it: their lines, narration and the choices are at the
bottom of the screen, not on the map. So is a line when no place was given
with `at` or `@`, or when that building isn't standing.

Out on the map, `at` a spot: the view goes there, and everyone who speaks
there (up to the next `at`) walks up one after another along the way from
the nearest building – coming into sight at most a few seconds' walk away –
and stands round it, facing the others. The lines are written on one sheet over them,
its tail to whoever spoke last; `dots` hang over the spot. When the branch
is over they walk off the way they came. The same speaker looks the same at
every spot. How fast and how far: `story.walk` in src/config.js.

The story's people (`home`) come from where they were last seen instead
(the scene before; the first time, out of their door), over to the spot – or, `at` a building, to stand in front of it
side by side (along the paths where there are any, else across the grass),
the one who lives there just stepping out; the view goes there first, and
the `dots` come when they've all arrived. When it's over they're gone (and
an `at` to another place within a scene: those talking walk over together). Those with no home (the priest) stay inside: their lines hang over
the house as before. For a scene told by the clock (`at 10:00`) they set off
early enough to be there at its hour, if what it needs is built. They walk along the paths, lanes and roads where those lead their way, and
across the grass not quite straight – round water by its bank, never through it.

```
::Srna::
spot louka = meadow near vaclav
at louka
dots
Milada: Tady leží srna.
Václav: To je po vojácích.
::
```

Under `~crowd` each line comes a moment after the last without waiting for
the player, and goes by itself (a crowd at a fire); `~calm` waits again.

The player clicks a bubble or the line at the bottom, or presses Enter, to
go on. Choices are picked with a click, a number, or ↑ ↓ and Enter. The
town keeps going underneath.

### Voices

Whoever speaks is heard: no words, a murmur of syllables as long as the
line (a comma a short breath, a full stop a longer one, a question rising
at its end), stopped when the player goes on. Narration has nobody and is
silent. Who speaks in which voice is in `story/voices.txt`, for the story
and the kecy alike, a line a speaker:

```
Mirek: kid
Jarka: kid +2
Wenzlová: old -2
```

The kinds are `deep`, `old`, `regular`, `woman` and `kid`; a number after
it is semitones higher (or lower with `-`). Capitals and accents don't
matter. Anyone not listed speaks a `regular` voice, a little higher or
lower by their name. The voices themselves are tuned in
`labs/voice-lab.html` (`VOICES` and `SPEECH` in `src/audio/voice.js`).

## Buildings

Every building has a house number, the *číslo popisné* (č. p.) on its
card. Numbers are given in the order things are built, through the whole
town, and a number never comes back once its building is gone. Parks,
squares, bus stops, halts, memorials and the cemetery have none.

A story can't know which numbers a player's town will have, so it
**picks** buildings by what they are and gives them a name:

```
::Fire::
pick farm = oldest house
pick pub = nearest hospoda to farm
pick neighbour = random residential
send farm, neighbour -> pub
Grandma: The folks from č. p. {farm} went down to the pub again.
burn farm
chronicle: Č. p. {farm} burned down in the night.
```

| What to pick | Which |
|---|---|
| `oldest house` (or `first`) | the lowest number of that type or tag |
| `newest block` (or `last`) | the highest |
| `random farm` (or just `farm`) | any one of them |
| `nearest hospoda to farm` | the closest to a building already picked (or to a number) |
| `4` | č. p. 4 itself |

Any type or tag goes, as in the counts above; `building` is any building.
Only buildings still standing are picked, and a building already picked
under another name is passed over while there are others, so two picks are
two buildings. When there's none, the name is 0.

From then on the name means that building, and is kept with the town:

- `{farm}` in a line is its number.
- In a condition, `farm` is its number too. A picked name wins over the
  town's count of the same name: after `pick farm = …`, `farm` is no
  longer how many farms there are.
- `exists(farm)` is true while it stands and hasn't burnt down. It takes a
  number too: `exists(4)`.

Wherever a place goes you can write a name picked or a house number:
`send farm, 2 and 3 -> pub` (or `to pub`), `burn 4`.

- `send`: whoever is at home in those buildings sets off, a moment apart,
  walking, cycling or driving as they would anyway, stays a while and
  comes home. Whoever is out already carries on.
- `ignite`: the building catches fire. The neighbours come to watch and
  to help with buckets, and the nearest fire brigade drives over. Their
  water doesn't save it: it burns until the story says `put out` or
  `burn`. Or give it a time – `ignite farm for 2 minutes` – and it burns
  down by itself when that's up (unless put out before).
- `put out`: the fire there is put out. The flames die down, the house
  stays, and everyone goes home.
- `burn`: the building burns down, now: a fire there ends, and one that
  wasn't burning burns down at once. It smoulders a little while, then
  stays where it stood as a ruin, its
  number with it: nobody lives or works there, nobody goes there, and it
  counts for nothing until the player clears it away. Undo doesn't
  bring it back; that was the town's doing, not the player's.

- `decay`: the building is let go, as far as the number says – windows
  broken and boarded up, holes in the roof, the plaster fallen off in
  patches, the chimney broken off, the
  fence falling apart and the garden grown over with weeds and saplings;
  `decay farm 0` mends it. Only how it looks: whoever lives there stays.
  What's broken at one level stays broken at the next, so a house let go
  step by step only gets worse. Undo doesn't take it back.

A line that starts with `send`, `go`, `ignite`, `put out`, `burn`, `decay` or `pick` is read as one of these,
so narration like "Send them to bed." is listed as a mistake (`them` was
never picked). Say it another way.

To try it from the browser console: `cmd.house(4)`, `cmd.send([1, 2], 4)`,
`cmd.ignite(4)`, `cmd.putOut(4)`, `cmd.burn(4)`, `cmd.decay(4, 2)`.

## What can be built

`story/unlocks.txt` says what's locked when a town starts. The story changes
it as it goes, with the same two commands inside a branch:

```
::Railway::
Station master: The line reaches {town} now.
unlock station
unlock railway
```

```
# story/unlocks.txt
lock all
unlock road
unlock footpath
unlock residential
lock block
```

Lines are read top to bottom (the file first, then whatever the story has
unlocked or locked so far), and the last one that matches wins. Anything not
locked is open. What the story changed is kept with the town.

| Name | What it covers |
|---|---|
| `all` | everything |
| `doprava`, `bydleni`, `vyroba`, `obcanska_vybavenost`, `prostranstvi`, `pamatky` | a whole Build menu group (or by id: `transport`, `housing`, `work`, `amenities`, `spaces`, `heritage`; `zones` is housing and work, `public` amenities and spaces) |
| `road`, `lane`, `footpath`, `railway` | the network tools (no footpath: no new streets either) |
| `house`, `block`, `jednota`, `narodni_vybor`, `fire_station`, `square`, … | one thing in all its sizes, by its name in the Build menu (the sizes share it) |
| `house_wide`, `office_tower`, `fire_house`, `precinct_large`, … | just that size, by its id |
| `residential`, `business`, `industrial`, `park`, `square`, `services`, `heritage`, … | a tag: every home, every shop and office, every landmark… |
| `chronicle`, `photo`, `terrain`, `colors`, `assets`, `export`, `import`, `new_map`, `fullscreen` | a button at the top (`controls`: all of them). `all` leaves them be. |
| `cars`, `trucks`, `buses` | traffic (`vehicles`: all three; `all` leaves them be). No cars: people walk, cycle or take the bus or train, nobody comes in by car, car parks stand empty. No trucks: no industry trucks or deliveries. No buses: none come. |

The file can also set the **colour scheme** the game starts in:

```
scheme Countryside
```

Use a name (`Blue pen`, `Black pen`, `Countryside`, `Watercolour`), a number from 1,
`custom`, or three colours for background, main and detail
(`scheme #ebe7dd #3e12b6 #9b9486`). It's put on whenever the line changes. While
`colors` is locked it's put on every time. Otherwise a scheme the player picks
in the Colors menu stays.

A locked type or size isn't in the Build menu, can't be picked up with a
right-click, and isn't offered under **Turn into…**. Buildings already
standing are left as they are. A locked button is hidden (and its panel
closed); a locked chronicle still writes, so unlocking it later shows the
whole story so far. Erase can't be locked.

Mistakes (a name that isn't anything) are listed with the story's when the
game loads.

