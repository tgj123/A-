import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import type { SectorFlow, SessionKey } from '../types'
import { formatAmount } from '../utils/format'
import { getFlowLineStyle } from './flowLineStyle'
import { getFlowLabelCenterPercent, getFlowLabelHeightPercent, getFlowLabelPosition } from './flowLabelLayout'
import { buildChartTimeline, sampleSeries } from '../playback/chartModel'
import { getFlowConnectorOpacity, getFlowLabelReveal, getFlowPixelRatio } from './flowPresentation'
import { clamp } from '../playback/playbackModel'

interface EnergySceneProps {
  sectors: SectorFlow[]
  session: SessionKey
  progress: number
  reveal: number
  recording: boolean
  studio?: boolean
  reducedMotion: boolean
}
interface FlowVisual {
  sector: SectorFlow
  line: Line2
  connector: Line2
  marker: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>
  points: THREE.Vector3[]
  values: number[]
  label: HTMLDivElement
  amount: HTMLElement
  value: number
  positive: boolean
  labelY: number
  rank: number
  labelOpacity: number
  partialSegment: number
  amountText: string
  labelPlacement: string
}
const RED = new THREE.Color('#ff7780')
const GREEN = new THREE.Color('#54f1c2')
// Studio chart strokes stay softer than the separate HTML amount colors.
const STUDIO_RED = new THREE.Color('#c85c71')
const STUDIO_GREEN = new THREE.Color('#398975')
const LEFT = -5,
  RIGHT = 5,
  TOP = 8.25,
  BOTTOM = -8.1
export const MAX_VISIBLE_SECTORS = 32

export function makeTicks(
  session: SessionKey,
): Array<{ text: string; position: number }> {
  if (session === 'morning')
    return [
      { text: '09:30', position: 0 },
      { text: '10:30', position: 0.5 },
      { text: '11:30', position: 1 },
    ]
  if (session === 'afternoon')
    return [
      { text: '13:00', position: 0 },
      { text: '14:00', position: 0.5 },
      { text: '15:00', position: 1 },
    ]
  return [
    { text: '09:30', position: 0 },
    { text: '13:00', position: 121 / 241 },
    { text: '15:00', position: 1 },
  ]
}

/** 已完成的线段保留原始坐标，只上传上一帧末端的复位和当前末端。 */
export function updateCurveReveal(
  geometry: LineGeometry,
  points: THREE.Vector3[],
  previousPartial: number,
  index: number,
  tip: THREE.Vector3,
): number {
  const segmentCount = points.length - 1
  const partial = index < segmentCount ? index : -1
  const end = geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute
  if (previousPartial >= 0 && previousPartial !== partial) {
    const original = points[previousPartial + 1]
    end.setXYZ(previousPartial, original.x, original.y, original.z)
    end.data.addUpdateRange(previousPartial * end.data.stride + end.offset, 3)
  }
  if (partial >= 0) {
    end.setXYZ(partial, tip.x, tip.y, tip.z)
    end.data.addUpdateRange(partial * end.data.stride + end.offset, 3)
  }
  if (previousPartial >= 0 || partial >= 0) end.data.needsUpdate = true
  geometry.instanceCount = partial < 0 ? segmentCount : partial + 1
  return partial
}

function updateConnector(line: Line2, from: THREE.Vector3, to: THREE.Vector3) {
  const start = line.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute
  const end = line.geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute
  start.setXYZ(0, from.x, from.y, from.z)
  end.setXYZ(0, to.x, to.y, to.z)
  start.data.needsUpdate = true
}

export function EnergyScene({
  sectors,
  session,
  progress,
  reveal,
  recording,
  reducedMotion,
  studio = false,
}: EnergySceneProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const drawRef = useRef<() => void>(() => undefined)
  const progressRef = useRef(progress)
  const revealRef = useRef(reveal)
  const [failed, setFailed] = useState(false)
  progressRef.current = progress
  revealRef.current = reveal

  useEffect(() => {
    const host = hostRef.current
    if (!host || !sectors.length) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      setFailed(true)
      return
    }
    setFailed(false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(studio ? '#ffffff' : '#0d1117', 0)
    const red = studio ? STUDIO_RED : RED
    const green = studio ? STUDIO_GREEN : GREEN
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(
      LEFT,
      RIGHT,
      TOP,
      BOTTOM,
      0.1,
      20,
    )
    camera.position.z = 8
    const labelLayer = document.createElement('div')
    labelLayer.className = 'flow-label-layer'
    // The accessible table below provides stable data instead of live rank announcements.
    labelLayer.setAttribute('aria-hidden', 'true')
    host.appendChild(labelLayer)
    const axisLayer = document.createElement('div')
    axisLayer.className = 'flow-axis-layer'
    axisLayer.setAttribute('aria-hidden', 'true')
    host.appendChild(axisLayer)
    const cursor = studio && !reducedMotion ? document.createElement('div') : null
    if (cursor) {
      cursor.className = 'studio-playhead'
      cursor.setAttribute('aria-hidden', 'true')
      // Keep one isolated motion layer underneath the labels, not over the data text.
      host.insertBefore(cursor, labelLayer)
    }
    const ranked = [...sectors]
      .filter((item) => item.minuteFlow.length > 0)
      .sort((a, b) => b.netInflow - a.netInflow)
    labelLayer.style.setProperty('--flow-label-height', `${getFlowLabelHeightPercent(ranked.length)}cqh`)
    const timeline = buildChartTimeline(ranked)
    const values = ranked.flatMap((sector) =>
      sector.minuteFlow.map((point) => point.value),
    )
    const positiveMaxYi = Math.max(
      10,
      Math.ceil(Math.max(...values, 1) / 1e9) * 10,
    )
    const negativeMaxYi = Math.max(
      50,
      Math.ceil(-Math.min(...values, -1) / 5e9) * 50,
    )
    const maxAbs = Math.max(
      ...ranked.map((sector) => Math.abs(sector.netInflow)),
      1,
    )
    const plotTop = 7.25,
      plotBottom = -6.95,
      chartLeft = studio ? -3.61 : -3.7,
      // 回收一点走势宽度，给末端到右侧标签之间的连线留出空间。
      chartRight = studio ? 0.06 : recording ? -0.03 : -0.35
    const labelLeft = studio ? .548 : recording ? .55 : .57
    const toY = (value: number) =>
      plotBottom +
      ((value / 1e8 + negativeMaxYi) / (positiveMaxYi + negativeMaxYi)) *
        (plotTop - plotBottom)
    const gridMaterial = new THREE.LineBasicMaterial({
      color: studio ? '#556d8c' : '#8192a4',
      transparent: true,
      opacity: 0.12,
    })
    const grids: THREE.Line[] = []
    const yValues = [
      positiveMaxYi,
      0,
      -Math.round(negativeMaxYi / 3),
      -Math.round((negativeMaxYi * 2) / 3),
      -negativeMaxYi,
    ]
    yValues.forEach((value) => {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(chartLeft, toY(value * 1e8), -0.2),
          new THREE.Vector3(studio ? chartRight : 4.8, toY(value * 1e8), -0.2),
        ]),
        value === 0
          ? new THREE.LineBasicMaterial({
              color: studio ? '#8496b2' : '#9cabbc',
              transparent: true,
              opacity: 0.35,
            })
          : gridMaterial,
      )
      scene.add(line)
      grids.push(line)
    })
    const percentX = (x: number) => ((x - LEFT) / (RIGHT - LEFT)) * 100
    const percentY = (y: number) => ((TOP - y) / (TOP - BOTTOM)) * 100
    if (cursor) {
      cursor.style.top = `${percentY(plotTop)}%`
      cursor.style.height = `${percentY(plotBottom) - percentY(plotTop)}%`
    }
    yValues.forEach((value) => {
      const tick = document.createElement('span')
      tick.className = `y-axis-tick${value === 0 ? ' zero-tick' : ''}`
      tick.textContent = `${value}`
      tick.style.left = `${percentX(chartLeft) - 2}%`
      tick.style.top = `${percentY(toY(value * 1e8))}%`
      axisLayer.appendChild(tick)
    })
    // Partial trading days end at the actual available minute, not a fabricated close.
    const ticks = makeTicks(session)
    const endTime = timeline.at(-1)
    if (endTime) ticks[ticks.length - 1] = { text: endTime, position: 1 }
    const startTime = timeline[0]
    if (startTime) ticks[0] = { text: startTime, position: 0 }
    ticks.forEach((tick) => {
      const found = timeline.indexOf(tick.text)
      if (found >= 0) tick.position = found / Math.max(timeline.length - 1, 1)
    })
    ticks
      .filter(
        (tick, i) =>
          i !== 1 ||
          (tick.text > (startTime ?? '') && tick.text < (endTime ?? '')),
      )
      .forEach((tick) => {
        const element = document.createElement('span')
        element.className = 'x-axis-tick'
        element.textContent = tick.text
        element.style.left = `${percentX(chartLeft + tick.position * (chartRight - chartLeft))}%`
        element.style.top = `${percentY(-7.6)}%`
        axisLayer.appendChild(element)
      })
    const visuals: FlowVisual[] = ranked.map((sector) => {
      const samples = sampleSeries(sector.minuteFlow, timeline)
      const points = samples.map(
        (value, i) =>
          new THREE.Vector3(
            chartLeft +
              (i / Math.max(samples.length - 1, 1)) * (chartRight - chartLeft),
            toY(value),
            0,
          ),
      )
      const positive = samples[0] >= 0
      const style = getFlowLineStyle(sector.netInflow, maxAbs)
      const geometry = new LineGeometry().setPositions(
        points.flatMap((point) => [point.x, point.y, point.z]),
      )
      const material = new LineMaterial({
        color: positive ? red.getHex() : green.getHex(),
        linewidth: style.linewidth,
        transparent: true,
        opacity: studio ? style.opacity * .83 : style.opacity,
      })
      const line = new Line2(geometry, material)
      line.frustumCulled = false
      scene.add(line)
      const marker = new THREE.Mesh(
        new THREE.CircleGeometry(
          (studio ? 0.043 : 0.036) + Math.sqrt(Math.abs(sector.netInflow) / maxAbs) * 0.018,
          16,
        ),
        new THREE.MeshBasicMaterial({ color: positive ? red : green }),
      )
      scene.add(marker)
      const connector = new Line2(
        new LineGeometry().setPositions([0, 0, 0, 0, 0, 0]),
        new LineMaterial({
          color: positive ? red.getHex() : green.getHex(),
          linewidth: 0.7,
          transparent: true,
          opacity: 0,
        }),
      )
      connector.frustumCulled = false
      scene.add(connector)
      const label = document.createElement('div')
      label.className = `flow-label ${positive ? 'inflow' : 'outflow'}`
      label.dataset.code = sector.code
      label.style.opacity = '0'
      const name = document.createElement('strong')
      name.textContent = sector.name
      const amount = document.createElement('span')
      label.append(name, amount)
      labelLayer.appendChild(label)
      return {
        sector,
        line,
        marker,
        connector,
        points,
        values: samples,
        label,
        amount,
        positive,
        value: samples[0],
        labelY: 0,
        rank: 0,
        labelOpacity: 0,
        partialSegment: -1,
        amountText: '',
        labelPlacement: '',
      }
    })
    let width = 1,
      height = 1,
      labelHeight = 1,
      lastIndex = -1
    const target = new THREE.Vector3()
    const draw = () => {
      const p = clamp(progressRef.current)
      const reveal = revealRef.current
      const axisOpacity = studio ? '1' : String(clamp(reveal * 2))
      if (axisLayer.style.opacity !== axisOpacity) axisLayer.style.opacity = axisOpacity
      if (cursor) {
        const pixelRatio = Math.max(1, window.devicePixelRatio || 1)
        const x = width * percentX(chartLeft + p * (chartRight - chartLeft)) / 100
        cursor.style.transform = `translateX(${Math.round(x * pixelRatio) / pixelRatio}px)`
        cursor.hidden = p === 1
      }
      const exact = p * Math.max(timeline.length - 1, 1)
      const index = Math.min(timeline.length - 1, Math.floor(exact))
      const ratio = exact - index
      let polarityChanged = false
      visuals.forEach((visual) => {
        const next = Math.min(index + 1, visual.points.length - 1)
        visual.marker.position
          .copy(visual.points[index])
          .lerp(visual.points[next], ratio)
        visual.value =
          visual.values[index] +
          (visual.values[next] - visual.values[index]) * ratio
        const positive = visual.value >= 0
        if (positive !== visual.positive) {
          polarityChanged = true
          visual.positive = positive
          const color = positive ? red : green
          ;(visual.line.material as LineMaterial).color.copy(color)
          ;(visual.connector.material as LineMaterial).color.copy(color)
          visual.marker.material.color.copy(color)
          visual.label.className = `flow-label ${positive ? 'inflow' : 'outflow'}`
        }
        visual.partialSegment = updateCurveReveal(
          visual.line.geometry as LineGeometry,
          visual.points,
          visual.partialSegment,
          index,
          visual.marker.position,
        )
        const amountText = formatAmount(visual.value)
        if (amountText !== visual.amountText) {
          visual.amountText = amountText
          visual.amount.textContent = amountText
        }
      })
      if (
        lastIndex < 0 ||
        polarityChanged ||
        (index !== lastIndex && (index % 5 === 0 || p === 1))
      ) {
        const ordered = [...visuals].sort(
          (a, b) =>
            b.value - a.value || a.sector.code.localeCompare(b.sector.code),
        )
        ordered.forEach((visual, rank) => {
          visual.labelY = getFlowLabelCenterPercent(rank, ordered.length)
          visual.rank = rank
        })
      }
      visuals.forEach((visual) => {
        const position = getFlowLabelPosition(
          width,
          height,
          visual.labelY,
          labelHeight,
          window.devicePixelRatio,
          labelLeft,
        )
        const visibility = reducedMotion ? 1 : getFlowLabelReveal(reveal, visual.rank, visuals.length)
        const enterOffset = (1 - visibility) * (studio ? 5 : 8)
        const dpr = Math.max(1, window.devicePixelRatio || 1)
        const left = position.left + (studio ? Math.round(enterOffset * dpr) / dpr : enterOffset)
        const placement = `${left}:${position.top}`
        if (placement !== visual.labelPlacement) {
          visual.labelPlacement = placement
          if (studio) {
            // Keep the text in normal paint instead of on each label's transform layer.
            visual.label.style.left = `${left}px`
            visual.label.style.top = `${position.top}px`
          } else {
            visual.label.style.transform = `translate(${left}px, ${position.top}px)`
          }
        }
        target
          .set(
            (left / width) * 2 - 1,
            (-position.centerY / height) * 2 + 1,
            0,
          )
          .unproject(camera)
        if (visibility !== visual.labelOpacity) {
          visual.labelOpacity = visibility
          visual.label.style.opacity = String(visibility)
        }
        visual.connector.visible = visibility > 0
        visual.marker.visible = studio || p > 0
        visual.line.visible = p > 0
        if (visual.connector.visible) {
          updateConnector(visual.connector, visual.marker.position, target)
          ;(visual.connector.material as LineMaterial).opacity = getFlowConnectorOpacity(p, visibility)
            * (studio ? .42 + .45 * clamp(p * 2) : 1)
        }
      })
      lastIndex = index
      renderer.render(scene, camera)
    }
    drawRef.current = draw
    const resize = () => {
      // Batch reads before writes; dimensions are cached for all playback frames.
      width = Math.max(1, host.clientWidth)
      height = Math.max(1, host.clientHeight)
      labelHeight = visuals[0]?.label.offsetHeight || 12
      const pixelRatio = getFlowPixelRatio(width, window.devicePixelRatio, recording)
      if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio)
      renderer.setSize(width, height, false)
      visuals.forEach((visual) => {
        ;(visual.line.material as LineMaterial).resolution.set(width, height)
        ;(visual.connector.material as LineMaterial).resolution.set(
          width,
          height,
        )
        ;(visual.line.material as LineMaterial).linewidth =
          getFlowLineStyle(visual.sector.netInflow, maxAbs).linewidth *
          (studio ? Math.max(1.05, width / 625) : Math.max(recording ? 1.18 : 1, width / 520))
        if (studio) (visual.connector.material as LineMaterial).linewidth = Math.max(.75, width / 825)
      })
      lastIndex = -1
      draw()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    return () => {
      observer.disconnect()
      drawRef.current = () => undefined
      visuals.forEach((visual) => {
        visual.line.geometry.dispose()
        ;(visual.line.material as LineMaterial).dispose()
        visual.connector.geometry.dispose()
        ;(visual.connector.material as LineMaterial).dispose()
        visual.marker.geometry.dispose()
        visual.marker.material.dispose()
      })
      grids.forEach((grid) => {
        grid.geometry.dispose()
        if (grid.material !== gridMaterial)
          (grid.material as THREE.Material).dispose()
      })
      gridMaterial.dispose()
      cursor?.remove()
      labelLayer.remove()
      axisLayer.remove()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [sectors, session, recording, reducedMotion, studio])
  useEffect(() => {
    drawRef.current()
  }, [progress, reveal])
  return (
    <div
      className="energy-scene"
      ref={hostRef}
      role="img"
      aria-label={`${sectors.length}个板块的分钟资金曲线，红色流入，绿色流出`}
    >
      {failed && (
        <p className="scene-error">
          图形加速不可用，请启用浏览器硬件加速后刷新。下方可查看数据明细。
        </p>
      )}
    </div>
  )
}
