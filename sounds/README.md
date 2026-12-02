# The game's recordings

Every sound in the game is one of these recordings, all from Freesound but the song. Three are CC BY 4.0 and
must be credited (author, title, licence, a link): the game lists them all in the Menu's
Credits (`src/audio/sounds.js`, which also says which file is which). The CC0 ones need no
credit and get it all the same.

| file | what | from |
| --- | --- | --- |
| `birds-olomouc.mp3` | one songbird (a chaffinch, by its song) singing phrase after phrase, in Olomouc | [SoundEnsemble, Freesound 550850](https://freesound.org/s/550850/), recorded by Piotrek Zyla, CC0 |
| `forest-june.mp3` | a Czech forest in June, many birds further off | [Kukensius, Freesound 347618](https://freesound.org/s/347618/), CC0 |
| `rural-morning.mp3` | Czech countryside at Černousy, the morning; its cuckoo, which never stops, cut out | [Dr. Macak, Freesound 434628](https://freesound.org/s/434628/), CC0 |
| `cuckoo.mp3` | that cuckoo alone, 33 calls (`CALLS` in birds.js, seconds in the file), heard now and then | the same, CC0 |
| `night-country.mp3` | crickets and dogs barking at night | [forfie, Freesound 364993](https://freesound.org/s/364993/), CC0 |
| `night-fields.mp3` | the fields at Lage-Zwaluwe in the Netherlands, half past midnight | [klankbeeld, Freesound 769933](https://freesound.org/s/769933/), **CC BY 4.0** |
| `rain-woods.mp3` | spring rain in the woods of northern Bohemia: the wind rising in the trees (to 28 s), then the rain (from 33 s) | [Berwitz, Freesound 150195](https://freesound.org/s/150195/), **CC BY 4.0** |
| `bells.mp3` | the church bells of Zádveřice (near Zlín) ringing: the first 62 s of the peal and its last 50 s, where the bells slow and die away, laid together | [robertslezak, Freesound 427276](https://freesound.org/s/427276/), CC0 |
| `radio-song.mp3` | *Chviličku spát*, sung by Yvetta Simonová: the radio in a house and the village loudspeakers | a commercial recording, **not free**, so not in git (`.gitignore`): see below |
| `voice.mp3` | someone talking, 9 s in three phrases: cut into syllables, it's the murmur every character speaks in | own recording (`FreshEcoClean 2`) – whose, and on what terms, still to be written here |
| `dog.mp3` | a dog barking in a village, where the story has it (`bark`) | [felix.blume, Freesound 832435](https://freesound.org/s/832435/), CC0 |
| `pencil.mp3` | thirteen pencil scribbles on a notebook, the pencil when something is built | [Xalkomak, Freesound 697239](https://freesound.org/s/697239/), CC0 |
| `wood.mp3` | six light taps of wood, the buttons | [Ranner, Freesound 487587](https://freesound.org/s/487587/), CC0 |
| `knock.mp3` | a battery's end knocked on a wooden panel, the bigger buttons | [F.M.Audio, Freesound 560334](https://freesound.org/s/560334/), **CC BY 4.0** |

How the game plays them: the birds and the morning `src/audio/birds.js`, the night
`src/audio/night.js`, the rain and the wind in the trees
`src/audio/bed.js` (the parts of `rain-woods.mp3` are in `SOUND` in `ambience.js`), the bells
`src/audio/bells.js`, the song `src/audio/radio.js`, the dog `src/audio/dog.js`, the voice `src/audio/voice.js` (cut into
syllables as it's read, so any recording of speech can take its place), the pencil and the taps `src/audio/effects.js`. The song is cut into phrases by hand (`PHRASES` in
birds.js, seconds in the file), so a new cut of `birds-olomouc.mp3` needs new phrase times; the
pencil, the wood and the knock are cut where they fall silent as they are read, so any file of
separate sounds with silence between them can take their place.

## How they were made from the originals

The Olomouc recording: to one channel, the city's low rumble cut away (the birds are all above
it), a little noise reduction, 6.7 dB louder:

```
ffmpeg -i olomouc.wav -ac 1 -ar 48000 -af "highpass=f=900:poles=2,highpass=f=900:poles=2,afftdn=nr=10:nf=-60:tn=1" -c:a pcm_f32le clean.wav
ffmpeg -i clean.wav -af volume=6.7dB -ar 44100 -c:a libmp3lame -q:a 4 birds-olomouc.mp3
```

The forest: its hiss and rumble taken out by a noise profile sampled from a quiet stretch
(26–30 s, put in front of the recording for that and cut off after), 8.1 dB louder:

```
printf '0.3 afftdn sample_noise start;\n3.7 afftdn sample_noise stop;\n' > cmds.txt
ffmpeg -ss 26 -t 4 -i forest.wav -i forest.wav -filter_complex "[0:a][1:a]concat=n=2:v=0:a=1,aresample=48000,highpass=f=250:poles=2,highpass=f=250:poles=2,asendcmd=f=cmds.txt,afftdn=nr=16:nf=-50:tr=1,lowpass=f=12000,atrim=start=4,asetpts=PTS-STARTPTS" -c:a pcm_f32le clean.wav
ffmpeg -i clean.wav -af volume=8.1dB -ar 44100 -c:a libmp3lame -q:a 5 forest-june.mp3
```

The morning and the two nights: the rumble cut away, louder, in a finer MP3 than the rest (they are very
quiet, and a coarse one can be heard working; the morning without the cuckoo's two notes, 470–760 Hz, which are a file of their own; the crickets without the recording's end, where they fall silent):

```
ffmpeg -i rural.wav -af "highpass=f=260:poles=2,highpass=f=260:poles=2,firequalizer=gain='if(between(f,470,760),-70,0)':delay=0.05,lowpass=f=13000:poles=2,volume=26dB" -ar 44100 -c:a libmp3lame -q:a 3 rural-morning.mp3
ffmpeg -ss 47.5 -t 47 -i rural.wav -ac 1 -af "firequalizer=gain='if(between(f,470,760),0,-70)':delay=0.05,volume=17dB" -ar 44100 -c:a libmp3lame -q:a 6 cuckoo.mp3
ffmpeg -i country.wav -t 24.5 -af "highpass=f=260:poles=2,highpass=f=260:poles=2,equalizer=f=420:t=q:w=0.8:g=-6,volume=14dB" -ar 44100 -c:a libmp3lame -q:a 2 night-country.mp3
ffmpeg -i fields.wav -af "highpass=f=260:poles=2,highpass=f=260:poles=2,lowpass=f=11000:poles=2,volume=22dB" -ar 44100 -c:a libmp3lame -q:a 2 night-fields.mp3
```

The rain in the woods: the recording has thumps in it – wind and big drops on the microphone,
deep (20–80 Hz) and short knocks (300–700 Hz, a few ms). Everything under 140 Hz is cut
steeply, and under 1500 Hz a quick compressor squashes the knocks; the rain's hiss above is
left alone:

```
ffmpeg -i rain.wav -filter_complex "[0:a]highpass=f=140:poles=2,highpass=f=140:poles=2,highpass=f=140:poles=2,acrossover=split=1500[lo][hi];[lo]acompressor=threshold=-34dB:ratio=12:attack=0.2:release=60:detection=peak:knee=2[loc];[loc][hi]amix=inputs=2:normalize=0,volume=-1.5dB" -ar 44100 -c:a libmp3lame -q:a 5 rain-woods.mp3
```

The short ones, to one channel (the pencil's and the wood's desk thumps cut, the wood 8.7 dB
louder):

```
ffmpeg -i pencil.wav -ac 1 -af "highpass=f=120:poles=2,volume=-0.4dB" -ar 44100 -c:a libmp3lame -q:a 4 pencil.mp3
ffmpeg -i wood.wav -ac 1 -af "highpass=f=80:poles=2,volume=8.7dB" -ar 44100 -c:a libmp3lame -q:a 4 wood.mp3
ffmpeg -i panel.wav -ac 1 -af "volume=-0.4dB" -ar 44100 -c:a libmp3lame -q:a 4 knock.mp3
```

The bells: the peal's start and its end, crossfaded over 4 s, the rumble under 60 Hz cut,
10 dB louder:

```
ffmpeg -i bells.wav -filter_complex "[0:a]atrim=0:62,asetpts=PTS-STARTPTS[a];[0:a]atrim=330:380,asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=4:c1=qsin:c2=qsin,highpass=f=60:poles=2,afade=t=out:st=100:d=4,atrim=0:104,volume=10dB" -ar 44100 -c:a libmp3lame -q:a 5 bells.mp3
```

The dog: to one channel, the quiet before the first bark and the rumble under 90 Hz cut:

```
ffmpeg -ss 0.4 -i dog.wav -af "pan=mono|c0=0.5*c0+0.5*c1,highpass=f=90,afade=t=out:st=16.8:d=0.5,volume=-1dB" -ar 44100 -c:a libmp3lame -q:a 4 dog.mp3
```

The voice: to one channel, the rumble under 70 Hz cut:

```
ffmpeg -i voice.m4a -ac 1 -ar 44100 -af highpass=f=70 -c:a libmp3lame -q:a 3 voice.mp3
```

The song: to one channel (a radio's), as it was otherwise. It is under copyright (the singer,
the authors, the label), so the game can't be published with it unless it's licensed (in
Czechia through OSA and the label) or put in its place by a free recording:

```
ffmpeg -i song.mp3 -ac 1 -ar 44100 -c:a libmp3lame -q:a 5 radio-song.mp3
```

MP3, because every browser can read it.
