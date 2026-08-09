import React, { useMemo, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, Dimensions, ActivityIndicator, ScrollView } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';

interface InfiniteSpendingChartProps {
  data: { timestamp: number; value: number }[];
  loadingMore: boolean;
  currencySymbol: string;
  isDark: boolean;
  onLoadMore: () => void;
}

export default function InfiniteSpendingChart({ data, loadingMore, currencySymbol, isDark, onLoadMore }: InfiniteSpendingChartProps) {
  const screenWidth = Dimensions.get('window').width;
  const scrollViewRef = useRef<ScrollView>(null);

  // Format data for Gifted Charts
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return [{ value: 0, label: '' }];
    
    // Data arrives newest-first. We reverse it so the timeline flows left-to-right (oldest to newest)
    return [...data].reverse().map(d => ({
      value: d.value,
      label: new Date(d.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    }));
  }, [data]);

  // Dynamically stretch the chart width based on the number of data points
  const chartWidth = Math.max(screenWidth - 80, chartData.length * 60);

  // Auto-scroll to the right (the newest data) when the component first mounts
  useEffect(() => {
    if (chartData.length <= 30) {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: false });
      }, 100);
    }
  }, [chartData.length]);

  // Trigger pagination when the user scrolls to the far left edge
  const handleScroll = (e: any) => {
    const { contentOffset } = e.nativeEvent;
    if (contentOffset.x <= 20 && !loadingMore) {
      onLoadMore();
    }
  };

  return (
    <View style={styles.chartContainer}>
      <View style={styles.chartHeader}>
        <Text style={styles.chartTitle} allowFontScaling={false}>Spending Timeline</Text>
        {loadingMore && <ActivityIndicator size="small" color="#10B981" />}
      </View>

      <ScrollView
        ref={scrollViewRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingRight: 32, paddingBottom: 16 }}
      >
        <LineChart
          data={chartData}
          width={chartWidth}
          height={220}
          isAnimated={false}
          color="#10B981"
          thickness={3}
          dataPointsColor="#10B981"
          hideDataPoints={chartData.length > 40}
          yAxisTextStyle={{ color: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }}
          xAxisLabelTextStyle={{ color: isDark ? '#94A3B8' : '#64748B', fontSize: 11, width: 60 }}
          yAxisColor={isDark ? '#334155' : '#E2E8F0'}
          xAxisColor={isDark ? '#334155' : '#E2E8F0'}
          rulesColor={isDark ? '#1E293B' : '#F1F5F9'}
          areaChart
          startFillColor="#10B981"
          startOpacity={0.3}
          endFillColor="#10B981"
          endOpacity={0.0}
          pointerConfig={{
            pointerStripHeight: 180,
            pointerStripColor: '#3B82F6',
            pointerStripWidth: 2,
            pointerColor: '#3B82F6',
            radius: 6,
            activatePointersOnLongPress: true,
            autoAdjustPointerLabelPosition: true,
            pointerLabelComponent: (items: any) => (
              <View style={styles.tooltip}>
                <Text style={styles.tooltipVal}>{currencySymbol}{items[0].value.toFixed(2)}</Text>
                <Text style={styles.tooltipDate}>{items[0].label}</Text>
              </View>
            ),
          }}
        />
      </ScrollView>
      
      <View style={styles.hintContainer}>
        <Text style={styles.hintText} allowFontScaling={false}>Hold & drag for details • Scroll left for older history</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chartContainer: { marginVertical: 16, width: '100%', overflow: 'hidden' },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, paddingHorizontal: 4 },
  chartTitle: { fontSize: 16, fontWeight: '700', color: '#94A3B8', textTransform: 'uppercase', letterSpacing: 0.5 },
  tooltip: { backgroundColor: '#0F172A', padding: 8, borderRadius: 8, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4 },
  tooltipVal: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14, marginBottom: 2 },
  tooltipDate: { color: '#94A3B8', fontSize: 11 },
  hintContainer: { alignItems: 'center', marginTop: 8 },
  hintText: { fontSize: 12, color: '#64748B', fontStyle: 'italic', textAlign: 'center' },
});