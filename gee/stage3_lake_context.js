// Stage 3 helper: distance to the nearest mapped glacier (GLIMS) and FAO GAUL level-1 area, over the lake-inventory box.
// Exported as a 200 m GeoTIFF and sampled at each lake in Python (src/floodmap/lakes.py), so no lake list has to be
// uploaded to Earth Engine. Area names are as given in FAO GAUL 2015; they say nothing about the status of any territory.
var BOX = ee.Geometry.Rectangle([72.5, 34.5, 77.8, 37.1]);
var SCALE = 200, CRS = 'EPSG:32643';
var glims = ee.FeatureCollection('GLIMS/current').filterBounds(BOX);
var glacier = ee.Image(0).byte().paint(glims, 1);
var distPx = glacier.fastDistanceTransform(256, 'pixels', 'squared_euclidean').sqrt();
var distM = distPx.multiply(SCALE).reproject(CRS, null, SCALE).min(60000).toUint16().rename('dist_to_glacier_m');
var adm = ee.FeatureCollection('FAO/GAUL/2015/level1').filterBounds(BOX);
var admImg = ee.Image(0).int32().paint(adm, 'ADM1_CODE').rename('adm1_code').reproject(CRS, null, SCALE).toInt32();
print('GLIMS outlines in box:', glims.size());
print('Admin areas:', adm.aggregate_array('ADM1_NAME'), adm.aggregate_array('ADM0_NAME'), adm.aggregate_array('ADM1_CODE'));
Map.centerObject(BOX, 7); Map.addLayer(distM, {min: 0, max: 5000}, 'distance to glacier');
Export.image.toDrive({image: distM.addBands(admImg.toUint16().rename('adm1_code')).toInt32(), description: 'gb_lakes_context_200m',
  folder: 'glacial_lakes', region: BOX, scale: SCALE, crs: CRS, maxPixels: 1e9});
Export.table.toDrive({collection: adm.map(function (f) { return ee.Feature(null, {adm1_code: f.get('ADM1_CODE'), adm1: f.get('ADM1_NAME'), adm0: f.get('ADM0_NAME'), disputed: f.get('DISP_AREA')}); }),
  description: 'gb_lakes_adm_codes', folder: 'glacial_lakes', fileFormat: 'CSV'});
