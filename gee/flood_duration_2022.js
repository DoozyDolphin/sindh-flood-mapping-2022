// =====================================================================
// Stage 1b: How long did the 2022 Sindh floods last?
// Runs the Stage 1 flood detection on 12-day windows from July to
// December 2022, then counts how many windows each pixel was flooded.
// Paste into https://code.earthengine.google.com and click Run.
// =====================================================================

// ---------- 1. Settings ----------

var aoi = ee.Geometry.Rectangle([67.2, 26.0, 68.4, 27.4]);  // Dadu / Manchar Lake

var PASS = 'DESCENDING';          // use the SAME value that worked in Stage 1

var BEFORE_START = '2022-05-01';  // dry-season reference
var BEFORE_END   = '2022-06-15';

var SERIES_START = '2022-07-01';  // first window starts here
var WINDOW_DAYS  = 12;            // Sentinel-1 repeat cycle in 2022
var N_WINDOWS    = 15;            // 15 x 12 days = 180 days (to late December)

var DIFF_THRESHOLD  = -3;         // same thresholds as Stage 1
var WATER_THRESHOLD = -16;
var SMOOTH_METERS   = 50;

// ---------- 2. Helpers ----------

function loadS1(start, end) {
  return ee.ImageCollection('COPERNICUS/S1_GRD')
    .filterBounds(aoi)
    .filterDate(start, end)
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
    .filter(ee.Filter.eq('orbitProperties_pass', PASS))
    .select('VV');
}

// A fully masked placeholder, so a window with no images gives
// "no data" instead of an error.
var emptyVV = ee.ImageCollection([
  ee.Image.constant(0).rename('VV').toFloat().updateMask(0)
]);

// Reference image and masks (computed once).
var before = loadS1(BEFORE_START, BEFORE_END).median()
  .focal_median(SMOOTH_METERS, 'circle', 'meters');

var permanentWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
  .select('seasonality').gte(10).unmask(0);

var flatEnough = ee.Terrain.slope(ee.Image('WWF/HydroSHEDS/03VFDEM')).lt(5);

// Flood detection for one window. Returns 1 = flooded, 0 = dry,
// masked = no radar image in that window.
function floodForWindow(i) {
  i = ee.Number(i);
  var start = ee.Date(SERIES_START).advance(i.multiply(WINDOW_DAYS), 'day');
  var end = start.advance(WINDOW_DAYS, 'day');
  var col = loadS1(start, end);

  var after = col.merge(emptyVV).median()
    .focal_median(SMOOTH_METERS, 'circle', 'meters');

  var f = after.subtract(before).lt(DIFF_THRESHOLD)
    .and(after.lt(WATER_THRESHOLD));
  f = f.where(permanentWater, 0).updateMask(flatEnough);

  // Drop isolated specks (fewer than 8 connected flooded pixels).
  var bigEnough = f.selfMask().connectedPixelCount(25).gte(8).unmask(0);
  f = f.and(bigEnough);

  return f.rename('flooded').clip(aoi)
    .set('system:time_start', start.millis())
    .set('label', start.format('d MMM'))
    .set('n_images', col.size());
}

// ---------- 3. Run every window ----------

var windows = ee.List.sequence(0, N_WINDOWS - 1);
var series = ee.ImageCollection.fromImages(windows.map(floodForWindow));

// How many windows was each pixel flooded / actually observed?
var floodedCount = series.map(function (img) { return img.unmask(0); }).sum();
var observedCount = series.map(function (img) {
  return img.mask().rename('flooded');
}).sum();

// Approximate days underwater.
var durationDays = floodedCount.multiply(WINDOW_DAYS).selfMask().clip(aoi);

// ---------- 4. Flooded area over time (chart) ----------

var areaSeries = ee.FeatureCollection(windows.map(function (i) {
  var img = floodForWindow(i);
  var area = img.unmask(0).multiply(ee.Image.pixelArea()).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: aoi,
    scale: 60,            // coarser = faster; fine for a trend chart
    maxPixels: 1e10,
    bestEffort: true
  }).get('flooded');
  return ee.Feature(null, {
    label: img.get('label'),
    area_km2: ee.Number(area).divide(1e6).round(),
    n_images: img.get('n_images')
  });
}));

print(ui.Chart.feature.byFeature(areaSeries, 'label', 'area_km2')
  .setChartType('LineChart')
  .setOptions({
    title: 'Flooded area over time, Dadu / Manchar Lake 2022',
    hAxis: {title: 'Window start date'},
    vAxis: {title: 'Flooded area (km²)'},
    pointSize: 5,
    legend: {position: 'none'}
  }));

print('Images per window (0 = no data):', windows.map(function (i) {
  var start = ee.Date(SERIES_START).advance(ee.Number(i).multiply(WINDOW_DAYS), 'day');
  return loadS1(start, start.advance(WINDOW_DAYS, 'day')).size();
}));

// ---------- 5. Map ----------

Map.centerObject(aoi, 9);
Map.setOptions('SATELLITE');

Map.addLayer(observedCount.clip(aoi), {min: 0, max: N_WINDOWS, palette: ['000000', 'ffffff']},
             'Times observed (check coverage)', false);
Map.addLayer(durationDays,
             {min: WINDOW_DAYS, max: 150,
              palette: ['c6dbef', '6baed6', '2171b5', '08519c', '08306b']},
             'Days underwater (approx.)');
Map.addLayer(ee.FeatureCollection([ee.Feature(aoi)])
  .style({color: 'FF0000', fillColor: '00000000', width: 2}), {}, 'Study area');

print('Map legend: light blue = ~12 days underwater, dark navy = 150+ days.');

// ---------- 6. Export (optional, from the Tasks tab) ----------

Export.image.toDrive({
  image: floodedCount.multiply(WINDOW_DAYS).toByte().clip(aoi),
  description: 'sindh_flood_duration_2022',
  region: aoi,
  scale: 20,
  maxPixels: 1e10
});
