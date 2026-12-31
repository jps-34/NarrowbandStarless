# Changelog

## 1.7.0 (2026-12-31)
* Masters already drizzle 2x are recognized: the stars are removed at 2x and the result is given at 1x. This can be
  switched off to keep the 2x size.
* The dialog shows the width of the stars of each master, and suggests drizzle 2x when they are small.
* Gradient correction of OIII: new choice *Mean of both* in advanced mode.
* New option *More accuracy (experimental)*, off by default: recovers thin nebula filaments that StarXTerminator may
  remove with the stars. Needs StarNet2. In advanced mode, the recovered filaments can be shown in their own window.

## 1.6.0 (2026-12-29)
* Version number aligned with BroadbandStarless. Versions 1.2 to 1.5 do not exist.
* New gradient correction. Keep an Ha image selected.
* PixInsight 1.9.6 or later, up to date, is required. A MARS database is recommended.
* Signed with my CPD identity `jps-34`.

## 1.1.0 (2026-12-12)
* NoiseXTerminator runs on the image surrounded by a 32-pixel mirror margin, removed afterwards. The outermost rows
  and columns no longer get colour noise. Image size and pixel registration are unchanged.

## 1.0.4 (2026-11-15)
* Dialog: the settings (Images, Pipeline and the advanced groups) now sit in a scrolled area, as in
  BroadbandStarless. In advanced mode the dialog was taller than a usual screen and the Run button
  could end up out of reach; the buttons now stay visible at the bottom and the dialog can be resized.
  No change to the processing.

## 1.0.3 (2026-10-30)
* Return no longer runs a button of the dialog: PixInsight 1.9.6 activates the first button of a dialog
  when Return is pressed in an edit box, which could start a run or reset the settings.

## 1.0.2 (2026-10-27)
* Menu: the script moves from *Script > Utilities* to *Script > JPS*, the folder that groups
  the PixInsight scripts of Jacques Pouyaud. No change to the behaviour.

## 1.0.1 (2026-10-27)
* Licence changed from MIT to the GNU General Public License, version 3 or later
  (GPL-3.0-or-later). Versions up to 1.0.0 remain available under the MIT License. No change to
  the script's behaviour.
* README: credit request for reuse of the method or the code.

## 1.0.0 (2026-10-18)
* First release.
* Per-channel view selection (SII, Ha, OIII), preselected from the view names; each channel can be
  skipped and its result renamed.
* Pipeline run tool by tool, without ProcessContainer: gradient removal, BlurXTerminator, StarXTerminator, NoiseXTerminator. Timing per step, abort between
  steps.
* Work on copies by default: the source images are never modified; copies keep FITS keywords and the
  astrometric solution.
* Advanced mode with the main settings of each tool, named exactly as in the tools. NoiseXTerminator
  shows only the settings used by the selected separation mode; intensity/color separation is off by
  default (monochrome masters).
* Auto STF at the end of the pipeline (on by default): linked automatic screen stretch on each result
  and background model, display only. Shadows clipping and target background in advanced mode. Star
  images are left alone.
* Extra windows renamed `Background_<channel>` and `Stars_<channel>`.
* English or French interface, settings remembered between sessions, Reset button, process icon
  support (New Instance).
* PixInsight 1.9.4 and later (V8).
