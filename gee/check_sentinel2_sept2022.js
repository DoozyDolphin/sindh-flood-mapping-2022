// =====================================================================
// Stage 2 check: look at the flood with your own eyes in Sentinel-2
// (a normal camera satellite), to judge the "U-Net only" (orange) areas.
// Paste into https://code.earthengine.google.com and click Run.
// =====================================================================

// ---------- 1. Settings ----------

var COMPARE_AOI = ee.Geometry.Rectangle([67.5, 26.35, 68.0, 27.2]);  // same box as the export

// Sentinel-2 dates. Monsoon clouds are common, so we look across a few weeks.
var S2_START  = '2022-08-30';
var S2_END    = '2022-09-30';
var MAX_CLOUD = 40;            // skip images more than 40% cloudy

// Optional: one clear date from the printed list (e.g. '2022-09-13').
// Leave '' to blend all clear pixels from the whole period.
var SINGLE_DATE = '';

// Optional: the comparison map from Colab, uploaded as an Earth Engine asset.
// How: download sindh_unet_vs_threshold_2022.tif from Drive/flood_stage2,
// then Assets tab (left) > NEW > GeoTIFF > select the file > Upload.
// When the upload task finishes, click the asset and copy its ID here,
// e.g. 'projects/your-project-id/assets/sindh_unet_vs_threshold_2022'.
var COMPARISON_ASSET = 'projects/sage-sunrise-517221-d4/assets/sindh_unet_vs_threshold_2022';

// ---------- 2. Sentinel-2 images ----------

var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(COMPARE_AOI)
  .filterDate(S2_START, S2_END)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', MAX_CLOUD));

// List of images found, so you can pick a clear date for SINGLE_DATE.
print('Sentinel-2 images (date, % cloud):', s2.map(function (img) {
  return ee.Feature(null, {
    date: img.date().format('YYYY-MM-dd'),
    cloud_pct: ee.Number(img.get('CLOUDY_PIXEL_PERCENTAGE')).round()
  });
}));

if (SINGLE_DATE !== '') {
  s2 = s2.filterDate(SINGLE_DATE, ee.Date(SINGLE_DATE).advance(1, 'day'));
}

// Hide clouds and cloud shadows using the Scene Classification band (SCL):
// 3 = cloud shadow, 8/9 = cloud, 10 = thin cirrus.
function maskClouds(img) {
  var scl = img.select('SCL');
  var cloudy = scl.eq(3).or(scl.eq(8)).or(scl.eq(9)).or(scl.eq(10));
  return img.updateMask(cloudy.not());
}
var clear = s2.map(maskClouds).median().clip(COMPARE_AOI);

// ---------- 3. Map ----------

Map.centerObject(COMPARE_AOI, 9);

// True colour: what your eye would see. Flood water is brown or dark.
Map.addLayer(clear, {bands: ['B4', 'B3', 'B2'], min: 0, max: 3000}, 'Sentinel-2 true colour', false);

// False colour (SWIR / NIR / red): the best view for water.
// Water = black or very dark blue; green vegetation = bright green;
// bare dry soil and sand = pink or brown. Wet soil is darker but not black.
Map.addLayer(clear, {bands: ['B12', 'B8', 'B4'], min: 0, max: 3500},
             'Sentinel-2 false colour (water = black)');

if (COMPARISON_ASSET !== '') {
  // Values: 2 = both flooded, 3 = U-Net only, 4 = threshold only, 5 = permanent water
  var comp = ee.Image(COMPARISON_ASSET);
  Map.addLayer(comp.eq(2).selfMask(), {palette: ['1f4e9c']}, 'Both flooded (blue)', false);
  Map.addLayer(comp.eq(4).selfMask(), {palette: ['5ab4ac']}, 'Threshold only (green)', false);
  Map.addLayer(comp.eq(3).selfMask(), {palette: ['e66101']}, 'U-Net only (orange)');
}

Map.addLayer(ee.FeatureCollection([ee.Feature(COMPARE_AOI)])
  .style({color: 'FF0000', fillColor: '00000000', width: 2}), {}, 'Comparison area');

// How to check: switch the orange layer on and off over the false-colour layer.
// Orange over black = the U-Net was right (real water the threshold missed).
// Orange over pink/brown/green = a U-Net false alarm.
// Note: Sentinel-2 dates differ from the radar dates (30 Aug - 11 Sep),
// and water levels changed over time, so small differences at the edges are expected.
