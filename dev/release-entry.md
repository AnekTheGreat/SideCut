## 90.1.5 ({{STAMP}}): the button on the headphones does what it says

**The owner's report**: "when I have headphones in why is the pause/unpause button on my
headphones not working for SideCut fix that". One button, two directions, and both of them came
out dead in the same way: the press arrived, the door obeyed it, and nothing happened.

**THE PHONE WAS TOLD WHAT WE MEANT, NOT WHAT WAS SOUNDING.** A Bluetooth bud does not decide by
itself whether its one button means play or pause. Android derives the direction it sends from
the `PlaybackState` the app's session publishes, so the buds send `KEYCODE_MEDIA_PLAY` while the
phone says paused and `KEYCODE_MEDIA_PAUSE` while it says playing. `scTransportKeyState(what)`
forwarded its argument - and that argument is an intention, not a fact: `'paused'` because a
pause was just asked for, `'playing'` because a `play()` had just been called, and the film's own
`<video>`, the stream's element and the idle twin element a crossfade preloads all reported
through their own events. A session that said **playing** over a paused deck made the buds send
PAUSE when the owner meant play, and a session that said **paused** over a playing one made them
send PLAY when the owner meant pause.

**AND A PRESS THAT NAMED THE STATE ALREADY TRUE WAS A NO-OP.** `play` on a playing song called
`play()` again; `pause` on a paused one paused it again. Both are silent, and both look exactly
like a dead button - which is the report, whichever direction the owner meant.

**THE STATE IS READ FROM THE SOUND NOW.** New `scKeySoundPlaying()` answers one question - is
anything making sound right now - from the film when it owns the sound, else the stream, else the
deck, and `scTransportKeyState` sends that answer instead of its caller's argument (`what` is
kept so every call site still reads as an intention, and is deliberately not used). A pause is
synchronous, so the truth is available the moment a press asks for it. The document listeners
that republish state now take the film's `<video>` as well as `<audio>` (in the capture phase, so
the non-bubbling media events are seen) and `ended` too, so a song that finishes is not left
advertised as playing.

**A PRESS THAT NAMES THE STATE ALREADY TRUE IS OBEYED AS THE OTHER ONE.** In the app's key door,
`play` on a song that is playing pauses it and `pause` on a silent player starts it, with the
reason written into the transport log (`play on a song already playing, so it pauses`). The film
is asked **first** in the play branch as well as the pause branch, so a press while the music
video is the sound still belongs to the film and is never turned into a toggle of the deck. The
ordinary cases are untouched: play on a paused deck, pause on a playing one, and a toggle, all
go through exactly the doors 85.3.10 wired.

**A STREAMED SONG ANSWERS THE BUDS.** This door always aimed at the deck, and while a song from
the source plays the deck is deliberately silent - so pause, resume, next and previous from the
buds either did nothing or started a library song over the stream. New `scNativeKeyStream(what)`
answers play, pause, toggle, next, previous and stop for the stream the way `scStreamPhoneArm`
already answers them for the media-session plugin, and returns false when no stream owns the
phone so the deck's behaviour is exactly what it was. It is asked first, and stands down while a
film owns the sound.

**AND A STOP IS A STOP.** `__scNativeKey('stop')` pauses and returns to the top of the song,
never the pause that would resume something. `dev/sidecut-keys.java.txt` now sends `"stop"` for
`onStop()` and `KEYCODE_MEDIA_STOP` instead of `"pause"`, and the page still answers `"pause"`,
so an APK built before this release keeps behaving exactly as it did (the stop half of the
native file only reaches a device in a new APK; the page half ships over the air).

### What was checked, and what was not

Checked: `node dev/check-9015.cjs` passes **56 assertions, 0 failed**, the new gate for this
release. The shipped functions are cut out of `index.html` and run in a vm against fake deck,
stream and film elements: a caller that says paused over a playing deck cannot make the phone say
paused, and one that says playing over a paused deck cannot make it say playing; a stream that is
sounding is what the phone hears about while the deck sits quiet; a paused film that owns the
sound reads as paused; nothing on the deck, and a song that has ended, both read as not playing.
The key door is driven: play on a paused deck still starts the song and is never turned into a
pause; pause on a silent player starts it and never silences a silent song; play on a playing
song pauses it with no second `play()` asked; pause on a playing deck still pauses it; a film
that answers keeps the press in both directions and the deck is not toggled under it; stop pauses
and returns to the top and is never read as a resume. A stream is driven for pause, resume
toggle, next, previous past and before three seconds, and stop, with the deck left alone every
time. The page and the native file are read where they sit: the key door asks the stream first,
the state pushed is `scKeySoundPlaying()` and not the argument, the play branch asks the film
first, the resync goes through `scTransportPause`/`scTransportPlay` and not a second path, the
media listeners take a `VIDEO` target in the capture phase, and the Java sends `stop` for both
stop doors while still naming play, pause, toggle, next and previous. Release facts: 10 inline
scripts parse, the page and the shell cache are `90.1.5`, a `90.1.5` entry sits above 90.1, and
both OTA channels and the root manifest carry it (including the page inside each zip). **Three
gates were repinned to this release's contract, with a note at each place**: 85310's vm now also
carries `scKeySoundPlaying`/`scNativeKeyStream` (and stubs what the door calls), its film drive
asserts the film answers the press itself instead of the old delegation, and its "the key door's
pause is the shared pause" distance grew from 900 to 2400 characters because the pause branch
now asks two questions before it pauses; 9001's and 9002's/9004's version facts became "this
release or newer" through `dev/version.cjs` with a third part legal when it is a single digit.
Every other drive in all five gates is untouched and still passes: 9001 **75**, 9002 **127**,
9004 **69**, 85310 **33**. Both OTA channels rebuilt to a fixed point and verify with `--check`.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**. Page-only: no native change is
required for the fix, so the APK is not rebuilt - the new `stop` wiring in the Java file waits
for the next APK build and the page behaves with either native.

Not checked, and this is the honest part: **no phone, no Nothing Ear 3 and no Bluetooth stack.**
Nothing was pressed here. What is proven is what the app publishes and what each command does to
the elements, on fakes - not that a particular bud's AVRCP play is routed to this app's session
on a particular Android build, nor that the direction the phone announces is the one the headset
reads. The transport log is still the thing to read if a press does nothing (five taps on the
version label): it now names the decision the door made for every press that arrives, including
the two resync cases. A page the phone has already killed cannot answer any press, whatever this
release does.
