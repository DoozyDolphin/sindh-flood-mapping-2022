// =====================================================================
// Stage 2 check, in numbers: what does Sentinel-2 see under each
// category of the U-Net vs. threshold comparison map?
// For each category it reports the % of area that Sentinel-2 classes as
// water, vegetation or bare land. Paste into the Code Editor and click Run.
// The result table appears in the Console (takes ~1-3 minutes).
// =====================================================================

// ---------- 1. Settings ----------

var COMPARE_AOI = ee.Geometry.Rectangle([67.5, 26.35, 68.0, 27.2]);
var COMPARISON_ASSET = 'projects/sage-sunrise-517221-d4/assets/sindh_unet_vs_threshold_2022';

var S2_START  = '2022-08-30';
var S2_END    = '2022-09-30';
var MAX_CLOUD = 40;

// Sentinel-2 class rules (standard indices):
// MNDWI = (green - SWIR) / (green + SWIR); above 0 = water
// NDVI  = (NIR - red) / (NIR + red); above 0.4 = green vegetation
var MNDWI_WATER = 0;
var NDVI_VEG    = 0.4;

var SCALE = 30;   // metres; if you get "Computation timed out", try 50

// Three rough zones drawn from the comparison map (yellow outlines on the map).
// Move them if they don't sit where you expect.
var ZONES = {
  'West edge (foothills)': ee.Geometry.Rectangle([67.50, 26.55, 67.555, 26.95]),
  'Indus riverbed':        ee.Geometry.Rectangle([67.83, 26.35, 68.00, 26.88]),
  'Centre (crops/ponds)':  ee.Geometry.Rectangle([67.65, 26.85, 67.85, 27.12])
};

// ---------- 2. Sentinel-2 composite and classes ----------

function maskClouds(img) {
  var scl = img.select('SCL');
  var cloudy = scl.eq(3).or(scl.eq(8)).or(scl.eq(9)).or(scl.eq(10));
  return img.updateMask(cloudy.not());
}

var clear = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(COMPARE_AOI)
  .filterDate(S2_START, S2_END)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', MAX_CLOUD))
  .map(maskClouds)
  .median()
  .clip(COMPARE_AOI);

var mndwi = clear.normalizedDifference(['B3', 'B11']);
var ndvi  = clear.normalizedDifference(['B8', 'B4']);

// 1 = water, 2 = vegetation, 3 = bare / other, 0 = no clear Sentinel-2 view (cloud)
var s2class = ee.Image(3)
  .where(ndvi.gt(NDVI_VEG), 2)
  .where(mndwi.gt(MNDWI_WATER), 1)
  .updateMask(clear.select('B3').mask())
  .unmask(0)
  .rename('s2class')
  .clip(COMPARE_AOI);

// Comparison map values: 1 dry, 2 both flooded, 3 U-Net only, 4 threshold only, 5 permanent water
var comp = ee.Image(COMPARISON_ASSET).select(0);

// ---------- 3. Breakdown ----------

function breakdown(name, categoryValue, region) {
  var img = ee.Image.pixelArea().divide(1e6).rename('km2')
    .addBands(s2class)
    .updateMask(comp.eq(categoryValue));
  var res = img.reduceRegion({
    reducer: ee.Reducer.sum().group({groupField: 1, groupName: 's2class'}),
    geometry: region, scale: SCALE, maxPixels: 1e10, tileScale: 4
  });
  // turn [{s2class: 1, sum: 12.3}, ...] into {'1': 12.3, ...}
  var dict = ee.Dictionary(ee.List(res.get('groups')).iterate(function (g, acc) {
    g = ee.Dictionary(g);
    return ee.Dictionary(acc).set(ee.Number(g.get('s2class')).toInt().format('%d'), g.get('sum'));
  }, ee.Dictionary({})));
  var km = function (k) { return ee.Number(dict.get(k, 0)); };
  var total = km('0').add(km('1')).add(km('2')).add(km('3'));
  var seen = total.subtract(km('0'));                       // area with a clear Sentinel-2 view
  var pct = function (k) { return km(k).divide(seen.max(1e-9)).multiply(100).round(); };
  return ee.Feature(null, {
    category: name,
    km2: total.round(),
    km2_clear_view: seen.round(),
    pct_water: pct('1'),
    pct_vegetation: pct('2'),
    pct_bare: pct('3')
  });
}

var rows = [
  // Sanity checks first: "both flooded" should be mostly water, "dry" mostly not.
  breakdown('Both flooded (whole box)', 2, COMPARE_AOI),
  breakdown('Dry (whole box)', 1, COMPARE_AOI),
  breakdown('Threshold only (whole box)', 4, COMPARE_AOI),
  // The question: what is under the U-Net-only areas?
  breakdown('U-Net only (whole box)', 3, COMPARE_AOI)
];
Object.keys(ZONES).forEach(function (z) {
  rows.push(breakdown('U-Net only: ' + z, 3, ZONES[z]));
});
var table = ee.FeatureCollection(rows);

print(ui.Chart.feature.byFeature(table, 'category',
    ['km2', 'km2_clear_view', 'pct_water', 'pct_vegetation', 'pct_bare'])
  .setChartType('Table')
  .setOptions({title: 'What Sentinel-2 sees under each category (% of clear-view area)'}));

// ---------- 4. Map (for checking the zones) ----------

Map.centerObject(COMPARE_AOI, 9);
Map.addLayer(clear, {bands: ['B12', 'B8', 'B4'], min: 0, max: 3500}, 'Sentinel-2 false colour');
Map.addLayer(s2class.selfMask(), {min: 1, max: 3, palette: ['1f78b4', '33a02c', 'd8b365']},
             'Sentinel-2 class (blue water / green veg / tan bare)', false);
Map.addLayer(comp.eq(3).selfMask(), {palette: ['e66101']}, 'U-Net only (orange)');
Object.keys(ZONES).forEach(function (z) {
  Map.addLayer(ee.FeatureCollection([ee.Feature(ZONES[z])])
    .style({color: 'FFFF00', fillColor: '00000000', width: 2}), {}, 'Zone: ' + z);
});

// How to read the table:
// - pct_water high  -> Sentinel-2 agrees it is water (U-Net right there).
// - pct_bare high   -> dry land: U-Net false alarm.
// - pct_vegetation  -> crops: either a false alarm or water hidden under crops
//                      (Sentinel-2 can't see that either).
// Caveats: Sentinel-2 blends September, while water was receding, so some
// real water at radar time may now show as bare/wet soil; muddy water can
// fall below the MNDWI cut-off. Treat these as estimates, not final accuracy.
