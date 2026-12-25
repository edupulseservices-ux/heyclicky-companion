import { useEffect, useState } from 'react';
import { AccentColor, OverlayStatePayload } from '../../shared/types';
import { Diagram3DWidget } from './Diagram3DWidget';
import { VectorDiagramWidget } from './VectorDiagramWidget';

const ACCENT_HEX: Record<AccentColor, { main: string; glow: string; pillBg: string }> = {
  orange: { main: '#f97316', glow: 'rgba(249, 115, 22, 0.6)', pillBg: 'rgba(234, 88, 12, 0.92)' },
  red: { main: '#ef4444', glow: 'rgba(239, 68, 68, 0.6)', pillBg: 'rgba(220, 38, 38, 0.92)' },
  green: { main: '#10b981', glow: 'rgba(16, 185, 129, 0.6)', pillBg: 'rgba(5, 150, 105, 0.92)' },
  blue: { main: '#3b82f6', glow: 'rgba(59, 130, 246, 0.6)', pillBg: 'rgba(37, 99, 235, 0.92)' },
  yellow: { main: '#eab308', glow: 'rgba(234, 179, 8, 0.58)', pillBg: 'rgba(202, 138, 4, 0.94)' },
};

const STICKY_COLORS = {
  yellow: { bg: '#fef08a', border: '#eab308', ink: '#1f2937' },
  blue: { bg: '#bae6fd', border: '#38bdf8', ink: '#0f172a' },
  pink: { bg: '#fbcfe8', border: '#f472b6', ink: '#1f2937' },
  green: { bg: '#bbf7d0', border: '#4ade80', ink: '#064e3b' },
};

function CursorWaveform({ color, level, active }: { color: string; level: number; active: boolean }) {
  const heights = [0.45, 0.8, 1.0, 0.72, 0.5];
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2.5, height: 16 }}>
      {heights.map((base, idx) => {
        const dynamicScale = active ? Math.max(0.35, Math.min(1.25, base * (0.55 + level * 1.1))) : 0.35;
        return (
          <span
            key={idx}
            style={{
              width: 3,
              height: 14,
              borderRadius: 99,
              backgroundColor: color,
              boxShadow: `0 0 8px ${color}`,
              transform: `scaleY(${dynamicScale})`,
              animation: active ? `doom-bar-bounce ${0.55 + idx * 0.09}s ease-in-out infinite` : 'none',
            }}
          />
        );
      })}
    </div>
  );
}

export function OverlayView() {
  const [payload, setPayload] = useState<
    (OverlayStatePayload & { displayBounds?: { x: number; y: number; width: number; height: number } }) | null
  >(null);

  useEffect(() => {
    document.body.classList.add('overlay-body');
    const api = window.doomApi;
    if (!api) return;
    return api.onOverlayState((next) => {
      setPayload(next);
    });
  }, []);

  if (!payload) return null;

  const width = payload.displayBounds?.width ?? window.innerWidth;
  const height = payload.displayBounds?.height ?? window.innerHeight;

  const isAgentMode = payload.sessionState === 'AGENT_EXECUTING' || payload.agentTask?.status === 'running';
  const activeAccentKey: AccentColor = isAgentMode ? 'green' : payload.accentColor;
  const theme = ACCENT_HEX[activeAccentKey];

  const isSpeakingOrListening =
    payload.sessionState === 'LISTENING' ||
    payload.sessionState === 'SPEAKING' ||
    payload.sessionState === 'THINKING' ||
    payload.sessionState === 'CAPTURING' ||
    payload.sessionState === 'TRANSCRIBING';

  // Clamp cursor buddy inside display bounds
  const buddyX = Math.min(width - 140, Math.max(16, payload.cursorDip.x + 22));
  const buddyY = Math.min(height - 60, Math.max(48, payload.cursorDip.y + 18));

  const { points, arrows, boxes, drawings, stickyNotes, diagrams, vectorDiagrams } = payload.annotations;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {/* 1. Top-Center Notch / Status Pill (matches hello.mov & it-draws-too-omg.mov) */}
      {(payload.sessionState !== 'IDLE' || payload.errorMessage) && (
        <div
          style={{
            position: 'absolute',
            top: 8,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '7px 16px',
            borderRadius: 999,
            background: payload.errorMessage ? 'rgba(127, 29, 29, 0.92)' : 'rgba(13, 15, 20, 0.88)',
            border: `1px solid ${payload.errorMessage ? 'rgba(248,113,113,0.55)' : 'rgba(255,255,255,0.16)'}`,
            backdropFilter: 'blur(16px)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.35)',
            color: '#ffffff',
            fontSize: 13,
            fontWeight: 600,
            zIndex: 40,
            animation: 'doom-float-in 180ms ease-out',
          }}
        >
          <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 12, color: theme.main }}>^ ω ^</span>
          <CursorWaveform
            color={payload.errorMessage ? '#fca5a5' : theme.main}
            level={payload.audioLevel}
            active={isSpeakingOrListening || isAgentMode}
          />
          <span>{payload.errorMessage ? `Error: ${payload.errorMessage.slice(0, 72)}` : payload.statusText}</span>
          {payload.sessionState !== 'IDLE' && (
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.62)', fontWeight: 500 }}>Esc to cancel</span>
          )}
        </div>
      )}

      {/* 2. Top-Right Dark Frosted Agent Mode Toast (matches doom-agent.mp4) */}
      {payload.agentTask && (
        <div
          style={{
            position: 'absolute',
            top: 22,
            right: 24,
            width: 290,
            padding: '12px 14px',
            borderRadius: 14,
            background: 'rgba(17, 19, 24, 0.9)',
            border: '1px solid rgba(255,255,255,0.16)',
            backdropFilter: 'blur(18px)',
            boxShadow: '0 16px 36px rgba(0,0,0,0.4)',
            color: '#f8fafc',
            zIndex: 38,
            animation: 'doom-float-in 200ms ease-out',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>{payload.agentTask.title}</span>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background:
                  payload.agentTask.status === 'completed'
                    ? '#10b981'
                    : payload.agentTask.status === 'failed'
                    ? '#ef4444'
                    : '#f97316',
                boxShadow: '0 0 10px currentColor',
              }}
            />
          </div>
          <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 8 }}>{payload.agentTask.detail}</div>
          <div
            style={{
              height: 4,
              borderRadius: 99,
              background: 'rgba(255,255,255,0.12)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${Math.round(payload.agentTask.progress * 100)}%`,
                height: '100%',
                background: payload.agentTask.status === 'completed' ? '#10b981' : '#f97316',
                transition: 'width 240ms ease-out',
              }}
            />
          </div>
        </div>
      )}

      {/* 3. Cursor-Adjacent Floating Buddy (5-bar waveform + mini status pill) */}
      {payload.cursorBuddyEnabled && payload.sessionState !== 'IDLE' && (
        <div
          style={{
            position: 'absolute',
            left: buddyX,
            top: buddyY,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            zIndex: 36,
            transition: 'left 45ms linear, top 45ms linear',
          }}
        >
          <div
            style={{
              padding: '4px 7px',
              borderRadius: 10,
              background: 'rgba(15, 23, 42, 0.78)',
              border: `1px solid ${theme.glow}`,
              backdropFilter: 'blur(10px)',
              boxShadow: `0 4px 16px ${theme.glow}`,
            }}
          >
            <CursorWaveform color={theme.main} level={payload.audioLevel} active={isSpeakingOrListening || isAgentMode} />
          </div>
        </div>
      )}

      {/* 4. SVG Spatial Layer: Arrows, Dashed Highlight Boxes, Chalk/Vector Drawings */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0, zIndex: 20 }}
      >
        <defs>
          {(['orange', 'red', 'green', 'blue', 'yellow'] as AccentColor[]).map((c) => (
            <marker
              key={c}
              id={`arrowhead-${c}`}
              markerWidth="10"
              markerHeight="8"
              refX="8"
              refY="4"
              orient="auto"
            >
              <polygon points="0 0, 10 4, 0 8" fill={ACCENT_HEX[c].main} />
            </marker>
          ))}
          <filter id="doom-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Highlight Boxes */}
        {boxes.map((b, i) => {
          const cKey = b.color ?? 'yellow';
          const col = ACCENT_HEX[cKey].main;
          const x = b.xNorm * width;
          const y = b.yNorm * height;
          const w = b.widthNorm * width;
          const h = b.heightNorm * height;
          return (
            <g key={`box-${i}`}>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={8}
                fill={`${col}18`}
                stroke={col}
                strokeWidth={2.5}
                strokeDasharray={b.style === 'solid' ? undefined : '8 6'}
                filter="url(#doom-glow)"
                style={{ animation: b.style === 'solid' ? undefined : 'doom-dash-march 1.2s linear infinite' }}
              />
            </g>
          );
        })}

        {/* Animated Vector Arrows */}
        {arrows.map((a, i) => {
          const cKey = a.color ?? 'orange';
          const col = ACCENT_HEX[cKey].main;
          const x1 = a.fromXNorm * width;
          const y1 = a.fromYNorm * height;
          const x2 = a.toXNorm * width;
          const y2 = a.toYNorm * height;
          return (
            <line
              key={`arrow-${i}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={col}
              strokeWidth={3}
              strokeLinecap="round"
              markerEnd={`url(#arrowhead-${cKey})`}
              filter="url(#doom-glow)"
            />
          );
        })}

        {/* Chalk / Geometric Drawings */}
        {drawings.map((d, i) => {
          const col = ACCENT_HEX[d.color ?? 'red'].main;
          if (d.kind === 'line') {
            return (
              <line
                key={`draw-l-${i}`}
                x1={d.x1Norm * width}
                y1={d.y1Norm * height}
                x2={d.x2Norm * width}
                y2={d.y2Norm * height}
                stroke={col}
                strokeWidth={3.2}
                strokeLinecap="round"
                filter="url(#doom-glow)"
              />
            );
          }
          if (d.kind === 'circle') {
            return (
              <circle
                key={`draw-c-${i}`}
                cx={d.cxNorm * width}
                cy={d.cyNorm * height}
                r={d.rNorm * Math.min(width, height)}
                fill={`${col}14`}
                stroke={col}
                strokeWidth={3}
                filter="url(#doom-glow)"
              />
            );
          }
          if (d.kind === 'polygon') {
            const ptsStr = d.points.map((p) => `${p.xNorm * width},${p.yNorm * height}`).join(' ');
            return (
              <polygon
                key={`draw-p-${i}`}
                points={ptsStr}
                fill={`${col}1a`}
                stroke={col}
                strokeWidth={3}
                strokeLinejoin="round"
                filter="url(#doom-glow)"
              />
            );
          }
          return null;
        })}
      </svg>

      {/* Box Labels */}
      {boxes.map((b, i) =>
        b.label ? (
          <div
            key={`box-lbl-${i}`}
            style={{
              position: 'absolute',
              left: b.xNorm * width,
              top: Math.max(8, b.yNorm * height - 28),
              background: ACCENT_HEX[b.color ?? 'yellow'].pillBg,
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: 999,
              boxShadow: '0 4px 14px rgba(0,0,0,0.28)',
              zIndex: 25,
            }}
          >
            {b.label}
          </div>
        ) : null,
      )}

      {/* Arrow Labels */}
      {arrows.map((a, i) =>
        a.label ? (
          <div
            key={`arrow-lbl-${i}`}
            style={{
              position: 'absolute',
              left: ((a.fromXNorm + a.toXNorm) / 2) * width,
              top: ((a.fromYNorm + a.toYNorm) / 2) * height - 24,
              transform: 'translateX(-50%)',
              background: ACCENT_HEX[a.color ?? 'orange'].pillBg,
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 700,
              padding: '4px 12px',
              borderRadius: 999,
              boxShadow: `0 6px 18px ${ACCENT_HEX[a.color ?? 'orange'].glow}`,
              zIndex: 26,
            }}
          >
            {a.label}
          </div>
        ) : null,
      )}

      {/* Drawing Text Labels */}
      {drawings.map((d, i) => {
        const c = ACCENT_HEX[d.color ?? 'red'];
        if (d.kind === 'text') {
          return (
            <div
              key={`draw-txt-${i}`}
              style={{
                position: 'absolute',
                left: d.xNorm * width,
                top: d.yNorm * height,
                background: c.pillBg,
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                boxShadow: `0 4px 14px ${c.glow}`,
                zIndex: 27,
              }}
            >
              {d.text}
            </div>
          );
        }
        if (d.label) {
          const lx =
            d.kind === 'line'
              ? ((d.x1Norm + d.x2Norm) / 2) * width
              : d.kind === 'circle'
              ? d.cxNorm * width
              : d.points[0].xNorm * width;
          const ly =
            d.kind === 'line'
              ? ((d.y1Norm + d.y2Norm) / 2) * height
              : d.kind === 'circle'
              ? d.cyNorm * height
              : d.points[0].yNorm * height;
          return (
            <div
              key={`draw-lbl-${i}`}
              style={{
                position: 'absolute',
                left: lx,
                top: ly,
                transform: 'translate(-50%, -120%)',
                background: c.pillBg,
                color: '#fff',
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 9px',
                borderRadius: 999,
                boxShadow: `0 4px 12px ${c.glow}`,
                zIndex: 27,
              }}
            >
              {d.label}
            </div>
          );
        }
        return null;
      })}

      {/* 5. Glowing Directional Triangle Pointers + Pill Labels (matches doom-fl.mp4 & doom-spatial.mp4) */}
      {points.map((pt, i) => {
        const c = ACCENT_HEX[pt.color ?? activeAccentKey];
        const px = pt.xNorm * (width - 1);
        const py = pt.yNorm * (height - 1);
        return (
          <div
            key={`pt-${i}`}
            style={{
              position: 'absolute',
              left: px,
              top: py,
              zIndex: 30,
              transition: 'left 360ms cubic-bezier(0.22, 1, 0.36, 1), top 360ms cubic-bezier(0.22, 1, 0.36, 1)',
              animation: 'doom-float-in 200ms ease-out',
            }}
          >
            {/* Pulse halo */}
            <div
              style={{
                position: 'absolute',
                left: -14,
                top: -14,
                width: 28,
                height: 28,
                borderRadius: 999,
                border: `2px solid ${c.main}`,
                animation: 'doom-pulse-ring 1.6s ease-out infinite',
              }}
            />
            {/* Glowing triangle cursor pointer */}
            <svg
              width="26"
              height="26"
              viewBox="0 0 26 26"
              style={{
                transform: 'translate(-4px, -4px)',
                filter: `drop-shadow(0 0 8px ${c.glow})`,
              }}
            >
              <polygon points="3,2 22,11 10,22" fill={c.main} stroke="#ffffff" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            {/* Labeled frosted pill */}
            <div
              style={{
                position: 'absolute',
                left: 22,
                top: 12,
                background: c.pillBg,
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 700,
                padding: '5px 12px',
                borderRadius: 10,
                whiteSpace: 'nowrap',
                border: '1px solid rgba(255,255,255,0.3)',
                boxShadow: `0 8px 22px ${c.glow}`,
              }}
            >
              {pt.label}
            </div>
          </div>
        );
      })}

      {/* 6. Floating Handwritten Sticky Notes (matches hello.mov) */}
      {stickyNotes.map((note) => {
        const pal = STICKY_COLORS[note.color ?? 'yellow'];
        const detailedNote = note.text.length > 70 || note.text.includes('\n');
        const noteWidth = detailedNote ? Math.min(320, Math.max(220, width * 0.28), Math.max(1, width - 24)) : 170;
        const noteMaxHeight = detailedNote ? Math.max(160, height * 0.68) : 128;
        const noteLeft = Math.max(8, Math.min(note.xNorm * width, width - noteWidth - 8));
        const noteTop = Math.max(8, Math.min(note.yNorm * height, height - noteMaxHeight - 8));
        return (
          <div
            key={note.id}
            className="handwritten-font"
            style={{
              position: 'absolute',
              left: noteLeft,
              top: noteTop,
              width: noteWidth,
              minHeight: detailedNote ? 140 : 120,
              maxHeight: detailedNote ? noteMaxHeight : undefined,
              overflowY: detailedNote ? 'auto' : undefined,
              padding: '14px 16px',
              background: pal.bg,
              borderBottom: `3px solid ${pal.border}`,
              color: pal.ink,
              fontSize: detailedNote ? 18 : 22,
              lineHeight: detailedNote ? 1.25 : 1.15,
              fontWeight: 700,
              whiteSpace: detailedNote ? 'pre-wrap' : undefined,
              overflowWrap: detailedNote ? 'anywhere' : undefined,
              transform: 'rotate(-2.5deg)',
              boxShadow: '0 14px 30px rgba(0,0,0,0.22)',
              zIndex: 28,
              animation: 'doom-float-in 220ms ease-out',
            }}
          >
            {note.text}
          </div>
        );
      })}

      {/* 7. 3D Visual Diagrams / Schematics (matches hello.mov Raspberry Pi & Aircraft blueprint) */}
      {diagrams.map((dg) => (
        <div
          key={dg.id}
          style={{
            position: 'absolute',
            left: dg.xNorm * width,
            top: dg.yNorm * height,
            zIndex: 29,
          }}
        >
          <Diagram3DWidget
            spec={dg}
            widthPx={Math.max(220, Math.round(dg.widthNorm * width))}
            heightPx={Math.max(180, Math.round(dg.heightNorm * height))}
          />
        </div>
      ))}
      {vectorDiagrams.map((diagram) => {
        const left = diagram.xNorm * width;
        const top = diagram.yNorm * height;
        const widthPx = Math.max(1, Math.min(width - left, Math.max(260, Math.round(diagram.widthNorm * width))));
        const heightPx = Math.max(1, Math.min(height - top, Math.max(190, Math.round(diagram.heightNorm * height))));
        return (
          <div
            key={`${diagram.displayId}-${diagram.id}`}
            style={{
              position: 'absolute',
              left,
              top,
              zIndex: 30,
            }}
          >
            <VectorDiagramWidget spec={diagram} widthPx={widthPx} heightPx={heightPx} />
          </div>
        );
      })}

      {/* 8. Bottom Caption Bar when speaking/pointing with text */}
      {payload.answerText && (
        <div
          style={{
            position: 'absolute',
            bottom: 34,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: Math.min(760, width - 80),
            padding: '10px 18px',
            borderRadius: 14,
            background: 'rgba(13, 15, 20, 0.84)',
            border: '1px solid rgba(255,255,255,0.14)',
            backdropFilter: 'blur(14px)',
            color: '#f8fafc',
            fontSize: 15,
            fontWeight: 500,
            lineHeight: 1.4,
            textAlign: 'center',
            boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
            zIndex: 35,
          }}
        >
          {payload.answerText}
        </div>
      )}
    </div>
  );
}
