import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import {
  extractOrderedStops,
  extractRoutePolylines,
  getNextStop,
  getRefId,
} from '../utils/mapGeometry';

function buildLeafletHtml() {
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #E2E8F0; }
    .stop-pin {
      background: #0F172A;
      color: #FFFFFF;
      border: 2px solid #FACC15;
      border-radius: 999px;
      width: 26px;
      height: 26px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: sans-serif;
      font-size: 12px;
      font-weight: 800;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35);
    }
    .driver-pin {
      background: #16A34A;
      border: 3px solid #FFFFFF;
      border-radius: 999px;
      width: 18px;
      height: 18px;
      box-shadow: 0 0 0 4px rgba(22, 163, 74, 0.35), 0 2px 6px rgba(0,0,0,0.4);
    }
    .popup-title { font-weight: 800; font-size: 13px; color: #0F172A; margin-bottom: 2px; }
    .popup-meta { font-size: 12px; color: #334155; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map', { zoomControl: true, attributionControl: false }).setView([22.7196, 75.8577], 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    var routeLayer = L.layerGroup().addTo(map);
    var stopsLayer = L.layerGroup().addTo(map);
    var driverMarker = null;
    var lastBounds = null;

    function esc(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    window.updateRouteData = function(payload) {
      routeLayer.clearLayers();
      stopsLayer.clearLayers();

      var allPoints = [];

      if (Array.isArray(payload.polylines)) {
        payload.polylines.forEach(function(seg) {
          if (!Array.isArray(seg) || seg.length < 2) return;
          seg.forEach(function(pt) { allPoints.push(pt); });
          L.polyline(seg, {
            color: payload.isDashedFallback ? '#D97706' : '#2563EB',
            weight: 5,
            opacity: 0.9,
            dashArray: payload.isDashedFallback ? '8, 8' : null
          }).addTo(routeLayer);
        });
      }

      if (Array.isArray(payload.stops)) {
        payload.stops.forEach(function(stop) {
          if (!Array.isArray(stop.latLng)) return;
          allPoints.push(stop.latLng);
          var icon = L.divIcon({
            className: '',
            html: '<div class="stop-pin">' + esc(stop.stopOrder) + '</div>',
            iconSize: [26, 26],
            iconAnchor: [13, 13]
          });
          var lines = ['<div class="popup-title">#' + esc(stop.stopOrder) + ' ' + esc(stop.name) + '</div>'];
          if (stop.landmark) {
            lines.push('<div class="popup-meta">Landmark: ' + esc(stop.landmark) + '</div>');
          }
          if (stop.plannedTime) {
            lines.push('<div class="popup-meta">Planned: ' + esc(stop.plannedTime) + '</div>');
          }
          L.marker(stop.latLng, { icon: icon }).bindPopup(lines.join('')).addTo(stopsLayer);
        });
      }

      if (allPoints.length > 0) {
        lastBounds = L.latLngBounds(allPoints);
        if (payload.shouldFit) {
          map.fitBounds(lastBounds, { padding: [28, 28], maxZoom: 16 });
        }
      } else {
        lastBounds = null;
      }
    };

    window.updateDriverPosition = function(coords) {
      if (!Array.isArray(coords) || coords.length < 2) {
        if (driverMarker) {
          map.removeLayer(driverMarker);
          driverMarker = null;
        }
        return;
      }
      if (!driverMarker) {
        var icon = L.divIcon({
          className: '',
          html: '<div class="driver-pin"></div>',
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        });
        driverMarker = L.marker(coords, { icon: icon, zIndexOffset: 1000 }).addTo(map);
      } else {
        driverMarker.setLatLng(coords);
      }
    };

    window.recenterMap = function() {
      var points = [];
      if (lastBounds) {
        points.push(lastBounds.getSouthWest(), lastBounds.getNorthEast());
      }
      if (driverMarker) {
        points.push(driverMarker.getLatLng());
      }
      if (points.length > 0) {
        map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 16 });
      }
    };
  </script>
</body>
</html>`;
}

export default function RouteMapPreview({ route, activeTripId, driverCoords }) {
  const webViewRef = useRef(null);
  const [collapsed, setCollapsed] = useState(false);
  const [webReady, setWebReady] = useState(false);
  const lastFittedKeyRef = useRef(null);

  const html = useMemo(() => buildLeafletHtml(), []);
  const orderedStops = useMemo(() => extractOrderedStops(route), [route]);
  const { polylines, isDashedFallback } = useMemo(
    () => extractRoutePolylines(route, orderedStops),
    [route, orderedStops]
  );
  const nextStop = useMemo(
    () => getNextStop(orderedStops, driverCoords),
    [orderedStops, driverCoords]
  );

  const hasMapGeometry =
    polylines.length > 0 || orderedStops.some((s) => Array.isArray(s.latLng));

  const routeKey = `${getRefId(route) || 'none'}:${activeTripId || 'preview'}`;

  useEffect(() => {
    if (!webReady || collapsed || !webViewRef.current) return;

    const shouldFit = lastFittedKeyRef.current !== routeKey;
    if (shouldFit) {
      lastFittedKeyRef.current = routeKey;
    }

    const payload = {
      polylines,
      isDashedFallback,
      stops: orderedStops,
      shouldFit,
    };

    webViewRef.current.injectJavaScript(
      `window.updateRouteData && window.updateRouteData(${JSON.stringify(payload)}); true;`
    );
  }, [webReady, collapsed, routeKey, polylines, isDashedFallback, orderedStops]);

  useEffect(() => {
    if (!webReady || collapsed || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(
      `window.updateDriverPosition && window.updateDriverPosition(${JSON.stringify(
        driverCoords || null
      )}); true;`
    );
  }, [webReady, collapsed, driverCoords]);

  const handleRecenter = () => {
    if (collapsed) {
      setCollapsed(false);
      return;
    }
    if (webReady && webViewRef.current) {
      webViewRef.current.injectJavaScript(
        'window.recenterMap && window.recenterMap(); true;'
      );
    }
  };

  if (!route) return null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Route Map</Text>
          <Text style={styles.subtitle}>
            {orderedStops.length} {orderedStops.length === 1 ? 'stop' : 'stops'}
            {isDashedFallback && polylines.length > 0 ? ' • Stop-to-stop line' : ''}
          </Text>
        </View>
        <View style={styles.actions}>
          {hasMapGeometry && !collapsed ? (
            <TouchableOpacity style={styles.actionBtn} onPress={handleRecenter}>
              <Text style={styles.actionBtnText}>Re-center</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => setCollapsed((prev) => !prev)}
          >
            <Text style={styles.actionBtnText}>{collapsed ? 'Show Map' : 'Hide'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {nextStop ? (
        <View style={styles.nextStopCard}>
          <View style={styles.nextBadge}>
            <Text style={styles.nextBadgeText}>NEXT STOP #{nextStop.stopOrder}</Text>
          </View>
          <View style={styles.nextStopInfo}>
            <Text style={styles.nextStopName} numberOfLines={1}>
              {nextStop.name}
            </Text>
            {nextStop.plannedTime || nextStop.landmark ? (
              <Text style={styles.nextStopMeta} numberOfLines={1}>
                {[
                  nextStop.plannedTime ? `Planned: ${nextStop.plannedTime}` : '',
                  nextStop.landmark || '',
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {!collapsed ? (
        hasMapGeometry ? (
          <View style={styles.mapWrap}>
            <WebView
              ref={webViewRef}
              source={{ html }}
              style={styles.webview}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              nestedScrollEnabled
              onLoadEnd={() => {
                setWebReady(true);
                lastFittedKeyRef.current = null;
              }}
            />
          </View>
        ) : (
          <View style={styles.emptyMap}>
            <Text style={styles.emptyMapText}>
              No stop coordinates or route geometry available for this route yet.
            </Text>
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
    marginBottom: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionBtnText: {
    color: '#FACC15',
    fontSize: 12,
    fontWeight: '700',
  },
  nextStopCard: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  nextBadge: {
    backgroundColor: '#FACC15',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  nextBadgeText: {
    color: '#0F172A',
    fontSize: 11,
    fontWeight: '900',
  },
  nextStopInfo: {
    flex: 1,
  },
  nextStopName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  nextStopMeta: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 2,
  },
  mapWrap: {
    height: 270,
    borderRadius: 10,
    overflow: 'hidden',
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  webview: {
    flex: 1,
    backgroundColor: '#E2E8F0',
  },
  emptyMap: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 16,
    marginTop: 10,
    alignItems: 'center',
  },
  emptyMapText: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
  },
});
