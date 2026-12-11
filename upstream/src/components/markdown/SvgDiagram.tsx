import { memo, useMemo } from 'react'
import { DiagramViewport } from './DiagramViewport.js'

const tags = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'marker',
  'title', 'desc', 'use'])
const attributes = new Set(['id', 'class', 'viewbox', 'width', 'height', 'role', 'aria-label', 'xmlns',
  'version', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'fill-opacity', 'stroke-opacity', 'transform',
  'points', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'dx', 'dy',
  'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'clippathunits',
  'clip-path', 'mask', 'filter', 'marker-end', 'marker-start', 'marker-mid', 'text-anchor',
  'dominant-baseline', 'font-size', 'font-family', 'font-weight', 'letter-spacing',
  'preserveaspectratio', 'href', 'xlink:href'])
const color = /^(?:none|currentColor|transparent|#[\da-f]{3,8}|[a-z]{1,24}|url\(#[\w.-]+\))$/i
const numberOrText = /^[\w\s.,%()+#-]{1,100}$/

/** 只接受 SVG 基础图元和本地片段引用，丢弃脚本、事件、外链、foreignObject 与 CSS。 */
export function sanitizeSvg(source: string): string | null {
  if (source.length > 200_000 || typeof DOMParser === 'undefined') return null
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = doc.documentElement
  if (root.localName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null
  const nodes = [root, ...Array.from(root.querySelectorAll('*')).reverse()]
  for (const node of nodes) {
    if (!tags.has(node.localName.toLowerCase())) {
      node.remove()
      continue
    }
    for (const attr of Array.from(node.attributes)) {
      const key = attr.name.toLowerCase()
      const value = attr.value.trim()
      if (key.startsWith('on') || !attributes.has(key)) {
        node.removeAttributeNode(attr)
      } else if (key === 'href' || key === 'xlink:href') {
        if (!value.startsWith('#') || value.length > 120) node.removeAttributeNode(attr)
      } else if (key === 'fill' || key === 'stroke') {
        if (!color.test(value)) node.removeAttributeNode(attr)
      } else if (key === 'style') {
        // Inline style is intentionally omitted; use safe SVG presentation attributes instead.
        node.removeAttributeNode(attr)
      } else if (!numberOrText.test(value) && !['d', 'points', 'transform', 'viewbox'].includes(key)) {
        node.removeAttributeNode(attr)
      }
    }
  }
  if (root.querySelector('script,foreignObject,iframe,object,embed,image')) return null
  return new XMLSerializer().serializeToString(root)
}

export const SvgDiagram = memo(function SvgDiagram({ code }: { code: string }) {
  const safeSvg = useMemo(() => sanitizeSvg(code), [code])
  return safeSvg
    ? <DiagramViewport><div className="md-svg-diagram" role="img" dangerouslySetInnerHTML={{ __html: safeSvg }} /></DiagramViewport>
    : <div className="md-mermaid-status" role="status">SVG 无法安全解析或内容格式无效</div>
})
