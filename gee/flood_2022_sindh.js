// =====================================================================
// Stage 1: Mapping the 2022 Sindh floods with Sentinel-1 radar
// Paste this into the Google Earth Engine Code Editor:
//   https://code.earthengine.google.com
// Method: before/after change detection (based on the UN-SPIDER
// recommended practice for flood mapping with Sentinel-1).
// =====================================================================

// ---------- 1. Settings you can change ----------

// Study area: Dadu district and Manchar Lake, one of the worst-hit areas.
// Format: [west longitude, south latitude, east longitude, north latitude]
var aoi = ee.Geometry.Rectangle([67.2, 26.0, 68.4, 27.4]);

// Dates: before the monsoon vs. peak flooding.
var BEFORE_START = '2022-05-01';
var BEFORE_END   = '2022-06-15';
var AFTER_START  = '2022-08-25';
var AFTER_END    = '2022-09-15';

// The satellite passes over going north (ASCENDING) or south (DESCENDING).
// Before and after MUST use the same direction, or the images won't match.
// If the "images found" counts printed below are 0, switch this.
var PASS = 'DESCENDING';

// Thresholds (starting points; tune them by looking at the map).
var DIFF_THRESHOLD  = -3;   // got at least 3 dB darker = likely new water
var WATER_THRESHOLD = -16;  // and is dark enough to be water (dB)
var SMOOTH_METERS   = 50;   // reduces radar "speckle" noise

// ---------- 2. Load the radar images ----------

function loadS1(start, end) {
  return ee.ImageCollection('COPERNICUS/S1_GRD')
    .filterBounds(aoi)
    .filterDate(start, end)
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
    .filter(ee.Filter.eq('orbitProperties_pass', PASS))
    .select('VV');
}

var beforeCol = loadS1(BEFORE_START, BEFORE_END);
var afterCol  = loadS1(AFTER_START, AFTER_END);

print('Before images found:', beforeCol.size());
print('After images found:', afterCol.size());

// Combine each period into one image, then smooth out speckle noise.
var before = beforeCol.median().focal_median(SMOOTH_METERS, 'circle', 'meters').clip(aoi);
var after  = afterCol.median().focal_median(SMOOTH_METERS, 'circle', 'meters').clip(aoi);

// ---------- 3. Detect the change ----------

var diff = after.subtract(before);
var flooded = diff.lt(DIFF_THRESHOLD).and(after.lt(WATER_THRESHOLD));

// ---------- 4. Clean up false alarms ----------

// a) Remove water that is there most of the year (rivers, Manchar Lake itself).
//    "seasonality" = number of months per year a pixel is water (JRC dataset).
var permanentWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
  .select('seasonality').gte(10).unmask(0);
flooded = flooded.where(permanentWater, 0);

// b) Remove steep slopes, where radar shadows look like water.
var dem = ee.Image('WWF/HydroSHEDS/03VFDEM');
var slope = ee.Terrain.slope(dem);
flooded = flooded.updateMask(slope.lt(5));

// c) Keep only flooded pixels, then drop tiny isolated specks (noise).
flooded = flooded.selfMask();
var connected = flooded.connectedPixelCount(25);
flooded = flooded.updateMask(connected.gte(8));

// ---------- 5. How much area flooded? ----------

var floodArea = flooded.multiply(ee.Image.pixelArea()).reduceRegion({
  reducer: ee.Reducer.sum(),
  geometry: aoi,
  scale: 30,           // 30 m is faster than the native 10 m, still accurate for totals
  maxPixels: 1e10,
  bestEffort: true
});
print('Flooded area (km²):', ee.Number(floodArea.get('VV')).divide(1e6).round());

// ---------- 6. Show it on the map ----------

Map.centerObject(aoi, 9);
Map.setOptions('SATELLITE');
Map.addLayer(before, {min: -25, max: 0}, 'Radar BEFORE (May-Jun 2022)', false);
Map.addLayer(after,  {min: -25, max: 0}, 'Radar AFTER (late Aug-Sep 2022)', false);
Map.addLayer(flooded, {palette: ['0040FF']}, 'Flooded (new water)');
Map.addLayer(
  ee.Image().byte().paint(ee.FeatureCollection([ee.Feature(aoi)]), 1, 2),
  {palette: ['FF0000']}, 'Study area'
);

// ---------- 7. Export the result (optional) ----------
// Run this from the "Tasks" tab after the script finishes.
Export.image.toDrive({
  image: flooded.unmask(0).toByte(),
  description: 'sindh_flood_2022',
  region: aoi,
  scale: 20,
  maxPixels: 1e10
});
