# Drum pattern library

Drum patterns grouped by style. Listen to them in the browser and send them over MIDI to a teenage engineering **EP-40**.

**Try it:** https://andrusio.github.io/drums-patterns/

![Pattern library: styles on the left, the patterns of a style and the step editor](docs/library.png)

No installation or server needed: opening `index.html` in a browser also works. To use it with the EP-40 you need **Chrome or Edge** on a computer, with the device connected over USB. The interface is in Spanish.

## Features

- **Library by style:** house, techno, hip hop, trap, rock, reggae and more. Some styles are a progression, where each pattern adds an instrument to the previous one; others are a base pattern with variations.
- **Listen and edit:** three kits (808, 909 and acoustic), BPM, swing and a step editor. Changes are saved in your browser.
- **Play the EP-40 over MIDI** and record a whole style into the device, one pattern at a time, with step-by-step guidance.
- **EP-40 pads and sounds:** see which sample each pad has, browse the samples by bank, search them by name and play them on the device.
- **Change a pad's sample:** drag one from the banks onto a pad, or drag one pad onto another to swap their samples.

![EP-40 pads and sounds: the pads of a group on the left, the sample banks on the right](docs/pads.png)

*Screenshot with example sample names.*

## Before using it with the EP-40

- Tested with firmware **OS 2.6.1**.
- Close the EP Sample Tool first: the device handles only one of them at a time.
- The only thing the app writes directly to the device is **which sample a pad has** in the active project, and only when you ask for it. It never uploads or deletes samples.
- When its sample changes, a pad may take the new sample's own volume, pitch and trim. The undo button does not restore those settings.

This is a personal project, not affiliated with teenage engineering.

## Files

| File | Contents |
| --- | --- |
| `js/patterns.js` | The styles and their patterns |
| `js/audio.js` | Kit sounds in the browser |
| `js/midi.js` | MIDI output |
| `js/samples.js` | Reads the EP-40's samples and pads, and assigns samples to pads |
| `js/suggest.js` | Suggests an instrument from the sample name |
| `js/app.js` | User interface |
