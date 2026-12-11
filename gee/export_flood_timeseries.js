// =====================================================================
// Export the 2022 flood time series (15 x 12-day windows, Jul-Dec) as one
// GeoTIFF, plus the exact flooded area per window as a CSV, for the
// animation and figures. Same method as flood_duration_2022.js.
// Paste into the Code Editor, click Run, then start BOTH tasks in the Tasks tab.
// =====================================================================

// ---------- 1. Settings (same as Stage 1b) ----------

var aoi = ee.Geometry.Rectangle([67.2, 26.0, 68.4, 27.4]);
var PASS = 'DESCENDING';
var BEFORE_START = '2022-05-01';
var BEFORE_END   = '2022-06-15';
var SERIES_START = '2022-07-01';
var WINDOW_DAYS  = 12;
var N_WINDOWS    = 15;
var DIFF_THRESHOLD  = -3;
var WATER_THRESHOLD = -16;
var SMOOTH_METERS   = 50;

var EXPORT_SCALE = 50;            // 50 m is plenty for an animation and keeps the file small
var EXPORT_CRS   = 'EPSG:32642';  // UTM 42N

// ---------- 2. Same detection as Stage 1b ----------

function loadS1(start, end) {
  return ee.ImageCollection('COPERNICUS/S1_GRD')
    .filterBounds(aoi)
    .filterDate(start, end)
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
    .filter(ee.Filter.eq('orbitProperties_pass', PASS))
    .select('VV');
}

var emptyVV = ee.ImageCollection([ee.Image.constant(0).rename('VV').toFloat().updateMask(0)]);

var before = loadS1(BEFORE_START, BEFORE_END).median()
  .focal_median(SMOOTH_METERS, 'circle', 'meters');
var permanentWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
  .select('seasonality').gte(10).unmask(0);
var flatEnough = ee.Terrain.slope(ee.Image('WWF/HydroSHEDS/03VFDEM')).lt(5);

function floodForWindow(i) {
  i = ee.Number(i);
  var start = ee.Date(SERIES_START).advance(i.multiply(WINDOW_DAYS), 'day');
  var col = loadS1(start, start.advance(WINDOW_DAYS, 'day'));
  var after = col.merge(emptyVV).median().focal_median(SMOOTH_METERS, 'circle', 'meters');
  var f = after.subtract(before).lt(DIFF_THRESHOLD).and(after.lt(WATER_THRESHOLD));
  f = f.where(permanentWater, 0).updateMask(flatEnough);
  var bigEnough = f.selfMask().connectedPixelCount(25).gte(8).unmask(0);
  return f.and(bigEnough).clip(aoi)
    .set('start', start.format('YYYY-MM-dd'))
    .set('n_images', col.size());
}

var windows = ee.List.sequence(0, N_WINDOWS - 1);

// ---------- 3. One GeoTIFF: backdrop + permanent water + 15 flood bands ----------
// Band 'pre_vv': pre-event VV, -25..0 dB scaled to 0..250 (grey radar backdrop)
// Band 'perm': JRC permanent water (1)
// Bands 'w00'..'w14': 1 = flooded, 0 = dry, 255 = no radar image in that window

var backdrop = loadS1(BEFORE_START, BEFORE_END).median()
  .unitScale(-25, 0).clamp(0, 1).multiply(250).byte().rename('pre_vv');

var floodBands = ee.ImageCollection.fromImages(windows.map(function (i) {
  return floodForWindow(i).unmask(255).byte();
})).toBands().rename(windows.map(function (i) {
  return ee.String('w').cat(ee.Number(i).format('%02d'));
}));

var stack = ee.Image.cat([backdrop, permanentWater.rename('perm').byte(), floodBands])
  .unmask(255).byte().clip(aoi);

Export.image.toDrive({
  image: stack,
  description: 'sindh_flood_timeseries_2022',
  folder: 'flood_stage2',
  region: aoi,
  scale: EXPORT_SCALE,
  crs: EXPORT_CRS,
  maxPixels: 1e10
});

// ---------- 4. CSV: exact flooded area per window (replaces reading the chart by eye) ----------

var areas = ee.FeatureCollection(windows.map(function (i) {
  var img = floodForWindow(i);
  // Measured at the native 10 m in UTM. (The first version used scale 30 with bestEffort, which drops more small
  // patches through the 8-pixel minimum and can silently coarsen further; it read 2-11% low. See notes/stage4.md.)
  var area = img.unmask(0).multiply(ee.Image.pixelArea()).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: 10, crs: 'EPSG:32642', maxPixels: 1e13, tileScale: 4
  }).values().get(0);
  return ee.Feature(null, {
    window: i,
    start: img.get('start'),
    n_images: img.get('n_images'),
    area_km2: ee.Number(area).divide(1e6)
  });
}));

Export.table.toDrive({
  collection: areas,
  description: 'sindh_flood_area_by_window_2022',
  folder: 'flood_stage2',
  fileFormat: 'CSV',
  selectors: ['window', 'start', 'n_images', 'area_km2']
});

Map.centerObject(aoi, 9);
Map.addLayer(backdrop, {min: 0, max: 250}, 'Pre-event VV (backdrop)');
Map.addLayer(floodForWindow(5).selfMask(), {palette: ['00e5ff']}, 'Flood, window 6 (30 Aug)');
print('Two export tasks are ready in the Tasks tab: start both.');
