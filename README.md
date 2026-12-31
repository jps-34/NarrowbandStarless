# NarrowbandStarless

**A PixInsight script that runs the same linear pipeline on each narrowband master.**
Pick your SII, Ha and OIII images, tick the tools, press *Run*: each channel goes through
gradient correction, BlurXTerminator, StarXTerminator and NoiseXTerminator, one after the other,
with the same settings. The source images are never modified.

*Version française : [README.fr.md](README.fr.md)*

Built for the author's own workflow (masters from CommonCrop, then this script, then SHO
combination). Shared as is.

The script and its update repository are signed with my Certified PixInsight Developer identity,
`jps-34`.

## What it does

For each checked channel, on a copy of the selected view:

1. **Gradient correction**, with MultiscaleGradientCorrection and the MARS database on Ha, and with the help of
   the Ha image on SII and OIII.
2. **BlurXTerminator**: deconvolution.
3. **StarXTerminator**: star removal (optionally with a separate star image).
4. **NoiseXTerminator**: noise reduction, with clean image edges.
5. **Auto STF** (optional, on by default): a linked automatic screen stretch on each result and
   background model, so the results open ready to inspect. Display only: pixels are not changed.
   Star images are left alone (RC Astro advises against auto-stretching them).

Each tool is run on its own (no ProcessContainer), with the time of each step in the console and
*Pause/Abort* honoured between steps. Results are named `Starless_SII`, `Starless_Ha` and
`Starless_OIII` by default (editable). Extra windows are named `Background_<channel>` (gradient
model, optional) and `Stars_<channel>` (StarXTerminator *Generate Star Image*). The copies keep the
FITS keywords and the astrometric solution of their source.

**Keep an Ha image selected, even when you do not process it**: the gradient correction of SII and OIII uses it.
It must be registered with the other images and have the same dimensions.

## Requirements

| Item | Version |
|---|---|
| PixInsight | 1.9.6 and later, up to date |
| BlurXTerminator, StarXTerminator, NoiseXTerminator | RC Astro, licensed separately |
| StarNet2 | optional, only for *More accuracy*; a graphics card is strongly recommended |

Only the enabled tools need to be installed.

Recommended, for the gradient correction of Ha:

| Item | Role |
|---|---|
| MARS database (`.xmars` files) | sky reference of MultiscaleGradientCorrection |
| Gaia DR4/SP or DR3/SP catalog (local XPSD files) | flux calibration |
| Gaia DR4 or DR3 catalog (local XPSD files), or an internet connection | ImageSolver; with only a local DR4/SP or DR3/SP database, ImageSolver uses it before going online |

## Installation

### From the PixInsight update repository (recommended)

1. *Resources > Updates > Manage Repositories*, add
   `https://jps-34.github.io/NarrowbandStarless/`
2. *Resources > Updates > Check for Updates*, then restart PixInsight.
3. The script appears under *Script > JPS > NarrowbandStarless* (*Script > Utilities* up to 1.0.1).

The repository and the script are signed with the identity `jps-34`. If PixInsight reports an **unknown
code signing identity**, install the PixInsight update first (*Check for Updates*, restart), then check
for updates again.

### Manual

Download `scripts/NarrowbandStarless.js`, then either run it with *Script > Execute Script File*, or
add its folder with *Script > Feature Scripts > Add* so it shows up in *Script > JPS*. Keep
`NarrowbandStarless.xsgn` next to it, so that its signature is checked.

### MARS database (recommended, needed once)

1. With your PixInsight account, download the MARS files (`.xmars`) from the
   [PixInsight Software Distribution](https://pixinsight.com/dist/): the current data release, plus the
   additional `MARS-u` file if it is offered. More about the project: [MARS](https://pixinsight.com/mars/).
2. Keep them in a folder of your own, outside the PixInsight installation folder, which is replaced when
   PixInsight is reinstalled.
3. In PixInsight, open *Process > MultiscaleGradientCorrection*, click the wrench icon (preferences),
   *Default MARS Database Files*, add the `.xmars` files and confirm.
4. Configure a local Gaia spectrophotometric database (DR4/SP or DR3/SP, the one SPCC uses) in the
   preferences of the *Gaia* process.

## Quick start

1. Open the three **linear masters with stars** (for example `SII_crop`, `Ha_crop`, `OIII_crop`).
   The script preselects views whose name contains SII, Ha or OIII.
2. Check each channel's image in the *Images* group; untick a channel to skip it. Keep an Ha image
   selected: it guides the gradient correction of SII and OIII.
3. Tick the tools to run. Keep *Work on a copy* on to leave the sources untouched.
4. *Run*. Progress and timings are in the Process Console.

Settings are remembered between sessions. *Reset* restores the defaults and keeps the selected
images. Dragging the *New Instance* triangle to the workspace saves all settings and image names in a
process icon; double-clicking the icon reopens the dialog with them.

## Settings

The interface is in English or French (*Langue / Language* menu). **The settings of the tools keep
the names used by the tools themselves**, in both languages, so they can be matched one to one.

*Advanced mode* shows:

| Tool | Settings |
|---|---|
| Gradient correction | Ha method (MultiscaleGradientCorrection / GradientCorrection), OIII method (guided by Ha / MultiscaleGradientCorrection / mean of both), Show gradient model |
| MultiscaleGradientCorrection | ImageSolver even when already solved (on by default), Bandwidth of your filters and QE curve of your sensor (flux calibration), Gradient scale, Structure separation, Model smoothness, Edge correction, Edge aggressiveness |
| BlurXTerminator | Correct Only, Sharpen Stars, Adjust Star Halos, Automatic PSF, PSF Diameter, Sharpen Nonstellar |
| StarXTerminator | Generate Star Image, Unscreen Stars, Show the recovered filaments (*More accuracy*) |
| Auto STF | Shadows clipping (default -2.80, in normalized MAD units), Target background (default 0.25) |
| NoiseXTerminator | Intensity/color separation, Frequency separation, then only the settings used by that mode (Denoise; Denoise HF / LF; Denoise HF / LF intensity and color), Frequency scale, Detail, Iterations |

Notes:

* **Drizzle 2x masters.** Only when your masters are already drizzle 2x: the stars are removed at 2x and the result has the
  dimensions of a normal master. Untick the option to keep the 2x size. The masters are recognized from their PixInsight
  history: an image rebuilt by another application is processed as a normal master.
* **OIII without Ha.** When an area rich in OIII and poor in Ha loses light, try *Mean of both* for the OIII gradient.
* **Small stars.** The dialog shows the width of the stars. Under 2.5 pixels, a drizzle 2x master gives a cleaner star removal.
* **More accuracy (experimental).** StarXTerminator may remove thin nebula filaments along with the stars; this option
  recovers them. It is meant for fields rich in filaments. Compare with the normal result. *Show the recovered filaments*
  opens a `Filaments_<channel>` window with only what was added: everything black was left unchanged.
* NoiseXTerminator *Intensity/color separation* only works on color images (RC Astro
  documentation). It is off by default because SII, Ha and OIII masters are monochrome.
* StarXTerminator *Unscreen Stars* is meant for stretched images; RC Astro recommends not using it on
  linear data.

## License

Copyright (c) 2026 Jacques Pouyaud. Released under the
[GNU General Public License, version 3 or later](LICENSE) (GPL-3.0-or-later): you may use, study,
share and modify it; any distributed work that includes this code must be released under the same
licence, with its source code. Versions up to 1.0.0 were released under the MIT License, which
still applies to copies of those versions.

**Credit request.** If you reuse the method or the code of NarrowbandStarless, in a script, an
application or a tutorial, please credit it by name with a link to this repository. This is a
request, not a licence condition; when the code itself is reused, the GPL already requires keeping
the copyright notice.

## Credits

*Code written by Claude (Anthropic), under the direction of Jacques Pouyaud, who defined the need,
tested it on his own data and validated the results.*
