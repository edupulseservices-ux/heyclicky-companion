import { AccentColor, VectorDiagramNode, VectorDiagramSpec } from '../../shared/types';

const VIEW_WIDTH = 1000;
const VIEW_HEIGHT = 560;

const DIAGRAM_COLORS: Record<AccentColor, string> = {
  orange: '#fb923c',
  red: '#f87171',
  green: '#4ade80',
  blue: '#60a5fa',
  yellow: '#facc15',
};

function nodeCenter(node: VectorDiagramNode): { x: number; y: number } {
  return { x: node.xNorm * VIEW_WIDTH, y: node.yNorm * VIEW_HEIGHT };
}

function boundaryPoint(node: VectorDiagramNode, toward: { x: number; y: number }): { x: number; y: number } {
  const center = nodeCenter(node);
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const halfWidth = (node.widthNorm * VIEW_WIDTH) / 2;
  const halfHeight = (node.heightNorm * VIEW_HEIGHT) / 2;
  let scale: number;

  if (node.shape === 'ellipse') {
    scale = 1 / Math.sqrt((dx / halfWidth) ** 2 + (dy / halfHeight) ** 2);
  } else if (node.shape === 'diamond') {
    scale = 1 / (Math.abs(dx) / halfWidth + Math.abs(dy) / halfHeight);
  } else {
    scale = Math.min(
      dx === 0 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(dx),
      dy === 0 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(dy),
    );
  }

  if (!Number.isFinite(scale)) scale = 0;
  return { x: center.x + dx * scale, y: center.y + dy * scale };
}

function wrapLabel(label: string): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of label.split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > 16 && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

function safeSvgId(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 80) || 'diagram';
}

export function VectorDiagramWidget({
  spec,
  widthPx,
  heightPx,
}: {
  spec: VectorDiagramSpec;
  widthPx: number;
  heightPx: number;
}) {
  const idPrefix = safeSvgId(`${spec.displayId}-${spec.id}`);
  const svgHeight = Math.max(100, heightPx - 42);

  return (
    <div
      role="img"
      aria-label={spec.title}
      style={{
        width: widthPx,
        height: heightPx,
        overflow: 'hidden',
        border: '1px solid rgba(148, 163, 184, 0.48)',
        borderRadius: 14,
        background: 'linear-gradient(145deg, rgba(15, 23, 42, 0.97), rgba(17, 24, 39, 0.94))',
        boxShadow: '0 16px 38px rgba(0, 0, 0, 0.38)',
        color: '#f8fafc',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          height: 42,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          padding: '0 14px',
          borderBottom: '1px solid rgba(148, 163, 184, 0.24)',
          color: '#e2e8f0',
          fontSize: 15,
          fontWeight: 700,
          letterSpacing: 0.2,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {spec.title}
      </div>
      <svg
        width={widthPx}
        height={svgHeight}
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          {spec.edges.map((edge, index) => (
            <marker
              key={index}
              id={`${idPrefix}-arrow-${index}`}
              markerWidth="10"
              markerHeight="10"
              refX="8"
              refY="5"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <path d="M0,0 L10,5 L0,10 Z" fill={DIAGRAM_COLORS[edge.color ?? 'blue']} />
            </marker>
          ))}
        </defs>
        {spec.edges.map((edge, index) => {
          const from = spec.nodes[edge.fromNode];
          const to = spec.nodes[edge.toNode];
          if (!from || !to) return null;

          const fromCenter = nodeCenter(from);
          const toCenter = nodeCenter(to);
          const start = boundaryPoint(from, toCenter);
          const end = boundaryPoint(to, fromCenter);
          const color = DIAGRAM_COLORS[edge.color ?? 'blue'];

          return (
            <g key={`edge-${index}`}>
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke={color}
                strokeWidth="5"
                strokeLinecap="round"
                markerEnd={edge.arrow ? `url(#${idPrefix}-arrow-${index})` : undefined}
              />
              {edge.label && (
                <text
                  x={(start.x + end.x) / 2}
                  y={(start.y + end.y) / 2 - 12}
                  textAnchor="middle"
                  fill="#e2e8f0"
                  stroke="#0f172a"
                  strokeWidth="7"
                  paintOrder="stroke"
                  fontSize="18"
                  fontWeight="600"
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}
        {spec.nodes.map((node, index) => {
          const center = nodeCenter(node);
          const nodeWidth = node.widthNorm * VIEW_WIDTH;
          const nodeHeight = node.heightNorm * VIEW_HEIGHT;
          const color = DIAGRAM_COLORS[node.color ?? 'blue'];
          const lines = wrapLabel(node.label);

          return (
            <g key={`node-${index}`}>
              {node.shape === 'ellipse' ? (
                <ellipse
                  cx={center.x}
                  cy={center.y}
                  rx={nodeWidth / 2}
                  ry={nodeHeight / 2}
                  fill={color}
                  fillOpacity={0.16}
                  stroke={color}
                  strokeWidth="4"
                />
              ) : node.shape === 'diamond' ? (
                <polygon
                  points={`${center.x},${center.y - nodeHeight / 2} ${center.x + nodeWidth / 2},${center.y} ${center.x},${center.y + nodeHeight / 2} ${center.x - nodeWidth / 2},${center.y}`}
                  fill={color}
                  fillOpacity={0.16}
                  stroke={color}
                  strokeWidth="4"
                  strokeLinejoin="round"
                />
              ) : (
                <rect
                  x={center.x - nodeWidth / 2}
                  y={center.y - nodeHeight / 2}
                  width={nodeWidth}
                  height={nodeHeight}
                  rx="16"
                  fill={color}
                  fillOpacity={0.16}
                  stroke={color}
                  strokeWidth="4"
                />
              )}
              <text
                x={center.x}
                y={center.y - ((lines.length - 1) * 22) / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#f8fafc"
                fontSize="20"
                fontWeight="700"
              >
                {lines.map((line, lineIndex) => (
                  <tspan key={lineIndex} x={center.x} dy={lineIndex === 0 ? 0 : 22}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
