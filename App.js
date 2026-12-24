import './src/services/locationTask';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import LoginScreen from './src/screens/LoginScreen';
import TripControlScreen from './src/screens/TripControlScreen';
import { clearSession, getToken, getUser } from './src/services/authStorage';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState(null);

  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      try {
        const [token, user] = await Promise.all([getToken(), getUser()]);
        if (mounted && token && user?.role === 'DRIVER') {
          setSession({ token, user });
        } else if (token || user) {
          await clearSession();
        }
      } finally {
        if (mounted) {
          setBooting(false);
        }
      }
    }

    restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  if (booting) {
    return (
      <View style={styles.bootContainer}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      {session ? (
        <TripControlScreen
          token={session.token}
          user={session.user}
          onSignOut={() => setSession(null)}
        />
      ) : (
        <LoginScreen onLoginSuccess={setSession} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  bootContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
