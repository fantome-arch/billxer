import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withTiming, 
  withDelay, 
  runOnJS,
  Easing
} from 'react-native-reanimated';

// Force absolute dimensions based on the physical screen
const { width, height } = Dimensions.get('screen');

const APP_NAME = [
  { char: 'B', trans: false },
  { char: 'i', trans: false },
  { char: 'l', trans: false },
  { char: 'l', trans: false },
  { char: 'x', trans: true },
  { char: 'e', trans: true },
  { char: 'r', trans: true },
];

const AnimatedLetter = ({ letter, isTransparent, index }: { letter: string, isTransparent: boolean, index: number }) => {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(10); 

  useEffect(() => {
    const delay = 350 + (index * 35); 
    const targetOpacity = isTransparent ? 0.4 : 1;

    opacity.value = withDelay(delay, withTiming(targetOpacity, { duration: 250 }));
    translateY.value = withDelay(delay, withTiming(0, { duration: 250, easing: Easing.out(Easing.quad) }));
  }, [index, isTransparent]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }]
  }));

  return (
    <Animated.Text style={[styles.letterText, style]} allowFontScaling={false}>
      {letter}
    </Animated.Text>
  );
};

interface AnimatedSplashProps {
  isAppReady: boolean;
  onAnimationComplete: () => void;
}

export default function AnimatedSplash({ isAppReady, onAnimationComplete }: AnimatedSplashProps) {
  const scale = useSharedValue(0.5); 
  const translateY = useSharedValue(15); 
  const masterOpacity = useSharedValue(1);

  const [introFinished, setIntroFinished] = useState(false);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});

    scale.value = withTiming(1, { duration: 400, easing: Easing.out(Easing.back(1.5)) });
    translateY.value = withTiming(0, { duration: 400, easing: Easing.out(Easing.back(1.5)) });

    setTimeout(() => {
      setIntroFinished(true);
    }, 1000);
  }, []);

  useEffect(() => {
    if (isAppReady && introFinished) {
      masterOpacity.value = withTiming(0, { duration: 300 }, () => {
        runOnJS(onAnimationComplete)();
      });
    }
  }, [isAppReady, introFinished]);

  const animatedLogoStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { scale: scale.value }
    ]
  }));

  const masterStyle = useAnimatedStyle(() => ({
    opacity: masterOpacity.value
  }));

  return (
    <Animated.View style={[styles.container, masterStyle]}>
      <View style={styles.contentWrapper}>
        <Animated.Image 
          source={require('../assets/logo-transparent.png')} 
          style={[styles.logo, animatedLogoStyle]} 
          resizeMode="contain"
        />
        <View style={styles.textContainer}>
          {APP_NAME.map((item, index) => (
            <AnimatedLetter 
              key={index} 
              letter={item.char} 
              isTransparent={item.trans} 
              index={index} 
            />
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: width,
    height: height,
    backgroundColor: '#0F172A', 
    zIndex: 9999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
  },
  logo: {
    width: 110,
    height: 110,
  },
  textContainer: {
    flexDirection: 'row',
    marginTop: 8,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  letterText: {
    fontSize: 38,
    fontWeight: '800',
    color: '#10B981', 
    letterSpacing: 2,
  }
});