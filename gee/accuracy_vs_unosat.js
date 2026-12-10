// =====================================================================
// Accuracy check: score the Stage 1 threshold map and the Stage 2 U-Net
// map against UNOSAT's flood map of Sindh (Sentinel-2, 31 Aug 2022).
// Paste into the Code Editor and click Run. Results appear in the Console
// as two tables (takes ~1-3 minutes).
// =====================================================================

// ---------- 1. Settings ----------

var COMPARE_AOI      = ee.Geometry.Rectangle([67.5, 26.35, 68.0, 27.2]);
var COMPARISON_ASSET = 'projects/sage-sunrise-517221-d4/assets/sindh_unet_vs_threshold_2022';
// UNOSAT flood map (S2_20220831_FloodExtent_Sindh), rasterised to 10 m over the box:
// 0 = not flood, 1 = flood, 254 = not analysed by UNOSAT (south of their image edge, ~26.81 N)
var UNOSAT_ASSET     = 'projects/sage-sunrise-517221-d4/assets/UNOSAT_S2_20220831_flood_10m';
var UNOSAT_DATE      = '2022-08-31';   // date of the Sentinel-2 image UNOSAT mapped from
var SCALE            = 30;             // metres; if "Computation timed out", try 50

// ---------- 2. Inputs ----------

var unosat = ee.Image(UNOSAT_ASSET).select(0);

// Comparison map: 1 dry, 2 both flooded, 3 U-Net only, 4 threshold only, 5 permanent water
var comp = ee.Image(COMPARISON_ASSET).select(0);
var threshold = comp.eq(2).or(comp.eq(4));
var unet      = comp.eq(2).or(comp.eq(3));

// 1 = UNOSAT flood water, 0 = not; only where UNOSAT looked
var reference = unosat.eq(1).rename('ref');
var analysed  = unosat.lte(1);

// ---------- 3. Where can we fairly compare? ----------
// Only where (a) UNOSAT analysed, (b) our maps have data, (c) it is not permanent
// water or a steep slope (both our maps exclude those by design), and (d) the
// Sentinel-2 image UNOSAT used was cloud-free (under cloud UNOSAT could not see water).

var permanent = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('seasonality').gte(10).unmask(0);
var steep = ee.Terrain.slope(ee.Image('WWF/HydroSHEDS/03VFDEM')).gte(5);

var s2day = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(COMPARE_AOI)
  .filterDate(UNOSAT_DATE, ee.Date(UNOSAT_DATE).advance(1, 'day'));
print('Sentinel-2 images on the UNOSAT date:', s2day.size());

var clearSky = ee.Image(ee.Algorithms.If(
  s2day.size().gt(0),
  s2day.select('SCL').mosaic().expression('b(0) != 3 && b(0) != 8 && b(0) != 9 && b(0) != 10'),
  ee.Image(1)   // no image found: skip the cloud mask
));

var evalMask = analysed.and(comp.gt(0)).and(comp.neq(5))
  .and(permanent.not()).and(steep.not())
  .and(clearSky)
  .clip(COMPARE_AOI);

var km2 = ee.Image.pixelArea().divide(1e6);

print('Area compared (km², cloud-free, no permanent water or slopes):',
  km2.updateMask(evalMask).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: COMPARE_AOI, scale: SCALE, maxPixels: 1e10, tileScale: 4
  }).getNumber('area').round());

// ---------- 4. Scores ----------

function round3(n) { return ee.Number(n).multiply(1000).round().divide(1000); }

function scores(name, pred) {
  var img = ee.Image.cat([
    km2.updateMask(pred.and(reference)).rename('tp'),          // both say water
    km2.updateMask(pred.and(reference.not())).rename('fp'),    // we say water, UNOSAT doesn't
    km2.updateMask(pred.not().and(reference)).rename('fn')     // UNOSAT says water, we don't
  ]).updateMask(evalMask);
  var s = img.reduceRegion({
    reducer: ee.Reducer.sum(), geometry: COMPARE_AOI, scale: SCALE, maxPixels: 1e10, tileScale: 4
  });
  var tp = ee.Number(s.get('tp')), fp = ee.Number(s.get('fp')), fn = ee.Number(s.get('fn'));
  var precision = tp.divide(tp.add(fp).max(1e-9));
  var recall = tp.divide(tp.add(fn).max(1e-9));
  return ee.Feature(null, {
    method: name,
    our_flood_km2: tp.add(fp).round(),
    unosat_flood_km2: tp.add(fn).round(),
    IoU: round3(tp.divide(tp.add(fp).add(fn).max(1e-9))),
    precision: round3(precision),
    recall: round3(recall),
    F1: round3(precision.multiply(recall).multiply(2).divide(precision.add(recall).max(1e-9)))
  });
}

var scoreTable = ee.FeatureCollection([
  scores('Threshold (Stage 1 method)', threshold),
  scores('U-Net (Stage 2)', unet)
]);
print(ui.Chart.feature.byFeature(scoreTable, 'method',
    ['our_flood_km2', 'unosat_flood_km2', 'IoU', 'precision', 'recall', 'F1'])
  .setChartType('Table')
  .setOptions({title: 'Both maps scored against UNOSAT (31 Aug 2022)'}));

// What share of each category does UNOSAT call water?
function underCategory(name, value) {
  var img = ee.Image.cat([km2.rename('all'), km2.updateMask(reference).rename('wet')])
    .updateMask(comp.eq(value)).updateMask(evalMask);
  var s = img.reduceRegion({
    reducer: ee.Reducer.sum(), geometry: COMPARE_AOI, scale: SCALE, maxPixels: 1e10, tileScale: 4
  });
  var all = ee.Number(s.get('all'));
  return ee.Feature(null, {
    category: name,
    km2_compared: all.round(),
    pct_unosat_water: ee.Number(s.get('wet')).divide(all.max(1e-9)).multiply(100).round()
  });
}

var categoryTable = ee.FeatureCollection([
  underCategory('Both flooded', 2),
  underCategory('U-Net only', 3),
  underCategory('Threshold only', 4),
  underCategory('Dry (both)', 1)
]);
print(ui.Chart.feature.byFeature(categoryTable, 'category', ['km2_compared', 'pct_unosat_water'])
  .setChartType('Table')
  .setOptions({title: 'Share of each comparison category that UNOSAT maps as water'}));

// ---------- 5. Map ----------

Map.centerObject(COMPARE_AOI, 9);
var s2view = s2day.mosaic().clip(COMPARE_AOI);
Map.addLayer(s2view, {bands: ['B12', 'B8', 'B4'], min: 0, max: 3500}, 'Sentinel-2, 31 Aug (false colour)', false);
Map.addLayer(evalMask.not().selfMask(), {palette: ['808080'], opacity: 0.6}, 'Not compared (grey)', false);
Map.addLayer(comp.eq(3).selfMask(), {palette: ['e66101']}, 'U-Net only (orange)', false);
Map.addLayer(threshold.selfMask(), {palette: ['1f4e9c']}, 'Threshold flood (blue)', false);
Map.addLayer(reference.selfMask(), {palette: ['00e5ff']}, 'UNOSAT flood, 31 Aug (cyan)');
Map.addLayer(unosat.eq(254).selfMask(), {palette: ['000000'], opacity: 0.35}, 'Not analysed by UNOSAT (dark)');
Map.addLayer(ee.FeatureCollection([ee.Feature(COMPARE_AOI)])
  .style({color: 'FF0000', fillColor: '00000000', width: 2}), {}, 'Comparison area');

// Reading the scores (same as in Stage 2):
// IoU = overlap / combined area; precision = how often "flooded" is right;
// recall = how much of UNOSAT's flood we found.
// UNOSAT is an expert map from an optical image, not field-checked ground truth,
// and its date (31 Aug) is one day after the start of our radar window.
