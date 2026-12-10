// =====================================================================
// Stage 2 prep: export a Sindh radar image for the U-Net, plus the
// Stage 1 threshold map for the SAME dates, so the two can be compared
// pixel by pixel in Colab.
// Paste into https://code.earthengine.google.com, click Run, then start
// the export from the Tasks tab. Output goes to Google Drive.
// =====================================================================

// ---------- 1. Settings ----------

// Comparison area: a 10 m export of the whole Stage 1 box would be ~3.7 GB,
// so this is a smaller box (~50 x 95 km) that still covers Manchar Lake,
// Johi, Dadu, Khairpur Nathan Shah and Mehar. Adjust if you like.
// Format: [west lon, south lat, east lon, north lat]
var COMPARE_AOI = ee.Geometry.Rectangle([67.5, 26.35, 68.0, 27.2]);

var PASS = 'DESCENDING';          // same as Stage 1

// "Before" reference, only used for the threshold method.
var BEFORE_START = '2022-05-01';
var BEFORE_END   = '2022-06-15';

// One 12-day window = one Sentinel-1 repeat cycle in 2022, so each spot
// has about one image. That matches the single-date chips the U-Net is
// trained on. 30 Aug was the peak window in the Stage 1b chart.
var AFTER_START = '2022-08-30';
var AFTER_END   = '2022-09-11';

// Stage 1 thresholds, unchanged.
var DIFF_THRESHOLD  = -3;
var WATER_THRESHOLD = -16;
var SMOOTH_METERS   = 50;

var EXPORT_CRS   = 'EPSG:32642';  // UTM zone 42N: pixels in metres, so area = count x 100 m²
var EXPORT_SCALE = 10;            // Sen1Floods11 chips are 10 m
var NODATA       = -32768;

// ---------- 2. Load radar ----------

function loadS1(start, end) {
  return ee.ImageCollection('COPERNICUS/S1_GRD')
    .filterBounds(COMPARE_AOI)
    .filterDate(start, end)
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VH'))
    .filter(ee.Filter.eq('orbitProperties_pass', PASS))
    .select(['VV', 'VH']);
}

var afterCol = loadS1(AFTER_START, AFTER_END);
print('After images in window:', afterCol.size());
print('Acquisition dates:', afterCol.aggregate_array('system:time_start')
  .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); }).distinct());

// U-Net input: raw (unsmoothed) VV and VH. No speckle filter, because the
// training chips have none.
var afterRaw = afterCol.median();

// ---------- 3. Stage 1 threshold map for the same window ----------

var before = loadS1(BEFORE_START, BEFORE_END).select('VV').median()
  .focal_median(SMOOTH_METERS, 'circle', 'meters');
var afterSmooth = afterRaw.select('VV')
  .focal_median(SMOOTH_METERS, 'circle', 'meters');

var thr = afterSmooth.subtract(before).lt(DIFF_THRESHOLD)
  .and(afterSmooth.lt(WATER_THRESHOLD));

var permanentWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
  .select('seasonality').gte(10).unmask(0);
var steep = ee.Terrain.slope(ee.Image('WWF/HydroSHEDS/03VFDEM')).gte(5);

thr = thr.where(permanentWater, 0).where(steep, 0);
var bigEnough = thr.selfMask().connectedPixelCount(25).gte(8).unmask(0);
thr = thr.and(bigEnough);

// ---------- 4. Stack and export ----------
// Bands: VV_x100, VH_x100 (dB x 100), thr_flood (0/1), perm_water (0/1),
// steep (0/1). Everything as int16 so it fits one file.

var stack = ee.Image.cat([
  afterRaw.select('VV').multiply(100).round().rename('VV_x100'),
  afterRaw.select('VH').multiply(100).round().rename('VH_x100'),
  thr.rename('thr_flood'),
  permanentWater.rename('perm_water'),
  steep.rename('steep')
]).unmask(NODATA).toInt16().clip(COMPARE_AOI);

Map.centerObject(COMPARE_AOI, 9);
Map.setOptions('SATELLITE');
Map.addLayer(afterRaw.select('VV'), {min: -25, max: 0}, 'VV after (U-Net input)', false);
Map.addLayer(thr.selfMask(), {palette: ['0040FF']}, 'Threshold flood (Stage 1 method)');
Map.addLayer(ee.FeatureCollection([ee.Feature(COMPARE_AOI)])
  .style({color: 'FF0000', fillColor: '00000000', width: 2}), {}, 'Comparison area');

Export.image.toDrive({
  image: stack,
  description: 'sindh_unet_input_2022',
  folder: 'flood_stage2',
  region: COMPARE_AOI,
  scale: EXPORT_SCALE,
  crs: EXPORT_CRS,
  maxPixels: 1e10,
  fileDimensions: 10240,          // keeps it as one file (box is ~5,000 x 9,500 px)
  formatOptions: {noData: NODATA}
});
// Expected size: roughly 400-500 MB. Export takes ~10-30 min.
