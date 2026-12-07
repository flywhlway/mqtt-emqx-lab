// ECharts 按需引入 + 跟随主题的配色。图表颜色一律取自设计令牌。
import { BarChart, GaugeChart, LineChart, PieChart, ScatterChart } from 'echarts/charts'
import { DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([LineChart, BarChart, PieChart, GaugeChart, ScatterChart, GridComponent, TooltipComponent, LegendComponent,
  DataZoomComponent, MarkLineComponent, CanvasRenderer])

export { echarts }
export type EChartsOption = echarts.EChartsCoreOption

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

export function palette() {
  return {
    series: [1, 2, 3, 4, 5, 6].map((i) => cssVar(`--series-${i}`)),
    text: cssVar('--text'), text2: cssVar('--text-2'), text3: cssVar('--text-3'),
    grid: cssVar('--grid-line'), border: cssVar('--border'), surface: cssVar('--surface'), surface2: cssVar('--surface-2'),
    ok: cssVar('--ok'), warn: cssVar('--warn'), danger: cssVar('--danger'), info: cssVar('--info'),
    up: cssVar('--up'), down: cssVar('--down'), qos: [cssVar('--qos0'), cssVar('--qos1'), cssVar('--qos2')],
    mono: cssVar('--font-mono'),
  }
}

/** 所有图表共用的基础配置：坐标轴、提示框、图例的样式 */
export function baseOption(): EChartsOption {
  const p = palette()
  const axis = {
    axisLine: { lineStyle: { color: p.border } },
    axisTick: { show: false },
    axisLabel: { color: p.text3, fontSize: 11, fontFamily: p.mono },
    splitLine: { lineStyle: { color: p.grid } },
  }
  return {
    color: p.series,
    textStyle: { color: p.text2, fontFamily: 'inherit' },
    animationDuration: 300,
    grid: { left: 44, right: 16, top: 28, bottom: 28, containLabel: false },
    tooltip: {
      trigger: 'axis', backgroundColor: p.surface2, borderColor: p.border, textStyle: { color: p.text, fontSize: 12 },
      axisPointer: { lineStyle: { color: p.text3 } }, confine: true,
    },
    legend: { textStyle: { color: p.text2, fontSize: 11 }, top: 0, right: 0, itemWidth: 14, itemHeight: 8, icon: 'roundRect' },
    xAxis: { type: 'time', ...axis, splitLine: { show: false } },
    yAxis: { type: 'value', ...axis, axisLine: { show: false } },
  }
}
