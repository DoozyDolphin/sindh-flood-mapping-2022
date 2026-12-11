// =====================================================================
// Stage 4 (first pass): who and what was in the 2022 flood water?
// Combines the Stage 1b flood windows (15 x 12 days, Jul-Dec 2022, same
// change-detection rules) with population (WorldPop 2020, 100 m) and built-up
// surface (GHSL 2020, 100 m), per district (FAO GAUL level 2).
// Exports two CSVs to Drive/flood_exposure:
//   exposure_by_window: people and built-up km2 in flooded pixels, per window and district
//   exposure_by_duration: people whose 100 m cell was flooded in >= 1, 3, 5, 8 windows
// A first estimate: residential exposure, not displacement or casualties.
// =====================================================================

var aoi = ee.Geometry.Rectangle([67.2, 26.0, 68.4, 27.4]);
var PASS = 'DESCENDING', BEFORE_START = '2022-05-01', BEFORE_END = '2022-06-15';
var SERIES_START = '2022-07-01', WINDOW_DAYS = 12, N_WINDOWS = 15;
var DIFF_THRESHOLD = -3, WATER_THRESHOLD = -16, SMOOTH_METERS = 50;

function loadS1(start, end) {
  return ee.ImageCollection('COPERNICUS/S1_GRD').filterBounds(aoi).filterDate(start, end)
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
    .filter(ee.Filter.eq('orbitProperties_pass', PASS)).select('VV');
}
var emptyVV = ee.ImageCollection([ee.Image.constant(0).rename('VV').toFloat().updateMask(0)]);
// Pin the composites to Sentinel-1's UTM 10 m grid so smoothing and the 8-pixel minimum behave as in Stage 1.
var S1_PROJ = ee.Projection('EPSG:32642').atScale(10);
var before = loadS1(BEFORE_START, BEFORE_END).median().setDefaultProjection(S1_PROJ).focal_median(SMOOTH_METERS, 'circle', 'meters');
var permanentWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('seasonality').gte(10).unmask(0);
var flatEnough = ee.Terrain.slope(ee.Image('WWF/HydroSHEDS/03VFDEM')).lt(5);
function floodForWindow(i) {
  i = ee.Number(i);
  var start = ee.Date(SERIES_START).advance(i.multiply(WINDOW_DAYS), 'day');
  var after = loadS1(start, start.advance(WINDOW_DAYS, 'day')).merge(emptyVV).median().setDefaultProjection(S1_PROJ)
    .focal_median(SMOOTH_METERS, 'circle', 'meters');
  var f = after.subtract(before).lt(DIFF_THRESHOLD).and(after.lt(WATER_THRESHOLD));
  f = f.where(permanentWater, 0).updateMask(flatEnough);
  var big = f.selfMask().connectedPixelCount(25).gte(8).unmask(0);
  return f.and(big).unmask(0).rename('flood').set('start', start.format('YYYY-MM-dd'));
}

var pop = ee.ImageCollection('WorldPop/GP/100m/pop').filter(ee.Filter.eq('country', 'PAK'))
  .filter(ee.Filter.eq('year', 2020)).first().select('population');
var built = ee.Image('JRC/GHSL/P2023A/GHS_BUILT_S/2020').select('built_surface');      // m2 per 100 m cell
var proj = pop.projection();
var districts = ee.FeatureCollection('FAO/GAUL/2015/level2').filterBounds(aoi)
  .map(function (f) { return f.setGeometry(f.geometry().intersection(aoi, 100)).set('district', f.get('ADM2_NAME')); });

// flooded share of each 100 m population cell
function floodShare(img) {
  return img.toFloat().reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 1024}).reproject(proj);
}

var windows = ee.List.sequence(0, N_WINDOWS - 1);
var byWindow = ee.FeatureCollection(windows.map(function (i) {
  var fl = floodForWindow(i), share = floodShare(fl);
  var img = ee.Image.cat([pop.multiply(share).rename('people'), built.multiply(share).divide(1e6).rename('built_km2'),
                          share.multiply(ee.Image.pixelArea()).divide(1e6).rename('flood_km2')]);
  return img.reduceRegions({collection: districts, reducer: ee.Reducer.sum(), crs: proj, scale: 100, tileScale: 8})
    .map(function (f) { return f.set({window: i, start: fl.get('start')}); });
})).flatten();

// duration: number of windows each 100 m cell was (at least half) flooded
var count = ee.ImageCollection(windows.map(function (i) { return floodShare(floodForWindow(i)).gte(0.5); })).sum().rename('n');
var durImg = ee.Image.cat([1, 3, 5, 8].map(function (k) {
  return pop.updateMask(count.gte(k)).unmask(0).rename('people_ge' + k + '_windows');
}));
var byDuration = durImg.reduceRegions({collection: districts, reducer: ee.Reducer.sum(), crs: proj, scale: 100, tileScale: 8});

print('Districts in the study area:', districts.aggregate_array('district'));
Export.table.toDrive({collection: byWindow, description: 'exposure_by_window_2022', folder: 'flood_exposure', fileFormat: 'CSV',
  selectors: ['district', 'window', 'start', 'people', 'built_km2', 'flood_km2']});
Export.table.toDrive({collection: byDuration, description: 'exposure_by_duration_2022', folder: 'flood_exposure', fileFormat: 'CSV',
  selectors: ['district', 'people_ge1_windows', 'people_ge3_windows', 'people_ge5_windows', 'people_ge8_windows']});
Map.centerObject(aoi, 9);
Map.addLayer(count.selfMask(), {min: 1, max: 15, palette: ['c6dbef', '6baed6', '2171b5', '08306b']}, 'Windows flooded (of 15)');
