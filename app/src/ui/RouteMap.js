import MapView, { Polyline, Marker } from 'react-native-maps';
import { View, StyleSheet } from 'react-native';
import { C } from './theme';

/** Recorded route on Apple Maps (dark), zoomed to fit. points/markers: [{lat, lon}] */
export default function RouteMap({ points, markers = [] }) {
  const coords = points.map((p) => ({ latitude: p.lat, longitude: p.lon }));
  const lats = coords.map((c) => c.latitude);
  const lons = coords.map((c) => c.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const region = {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.003),
    longitudeDelta: Math.max((maxLon - minLon) * 1.4, 0.003),
  };

  return (
    <MapView style={StyleSheet.absoluteFill} initialRegion={region} userInterfaceStyle="dark"
      showsPointsOfInterest={false} pitchEnabled={false}>
      <Polyline coordinates={coords} strokeColor={C.text} strokeWidth={4} lineJoin="round" lineCap="round" />
      <Marker coordinate={coords[0]} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
        <View style={[styles.dot, { backgroundColor: C.ok }]} />
      </Marker>
      <Marker coordinate={coords[coords.length - 1]} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
        <View style={[styles.dot, { backgroundColor: C.text }]} />
      </Marker>
      {markers.map((m) => (
        <Marker key={m.id} coordinate={{ latitude: m.lat, longitude: m.lon }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
          <View style={styles.marker} />
        </Marker>
      ))}
    </MapView>
  );
}

const styles = StyleSheet.create({
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: C.bg },
  marker: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.danger, borderWidth: 2, borderColor: C.bg },
});
