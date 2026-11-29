import React, { Component, Suspense, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { Canvas, useFrame } from '@react-three/fiber/native';
import type { Group, Mesh } from 'three';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, alpha } from '../../theme/colors';
import { useReducedMotion } from '../../hooks/useReducedMotion';

type SceneProps = {
  size?: number;
  style?: ViewStyle;
};

/**
 * A small kinetic performance core: dark titanium, a transparent outer shell
 * and precision metal rings. It is intentionally restrained so the 3D layer
 * reads as a physical product object rather than a neon game effect.
 */
function OrbModel() {
  const group = useRef<Group>(null);
  const core = useRef<Mesh>(null);
  const satellite = useRef<Group>(null);

  useFrame((state, delta) => {
    if (group.current) {
      group.current.rotation.y += delta * 0.17;
      group.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.22) * 0.055;
    }
    if (core.current) {
      const breath = 1 + Math.sin(state.clock.elapsedTime * 0.92) * 0.012;
      core.current.scale.setScalar(breath);
    }
    if (satellite.current) {
      satellite.current.rotation.y -= delta * 0.31;
      satellite.current.rotation.z += delta * 0.08;
    }
  });

  return (
    <>
      <ambientLight intensity={0.62} />
      <directionalLight position={[3.8, 4.5, 5]} intensity={2.1} color="#F4F7F2" />
      <pointLight position={[2.8, 2.5, 3.5]} intensity={20} color="#CFFF77" />
      <pointLight position={[-3, -1.5, 1.5]} intensity={16} color="#69D5F5" />
      <pointLight position={[0, -3, -3]} intensity={10} color="#B7A0FF" />

      <group ref={group} rotation={[0.08, -0.3, -0.1]}>
        <mesh ref={core}>
          <sphereGeometry args={[0.73, 64, 64]} />
          <meshPhysicalMaterial
            color="#182631"
            emissive="#14251D"
            emissiveIntensity={0.16}
            metalness={0.94}
            roughness={0.2}
            clearcoat={1}
            clearcoatRoughness={0.08}
          />
        </mesh>

        <mesh scale={1.045}>
          <sphereGeometry args={[0.73, 48, 48]} />
          <meshPhysicalMaterial
            color="#B9D2DC"
            transparent
            opacity={0.11}
            metalness={0.18}
            roughness={0.08}
            clearcoat={1}
            clearcoatRoughness={0.05}
            depthWrite={false}
          />
        </mesh>

        <mesh rotation={[0.9, 0.2, 0.28]}>
          <torusGeometry args={[0.99, 0.026, 16, 128]} />
          <meshPhysicalMaterial
            color="#D0FF55"
            emissive="#5F7625"
            emissiveIntensity={0.2}
            metalness={0.92}
            roughness={0.16}
            clearcoat={1}
          />
        </mesh>

        <mesh rotation={[0.18, 1.08, -0.34]}>
          <torusGeometry args={[1.15, 0.016, 12, 128]} />
          <meshStandardMaterial
            color="#72D8EF"
            emissive="#1D7185"
            emissiveIntensity={0.38}
            metalness={0.86}
            roughness={0.2}
          />
        </mesh>

        <mesh rotation={[1.2, -0.5, 0.25]}>
          <torusGeometry args={[0.83, 0.008, 8, 128]} />
          <meshStandardMaterial color="#D8E1E5" metalness={1} roughness={0.24} />
        </mesh>

        <group ref={satellite} rotation={[0.35, 0.3, 0]}>
          <mesh position={[1.17, 0.1, 0.18]}>
            <sphereGeometry args={[0.082, 32, 32]} />
            <meshPhysicalMaterial
              color="#D0FF55"
              emissive="#789B2B"
              emissiveIntensity={0.28}
              metalness={0.88}
              roughness={0.16}
            />
          </mesh>
          <mesh position={[-0.91, -0.5, -0.16]}>
            <sphereGeometry args={[0.036, 24, 24]} />
            <meshStandardMaterial
              color="#78DDF3"
              emissive="#287D91"
              emissiveIntensity={0.38}
              metalness={0.82}
              roughness={0.18}
            />
          </mesh>
        </group>
      </group>
    </>
  );
}

class SceneBoundary extends Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    if (__DEV__) console.warn('[VYRN] Coach orb 3D scene unavailable', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function StaticOrbFallback({ size }: { size: number }) {
  return (
    <View style={[styles.fallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <LinearGradient
        colors={['#23313B', '#111B25', '#0A111A']}
        start={{ x: 0.08, y: 0 }}
        end={{ x: 0.92, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
      />
      <View style={styles.fallbackHalo} />
      <View style={styles.fallbackRing}>
        <View style={styles.fallbackCore}>
          <Ionicons name="pulse" size={25} color={COLORS.primaryGreen} />
        </View>
      </View>
    </View>
  );
}

export default function CoachOrbScene({ size = 118, style }: SceneProps) {
  const reduceMotion = useReducedMotion();
  const [ready, setReady] = useState(false);

  if (reduceMotion || Platform.OS === 'web') {
    return (
      <View style={[styles.container, { width: size, height: size }, style]}>
        <StaticOrbFallback size={size} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { width: size, height: size }, style]}>
      <SceneBoundary fallback={<StaticOrbFallback size={size} />}>
        <Canvas
          style={{ width: size, height: size }}
          camera={{ position: [0, 0, 4.15], fov: 34, near: 0.1, far: 20 }}
          gl={{ alpha: true, antialias: Platform.OS !== 'android' }}
          onCreated={({ gl }) => {
            gl.setClearColor(0x080b11, 0);
            setReady(true);
          }}
        >
          <Suspense fallback={null}>
            <OrbModel />
          </Suspense>
        </Canvas>
        {!ready && (
          <View style={[StyleSheet.absoluteFill, styles.loading, { pointerEvents: 'none' }]}>
            <ActivityIndicator color={COLORS.primaryGreen} size="small" />
          </View>
        )}
      </SceneBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'visible',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: alpha(COLORS.primaryGreen, 0.22),
    backgroundColor: '#111A25',
    overflow: 'hidden',
  },
  fallbackHalo: {
    position: 'absolute',
    width: '90%',
    height: '90%',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: alpha(COLORS.coachCyan, 0.22),
    transform: [{ rotate: '26deg' }, { scaleX: 0.76 }],
  },
  fallbackRing: {
    width: '72%',
    height: '72%',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: alpha(COLORS.primaryGreen, 0.72),
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-24deg' }],
  },
  fallbackCore: {
    width: '68%',
    height: '68%',
    borderRadius: 999,
    backgroundColor: '#1B2A34',
    borderWidth: 1,
    borderColor: alpha(COLORS.coachCyan, 0.36),
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '24deg' }],
  },
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
