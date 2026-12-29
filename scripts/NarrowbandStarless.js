#engine v8

#feature-id    NarrowbandStarless : JPS > NarrowbandStarless
#feature-info  Runs the same linear pipeline on each narrowband master (SII, Ha, \
   OIII): gradient correction, BlurXTerminator, StarXTerminator and \
   NoiseXTerminator, one channel after the other, then an optional auto STF on the \
   results. The views are picked manually, \
   the main settings of each tool are reachable in advanced mode, and the source \
   images are left untouched (work on copies). Interface in English or French.

/*
 * NarrowbandStarless.js  v1.6.0
 * Copyright (c) 2026 Jacques Pouyaud.
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Free software under the GNU General Public License, version 3 or (at your
 * option) any later version, WITHOUT ANY WARRANTY; see LICENSE.
 * Code written by Claude (Anthropic),
 * under the direction of Jacques Pouyaud.
 * https://github.com/jps-34/NarrowbandStarless
 *
 * v1.6.0: new gradient correction without GraXpert; PixInsight 1.9.6 or later.
 * v1.1.0: NoiseXTerminator runs inside a mirror margin: clean image edges.
 * v1.0.4: settings in a scrolled area.
 * v1.0.3: Return in an edit box runs no button.
 * v1.0.2: menu entry moved to Script > JPS (was Script > Utilities).
 * v1.0.0: first release.
 * ----------------------------------------------------------------------------
 * For each enabled channel (SII, Ha, OIII), on a copy of the selected view:
 *   1. gradient correction (the Ha image is also used for SII and OIII);
 *   2. BlurXTerminator;
 *   3. StarXTerminator (starless; optional star image);
 *   4. NoiseXTerminator;
 *   5. optional auto STF (linked) on the result and the background models.
 * Each tool is instantiated and executed on its own (no ProcessContainer), with
 * per-step timing and abort between steps. Extra windows created by a step are
 * renamed: Background_<channel> (gradient model) and Stars_<channel> (StarXTerminator).
 *
 * Advanced mode exposes the main settings of each tool, labelled exactly like
 * the tools themselves, in both languages.
 *
 * Requirements: PixInsight 1.9.6 or later, up to date, and the RC Astro
 * BlurXTerminator, StarXTerminator and NoiseXTerminator processes. Recommended
 * for the gradient correction of Ha: a MARS database configured in the
 * MultiscaleGradientCorrection process and a local Gaia spectrophotometric
 * database (DR4/SP or DR3/SP).
 */

// Plate solving engine of PixInsight (no dialog). This library is signed on its
// own, so its updates do not invalidate the signature of this script. It expects
// the SETTINGS_MODULE and TITLE macros.
#define SETTINGS_MODULE "NarrowbandStarless"
#define TITLE "NarrowbandStarless"
#include <pjsr/astrometry/ImageSolverEngine.js>
#include <pjsr/UndoFlag.jsh>

var SCRIPT_TITLE = "NarrowbandStarless";
var SCRIPT_VERSION = "1.6.0";
var LANG_KEY = "NarrowbandStarless/language";
var SETTINGS_KEY = "NarrowbandStarless/settings";
var LANG = "en";

// ============================================================================
// Language
// ============================================================================

function detectLanguage()
{
   try
   {
      var saved = Settings.read( LANG_KEY, DataType.String );
      if ( saved == "fr" || saved == "en" )
         return saved;
   }
   catch ( e ) {}
   var names = [ "LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG" ];
   for ( var i = 0; i < names.length; ++i )
   {
      try
      {
         var v = "";
         if ( typeof System !== "undefined" && System.getEnvironmentVariable )
            v = System.getEnvironmentVariable( names[i] );
         else if ( typeof getEnvironmentVariable === "function" )
            v = getEnvironmentVariable( names[i] );
         if ( v && v.length > 0 && v != "C" && v != "POSIX" )
            return v.toLowerCase().indexOf( "fr" ) == 0 ? "fr" : "en";
      }
      catch ( e ) {}
   }
   try
   {
      var loc = Intl.DateTimeFormat().resolvedOptions().locale;
      if ( loc && loc.toLowerCase().indexOf( "fr" ) == 0 )
         return "fr";
   }
   catch ( e ) {}
   return "en";
}

function saveLanguage( lang )
{
   try { Settings.write( LANG_KEY, DataType.String, lang ); } catch ( e ) {}
}

function L( fr, en )
{
   return LANG == "fr" ? fr : en;
}

// ============================================================================
// Channels and settings
// ============================================================================

// Channel slots. 'pattern' is used to preselect a matching view.
var CHANNELS = [
   { key: "SII",  label: "SII",  idKey: "sId", useKey: "useS", outKey: "outS", pattern: /SII|S2/i },
   { key: "Ha",   label: "Ha",   idKey: "hId", useKey: "useH", outKey: "outH", pattern: /(^|[^a-z])H(a|alpha)([^a-z]|$)/i },
   { key: "OIII", label: "OIII", idKey: "oId", useKey: "useO", outKey: "outO", pattern: /OIII|O3/i }
];

var DEFAULTS = {
   // channels
   sId: "", hId: "", oId: "",
   useS: true, useH: true, useO: true,
   outS: "Starless_SII", outH: "Starless_Ha", outO: "Starless_OIII",
   // general
   workOnCopy: true,
   advanced: false,
   // Gradient correction
   gradEnabled: true,
   gradHa: "MGC",             // "MGC" or "GC" (GradientCorrection)
   gradO: "guided",           // "guided" (by Ha) or "MGC"
   gradShowModel: false,
   solveForce: true,          // solve again even when already solved
   spfcBandwidth: 3,          // filter bandwidth for the flux calibration, nm
   spfcQE: "",                // sensor for the flux calibration ("" = process default)
   mgcScale: 1024,            // Gradient scale, one of MGC_SCALES
   mgcSeparation: 3,
   mgcSmoothness: 1.0,
   mgcEdgeCorrection: true,
   mgcEdgeAggressiveness: 2,
   // BlurXTerminator
   bxtEnabled: true,
   bxtCorrectOnly: false,
   bxtSharpenStars: 0.30,
   bxtAdjustStarHalos: -0.30,
   bxtAutoPSF: true,
   bxtPSFDiameter: 0.0,
   bxtSharpenNonstellar: 0.50,
   // StarXTerminator
   sxtEnabled: true,
   sxtGenerateStars: false,
   sxtUnscreen: false,
   // NoiseXTerminator (intensity/color separation needs a color image: off for mono masters)
   nxtEnabled: true,
   nxtColorSep: false,
   nxtFreqSep: true,
   nxtDenoise: 0.85,
   nxtDetail: 0.15,
   nxtIterations: 5,
   nxtDenoiseIntensity: 0.90,
   nxtDenoiseColor: 0.90,
   nxtDenoiseHF: 0.80,
   nxtDenoiseLF: 0.90,
   nxtDenoiseIntensityHF: 0.80,
   nxtDenoiseIntensityLF: 0.90,
   nxtDenoiseColorHF: 0.90,
   nxtDenoiseColorLF: 0.90,
   nxtFrequencyScale: 5.0,
   // Auto STF on the results (display only, pixels unchanged)
   autoSTF: true,
   stfShadowsClipping: -2.80,
   stfTargetBackground: 0.25
};

// Values of the Gradient scale combo box of MultiscaleGradientCorrection.
var MGC_SCALES = [ 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096, 6144, 8192 ];

var TP = {};

function resetTP( keepViews )
{
   var keep = {};
   if ( keepViews )
      for ( var i = 0; i < CHANNELS.length; ++i )
         keep[CHANNELS[i].idKey] = TP[CHANNELS[i].idKey];
   for ( var key in DEFAULTS )
      TP[key] = DEFAULTS[key];
   for ( var k in keep )
      TP[k] = keep[k];
}

function saveSettings()
{
   try { Settings.write( SETTINGS_KEY, DataType.String, JSON.stringify( TP ) ); } catch ( e ) {}
}

function loadSettings()
{
   try
   {
      var s = Settings.read( SETTINGS_KEY, DataType.String );
      if ( s != null && s.length > 0 )
      {
         var o = JSON.parse( s );
         for ( var key in DEFAULTS )
            if ( o[key] !== undefined && typeof o[key] == typeof DEFAULTS[key] )
               TP[key] = o[key];
         // settings saved before 1.6.0: a gradient step switched off stays off
         if ( o.gradEnabled === undefined && o.gxEnabled === false )
            TP.gradEnabled = false;
      }
   }
   catch ( e ) {}
}

// Process icon support: every setting is stored as a script parameter.
function saveParameters()
{
   Parameters.clear();
   for ( var key in DEFAULTS )
   {
      var t = typeof DEFAULTS[key];
      if ( t == "string" || t == "boolean" || t == "number" )
         Parameters.set( key, TP[key] );
   }
}

function loadParameters()
{
   for ( var key in DEFAULTS )
   {
      if ( !Parameters.has( key ) )
         continue;
      var t = typeof DEFAULTS[key];
      if ( t == "string" )
         TP[key] = Parameters.getString( key );
      else if ( t == "boolean" )
         TP[key] = Parameters.getBoolean( key );
      else
         TP[key] = Parameters.getReal( key );
   }
   // process icons saved before 1.6.0
   if ( !Parameters.has( "gradEnabled" ) && Parameters.has( "gxEnabled" ) )
      TP.gradEnabled = Parameters.getBoolean( "gxEnabled" );
}

// ============================================================================
// Helpers
// ============================================================================

function nbLog( s )
{
   console.writeln( s );
   console.flush();
}

function nbErrText( e )
{
   return ( e && e.message ) ? e.message : String( e );
}

function findView( id )
{
   if ( id == null || id.length == 0 )
      return null;
   var v = View.viewById( id );
   return ( v == null || v.isNull ) ? null : v;
}

function uniqueId( base )
{
   if ( findView( base ) == null )
      return base;
   var n = 1;
   while ( findView( base + "_" + n ) != null )
      ++n;
   return base + "_" + n;
}

function windowIdSet()
{
   var set = {};
   var ws = ImageWindow.windows;
   for ( var i = 0; i < ws.length; ++i )
      set[ws[i].mainView.id] = true;
   return set;
}

// First open main view whose id matches the channel pattern (previous results skipped).
function guessView( channel )
{
   var ws = ImageWindow.windows;
   for ( var i = 0; i < ws.length; ++i )
   {
      var id = ws[i].mainView.id;
      if ( /^(Starless|Stars|Background)_/i.test( id ) )
         continue;
      if ( channel.pattern.test( id ) )
         return ws[i].mainView;
   }
   return null;
}

// Copy a view into a new window, keeping keywords and astrometric solution.
function duplicateView( view, newId )
{
   var src = view.window;
   var img = view.image;
   var w = new ImageWindow( img.width, img.height, img.numberOfChannels,
                            32, true, img.isColor, uniqueId( newId ) );
   w.mainView.beginProcess( UndoFlag.NoSwapFile );
   w.mainView.image.assign( img );
   w.mainView.endProcess();
   w.keywords = src.keywords;
   if ( src.hasAstrometricSolution )
      try
      {
         w.copyAstrometricSolution( src );
      }
      catch ( e )
      {
         console.warningln( L( "Solution astrométrique non copiée : ", "Astrometric solution not copied: " ) + nbErrText( e ) );
      }
   return w;
}

function errorBox( text )
{
   ( new MessageBox( "<p>" + text + "</p>", SCRIPT_TITLE, StdIcon.Error, StdButton.Ok ) ).execute();
}

// ============================================================================
// Auto STF
// ============================================================================

// Midtones transfer function.
function mtf( m, x )
{
   if ( x <= 0 ) return 0;
   if ( x >= 1 ) return 1;
   if ( x == m ) return 0.5;
   return ( m - 1 ) * x / ( ( 2 * m - 1 ) * x - m );
}

// Median and normalized MAD of one channel.
function channelStats( view, c )
{
   var img = view.image;
   try
   {
      img.selectedChannel = c;
      var med = img.median();
      var mad = img.MAD( med );
      img.resetSelections();
      return { median: med, mad: 1.4826 * mad };
   }
   catch ( e )
   {
      try { img.resetSelections(); } catch ( e2 ) {}
      var m = view.computeOrFetchProperty( "Median" );
      var d = view.computeOrFetchProperty( "MAD" );
      return { median: m.at( c ), mad: 1.4826 * d.at( c ) };
   }
}

// Linked automatic screen stretch, as the STF auto stretch: shadows clipped at
// median + shadowsClipping * normalized MAD, midtones set so that the median
// lands on the target background. Display only: the pixels are not changed.
function applyAutoSTF( view, shadowsClipping, targetBackground )
{
   var n = view.image.isColor ? 3 : 1;
   var c0 = 0, median = 0;
   for ( var c = 0; c < n; ++c )
   {
      var s = channelStats( view, c );
      if ( 1 + s.mad != 1 )
         c0 += s.median + shadowsClipping * s.mad;
      median += s.median;
   }
   c0 = Math.min( Math.max( c0 / n, 0 ), 1 );
   var m = mtf( targetBackground, median / n - c0 );
   var stf = new ScreenTransferFunction;
   stf.STF = [ [ c0, 1, m, 0, 1 ],
               [ c0, 1, m, 0, 1 ],
               [ c0, 1, m, 0, 1 ],
               [ 0, 1, 0.5, 0, 1 ] ];
   stf.executeOn( view );
   return { c0: c0, m: m };
}

// ============================================================================
// Tool instances
// ============================================================================

// ----------------------------------------------------------------------------
// Sensor QE curves of the PixInsight filter database
// ----------------------------------------------------------------------------

// Candidate locations of filters.xspd: the user database first (FilterManager
// imports land there), then the one shipped with the core application.
function filterDatabasePaths()
{
   var paths = [];
   function add( dir )
   {
      if ( dir && dir.length > 0 )
         paths.push( dir + "/filters.xspd" );
   }
   try { add( CoreApplication.libDirPath ); } catch ( e ) {}
   try { add( CoreApplication.dirPath + "/library" ); } catch ( e ) {}
   try { add( File.homeDirectory + "/.PixInsight/library" ); } catch ( e ) {}
   try { add( File.homeDirectory + "/Library/PixInsight/library" ); } catch ( e ) {}
   add( "/opt/PixInsight/library" );
   add( "/Applications/PixInsight/library" );
   add( "C:/Program Files/PixInsight/library" );
   return paths;
}

// Parses an .xspd file: elements carrying name= and data= attributes. Returns
// { filters: [ { name, channel, data } ], qe: [ { name, data } ], path }.
// Entries on channel "Q" are sensor QE curves, the others filters (R, G, B,
// L, PAN for broadband OSC/multiband filters).
function parseFilterDatabase( text )
{
   var db = { filters: [], qe: [] };
   var re = /<([A-Za-z_][\w\-]*)\b([^>]*?)(\/?)>/g;
   var m;
   while ( ( m = re.exec( text ) ) != null )
   {
      var tag = m[1], attrText = m[2];
      var attrs = {};
      var ra = /([\w\-:]+)\s*=\s*"([^"]*)"/g, a;
      while ( ( a = ra.exec( attrText ) ) != null )
         attrs[a[1].toLowerCase()] = a[2];
      if ( attrs.name === undefined )
         continue;
      var data = attrs.data;
      if ( data === undefined && m[3] != "/" )
      {
         // data as element text
         var close = text.indexOf( "</" + tag, re.lastIndex );
         if ( close > 0 )
         {
            var inner = text.substring( re.lastIndex, close ).replace( /<!\[CDATA\[|\]\]>/g, "" ).trim();
            if ( /^[\d.,\s\-eE+]+$/.test( inner ) )
               data = inner.replace( /\s+/g, "" );
         }
      }
      if ( data === undefined || data.length == 0 )
         continue;
      // Sensor QE curves are stored as filters on channel "Q".
      var channel = ( attrs.channel || "" ).toUpperCase();
      if ( channel == "Q" || /qe|sensor|device|camera/i.test( tag ) )
         db.qe.push( { name: attrs.name, data: data } );
      else
         db.filters.push( { name: attrs.name, channel: channel, data: data } );
   }
   return db;
}

var FILTER_DB = null;

function loadFilterDatabase()
{
   if ( FILTER_DB != null )
      return FILTER_DB;
   FILTER_DB = { filters: [], qe: [], path: "", tried: [] };
   var paths = filterDatabasePaths();
   var seen = {};
   for ( var i = 0; i < paths.length; ++i )
   {
      var p = paths[i];
      if ( seen[p] )
         continue;
      seen[p] = true;
      FILTER_DB.tried.push( p );
      try
      {
         if ( !File.exists( p ) )
            continue;
         var db = parseFilterDatabase( File.readTextFile( p ) );
         if ( db.filters.length + db.qe.length == 0 )
            continue;
         FILTER_DB.filters = db.filters;
         FILTER_DB.qe = db.qe;
         FILTER_DB.path = p;
         break;
      }
      catch ( e ) {}
   }
   return FILTER_DB;
}

function filterByName( list, name )
{
   for ( var i = 0; i < list.length; ++i )
      if ( list[i].name == name )
         return list[i];
   return null;
}

// ----------------------------------------------------------------------------
// Plate solving and MultiscaleGradientCorrection
// ----------------------------------------------------------------------------

// Loads into a MultiscaleGradientCorrection instance the MARS database files
// configured by the user in that process. Returns the number of files.
function loadMARSFiles( P )
{
   P.command = "set-default-database-files";
   P.executeGlobal();
   P.command = "";
   return P.marsDatabaseFiles.length;
}

// Asks the Gaia process whether a local data release is installed and usable.
function gaiaReleaseValid( release )
{
   if ( typeof Gaia == "undefined" || release === undefined )
      return false;
   try
   {
      var G = new Gaia;
      G.command = "get-info";
      G.dataRelease = release;
      G.verbosity = 0;
      G.executeGlobal();
      return G.isValid;
   }
   catch ( e )
   {
      return false;
   }
}

// Why MultiscaleGradientCorrection cannot run on this installation, or "".
function mgcUnavailableReason()
{
   if ( typeof SpectrophotometricFluxCalibration == "undefined" || typeof MultiscaleGradientCorrection == "undefined" )
      return L( "MultiscaleGradientCorrection a besoin des process SpectrophotometricFluxCalibration et MultiscaleGradientCorrection.",
                "MultiscaleGradientCorrection needs the SpectrophotometricFluxCalibration and MultiscaleGradientCorrection processes." );
   var P = new MultiscaleGradientCorrection;
   if ( P.autoScaleFactors === undefined || P.edgeCorrection === undefined )
      return L( "Cette version de MultiscaleGradientCorrection est trop ancienne : mets PixInsight à jour (Resources > Updates).",
                "This version of MultiscaleGradientCorrection is too old: update PixInsight (Resources > Updates)." );
   var files = 0;
   try { files = loadMARSFiles( P ); } catch ( e ) {}
   if ( files == 0 )
      return L( "Aucune base MARS n'est configurée. Télécharge les fichiers MARS (.xmars) sur le site de PixInsight, puis " +
                "déclare-les comme fichiers par défaut dans le process MultiscaleGradientCorrection.",
                "No MARS database is configured. Download the MARS files (.xmars) from the PixInsight website, then " +
                "select them as the default files in the MultiscaleGradientCorrection process." );
   if ( typeof Gaia != "undefined" )
   {
      var release = Gaia.DataRelease_BestAvailable_SP !== undefined ? Gaia.DataRelease_BestAvailable_SP : Gaia.DataRelease_3_SP;
      if ( !gaiaReleaseValid( release ) )
         return L( "Aucune base Gaia spectrophotométrique locale (DR4/SP ou DR3/SP) n'est configurée dans le process Gaia.",
                   "No local Gaia spectrophotometric database (DR4/SP or DR3/SP) is configured in the Gaia process." );
   }
   return "";
}

// Local fallback for the automatic catalog. With no usable astrometric Gaia
// database (DR4 or DR3), the automatic catalog of ImageSolver goes online,
// even when a spectrophotometric database installed for SPCC (DR4/SP or
// DR3/SP) holds the positions of the stars. In that case only, solve with
// that local database instead. Any other setting is left as it is.
function useLocalSpectrophotometricCatalog( cfg )
{
   if ( typeof CatalogMode == "undefined" || cfg.catalogMode != CatalogMode.Automatic )
      return;
   if ( typeof Gaia == "undefined" || gaiaReleaseValid( Gaia.DataRelease_BestAvailable ) )
      return;
   var candidates = [ [ Gaia.DataRelease_4_SP, "GaiaDR4SP_XPSD", "Gaia DR4/SP" ],
                      [ Gaia.DataRelease_3_SP, "GaiaDR3SP_XPSD", "Gaia DR3/SP" ] ];
   for ( var i = 0; i < candidates.length; ++i )
   {
      var c = candidates[i];
      if ( c[0] === undefined || typeof CatalogRegistry == "undefined" || CatalogRegistry.findById( c[1] ) === null )
         continue;
      if ( gaiaReleaseValid( c[0] ) )
      {
         cfg.catalogMode = CatalogMode.LocalXPSDServer;
         cfg.catalog = c[1];
         nbLog( L( "ImageSolver : pas de base Gaia astrométrique locale utilisable, résolution avec la base locale " + c[2] + " au lieu du catalogue en ligne.",
                   "ImageSolver: no usable local astrometric Gaia database, solving with the local " + c[2] + " database instead of the online catalog." ) );
         return;
      }
   }
}

// Plate solving with the ImageSolver engine (library mode, no dialog). The
// engine reads focal length, pixel size and coordinates from the image
// metadata and the solver settings saved by the ImageSolver script; only the
// options below are overridden.
function runImageSolver( window )
{
   var engine = new ImageSolver;
   engine.initialize( window, false /*prioritizeSettings*/ );
   var cfg = engine.solverCfg;
   useLocalSpectrophotometricCatalog( cfg );
   function set( key, value )
   {
      if ( cfg !== undefined && cfg !== null && key in cfg )
         cfg[key] = value;
   }
   set( "useActive", true );
   set( "autoMagnitude", true );
   set( "distortionCorrection", true );
   set( "generateErrorImg", false );
   set( "showStars", false );
   set( "showStarMatches", false );
   set( "showSimplifiedSurfaces", false );
   set( "showDistortion", false );
   set( "generateDistortModel", false );
   engine.solveImage( window );
   try { console.writeln( window.astrometricSolutionSummary().trim() ); } catch ( e ) {}
}

// Center wavelengths of the lines, in nm.
var LINE_WAVELENGTH = { Ha: 656.3, OIII: 500.7 };

function makeSPFC( p, key )
{
   var P = new SpectrophotometricFluxCalibration;
   P.narrowbandMode = true;
   P.grayFilterWavelength = LINE_WAVELENGTH[key];
   P.grayFilterBandwidth = p.spfcBandwidth;
   var qe = filterByName( loadFilterDatabase().qe, p.spfcQE );
   if ( qe != null )
   {
      P.deviceQECurveName = qe.name;
      P.deviceQECurve = qe.data;
   }
   P.generateGraphs = false;
   P.generateStarMaps = false;
   P.generateTextFiles = false;
   return P;
}

function makeMGC( p, key )
{
   var P = new MultiscaleGradientCorrection;
   loadMARSFiles( P );
   P.useMARSDatabase = true;
   P.grayMARSFilter = key;
   P.gradientScale = Math.round( p.mgcScale );
   P.structureSeparation = Math.round( p.mgcSeparation );
   P.modelSmoothness = p.mgcSmoothness;
   P.autoScaleFactors = true;
   P.edgeCorrection = p.mgcEdgeCorrection;
   P.edgeAggressiveness = Math.round( p.mgcEdgeAggressiveness );
   P.showGradientModel = false;
   return P;
}

function checkAbort()
{
   CoreApplication.processEvents();
   if ( console.abortRequested )
      throw new Error( L( "Interrompu par l'utilisateur", "Aborted by user" ) );
}

// ImageSolver, SpectrophotometricFluxCalibration, MultiscaleGradientCorrection.
// Returns "", or the reason why the view was not corrected.
function correctWithMGC( view, key, ctx )
{
   if ( ctx.mgcReason.length > 0 )
      return ctx.mgcReason;
   try
   {
      if ( ctx.p.solveForce || !view.window.hasAstrometricSolution )
         runImageSolver( view.window );
      checkAbort();
      if ( !view.window.hasAstrometricSolution )
         return L( "ImageSolver n'a pas résolu l'image (métadonnées FITS manquantes ?).",
                   "ImageSolver did not solve the image (missing FITS metadata?)." );
      if ( !makeSPFC( ctx.p, key ).executeOn( view ) )
         return L( "SpectrophotometricFluxCalibration a échoué.", "SpectrophotometricFluxCalibration failed." );
      checkAbort();
      var P = makeMGC( ctx.p, key );
      if ( !P.executeOn( view ) )
         return L( "MultiscaleGradientCorrection a échoué (champ hors de la base MARS ?).",
                   "MultiscaleGradientCorrection failed (field not covered by the MARS database?)." );
      for ( var c = 0; c < P.channelData.length; ++c )
         nbLog( format( L( "Filtre MARS %s : facteur d'échelle %.4f", "MARS filter %s: scale factor %.4f" ),
                        P.channelData[c][0], P.channelData[c][5] ) );
      return "";
   }
   catch ( e )
   {
      checkAbort();
      return nbErrText( e );
   }
}

// ----------------------------------------------------------------------------
// SII and OIII
// ----------------------------------------------------------------------------

var BLOCK_PERCENTILE = 0.15;

function blockLevels( image )
{
   var W = image.width, H = image.height;
   var b = Math.max( 64, 2 * Math.round( Math.max( W, H ) / 300 ) );
   var w = Math.floor( W / b ), h = Math.floor( H / b );
   var out = new Float64Array( w * h ), rows = new Float32Array( W * b ), cell = new Float32Array( b * b / 4 );
   for ( var j = 0; j < h; ++j )
   {
      image.getSamples( rows, new Rect( 0, j * b, W, ( j + 1 ) * b ), 0 );
      for ( var i = 0; i < w; ++i )
      {
         var n = 0;
         for ( var y = 0; y < b; y += 2 )
            for ( var x = 0, k = y * W + i * b; x < b; x += 2 )
               cell[n++] = rows[k + x];
         cell.sort();
         out[j * w + i] = cell[Math.round( BLOCK_PERCENTILE * ( n - 1 ) )];
      }
   }
   return { imageWidth: W, imageHeight: H, block: b, w: w, h: h, data: out };
}

function percentileOf( values, p )
{
   var a = Float64Array.from( values ).sort();
   return a[Math.max( 0, Math.min( a.length - 1, Math.round( p * ( a.length - 1 ) ) ) )];
}

function solveLinearSystem( A, b )
{
   var n = b.length;
   for ( var i = 0; i < n; ++i )
   {
      var p = i;
      for ( var r = i + 1; r < n; ++r )
         if ( Math.abs( A[r][i] ) > Math.abs( A[p][i] ) )
            p = r;
      var row = A[i]; A[i] = A[p]; A[p] = row;
      var v = b[i]; b[i] = b[p]; b[p] = v;
      if ( !( Math.abs( A[i][i] ) > 1e-30 ) )
         return null;
      for ( var q = i + 1; q < n; ++q )
      {
         var f = A[q][i] / A[i][i];
         for ( var c = i; c < n; ++c )
            A[q][c] -= f * A[i][c];
         b[q] -= f * b[i];
      }
   }
   for ( var m = n - 1; m >= 0; --m )
   {
      for ( var s = m + 1; s < n; ++s )
         b[m] -= A[m][s] * b[s];
      b[m] /= A[m][m];
   }
   return b;
}

function fitGradient( line, guide )
{
   var w = line.w, h = line.h, N = w * h;
   if ( guide != null && ( guide.imageWidth != line.imageWidth || guide.imageHeight != line.imageHeight ) )
      return null;
   var top = guide != null ? 2 : percentileOf( line.data, 0.985 ), use = [];
   for ( var i = 0; i < N; ++i )
      if ( line.data[i] != 0 && line.data[i] < top && ( guide == null || guide.data[i] != 0 ) )
         use.push( i );
   var n = use.length;

   var degree = guide != null ? 6 : 4;
   while ( degree > 0 && n < 20 * ( degree + 1 ) * ( degree + 2 ) / 2 )
      degree -= 2;
   if ( degree <= 0 )
      return null;
   var ex = [];
   for ( var i = 0; i <= degree; ++i )
      for ( var j = 0; i + j <= degree; ++j )
         ex.push( [ i, j ] );
   var np = ex.length, nt = np + ( guide != null ? 1 : 0 );

   var X = [], Y = new Float64Array( n ), prior = new Float64Array( n ).fill( 1 ), sd = 0;
   for ( var o = 0; o < n; ++o )
   {
      var bx = use[o] % w, by = Math.floor( use[o] / w ), a = new Float64Array( nt );
      var fx = 2 * ( bx + 0.5 ) * line.block / line.imageWidth - 1;
      var fy = 2 * ( by + 0.5 ) * line.block / line.imageHeight - 1;
      for ( var e = 0; e < np; ++e )
         a[e] = Math.pow( fx, ex[e][0] ) * Math.pow( fy, ex[e][1] );
      X.push( a );
      Y[o] = line.data[use[o]];
   }
   if ( guide != null )
   {
      var G = Float64Array.from( use, function( u ) { return guide.data[u]; } );
      var mean = 0, p5 = percentileOf( G, 0.05 ), p50 = percentileOf( G, 0.5 );
      for ( var o = 0; o < n; ++o )
         mean += G[o] / n;
      for ( var o = 0; o < n; ++o )
         sd += ( G[o] - mean ) * ( G[o] - mean ) / n;
      sd = Math.sqrt( sd );
      if ( !( sd > 0 ) || !( p50 > p5 ) )
         return null;
      for ( var o = 0; o < n; ++o )
      {
         X[o][np] = ( G[o] - mean ) / sd;
         prior[o] = 1 / Math.pow( 1 + Math.max( 0, ( G[o] - p5 ) / ( p50 - p5 ) ), 2 );
      }
   }

   var y0 = percentileOf( Y, 0.5 ), W = Float64Array.from( prior ), R = new Float64Array( n ), C = null;
   for ( var pass = 0; pass < 12; ++pass )
   {
      var A = [], B = new Float64Array( nt );
      for ( var r = 0; r < nt; ++r )
         A.push( new Float64Array( nt ) );
      for ( var o = 0; o < n; ++o )
         for ( var r = 0, a = X[o]; r < nt; ++r )
         {
            var z = W[o] * a[r];
            B[r] += z * ( Y[o] - y0 );
            for ( var c = r; c < nt; ++c )
               A[r][c] += z * a[c];
         }
      for ( var r = 1; r < nt; ++r )
         for ( var c = 0; c < r; ++c )
            A[r][c] = A[c][r];
      C = solveLinearSystem( A, B );
      if ( C == null )
         return null;
      for ( var o = 0; o < n; ++o )
      {
         var fit = y0;
         for ( var r = 0; r < nt; ++r )
            fit += C[r] * X[o][r];
         R[o] = Y[o] - fit;
      }
      var med = percentileOf( R, 0.5 );
      var sigma = 1.4826 * percentileOf( R.map( function( t ) { return Math.abs( t - med ); } ), 0.5 );
      if ( !( sigma > 0 ) )
         break;
      for ( var o = 0; o < n; ++o )
      {
         var limit = guide != null ? 2 : ( R[o] > 0 ? 1 : 2.5 );
         W[o] = prior[o] / ( 1 + Math.pow( R[o] / sigma / limit, 2 ) );
      }
   }
   return { degree: degree, exponents: ex, coefs: C.slice( 0, np ), k: guide != null ? C[np] / sd : 0, blocks: n };
}

function subtractSurface( view, fit )
{
   var img = view.image, W = img.width, H = img.height, d = fit.degree, strip = 64, mean = 0;
   for ( var e = 0; e < fit.coefs.length; ++e )
      if ( fit.exponents[e][0] % 2 == 0 && fit.exponents[e][1] % 2 == 0 )
         mean += fit.coefs[e] / ( fit.exponents[e][0] + 1 ) / ( fit.exponents[e][1] + 1 );
   var fx = new Float64Array( W );
   for ( var x = 0; x < W; ++x )
      fx[x] = 2 * ( x + 0.5 ) / W - 1;
   view.beginProcess();
   for ( var y0 = 0; y0 < H; y0 += strip )
   {
      var y1 = Math.min( H, y0 + strip ), rect = new Rect( 0, y0, W, y1 ), a = new Float32Array( W * ( y1 - y0 ) );
      img.getSamples( a, rect, 0 );
      for ( var y = y0, k = 0; y < y1; ++y )
      {
         var fy = 2 * ( y + 0.5 ) / H - 1, c = new Float64Array( d + 1 );
         for ( var e = 0; e < fit.coefs.length; ++e )
            c[fit.exponents[e][0]] += fit.coefs[e] * Math.pow( fy, fit.exponents[e][1] );
         for ( var x = 0; x < W; ++x, ++k )
            if ( a[k] != 0 )
            {
               var t = c[d];
               for ( var q = d - 1; q >= 0; --q )
                  t = t * fx[x] + c[q];
               a[k] = Math.min( Math.max( a[k] - t + mean, 0 ), 1 );
            }
      }
      img.setSamples( a, rect, 0 );
   }
   view.endProcess();
}

// ----------------------------------------------------------------------------
// Gradient step
// ----------------------------------------------------------------------------

function nbWarn( s )
{
   console.warningln( "<end><cbr>** " + s );
   console.flush();
}

function correctWithGC( view )
{
   if ( !( new GradientCorrection ).executeOn( view ) )
      throw new Error( L( "GradientCorrection a échoué", "GradientCorrection failed" ) );
}

function correctHa( view, ctx )
{
   if ( ctx.p.gradHa == "MGC" )
   {
      var reason = correctWithMGC( view, "Ha", ctx );
      if ( reason.length == 0 )
         return "MultiscaleGradientCorrection (MARS Ha)";
      nbWarn( L( "Ha : GradientCorrection à la place de MultiscaleGradientCorrection. ",
                 "Ha: GradientCorrection instead of MultiscaleGradientCorrection. " ) + reason );
   }
   correctWithGC( view );
   return "GradientCorrection";
}

function haGuide( kind, ctx )
{
   if ( ctx.haView == null )
      return null;
   if ( ctx.guides[kind] !== undefined )
      return ctx.guides[kind];
   if ( kind == "ha" && ( ctx.p.gradHa != "MGC" || ctx.mgcReason.length > 0 ) )
      kind = "gc";
   if ( ctx.guides[kind] === undefined )
   {
      nbLog( L( "Préparation du Ha qui sert de guide...", "Preparing the Ha guide..." ) );
      var w = duplicateView( ctx.haView, "Ha_guide" );
      try
      {
         if ( kind == "ha" )
            correctHa( w.mainView, ctx );
         else
            correctWithGC( w.mainView );
         ctx.guides[kind] = blockLevels( w.mainView.image );
      }
      finally
      {
         w.forceClose();
      }
      checkAbort();
   }
   return ctx.guides[kind];
}

function correctLine( view, key, ctx )
{
   var useMGC = key == "OIII", reason;
   if ( useMGC && ctx.p.gradO == "MGC" )
   {
      reason = correctWithMGC( view, key, ctx );
      if ( reason.length == 0 )
         return "MultiscaleGradientCorrection (MARS OIII)";
      nbWarn( L( "OIII : correction guidée par le Ha à la place de MultiscaleGradientCorrection. ",
                 "OIII: correction guided by Ha instead of MultiscaleGradientCorrection. " ) + reason );
      useMGC = false;
   }

   var guide = haGuide( key == "SII" ? "gc" : "ha", ctx );
   if ( guide != null )
   {
      if ( guide.imageWidth != view.image.width || guide.imageHeight != view.image.height )
         nbWarn( L( "L'image Ha n'a pas les dimensions de " + key + " : elle ne peut pas servir de guide.",
                    "The Ha image does not have the dimensions of " + key + ": it cannot be the guide." ) );
      else
      {
         var fit = fitGradient( blockLevels( view.image ), guide );
         if ( fit != null )
         {
            subtractSurface( view, fit );
            nbLog( format( L( "Part de Ha dans la couche : %.4f", "Share of Ha in the line: %.4f" ), fit.k ) );
            return L( "guidé par le Ha", "guided by Ha" );
         }
      }
   }
   else
      nbWarn( L( key + " : aucune image Ha choisie pour guider la correction, résultat moins fiable.",
                 key + ": no Ha image selected to guide the correction, less reliable result." ) );

   if ( useMGC )
   {
      reason = correctWithMGC( view, key, ctx );
      if ( reason.length == 0 )
         return "MultiscaleGradientCorrection (MARS OIII)";
      nbWarn( reason );
   }
   var alone = fitGradient( blockLevels( view.image ), null );
   if ( alone == null )
   {
      nbWarn( L( "Image trop petite pour mesurer le gradient : couche non corrigée.",
                 "Image too small to measure the gradient: channel not corrected." ) );
      return "";
   }
   subtractSurface( view, alone );
   return L( "sans guide", "no guide" );
}

// Gradient step of one channel. Returns the view of the gradient model, or null.
function runGradientStep( view, key, ctx )
{
   var before = ctx.p.gradShowModel ? duplicateView( view, "Background_" + key ) : null;
   try
   {
      var method = key == "Ha" ? correctHa( view, ctx ) : correctLine( view, key, ctx );
      if ( method.length > 0 )
         nbLog( "<b>" + L( "Gradient retiré : ", "Gradient removed: " ) + method + "</b>" );
      if ( key == "Ha" && ctx.guides.ha === undefined )
         ctx.guides.ha = blockLevels( view.image );
      if ( before == null )
         return null;
      var PM = new PixelMath;
      PM.useSingleExpression = true;
      PM.expression = "$T - " + view.id + " + med( " + view.id + " )";
      PM.createNewImage = false;
      PM.rescale = false;
      PM.truncate = false;
      if ( !PM.executeOn( before.mainView, false ) )
         throw new Error( L( "Modèle de gradient : PixelMath a échoué", "Gradient model: PixelMath failed" ) );
      before.show();
      nbLog( L( "Fenêtre annexe : ", "Extra window: " ) + before.mainView.id );
      return before.mainView;
   }
   catch ( e )
   {
      if ( before != null )
         before.forceClose();
      throw e;
   }
}

function makeBlurX( p )
{
   var P = new BlurXTerminator;
   P.ml_version = 0;
   P.correct_only = p.bxtCorrectOnly;
   P.sharpen_stars = p.bxtSharpenStars;
   P.adjust_star_halos = p.bxtAdjustStarHalos;
   P.nonstellar_diameter = p.bxtPSFDiameter;
   P.auto_nonstellar_psf = p.bxtAutoPSF;
   P.sharpen_nonstellar = p.bxtSharpenNonstellar;
   P.lunar_planetary = false;
   P.overlap = 0.50;
   return P;
}

function makeStarX( p )
{
   var P = new StarXTerminator;
   P.ml_version = 0;
   P.output_stars = p.sxtGenerateStars;
   P.unscreen = p.sxtUnscreen;
   P.remove_stars = true;
   P.remove_spikes = true;
   P.remove_aureoles = false;
   P.remove_reflections = false;
   P.overlap = 0.50;
   return P;
}

// NoiseXTerminator damages the outermost pixels of an image: alternating color noise on the last
// rows and columns, worst on the left and bottom edges, then amplified by any later stretch. It is
// therefore run on a copy surrounded by a mirror margin (the edge pixels are reflected, corners on
// both axes); the margin is cropped off afterwards. The image keeps its size and its pixel
// registration: the round trip is a whole-pixel shift, with no resampling.
var NXT_MIRROR_MARGIN = 32;

function executeNoiseXMirrored( P, view )
{
   var M = NXT_MIRROR_MARGIN;
   var img = view.image;
   var W = img.width, H = img.height;
   if ( W <= M || H <= M )
      return P.executeOn( view );
   var w = new ImageWindow( W + 2*M, H + 2*M, img.numberOfChannels, 32, true, img.isColor,
                            uniqueId( "NXT_margin" ) );
   try
   {
      var PM = new PixelMath;
      PM.useSingleExpression = true;
      PM.symbols = "sx, sy";
      PM.expression = "sx = x() - " + M + "; sy = y() - " + M + "; " +
         "sx = iif( sx < 0, -sx, iif( sx > " + (W - 1) + ", " + (2*(W - 1)) + " - sx, sx ) ); " +
         "sy = iif( sy < 0, -sy, iif( sy > " + (H - 1) + ", " + (2*(H - 1)) + " - sy, sy ) ); " +
         "pixel( " + view.id + ", sx, sy )";
      PM.createNewImage = false;
      PM.rescale = false;
      PM.truncate = false;
      if ( !PM.executeOn( w.mainView ) )
         throw new Error( L( "Marge miroir : PixelMath a échoué", "Mirror margin: PixelMath failed" ) );
      if ( !P.executeOn( w.mainView ) )
         return false;
      var C = new Crop;
      C.mode = Crop.AbsolutePixels;
      C.leftMargin = C.topMargin = C.rightMargin = C.bottomMargin = -M;
      if ( !C.executeOn( w.mainView ) || w.mainView.image.width != W || w.mainView.image.height != H )
         throw new Error( L( "Marge miroir : le recadrage a échoué", "Mirror margin: crop failed" ) );
      view.beginProcess();
      view.image.assign( w.mainView.image );
      view.endProcess();
   }
   finally
   {
      w.forceClose();
   }
   return true;
}

function makeNoiseX( p )
{
   var P = new NoiseXTerminator;
   P.ml_version = 0;
   P.enable_color_separation = p.nxtColorSep;
   P.enable_frequency_separation = p.nxtFreqSep;
   P.denoise = p.nxtDenoise;
   P.detail = p.nxtDetail;
   P.iterations = Math.round( p.nxtIterations );
   P.denoise_intensity = p.nxtDenoiseIntensity;
   P.denoise_color = p.nxtDenoiseColor;
   P.denoise_high_freq = p.nxtDenoiseHF;
   P.denoise_low_freq = p.nxtDenoiseLF;
   P.denoise_intensity_high_freq = p.nxtDenoiseIntensityHF;
   P.denoise_intensity_low_freq = p.nxtDenoiseIntensityLF;
   P.denoise_color_high_freq = p.nxtDenoiseColorHF;
   P.denoise_color_low_freq = p.nxtDenoiseColorLF;
   P.frequency_scale = p.nxtFrequencyScale;
   P.overlap = 0.50;
   return P;
}

// Steps in execution order. 'extraPrefix' names any extra window a step creates.
// StarXTerminator star images get no auto STF: RC Astro advises against it, the
// tool translates the STF of the source image to the star image.
function buildSteps( p )
{
   var steps = [];
   if ( p.gradEnabled ) steps.push( { name: L( "Retrait de gradient", "Gradient correction" ), gradient: true, extraPrefix: "" } );
   if ( p.bxtEnabled ) steps.push( { name: "BlurXTerminator",  make: makeBlurX,    extraPrefix: "" } );
   if ( p.sxtEnabled ) steps.push( { name: "StarXTerminator",  make: makeStarX,    extraPrefix: "Stars_" } );
   if ( p.nxtEnabled ) steps.push( { name: "NoiseXTerminator", make: makeNoiseX,   extraPrefix: "" } );
   return steps;
}

// ============================================================================
// Jobs
// ============================================================================

// Checks the channel selection. Returns the job list, or throws a user error.
function buildJobs( p )
{
   var jobs = [];
   var usedViews = {};
   var usedNames = {};
   for ( var i = 0; i < CHANNELS.length; ++i )
   {
      var c = CHANNELS[i];
      if ( !p[c.useKey] )
         continue;
      var view = findView( p[c.idKey] );
      if ( view == null )
         throw new Error( L( "Aucune image choisie pour le canal ", "No image selected for channel " ) + c.label + "." );
      if ( usedViews[view.fullId] )
         throw new Error( L( "L'image " + view.id + " est choisie pour deux canaux.",
                             "Image " + view.id + " is selected for two channels." ) );
      usedViews[view.fullId] = true;
      if ( p.gradEnabled && view.image.isColor )
         throw new Error( L( "L'image " + view.id + " (" + c.label + ") doit être monochrome pour le retrait de gradient.",
                             "Image " + view.id + " (" + c.label + ") must be monochrome for the gradient correction." ) );

      var name = String( p[c.outKey] ).trim();
      if ( !/^[A-Za-z_][A-Za-z0-9_]*$/.test( name ) )
         throw new Error( L( "Nom de résultat invalide pour " + c.label + " : « " + name + " ». " +
                             "Lettres, chiffres et _ uniquement, sans chiffre au début.",
                             "Invalid result name for " + c.label + ": \"" + name + "\". " +
                             "Letters, digits and _ only, not starting with a digit." ) );
      if ( usedNames[name] )
         throw new Error( L( "Le nom « " + name + " » est utilisé pour deux canaux.",
                             "The name \"" + name + "\" is used for two channels." ) );
      usedNames[name] = true;
      if ( findView( name ) == view )
         throw new Error( L( "Le nom de résultat de " + c.label + " est celui de l'image source.",
                             "The result name of " + c.label + " is the name of the source image." ) );

      jobs.push( { key: c.key, label: c.label, view: view, outputId: name } );
   }
   if ( jobs.length == 0 )
      throw new Error( L( "Aucun canal sélectionné.", "No channel selected." ) );
   if ( buildSteps( p ).length == 0 )
      throw new Error( L( "Aucun outil n'est activé.", "No tool is enabled." ) );
   return jobs;
}

function processJob( job, steps, p, ctx )
{
   var t0 = Date.now();
   var target = job.view;
   var backgrounds = [];
   if ( p.workOnCopy )
   {
      var w = duplicateView( job.view, job.outputId + "_wip" );
      w.show();
      target = w.mainView;
   }

   for ( var s = 0; s < steps.length; ++s )
   {
      var step = steps[s];
      nbLog( "<end><cbr><b>--- " + job.label + " : " + step.name + "</b>" );
      var before = windowIdSet();
      var t = Date.now();

      if ( step.gradient )
      {
         var model = runGradientStep( target, job.key, ctx );
         if ( model != null )
            backgrounds.push( model );
      }
      else
      {
         var proc = step.make( p );
         if ( !( step.make === makeNoiseX ? executeNoiseXMirrored( proc, target ) : proc.executeOn( target ) ) )
            throw new Error( step.name + L( " a échoué sur ", " failed on " ) + job.label );
      }
      nbLog( format( L( "%s terminé en %.1f s", "%s done in %.1f s" ), step.name, ( Date.now() - t ) / 1000 ) );

      // Rename any extra window created by this step (star image).
      if ( step.extraPrefix.length > 0 )
      {
         var ws = ImageWindow.windows;
         for ( var i = 0; i < ws.length; ++i )
         {
            var id = ws[i].mainView.id;
            if ( !before[id] && id != target.id )
            {
               ws[i].mainView.id = uniqueId( step.extraPrefix + job.key );
               nbLog( L( "Fenêtre annexe : ", "Extra window: " ) + ws[i].mainView.id );
            }
         }
      }

      CoreApplication.processEvents();
      if ( console.abortRequested )
         throw new Error( L( "Interrompu par l'utilisateur", "Aborted by user" ) );
   }

   target.id = uniqueId( job.outputId );

   // Auto STF at the end of the pipeline: result and background model.
   if ( p.autoSTF )
   {
      var list = [ target ].concat( backgrounds );
      for ( var b = 0; b < list.length; ++b )
      {
         var r = applyAutoSTF( list[b], p.stfShadowsClipping, p.stfTargetBackground );
         nbLog( format( L( "Auto STF sur %s : ombres %.6f, tons moyens %.6f",
                         "Auto STF on %s: shadows %.6f, midtones %.6f" ), list[b].id, r.c0, r.m ) );
      }
   }

   nbLog( format( "<b>%s -> %s (%.1f s)</b>", job.view.id, target.id, ( Date.now() - t0 ) / 1000 ) );
}

function runPipeline( p )
{
   var jobs = buildJobs( p );
   var steps = buildSteps( p );
   var ctx = { p: p, mgcReason: "", haView: null, guides: {} };
   if ( p.gradEnabled )
   {
      ctx.haView = findView( p.hId );
      for ( var h = 0; h < jobs.length; ++h )
         if ( ctx.haView != null && jobs[h].key != "Ha" && jobs[h].view.fullId == ctx.haView.fullId )
            ctx.haView = null;
      if ( ctx.haView != null && ( ctx.haView.isPreview || ctx.haView.image.isColor ) )
         ctx.haView = null;
      jobs.sort( function( a, b ) { return ( b.key == "Ha" ) - ( a.key == "Ha" ); } );
   }
   console.show();
   try { console.abortEnabled = true; } catch ( e ) {}
   var t0 = Date.now();
   nbLog( "<end><cbr><b>" + SCRIPT_TITLE + " " + SCRIPT_VERSION + "</b> : " +
        steps.map( function( s ) { return s.name; } ).join( " > " ) +
        ( p.workOnCopy ? L( " (sur copies)", " (on copies)" ) : L( " (sur les originaux)", " (on the originals)" ) ) );
   try
   {
      if ( p.gradEnabled )
      {
         ctx.mgcReason = mgcUnavailableReason();
         for ( var k = 0; k < jobs.length; ++k )
            if ( jobs[k].key == "SII" )
               haGuide( "gc", ctx );
      }
      for ( var i = 0; i < jobs.length; ++i )
      {
         nbLog( "<end><cbr><b>=== " + jobs[i].label + " : " + jobs[i].view.id +
              " (" + ( i + 1 ) + "/" + jobs.length + ") ===</b>" );
         processJob( jobs[i], steps, p, ctx );
      }
      nbLog( format( L( "<end><cbr><b>Terminé en %.1f s</b>", "<end><cbr><b>Done in %.1f s</b>" ), ( Date.now() - t0 ) / 1000 ) );
   }
   finally
   {
      try { console.abortEnabled = false; } catch ( e ) {}
   }
}

// ============================================================================
// Tooltips
// ============================================================================

function tips()
{
   return {
      channel: L( "<p>Traiter ce canal.</p>", "<p>Process this channel.</p>" ),
      view: L( "<p>Image source du canal (master linéaire, avec étoiles).</p>",
               "<p>Source image of the channel (linear master, with stars).</p>" ),
      out: L( "<p>Identifiant de l'image résultat. Un suffixe _1, _2... est ajouté si le nom existe déjà.</p>",
              "<p>Identifier of the result image. A _1, _2... suffix is added if the name already exists.</p>" ),
      workOnCopy: L( "<p>Les outils travaillent sur une copie de chaque image source, qui reste intacte. " +
                     "Décoché : les originaux sont modifiés puis renommés.</p>",
                     "<p>The tools work on a copy of each source image, which stays untouched. " +
                     "Unchecked: the originals are modified, then renamed.</p>" ),
      advanced: L( "<p>Affiche les réglages principaux de chaque outil, nommés comme dans les outils.</p>",
                   "<p>Shows the main settings of each tool, named as in the tools.</p>" ),
      grad: L( "<p>Retire le gradient de chaque canal.</p>" +
               "<p><b>Ha</b> : MultiscaleGradientCorrection avec la base MARS ; à défaut, GradientCorrection.</p>" +
               "<p><b>SII et OIII</b> : correction guidée par le Ha. Choisis une image Ha, même si tu ne la traites pas ; " +
               "elle doit être alignée sur les autres et avoir les mêmes dimensions.</p>",
               "<p>Removes the gradient of each channel.</p>" +
               "<p><b>Ha</b>: MultiscaleGradientCorrection with the MARS database; otherwise GradientCorrection.</p>" +
               "<p><b>SII and OIII</b>: correction guided by Ha. Select an Ha image even when you do not process it; " +
               "it must be registered with the others and have the same dimensions.</p>" ),
      gradHa: L( "<p>MultiscaleGradientCorrection a besoin de la base MARS et d'une base Gaia spectrophotométrique locale. " +
                 "S'il ne peut pas tourner, le script passe à GradientCorrection et le dit dans la console.</p>",
                 "<p>MultiscaleGradientCorrection needs the MARS database and a local Gaia spectrophotometric database. " +
                 "When it cannot run, the script switches to GradientCorrection and says so in the console.</p>" ),
      gradO: L( "<p>Guidé par le Ha : réglage conseillé. MultiscaleGradientCorrection compare l'image au relevé MARS OIII.</p>",
                "<p>Guided by Ha: recommended. MultiscaleGradientCorrection compares the image with the MARS OIII survey.</p>" ),
      gradShowModel: L( "<p>Affiche ce qui a été retiré (fenêtre Background_&lt;canal&gt;). Utile pour vérifier que la nébuleuse " +
                        "n'est pas prise pour du fond.</p>",
                        "<p>Shows what was removed (Background_&lt;channel&gt; window). Useful to check that the nebula is not " +
                        "taken for background.</p>" ),
      solveForce: L( "<p>Refait la solution astrométrique avant MultiscaleGradientCorrection, même si l'image en a déjà une.</p>",
                     "<p>Solves the image again before MultiscaleGradientCorrection, even when it already has a solution.</p>" ),
      spfc: L( "<p>Largeur du filtre et capteur, pour SpectrophotometricFluxCalibration (étape exigée par " +
               "MultiscaleGradientCorrection).</p>",
               "<p>Filter bandwidth and sensor, for SpectrophotometricFluxCalibration (required by " +
               "MultiscaleGradientCorrection).</p>" ),
      mgc: L( "<p>Réglage du process MultiscaleGradientCorrection.</p>", "<p>Setting of the MultiscaleGradientCorrection process.</p>" ),
      bxtPSFDiameter: L( "<p>En pixels. Utilisé seulement si Automatic PSF est décoché.</p>",
                         "<p>In pixels. Used only when Automatic PSF is unchecked.</p>" ),
      sxtGenerateStars: L( "<p>Crée aussi l'image des étoiles (fenêtre Stars_&lt;canal&gt;).</p>",
                           "<p>Also creates the star image (Stars_&lt;channel&gt; window).</p>" ),
      sxtUnscreen: L( "<p>Réservé aux images étirées : RC Astro recommande de ne pas l'utiliser sur une image linéaire.</p>",
                      "<p>For stretched images only: RC Astro recommends not using it on a linear image.</p>" ),
      nxtColorSep: L( "<p>Ne fonctionne que sur une image couleur (documentation RC Astro). À laisser décoché " +
                      "pour des masters SII, Ha, OIII monochromes.</p>",
                      "<p>Works on color images only (RC Astro documentation). Leave unchecked for " +
                      "monochrome SII, Ha, OIII masters.</p>" ),
      nxtFrequencyScale: L( "<p>En pixels : échelle qui sépare hautes et basses fréquences.</p>",
                            "<p>In pixels: scale separating high and low frequencies.</p>" ),
      autoSTF: L( "<p>Applique une STF automatique (liée) à chaque résultat et aux modèles de fond, en fin de " +
                  "pipeline. Affichage seulement : les pixels ne sont pas modifiés. Les images d'étoiles de " +
                  "StarXTerminator ne sont pas concernées (RC Astro le déconseille).</p>",
                  "<p>Applies a linked automatic STF to each result and to the background models, at the end of " +
                  "the pipeline. Display only: pixels are not changed. StarXTerminator star images are left " +
                  "alone (RC Astro advises against it).</p>" ),
      stfShadowsClipping: L( "<p>Écrêtage des ombres, en MAD normalisées sous la médiane. Plus négatif = fond plus " +
                             "clair.</p>",
                             "<p>Shadows clipping, in normalized MAD units below the median. More negative = " +
                             "brighter background.</p>" ),
      stfTargetBackground: L( "<p>Niveau visé pour la médiane du fond à l'écran (0 à 1).</p>",
                              "<p>Target screen level for the background median (0 to 1).</p>" ),
      lang: L( "<p>Langue de l'interface. Le dialogue se rouvre aussitôt dans la langue choisie, en gardant les " +
               "réglages. Le choix est mémorisé.</p>",
               "<p>Interface language. The dialog reopens right away in the chosen language, keeping the " +
               "settings. The choice is remembered.</p>" ),
      newInstance: L( "<p>Glisser sur le bureau pour créer une icône de process avec tous les réglages et le nom " +
                      "des images. Un double-clic sur l'icône rouvre ce dialogue avec ces réglages.</p>",
                      "<p>Drag to the workspace to create a process icon with all settings and image names. " +
                      "Double-clicking the icon reopens this dialog with these settings.</p>" ),
      reset: L( "<p>Remet tous les réglages à leurs valeurs par défaut (les images choisies sont conservées).</p>",
                "<p>Restores all settings to their default values (the selected images are kept).</p>" ),
      run: L( "<p>Lance le pipeline sur les canaux cochés, l'un après l'autre.</p>",
              "<p>Runs the pipeline on the checked channels, one after the other.</p>" )
   };
}

// ============================================================================
// Dialog
// ============================================================================

var NBDialog = class extends Dialog {
constructor()
{
   super();
   // Return must validate the edit boxes, not run a button of the dialog.
   this.autoDefaultButton = false;
   var self = this;
   var T = tips();
   this.windowTitle = SCRIPT_TITLE + " " + SCRIPT_VERSION;
   this.relaunch = false;
   this.runRequested = false;

   var lw = this.font.width( "Denoise HF intensity:" ) + 12;
   var chWidth = this.font.width( "OIII" ) + 40;
   var outWidth = this.font.width( "Starless_OIII_00" ) + 16;

   this.numerics = {};
   this.checks = {};

   // Scrollable area holding all the groups: the dialog stays on screen and the
   // Run button stays reachable whatever the number of advanced groups shown
   // (same layout as BroadbandStarless 1.0.5).
   // Manual scrolling: the content control is laid out at its natural size
   // inside the viewport and moved up by the scroll position; the vertical range
   // is the overflow of the content over the visible area.
   this.scrollBox = new ScrollBox( this );
   this.scrollBox.autoScroll = false;
   this.scrollBox.horizontalScrollBarVisible = false;
   this.scrollBox.verticalScrollBarVisible = true;
   this.scrollBox.setScaledMinHeight( 520 );
   this.content = new Control( this.scrollBox.viewport );
   // The viewport of a ScrollBox is painted with the theme's dark base colour:
   // give the viewport and the scrolled content the dialog's own background colour.
   this.scrollBox.viewport.backgroundColor = this.backgroundColor;
   this.content.backgroundColor = this.backgroundColor;
   this.content.sizer = new VerticalSizer;
   this.content.sizer.margin = 2;
   this.content.sizer.spacing = 8;
   this.scrollBox.onVerticalScrollPosUpdated = function( pos )
   {
      self.content.move( 0, -pos );
   };
   this.scrollBox.viewport.onResize = function()
   {
      self.updateScrollRange();
   };

   function makeGroup( title )
   {
      var g = new GroupBox( self.content );
      g.title = title;
      g.sizer = new VerticalSizer;
      g.sizer.margin = 6;
      g.sizer.spacing = 4;
      return g;
   }

   function makeCheck( parent, key, text, tip )
   {
      var c = new CheckBox( parent );
      c.text = text;
      if ( tip ) c.toolTip = tip;
      c.onCheck = function( checked )
      {
         TP[key] = checked;
         self.refresh();
      };
      self.checks[key] = c;
      return c;
   }

   function makeNumeric( parent, key, label, min, max, prec, tip )
   {
      var nc = new NumericControl( parent );
      nc.label.text = label;
      nc.label.minWidth = lw;
      nc.setReal( true );
      nc.setRange( min, max );
      nc.setPrecision( prec );
      nc.slider.setRange( 0, 1000 );
      nc.slider.minWidth = 200;
      if ( tip ) nc.toolTip = tip;
      nc.onValueUpdated = function( v ) { TP[key] = v; };
      self.numerics[key] = nc;
      return nc;
   }

   function labelledRow( parent, text, control )
   {
      var l = new Label( parent );
      l.text = text;
      l.minWidth = lw;
      l.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      var s = new HorizontalSizer;
      s.spacing = 4;
      s.add( l );
      s.add( control );
      s.addStretch();
      return s;
   }

   // --- Help ------------------------------------------------------------------
   this.helpLabel = new Label( this );
   this.helpLabel.wordWrapping = true;
   this.helpLabel.useRichText = true;
   this.helpLabel.text = L(
      "<p><b>" + SCRIPT_TITLE + "</b> : choisis l'image de chaque canal et les outils à appliquer. Les canaux sont " +
      "traités l'un après l'autre avec les mêmes réglages. Le mode avancé donne accès aux réglages de chaque " +
      "outil, nommés comme dans les outils eux-mêmes.</p>",
      "<p><b>" + SCRIPT_TITLE + "</b>: pick the image of each channel and the tools to apply. Channels are processed " +
      "one after the other with the same settings. Advanced mode gives access to the settings of each tool, " +
      "named as in the tools themselves.</p>" );

   // --- Images ----------------------------------------------------------------
   this.imagesGroup = makeGroup( L( "Images", "Images" ) );
   this.rows = [];
   for ( var i = 0; i < CHANNELS.length; ++i )
   {
      var c = CHANNELS[i];
      var row = { channel: c };

      row.check = makeCheck( this.imagesGroup, c.useKey, c.label, T.channel );
      row.check.minWidth = chWidth;

      row.list = new ViewList( this.imagesGroup );
      row.list.getMainViews();
      row.list.minWidth = 280;
      row.list.toolTip = T.view;
      var v = findView( TP[c.idKey] );
      if ( v == null )
      {
         v = guessView( c );
         TP[c.idKey] = v != null ? v.id : "";
      }
      if ( v != null )
         row.list.currentView = v;
      row.list.onViewSelected = ( function( key ) {
         return function( view ) { TP[key] = ( view != null && !view.isNull ) ? view.id : ""; };
      } )( c.idKey );

      row.output = new Edit( this.imagesGroup );
      row.output.minWidth = outWidth;
      row.output.toolTip = T.out;
      row.output.onTextUpdated = ( function( key ) {
         return function( text ) { TP[key] = text; };
      } )( c.outKey );

      var rs = new HorizontalSizer;
      rs.spacing = 6;
      rs.add( row.check );
      rs.add( row.list, 100 );
      rs.add( row.output );
      this.imagesGroup.sizer.add( rs );
      this.rows.push( row );
   }

   // --- Pipeline --------------------------------------------------------------
   this.pipeGroup = makeGroup( L( "Pipeline", "Pipeline" ) );
   this.pipeGroup.sizer.add( makeCheck( this.pipeGroup, "gradEnabled",
      L( "Retrait de gradient (Ha : MGC ; SII et OIII : guidés par le Ha)",
         "Gradient correction (Ha: MGC; SII and OIII: guided by Ha)" ), T.grad ) );
   this.pipeGroup.sizer.add( makeCheck( this.pipeGroup, "bxtEnabled", "BlurXTerminator" ) );
   this.pipeGroup.sizer.add( makeCheck( this.pipeGroup, "sxtEnabled",
      L( "StarXTerminator : image sans étoiles", "StarXTerminator: starless image" ) ) );
   this.pipeGroup.sizer.add( makeCheck( this.pipeGroup, "nxtEnabled", "NoiseXTerminator" ) );
   this.pipeGroup.sizer.add( makeCheck( this.pipeGroup, "autoSTF",
      L( "Auto STF en fin de pipeline", "Auto STF at the end of the pipeline" ), T.autoSTF ) );
   this.pipeGroup.sizer.addSpacing( 6 );
   this.pipeGroup.sizer.add( makeCheck( this.pipeGroup, "workOnCopy",
      L( "Travailler sur une copie (les images sources restent intactes)",
         "Work on a copy (source images stay untouched)" ), T.workOnCopy ) );
   this.pipeGroup.sizer.add( makeCheck( this.pipeGroup, "advanced", L( "Mode avancé", "Advanced mode" ), T.advanced ) );

   // --- Advanced: gradient correction -----------------------------------------
   function makeCombo( parent, items, tip, onSelect )
   {
      var c = new ComboBox( parent );
      for ( var i = 0; i < items.length; ++i )
         c.addItem( String( items[i] ) );
      c.toolTip = tip;
      c.onItemSelected = onSelect;
      return c;
   }

   this.gradGroup = makeGroup( L( "Retrait de gradient", "Gradient correction" ) );
   this.gradHa = makeCombo( this.gradGroup, [ "MultiscaleGradientCorrection (MARS)", "GradientCorrection" ], T.gradHa,
                            function( i ) { TP.gradHa = i == 1 ? "GC" : "MGC"; self.refresh(); } );
   this.gradGroup.sizer.add( labelledRow( this.gradGroup, "Ha:", this.gradHa ) );
   this.gradO = makeCombo( this.gradGroup, [ L( "Guidé par le Ha", "Guided by Ha" ), "MultiscaleGradientCorrection (MARS)" ], T.gradO,
                           function( i ) { TP.gradO = i == 1 ? "MGC" : "guided"; self.refresh(); } );
   this.gradGroup.sizer.add( labelledRow( this.gradGroup, "OIII:", this.gradO ) );
   this.gradGroup.sizer.add( makeCheck( this.gradGroup, "gradShowModel", L( "Afficher le modèle de gradient", "Show gradient model" ), T.gradShowModel ) );

   this.mgcGroup = makeGroup( "MultiscaleGradientCorrection" );
   this.mgcGroup.sizer.add( makeCheck( this.mgcGroup, "solveForce",
      L( "ImageSolver même si l'image est déjà résolue", "ImageSolver even when already solved" ), T.solveForce ) );
   this.mgcGroup.sizer.add( makeNumeric( this.mgcGroup, "spfcBandwidth", "Bandwidth (nm):", 1, 20, 1, T.spfc ) );
   this.qeNames = [ "" ].concat( loadFilterDatabase().qe.map( function( q ) { return q.name; } ) );
   this.spfcQE = makeCombo( this.mgcGroup, [ L( "(valeur par défaut du process)", "(process default)" ) ].concat( this.qeNames.slice( 1 ) ),
                            T.spfc, function( i ) { TP.spfcQE = self.qeNames[i]; } );
   this.mgcGroup.sizer.add( labelledRow( this.mgcGroup, "QE curve:", this.spfcQE ) );
   this.mgcScale = makeCombo( this.mgcGroup, MGC_SCALES, T.mgc, function( i ) { TP.mgcScale = MGC_SCALES[i]; } );
   this.mgcGroup.sizer.add( labelledRow( this.mgcGroup, "Gradient scale:", this.mgcScale ) );
   this.mgcGroup.sizer.add( makeNumeric( this.mgcGroup, "mgcSeparation", "Structure separation:", 1, 5, 0, T.mgc ) );
   this.mgcGroup.sizer.add( makeNumeric( this.mgcGroup, "mgcSmoothness", "Model smoothness:", 0, 10, 2, T.mgc ) );
   this.mgcGroup.sizer.add( makeCheck( this.mgcGroup, "mgcEdgeCorrection", "Edge correction", T.mgc ) );
   this.mgcGroup.sizer.add( makeNumeric( this.mgcGroup, "mgcEdgeAggressiveness", "Edge aggressiveness:", 1, 3, 0, T.mgc ) );

   // --- Advanced: BlurXTerminator ---------------------------------------------
   this.bxtGroup = makeGroup( "BlurXTerminator" );
   this.bxtGroup.sizer.add( makeCheck( this.bxtGroup, "bxtCorrectOnly", "Correct Only" ) );
   this.bxtGroup.sizer.add( makeNumeric( this.bxtGroup, "bxtSharpenStars", "Sharpen Stars:", 0, 0.70, 2 ) );
   this.bxtGroup.sizer.add( makeNumeric( this.bxtGroup, "bxtAdjustStarHalos", "Adjust Star Halos:", -0.50, 0.50, 2 ) );
   this.bxtGroup.sizer.add( makeCheck( this.bxtGroup, "bxtAutoPSF", "Automatic PSF" ) );
   this.bxtGroup.sizer.add( makeNumeric( this.bxtGroup, "bxtPSFDiameter", "PSF Diameter:", 0, 8, 2, T.bxtPSFDiameter ) );
   this.bxtGroup.sizer.add( makeNumeric( this.bxtGroup, "bxtSharpenNonstellar", "Sharpen Nonstellar:", 0, 1, 2 ) );

   // --- Advanced: StarXTerminator ---------------------------------------------
   this.sxtGroup = makeGroup( "StarXTerminator" );
   this.sxtGroup.sizer.add( makeCheck( this.sxtGroup, "sxtGenerateStars", "Generate Star Image", T.sxtGenerateStars ) );
   this.sxtGroup.sizer.add( makeCheck( this.sxtGroup, "sxtUnscreen", "Unscreen Stars", T.sxtUnscreen ) );

   // --- Advanced: NoiseXTerminator --------------------------------------------
   this.nxtGroup = makeGroup( "NoiseXTerminator" );
   this.nxtGroup.sizer.add( makeCheck( this.nxtGroup, "nxtColorSep", "Intensity/color separation", T.nxtColorSep ) );
   this.nxtGroup.sizer.add( makeCheck( this.nxtGroup, "nxtFreqSep", "Frequency separation" ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoise", "Denoise:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseIntensity", "Denoise intensity:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseColor", "Denoise color:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseHF", "Denoise HF:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseLF", "Denoise LF:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseIntensityHF", "Denoise HF intensity:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseIntensityLF", "Denoise LF intensity:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseColorHF", "Denoise HF color:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDenoiseColorLF", "Denoise LF color:", 0, 1, 2 ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtFrequencyScale", "Frequency scale:", 1, 10, 1, T.nxtFrequencyScale ) );
   this.nxtGroup.sizer.add( makeNumeric( this.nxtGroup, "nxtDetail", "Detail:", 0, 1, 2 ) );
   this.nxtIterations = new SpinBox( this.nxtGroup );
   this.nxtIterations.minValue = 1;
   this.nxtIterations.maxValue = 5;
   this.nxtIterations.onValueUpdated = function( v ) { TP.nxtIterations = v; };
   this.nxtGroup.sizer.add( labelledRow( this.nxtGroup, "Iterations:", this.nxtIterations ) );

   // --- Advanced: Auto STF ----------------------------------------------------
   this.stfGroup = makeGroup( "Auto STF" );
   this.stfGroup.sizer.add( makeNumeric( this.stfGroup, "stfShadowsClipping", "Shadows clipping:", -10, 0, 2, T.stfShadowsClipping ) );
   this.stfGroup.sizer.add( makeNumeric( this.stfGroup, "stfTargetBackground", "Target background:", 0, 1, 2, T.stfTargetBackground ) );

   // --- Language --------------------------------------------------------------
   this.langLabel = new Label( this );
   this.langLabel.text = "Langue / Language :";
   this.langLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
   this.langLabel.toolTip = T.lang;
   this.langCombo = new ComboBox( this );
   this.langCombo.addItem( "English" );
   this.langCombo.addItem( "Français" );
   this.langCombo.currentItem = LANG == "fr" ? 1 : 0;
   this.langCombo.toolTip = T.lang;
   this.langCombo.onItemSelected = function( idx )
   {
      var nl = idx == 1 ? "fr" : "en";
      if ( nl == LANG )
         return;
      LANG = nl;
      saveLanguage( nl );
      self.relaunch = true;
      self.ok();
   };
   var langRow = new HorizontalSizer;
   langRow.spacing = 4;
   langRow.addStretch();
   langRow.add( this.langLabel );
   langRow.add( this.langCombo );

   // --- Buttons ---------------------------------------------------------------
   this.newInstanceButton = new ToolButton( this );
   this.newInstanceButton.icon = this.scaledResource( ":/process-interface/new-instance.png" );
   this.newInstanceButton.setScaledFixedSize( 20, 20 );
   this.newInstanceButton.toolTip = T.newInstance;
   this.newInstanceButton.onMousePress = function()
   {
      this.hasFocus = true;
      saveParameters();
      this.pushed = false;
      this.dialog.newInstance();
   };

   this.resetButton = new PushButton( this );
   this.resetButton.text = L( "Réinitialiser", "Reset" );
   this.resetButton.icon = this.scaledResource( ":/process-interface/reset.png" );
   this.resetButton.toolTip = T.reset;
   this.resetButton.onClick = function()
   {
      resetTP( true );
      self.updateControls();
   };

   this.runButton = new PushButton( this );
   this.runButton.text = L( "Exécuter", "Run" );
   this.runButton.icon = this.scaledResource( ":/icons/ok.png" );
   this.runButton.toolTip = T.run;
   this.runButton.onClick = function()
   {
      try
      {
         buildJobs( TP );
      }
      catch ( e )
      {
         errorBox( nbErrText( e ) );
         return;
      }
      saveSettings();
      self.runRequested = true;
      self.ok();
   };

   this.closeButton = new PushButton( this );
   this.closeButton.text = L( "Fermer", "Close" );
   this.closeButton.icon = this.scaledResource( ":/icons/cancel.png" );
   this.closeButton.onClick = function()
   {
      saveSettings();
      self.cancel();
   };

   var bRow = new HorizontalSizer;
   bRow.spacing = 6;
   bRow.add( this.newInstanceButton );
   bRow.addStretch();
   bRow.add( this.resetButton );
   bRow.add( this.runButton );
   bRow.add( this.closeButton );

   var vs = this.content.sizer;
   vs.add( this.imagesGroup );
   vs.add( this.pipeGroup );
   vs.add( this.gradGroup );
   vs.add( this.mgcGroup );
   vs.add( this.bxtGroup );
   vs.add( this.sxtGroup );
   vs.add( this.nxtGroup );
   vs.add( this.stfGroup );
   vs.addStretch();

   this.sizer = new VerticalSizer;
   this.sizer.margin = 8;
   this.sizer.spacing = 8;
   this.sizer.add( this.helpLabel );
   this.sizer.add( this.scrollBox, 100 );
   this.sizer.add( langRow );
   this.sizer.add( bRow );
   this.userResizable = true;

   this.updateControls();
}

// Resize the scroll viewport to its contents, so the vertical scroll bar
// follows the groups currently shown.
layoutScroll()
{
   var c = this.content;
   c.setMinSize( 1, 1 );
   c.adjustToContents();
   this.contentMinWidth = c.width;
   var h = c.height;
   c.setMinSize( c.width, h );
   var bw = c.width + this.logicalPixelsToPhysical( 24 );
   if ( this.scrollBox.minWidth < bw )
      this.scrollBox.setMinWidth( bw );
   this.updateScrollRange();
}

// Vertical scroll range from the overflow of the content over the viewport;
// the content is stretched to the viewport width so the groups fill it.
updateScrollRange()
{
   if ( !this.content || !this.scrollBox )
      return;
   var vp = this.scrollBox.viewport;
   var c = this.content;
   var w = Math.max( this.contentMinWidth || c.width, vp.width );
   if ( c.width != w )
      c.resize( w, c.height );
   var max = Math.max( 0, c.height - vp.height );
   this.scrollBox.setVerticalScrollRange( 0, max );
   this.scrollBox.pageHeight = vp.height;
   this.scrollBox.lineHeight = this.logicalPixelsToPhysical( 24 );
   var pos = Math.min( this.scrollBox.verticalScrollPosition, max );
   this.scrollBox.verticalScrollPosition = pos;
   c.move( 0, -pos );
}

// Push the settings into the controls.
updateControls()
{
   for ( var k in this.numerics )
      this.numerics[k].setValue( TP[k] );
   for ( var k in this.checks )
      this.checks[k].checked = TP[k];
   for ( var i = 0; i < this.rows.length; ++i )
      this.rows[i].output.text = TP[this.rows[i].channel.outKey];
   this.gradHa.currentItem = TP.gradHa == "GC" ? 1 : 0;
   this.gradO.currentItem = TP.gradO == "MGC" ? 1 : 0;
   var gi = MGC_SCALES.indexOf( Math.round( TP.mgcScale ) );
   if ( gi < 0 )
   {
      gi = MGC_SCALES.indexOf( DEFAULTS.mgcScale );
      TP.mgcScale = DEFAULTS.mgcScale;
   }
   this.mgcScale.currentItem = gi;
   this.spfcQE.currentItem = Math.max( 0, this.qeNames.indexOf( TP.spfcQE ) );
   this.nxtIterations.value = Math.round( TP.nxtIterations );
   this.refresh();
}

// Enable and show the controls according to the settings.
refresh()
{
   var n = this.numerics;

   for ( var i = 0; i < this.rows.length; ++i )
   {
      var r = this.rows[i];
      var on = TP[r.channel.useKey];
      // the Ha image guides the gradient correction even when Ha is not processed
      r.list.enabled = on || ( r.channel.key == "Ha" && TP.gradEnabled );
      r.output.enabled = on;
   }

   var adv = TP.advanced;
   this.gradGroup.visible = adv;
   this.mgcGroup.visible = adv;
   this.bxtGroup.visible = adv;
   this.sxtGroup.visible = adv;
   this.nxtGroup.visible = adv;
   this.stfGroup.visible = adv;

   this.stfGroup.enabled = TP.autoSTF;
   this.gradGroup.enabled = TP.gradEnabled;
   this.mgcGroup.enabled = TP.gradEnabled && ( TP.gradHa == "MGC" || TP.gradO == "MGC" );
   n.mgcEdgeAggressiveness.enabled = TP.mgcEdgeCorrection;
   this.bxtGroup.enabled = TP.bxtEnabled;
   this.sxtGroup.enabled = TP.sxtEnabled;
   this.nxtGroup.enabled = TP.nxtEnabled;

   // BlurXTerminator: Correct Only disables sharpening; Automatic PSF disables PSF Diameter.
   var co = TP.bxtCorrectOnly;
   n.bxtSharpenStars.enabled = !co;
   n.bxtAdjustStarHalos.enabled = !co;
   n.bxtSharpenNonstellar.enabled = !co;
   this.checks.bxtAutoPSF.enabled = !co;
   n.bxtPSFDiameter.enabled = !co && !TP.bxtAutoPSF;

   // NoiseXTerminator: show only the settings used by the selected separation mode.
   var cs = TP.nxtColorSep, fs = TP.nxtFreqSep;
   n.nxtDenoise.visible            = !cs && !fs;
   n.nxtDenoiseIntensity.visible   =  cs && !fs;
   n.nxtDenoiseColor.visible       =  cs && !fs;
   n.nxtDenoiseHF.visible          = !cs &&  fs;
   n.nxtDenoiseLF.visible          = !cs &&  fs;
   n.nxtDenoiseIntensityHF.visible =  cs &&  fs;
   n.nxtDenoiseIntensityLF.visible =  cs &&  fs;
   n.nxtDenoiseColorHF.visible     =  cs &&  fs;
   n.nxtDenoiseColorLF.visible     =  cs &&  fs;
   n.nxtFrequencyScale.visible     =  fs;

   this.layoutScroll();
   this.adjustToContents();
}
};

// ============================================================================
// Entry point
// ============================================================================

function main()
{
   LANG = detectLanguage();
   resetTP( false );
   if ( Parameters.isGlobalTarget || Parameters.isViewTarget )
      loadParameters();
   else
      loadSettings();

   for ( ;; )
   {
      var dialog = new NBDialog;
      dialog.execute();
      if ( dialog.relaunch )
         continue;
      if ( dialog.runRequested )
         try
         {
            runPipeline( TP );
         }
         catch ( e )
         {
            console.criticalln( SCRIPT_TITLE + " : " + nbErrText( e ) );
            console.flush();
         }
      break;
   }
}

main();
