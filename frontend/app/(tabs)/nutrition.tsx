import { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import NutritionScreen from '../../src/components/nutrition/NutritionScreen';

/**
 * Dedicated Nutrition destination.
 * The openLog parameter lets Coach and Home open meal entry directly.
 */
export default function NutritionTab() {
  const params = useLocalSearchParams<{ openLog?: string }>();

  useEffect(() => {
    if (params.openLog === '1') {
      router.setParams({ openLog: undefined });
    }
  }, [params.openLog]);

  return <NutritionScreen initialOpenFood={params.openLog === '1'} />;
}
