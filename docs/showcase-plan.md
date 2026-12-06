# Showcase: how it's played

A short game (10–15 minutes) at a stand or from the main menu's Hrát: the
story of Oka (`story/showcase/story.txt`), the village built as it's told.
The first version is done (the Build menu's dots and tallies, the end sheet,
`allow`, the story's scenes). Agreed with the user on 2026-12-06, next:

1. **First visit** – only the language is asked; the rest waits in Settings.
   Done.
2. **The map** – a round pond off to one side as the landmark, a narrow
   road winding in to it, woods and a wild meadow (`tools/showcase-map.mjs`). Done (first
   version, to be tried out).
3. **Who lives where** – a ledger beside the town's name, dotted when a
   home is built, opening a chronicler's entry ("č. p. 1 – Jiřina",
   "? – Milada", "č. p. 4 – ?", "? – ?"); the tile reads "Dům Milady": the story's `home`. Done (first
   version). Jiřina's first, Milada, the newcomer, last.
4. **Tempo by the clock** – done (first version): rules `at 10:00 when …`,
   an eight-minute day, the clock beside the name (stopped while waiting,
   clicked to wind on), the wanted tiles beating. To try: the gaps between
   scenes (the night between Večer and Rybník is long unless wound on).
5. **A choice** – after Bohouš's threat, a fence round the meadow (for
   Jiřina) or a hunting stand by the woods (for Václav), only one of them;
   act 3 told differently after each, the same funeral, another chronicle line. Was
   in (Rada, Plot, Posed); the new story (2026-12-06, main) has no place for it yet –
   the high seat (`structures/posed.js`) and `fences` stay, to be put back in.
6. **People on the map** – the story's people are someone you can follow:
   each has a house and goes about the day; a scene calls them and they
   walk to its place before it starts (Milada to Václav's gate; Bohouš at
   night to the pond with a lamp, which goes out there). Done (first version:
   from their doors to the scene and home again, `go … with light`, `light out`;
   Noc before Rybník). Not yet: following one of them with the view.
