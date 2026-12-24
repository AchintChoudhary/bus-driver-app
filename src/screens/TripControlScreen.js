import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  endTrip,
  getActiveTrips,
  getBuses,
  getRoutes,
  startTrip,
} from '../api/client';
import BatteryOptimizationModal from '../components/BatteryOptimizationModal';
import RouteMapPreview from '../components/RouteMapPreview';
import { getRefId } from '../utils/mapGeometry';
import {
  clearSession,
  getActiveTrip,
  saveActiveTrip,
} from '../services/authStorage';
import {
  resetTelemetry,
  startBackgroundTracking,
  stopBackgroundTracking,
  subscribeTelemetry,
} from '../services/locationTask';
import {
  connectSocket,
  disconnectSocket,
  subscribeConnectionStatus,
} from '../services/socketService';

function formatElapsed(startedAt) {
  if (!startedAt) return '00:00';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function getId(item) {
  return item?.id || item?._id;
}

export default function TripControlScreen({ token, user, onSignOut }) {
  const [routes, setRoutes] = useState([]);
  const [buses, setBuses] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [selectedBusId, setSelectedBusId] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);

  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [elapsedText, setElapsedText] = useState('00:00');
  const [connectionStatus, setConnectionStatus] = useState('offline');
  const [telemetry, setTelemetry] = useState({
    pingCount: 0,
    lastCoords: null,
    lastSpeedKmh: 0,
    lastSentAt: null,
    lastError: null,
  });
  const [batteryModalVisible, setBatteryModalVisible] = useState(false);

  const loadInitialData = useCallback(async () => {
    setLoadingData(true);
    setErrorMessage('');
    try {
      const [routesRes, busesRes, activeRes, storedTrip] = await Promise.all([
        getRoutes(token),
        getBuses(token),
        getActiveTrips(token),
        getActiveTrip(),
      ]);

      const fetchedRoutes = routesRes?.routes || [];
      const fetchedBuses = (busesRes?.buses || []).filter((b) => b.isActive !== false);
      setRoutes(fetchedRoutes);
      setBuses(fetchedBuses);

      const serverActiveTrip = (activeRes?.trips || []).find(
        (t) => t.status === 'ACTIVE' || !t.endedAt
      );
      const resumedTrip = serverActiveTrip || storedTrip;

      if (resumedTrip && (resumedTrip.id || resumedTrip._id)) {
        const normalizedTrip = { ...resumedTrip, id: getId(resumedTrip) };
        setActiveTrip(normalizedTrip);
        setSelectedRouteId(getRefId(normalizedTrip.routeId));
        setSelectedBusId(getRefId(normalizedTrip.busId));
        await saveActiveTrip(normalizedTrip);
        connectSocket(token);
        startBackgroundTracking().catch((err) => {
          setErrorMessage(err?.message || 'Background GPS could not resume.');
        });
      } else {
        await saveActiveTrip(null);
        const userId = getRefId(user);
        const defaultRoute =
          fetchedRoutes.find((r) => getRefId(r.defaultDriverId) === userId) ||
          fetchedRoutes[0];
        if (defaultRoute) {
          setSelectedRouteId(getId(defaultRoute));
          const defaultBusId = getRefId(defaultRoute.defaultBusId);
          if (defaultBusId) {
            setSelectedBusId(defaultBusId);
          }
        }
        if (!getRefId(defaultRoute?.defaultBusId)) {
          const defaultBus =
            fetchedBuses.find((b) => getRefId(b.defaultDriverId) === userId) ||
            fetchedBuses[0];
          if (defaultBus) {
            setSelectedBusId(getId(defaultBus));
          }
        }
      }
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to load routes and buses.');
    } finally {
      setLoadingData(false);
    }
  }, [token, user?.id]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    const unsubConn = subscribeConnectionStatus(setConnectionStatus);
    const unsubTelemetry = subscribeTelemetry(setTelemetry);
    return () => {
      unsubConn();
      unsubTelemetry();
    };
  }, []);

  useEffect(() => {
    if (!activeTrip?.startedAt) {
      setElapsedText('00:00');
      return undefined;
    }
    setElapsedText(formatElapsed(activeTrip.startedAt));
    const timer = setInterval(() => {
      setElapsedText(formatElapsed(activeTrip.startedAt));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTrip?.startedAt]);

  const handleSelectRoute = (route) => {
    const id = getId(route);
    setSelectedRouteId(id);
    const defaultBusId = getRefId(route.defaultBusId);
    if (defaultBusId) {
      setSelectedBusId(defaultBusId);
    }
  };

  const handleStartTrip = async () => {
    if (!selectedRouteId || !selectedBusId) {
      setErrorMessage('Please select both a route and a bus before starting.');
      return;
    }

    setErrorMessage('');
    setSubmitting(true);

    try {
      const res = await startTrip(token, {
        routeId: selectedRouteId,
        busId: selectedBusId,
      });

      const trip = res?.trip;
      if (!trip) {
        throw new Error('Server did not return trip details.');
      }

      const normalizedTrip = { ...trip, id: getId(trip) };
      resetTelemetry();
      await saveActiveTrip(normalizedTrip);
      connectSocket(token);
      await startBackgroundTracking();
      setActiveTrip(normalizedTrip);
    } catch (err) {
      setErrorMessage(err?.message || 'Could not start trip.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmEndTrip = () => {
    Alert.alert(
      'End Active Trip?',
      'This will stop live GPS tracking and mark the trip as completed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'END TRIP',
          style: 'destructive',
          onPress: handleEndTrip,
        },
      ]
    );
  };

  const handleEndTrip = async () => {
    if (!activeTrip?.id) return;
    setErrorMessage('');
    setSubmitting(true);

    try {
      await endTrip(token, activeTrip.id);
      await stopBackgroundTracking();
      await saveActiveTrip(null);
      disconnectSocket();
      resetTelemetry();
      setActiveTrip(null);
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to end trip on server. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = () => {
    if (activeTrip) {
      Alert.alert('Trip Active', 'Please end the active trip before signing out.');
      return;
    }
    Alert.alert('Sign Out', 'Sign out from this driver device?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await stopBackgroundTracking();
          disconnectSocket();
          await clearSession();
          onSignOut();
        },
      },
    ]);
  };

  const activeRouteId = getRefId(activeTrip?.routeId) || selectedRouteId;
  const activeBusId = getRefId(activeTrip?.busId) || selectedBusId;
  const populatedRoute =
    activeTrip?.routeId && typeof activeTrip.routeId === 'object'
      ? activeTrip.routeId
      : null;
  const populatedBus =
    activeTrip?.busId && typeof activeTrip.busId === 'object'
      ? activeTrip.busId
      : null;
  const activeRoute =
    routes.find((r) => getId(r) === activeRouteId) || populatedRoute;
  const activeBus =
    buses.find((b) => getId(b) === activeBusId) || populatedBus;

  const statusBadgeStyle =
    connectionStatus === 'online'
      ? styles.statusOnline
      : connectionStatus === 'reconnecting'
        ? styles.statusReconnecting
        : styles.statusOffline;

  const statusLabel =
    connectionStatus === 'online'
      ? 'ONLINE'
      : connectionStatus === 'reconnecting'
        ? 'RECONNECTING...'
        : 'OFFLINE';

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.driverName}>{user?.fullName || 'Driver'}</Text>
          <Text style={styles.driverRole}>DRIVER CONSOLE</Text>
        </View>
        <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut}>
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {loadingData ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#FACC15" />
            <Text style={styles.loadingText}>Loading routes and buses...</Text>
          </View>
        ) : activeTrip ? (
          <View>
            <View style={styles.activeCard}>
            <View style={styles.activeHeader}>
              <Text style={styles.activeTitle}>TRIP IN PROGRESS</Text>
              <View style={[styles.statusBadge, statusBadgeStyle]}>
                <Text style={styles.statusBadgeText}>{statusLabel}</Text>
              </View>
            </View>

            <View style={styles.statGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statLabel}>ELAPSED TIME</Text>
                <Text style={styles.statValue}>{elapsedText}</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statLabel}>GPS PINGS SENT</Text>
                <Text style={styles.statValue}>{telemetry.pingCount}</Text>
              </View>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Route</Text>
              <Text style={styles.infoValue}>
                {activeRoute?.name
                  ? `${activeRoute.name}${activeRoute.direction ? ` (${activeRoute.direction})` : ''}`
                  : activeRouteId || 'Assigned Route'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Bus</Text>
              <Text style={styles.infoValue}>
                {activeBus?.busCode
                  ? `${activeBus.busCode}${activeBus.registrationNo ? ` • ${activeBus.registrationNo}` : ''}`
                  : activeBusId || 'Assigned Bus'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Last Sent [lat, lng]</Text>
              <Text style={styles.infoValueMono}>
                {telemetry.lastCoords
                  ? `[${telemetry.lastCoords[0].toFixed(5)}, ${telemetry.lastCoords[1].toFixed(5)}] (${telemetry.lastSpeedKmh} km/h)`
                  : 'Waiting for GPS fix...'}
              </Text>
            </View>

            {telemetry.lastError ? (
              <Text style={styles.telemetryWarn}>{telemetry.lastError}</Text>
            ) : null}

            <TouchableOpacity
              style={[styles.endTripBtn, submitting && styles.btnDisabled]}
              onPress={confirmEndTrip}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.bigBtnText}>END TRIP</Text>
              )}
            </TouchableOpacity>
          </View>
          <RouteMapPreview
            route={activeRoute}
            activeTripId={activeTrip.id}
            driverCoords={telemetry.lastCoords}
          />
          </View>
        ) : (
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>1. Select Route</Text>
              <TouchableOpacity onPress={loadInitialData}>
                <Text style={styles.refreshText}>Refresh</Text>
              </TouchableOpacity>
            </View>

            {routes.length === 0 ? (
              <Text style={styles.emptyText}>No routes available for your school.</Text>
            ) : (
              routes.map((route) => {
                const id = getId(route);
                const selected = id === selectedRouteId;
                return (
                  <TouchableOpacity
                    key={id}
                    style={[styles.selectCard, selected && styles.selectCardActive]}
                    onPress={() => handleSelectRoute(route)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.selectTitle, selected && styles.selectTitleActive]}>
                      {route.name}
                    </Text>
                    <Text style={[styles.selectMeta, selected && styles.selectMetaActive]}>
                      Code: {route.code} • {route.direction?.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}

            <Text style={[styles.sectionTitle, { marginTop: 18 }]}>2. Select Bus</Text>
            {buses.length === 0 ? (
              <Text style={styles.emptyText}>No active buses available.</Text>
            ) : (
              buses.map((bus) => {
                const id = getId(bus);
                const selected = id === selectedBusId;
                return (
                  <TouchableOpacity
                    key={id}
                    style={[styles.selectCard, selected && styles.selectCardActive]}
                    onPress={() => setSelectedBusId(id)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.selectTitle, selected && styles.selectTitleActive]}>
                      {bus.busCode}
                    </Text>
                    <Text style={[styles.selectMeta, selected && styles.selectMetaActive]}>
                      Reg: {bus.registrationNo}
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}

            <RouteMapPreview
              route={activeRoute}
              activeTripId={null}
              driverCoords={telemetry.lastCoords}
            />

            <TouchableOpacity
              style={[
                styles.startTripBtn,
                (!selectedRouteId || !selectedBusId || submitting) && styles.btnDisabled,
              ]}
              onPress={handleStartTrip}
              disabled={!selectedRouteId || !selectedBusId || submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#0F172A" />
              ) : (
                <Text style={styles.startTripBtnText}>START TRIP</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={styles.batteryBtn}
          onPress={() => setBatteryModalVisible(true)}
          activeOpacity={0.85}
        >
          <Text style={styles.batteryBtnText}>
            Battery & Background GPS Setup (Xiaomi / Vivo / Oppo / Realme)
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <BatteryOptimizationModal
        visible={batteryModalVisible}
        onClose={() => setBatteryModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F172A',
    paddingTop: 48,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  driverName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  driverRole: {
    color: '#FACC15',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 2,
  },
  signOutBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#475569',
  },
  signOutText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  centerBox: {
    paddingVertical: 60,
    alignItems: 'center',
  },
  loadingText: {
    color: '#CBD5E1',
    fontSize: 15,
    marginTop: 12,
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#DC2626',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#991B1B',
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
  },
  refreshText: {
    color: '#FACC15',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    marginBottom: 12,
  },
  selectCard: {
    backgroundColor: '#1E293B',
    borderWidth: 2,
    borderColor: '#334155',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
  },
  selectCardActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#FACC15',
  },
  selectTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  selectTitleActive: {
    color: '#FFFFFF',
  },
  selectMeta: {
    color: '#CBD5E1',
    fontSize: 14,
    marginTop: 4,
  },
  selectMetaActive: {
    color: '#E2E8F0',
  },
  startTripBtn: {
    backgroundColor: '#22C55E',
    borderRadius: 14,
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  startTripBtnText: {
    color: '#0F172A',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1,
  },
  activeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  activeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  activeTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusOnline: {
    backgroundColor: '#DCFCE7',
  },
  statusReconnecting: {
    backgroundColor: '#FEF3C7',
  },
  statusOffline: {
    backgroundColor: '#FEE2E2',
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  statGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 14,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    marginBottom: 4,
  },
  statValue: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0F172A',
  },
  infoRow: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingVertical: 10,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  infoValueMono: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  telemetryWarn: {
    marginTop: 8,
    color: '#B45309',
    fontSize: 13,
    fontWeight: '700',
  },
  endTripBtn: {
    backgroundColor: '#DC2626',
    borderRadius: 14,
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  bigBtnText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  batteryBtn: {
    marginTop: 18,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
  },
  batteryBtnText: {
    color: '#FACC15',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
});
