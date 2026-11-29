import React, { Component, Suspense, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Canvas, useFrame } from '@react-three/fiber/native';
import type { Group } from 'three';
import { COLORS, alpha } from '../../theme/colors';
import { useReducedMotion } from '../../hooks/useReducedMotion';

type MuscleName =
  | 'chest' | 'shoulders' | 'triceps' | 'biceps' | 'back'
  | 'lats' | 'core' | 'quads' | 'hamstrings' | 'glutes' | 'calves';

const PRIMARY = new Set<MuscleName>(['chest', 'back', 'quads', 'glutes', 'shoulders']);

function BodyPart({
  position,
  scale,
  muscle,
  active,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  scale: [number, number, number];
  muscle?: MuscleName;
  active: ReadonlySet<string>;
  rotation?: [number, number, number];
}) {
  const highlighted = muscle ? active.has(muscle) : false;
  const color = highlighted
    ? (PRIMARY.has(muscle as MuscleName) ? COLORS.primaryGreen : COLORS.primaryBlue)
    : '#7E929B';

  return (
    <mesh position={position} scale={scale} rotation={rotation}>
      <sphereGeometry args={[1, 32, 24]} />
      <meshPhysicalMaterial
        color={color}
        emissive={highlighted ? color : '#1D2C35'}
        emissiveIntensity={highlighted ? 0.12 : 0.015}
        metalness={0.28}
        roughness={0.56}
        clearcoat={0.18}
      />
    </mesh>
  );
}

function Limb({
  position,
  length,
  radius,
  active,
  muscle,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  length: number;
  radius: number;
  active: ReadonlySet<string>;
  muscle: MuscleName;
  rotation?: [number, number, number];
}) {
  const highlighted = active.has(muscle);
  const color = highlighted
    ? (PRIMARY.has(muscle) ? COLORS.primaryGreen : COLORS.primaryBlue)
    : '#82969E';
  return (
    <mesh position={position} rotation={rotation}>
      <cylinderGeometry args={[radius * 0.84, radius, length, 28, 1]} />
      <meshPhysicalMaterial
        color={color}
        emissive={highlighted ? color : '#1D2C35'}
        emissiveIntensity={highlighted ? 0.10 : 0.01}
        metalness={0.22}
        roughness={0.62}
      />
    </mesh>
  );
}

function MuscleFigure({ muscles, reduceMotion }: { muscles: string[]; reduceMotion: boolean }) {
  const turn = useRef<Group>(null);
  const active = new Set(muscles as MuscleName[]);

  useFrame((_, delta) => {
    if (!reduceMotion && turn.current) turn.current.rotation.y += delta * 0.13;
  });

  return (
    <>
      <ambientLight intensity={0.9} />
      <directionalLight position={[2.5, 4, 5]} intensity={2.0} color="#F1F7F3" />
      <pointLight position={[-2, 0.5, 3]} intensity={7} color={COLORS.primaryGreen} />
      <pointLight position={[2.5, -1, -2]} intensity={5} color={COLORS.primaryBlue} />

      <group ref={turn} rotation={[0.02, -0.35, 0]}>
        {/* A single continuous human silhouette with subdued anatomical forms. */}
        <BodyPart position={[0, 0.99, 0]} scale={[0.19, 0.23, 0.18]} active={active} />
        <BodyPart position={[0, 0.72, 0]} scale={[0.105, 0.12, 0.11]} active={active} />
        <BodyPart position={[0, 0.30, 0]} scale={[0.43, 0.49, 0.23]} active={active} />
        <BodyPart position={[0, -0.25, 0]} scale={[0.29, 0.28, 0.20]} active={active} />
        <BodyPart position={[0, -0.55, 0]} scale={[0.33, 0.22, 0.22]} active={active} muscle="glutes" />
        {/* Pectorals and abdominal wall, front-facing. */}
        <BodyPart position={[-0.19, 0.39, 0.205]} scale={[0.205, 0.19, 0.085]} active={active} muscle="chest" />
        <BodyPart position={[0.19, 0.39, 0.205]} scale={[0.205, 0.19, 0.085]} active={active} muscle="chest" />
        <BodyPart position={[0, -0.12, 0.185]} scale={[0.17, 0.26, 0.055]} active={active} muscle="core" />
        {/* Deltoids, upper arms and forearms. */}
        <BodyPart position={[-0.43, 0.48, 0]} scale={[0.17, 0.18, 0.17]} active={active} muscle="shoulders" />
        <BodyPart position={[0.43, 0.48, 0]} scale={[0.17, 0.18, 0.17]} active={active} muscle="shoulders" />
        <Limb position={[-0.57, 0.17, 0]} length={0.53} radius={0.115} active={active} muscle="biceps" rotation={[0, 0, -0.12]} />
        <Limb position={[0.57, 0.17, 0]} length={0.53} radius={0.115} active={active} muscle="biceps" rotation={[0, 0, 0.12]} />
        <Limb position={[-0.68, -0.23, 0]} length={0.43} radius={0.087} active={active} muscle="triceps" rotation={[0, 0, -0.04]} />
        <Limb position={[0.68, -0.23, 0]} length={0.43} radius={0.087} active={active} muscle="triceps" rotation={[0, 0, 0.04]} />
        {/* Thighs and calves. */}
        <Limb position={[-0.22, -0.92, 0]} length={0.70} radius={0.17} active={active} muscle="quads" rotation={[0, 0, -0.035]} />
        <Limb position={[0.22, -0.92, 0]} length={0.70} radius={0.17} active={active} muscle="quads" rotation={[0, 0, 0.035]} />
        <BodyPart position={[-0.22, -0.87, 0.13]} scale={[0.14, 0.31, 0.085]} active={active} muscle="quads" />
        <BodyPart position={[0.22, -0.87, 0.13]} scale={[0.14, 0.31, 0.085]} active={active} muscle="quads" />
        <Limb position={[-0.24, -1.48, 0.01]} length={0.55} radius={0.105} active={active} muscle="calves" rotation={[0, 0, 0.025]} />
        <Limb position={[0.24, -1.48, 0.01]} length={0.55} radius={0.105} active={active} muscle="calves" rotation={[0, 0, -0.025]} />
        <BodyPart position={[-0.24, -1.66, 0.10]} scale={[0.13, 0.09, 0.19]} active={active} />
        <BodyPart position={[0.24, -1.66, 0.10]} scale={[0.13, 0.09, 0.19]} active={active} />
        {/* Back-side muscle planes appear as the model turns. */}
        <BodyPart position={[0, 0.15, -0.20]} scale={[0.34, 0.38, 0.07]} active={active} muscle="back" />
        <BodyPart position={[-0.25, 0.12, -0.20]} scale={[0.20, 0.35, 0.07]} active={active} muscle="lats" />
        <BodyPart position={[0.25, 0.12, -0.20]} scale={[0.20, 0.35, 0.07]} active={active} muscle="lats" />
        <BodyPart position={[-0.20, -0.88, -0.11]} scale={[0.15, 0.27, 0.075]} active={active} muscle="hamstrings" />
        <BodyPart position={[0.20, -0.88, -0.11]} scale={[0.15, 0.27, 0.075]} active={active} muscle="hamstrings" />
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
    if (__DEV__) console.warn('[VYRN] Exercise muscle scene unavailable', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function FigureFallback({ size }: { size: number }) {
  return (
    <View style={[styles.fallback, { width: size, height: size }]}>
      <View style={styles.fallbackRing}>
        <Ionicons name="body-outline" size={42} color={COLORS.primaryBlue} />
      </View>
    </View>
  );
}

/** A compact, rotatable anatomical overview for the current exercise prescription. */
export default function ExerciseMuscleScene({
  muscles,
  size = 140,
}: {
  muscles: string[];
  size?: number;
}) {
  const reduceMotion = useReducedMotion();
  if (Platform.OS === 'web') {
    return (
      <View style={{ width: size, height: size, overflow: 'hidden' }}>
        <FigureFallback size={size} />
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, overflow: 'hidden' }}>
      <SceneBoundary fallback={<FigureFallback size={size} />}>
        <Canvas
          camera={{ position: [0, 0, 4.7], fov: 36, near: 0.1, far: 20 }}
          gl={{ alpha: true, antialias: Platform.OS !== 'android' }}
          onCreated={({ gl }) => gl.setClearColor(0x080b11, 0)}
        >
          <Suspense fallback={null}>
            <MuscleFigure muscles={muscles} reduceMotion={reduceMotion} />
          </Suspense>
        </Canvas>
      </SceneBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
  fallbackRing: {
    width: 92, height: 112, borderRadius: 46,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: alpha(COLORS.primaryBlue, 0.38),
    backgroundColor: alpha(COLORS.primaryBlue, 0.06),
  },
});
