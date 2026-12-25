import {
  AccentColor,
  AgentActionKind,
  AgentTaskProposal,
  AssistantStructuredResponse,
  Diagram3DPart,
  Diagram3DSpec,
  SpatialAnnotationBundle,
  SpatialArrow,
  SpatialBox,
  SpatialDrawShape,
  SpatialPoint,
  StickyNote,
  VectorDiagramEdge,
  VectorDiagramNode,
  VectorDiagramSpec,
} from '../../shared/types';
import { isValidNormalizedUnit } from '../screen/coordinate-mapper';

function emptyAnnotations(): SpatialAnnotationBundle {
  return {
    points: [],
    arrows: [],
    boxes: [],
    drawings: [],
    stickyNotes: [],
    diagrams: [],
    vectorDiagrams: [],
  };
}

function asAccentColor(value: unknown): AccentColor | undefined {
  if (value === 'orange' || value === 'red' || value === 'green' || value === 'blue' || value === 'yellow') {
    return value;
  }
  return undefined;
}

function sanitizeLabel(value: unknown, maxLen = 80): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function resolveDisplayId(rawId: unknown, defaultDisplayId: string, validDisplayIds: Set<string>): string | null {
  if (typeof rawId === 'string' && rawId.trim()) {
    const trimmed = rawId.trim();
    if (validDisplayIds.size === 0 || validDisplayIds.has(trimmed)) {
      return trimmed;
    }
    // Map legacy screen1 / screenN aliases if only one display exists
    const m = /^screen(\d+)$/i.exec(trimmed);
    if (m) {
      const idx = Number(m[1]) - 1;
      const list = Array.from(validDisplayIds);
      if (idx >= 0 && idx < list.length) return list[idx];
    }
    return null;
  }
  return defaultDisplayId;
}

function parsePoints(raw: unknown, defaultDisplayId: string, validDisplayIds: Set<string>): SpatialPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: SpatialPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const xNorm = Number(rec.x_norm ?? rec.xNorm);
    const yNorm = Number(rec.y_norm ?? rec.yNorm);
    if (!isValidNormalizedUnit(xNorm) || !isValidNormalizedUnit(yNorm)) continue;
    const displayId = resolveDisplayId(rec.display_id ?? rec.displayId, defaultDisplayId, validDisplayIds);
    if (!displayId) continue;
    const label = sanitizeLabel(rec.label, 64);
    out.push({
      displayId,
      xNorm,
      yNorm,
      label: label || 'Target',
      color: asAccentColor(rec.color),
    });
  }
  return out;
}

function parseArrows(raw: unknown, defaultDisplayId: string, validDisplayIds: Set<string>): SpatialArrow[] {
  if (!Array.isArray(raw)) return [];
  const out: SpatialArrow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const fromXNorm = Number(rec.from_x_norm ?? rec.fromXNorm);
    const fromYNorm = Number(rec.from_y_norm ?? rec.fromYNorm);
    const toXNorm = Number(rec.to_x_norm ?? rec.toXNorm);
    const toYNorm = Number(rec.to_y_norm ?? rec.toYNorm);
    if (
      !isValidNormalizedUnit(fromXNorm) ||
      !isValidNormalizedUnit(fromYNorm) ||
      !isValidNormalizedUnit(toXNorm) ||
      !isValidNormalizedUnit(toYNorm)
    ) {
      continue;
    }
    const displayId = resolveDisplayId(rec.display_id ?? rec.displayId, defaultDisplayId, validDisplayIds);
    if (!displayId) continue;
    out.push({
      displayId,
      fromXNorm,
      fromYNorm,
      toXNorm,
      toYNorm,
      label: sanitizeLabel(rec.label, 64) || undefined,
      color: asAccentColor(rec.color),
    });
  }
  return out;
}

function parseBoxes(raw: unknown, defaultDisplayId: string, validDisplayIds: Set<string>): SpatialBox[] {
  if (!Array.isArray(raw)) return [];
  const out: SpatialBox[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const xNorm = Number(rec.x_norm ?? rec.xNorm);
    const yNorm = Number(rec.y_norm ?? rec.yNorm);
    const widthNorm = Number(rec.width_norm ?? rec.widthNorm);
    const heightNorm = Number(rec.height_norm ?? rec.heightNorm);
    if (
      !isValidNormalizedUnit(xNorm) ||
      !isValidNormalizedUnit(yNorm) ||
      !Number.isFinite(widthNorm) ||
      !Number.isFinite(heightNorm) ||
      widthNorm <= 0 ||
      widthNorm > 1 ||
      heightNorm <= 0 ||
      heightNorm > 1
    ) {
      continue;
    }
    const displayId = resolveDisplayId(rec.display_id ?? rec.displayId, defaultDisplayId, validDisplayIds);
    if (!displayId) continue;
    out.push({
      displayId,
      xNorm,
      yNorm,
      widthNorm,
      heightNorm,
      label: sanitizeLabel(rec.label, 64) || undefined,
      style: rec.style === 'solid' ? 'solid' : 'dashed',
      color: asAccentColor(rec.color),
    });
  }
  return out;
}

function parseDrawings(raw: unknown, defaultDisplayId: string, validDisplayIds: Set<string>): SpatialDrawShape[] {
  if (!Array.isArray(raw)) return [];
  const out: SpatialDrawShape[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const displayId = resolveDisplayId(rec.display_id ?? rec.displayId, defaultDisplayId, validDisplayIds);
    if (!displayId) continue;
    const color = asAccentColor(rec.color);
    const label = sanitizeLabel(rec.label, 48) || undefined;

    if (rec.kind === 'line') {
      const x1Norm = Number(rec.x1_norm ?? rec.x1Norm);
      const y1Norm = Number(rec.y1_norm ?? rec.y1Norm);
      const x2Norm = Number(rec.x2_norm ?? rec.x2Norm);
      const y2Norm = Number(rec.y2_norm ?? rec.y2Norm);
      if (
        isValidNormalizedUnit(x1Norm) &&
        isValidNormalizedUnit(y1Norm) &&
        isValidNormalizedUnit(x2Norm) &&
        isValidNormalizedUnit(y2Norm)
      ) {
        out.push({ kind: 'line', displayId, x1Norm, y1Norm, x2Norm, y2Norm, color, label });
      }
    } else if (rec.kind === 'circle') {
      const cxNorm = Number(rec.cx_norm ?? rec.cxNorm);
      const cyNorm = Number(rec.cy_norm ?? rec.cyNorm);
      const rNorm = Number(rec.r_norm ?? rec.rNorm);
      if (
        isValidNormalizedUnit(cxNorm) &&
        isValidNormalizedUnit(cyNorm) &&
        Number.isFinite(rNorm) &&
        rNorm > 0 &&
        rNorm <= 0.5
      ) {
        out.push({ kind: 'circle', displayId, cxNorm, cyNorm, rNorm, color, label });
      }
    } else if (rec.kind === 'polygon' && Array.isArray(rec.points)) {
      const pts: Array<{ xNorm: number; yNorm: number }> = [];
      let allValid = true;
      for (const pt of rec.points) {
        if (!pt || typeof pt !== 'object') {
          allValid = false;
          break;
        }
        const p = pt as Record<string, unknown>;
        const xNorm = Number(p.x_norm ?? p.xNorm);
        const yNorm = Number(p.y_norm ?? p.yNorm);
        if (!isValidNormalizedUnit(xNorm) || !isValidNormalizedUnit(yNorm)) {
          allValid = false;
          break;
        }
        pts.push({ xNorm, yNorm });
      }
      if (allValid && pts.length >= 3) {
        out.push({ kind: 'polygon', displayId, points: pts, color, label });
      }
    } else if (rec.kind === 'text') {
      const xNorm = Number(rec.x_norm ?? rec.xNorm);
      const yNorm = Number(rec.y_norm ?? rec.yNorm);
      const text = sanitizeLabel(rec.text, 80);
      if (isValidNormalizedUnit(xNorm) && isValidNormalizedUnit(yNorm) && text) {
        out.push({ kind: 'text', displayId, xNorm, yNorm, text, color });
      }
    }
  }
  return out;
}

function parseStickyNotes(raw: unknown, defaultDisplayId: string, validDisplayIds: Set<string>): StickyNote[] {
  if (!Array.isArray(raw)) return [];
  const out: StickyNote[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const xNorm = Number(rec.x_norm ?? rec.xNorm);
    const yNorm = Number(rec.y_norm ?? rec.yNorm);
    const text =
      typeof rec.text === 'string'
        ? rec.text
            .replace(/\r\n?/g, '\n')
            .replace(/[^\S\n]+/g, ' ')
            .replace(/\n[ \t]+/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
            .slice(0, 600)
        : '';
    if (!isValidNormalizedUnit(xNorm) || !isValidNormalizedUnit(yNorm) || !text) continue;
    const displayId = resolveDisplayId(rec.display_id ?? rec.displayId, defaultDisplayId, validDisplayIds);
    if (!displayId) continue;
    const noteColor =
      rec.color === 'blue' || rec.color === 'pink' || rec.color === 'green' ? rec.color : 'yellow';
    out.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : `note-${i}`,
      displayId,
      xNorm,
      yNorm,
      text,
      color: noteColor,
    });
  }
  return out;
}

function parse3DParts(raw: unknown): Diagram3DPart[] {
  if (!Array.isArray(raw)) return [];
  const parts: Diagram3DPart[] = [];

  for (const item of raw.slice(0, 24)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const shape = rec.shape;
    if (
      shape !== 'box' &&
      shape !== 'sphere' &&
      shape !== 'cylinder' &&
      shape !== 'cone' &&
      shape !== 'torus'
    ) {
      continue;
    }

    const x = Number(rec.x);
    const y = Number(rec.y);
    const z = Number(rec.z);
    const width = Number(rec.width);
    const height = Number(rec.height);
    const depth = Number(rec.depth);
    const rotationX = Number(rec.rotation_x ?? rec.rotationX ?? 0);
    const rotationY = Number(rec.rotation_y ?? rec.rotationY ?? 0);
    const rotationZ = Number(rec.rotation_z ?? rec.rotationZ ?? 0);
    if (
      ![x, y, z].every((value) => Number.isFinite(value) && value >= -2 && value <= 2) ||
      ![width, height, depth].every((value) => Number.isFinite(value) && value >= 0.05 && value <= 2.4) ||
      ![rotationX, rotationY, rotationZ].every((value) => Number.isFinite(value) && Math.abs(value) <= Math.PI)
    ) {
      continue;
    }

    parts.push({
      shape,
      x,
      y,
      z,
      width,
      height,
      depth,
      rotationX,
      rotationY,
      rotationZ,
      color: asAccentColor(rec.color),
    });
  }

  return parts;
}

function parseDiagrams(raw: unknown, defaultDisplayId: string, validDisplayIds: Set<string>): Diagram3DSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: Diagram3DSpec[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const xNorm = Number(rec.x_norm ?? rec.xNorm);
    const yNorm = Number(rec.y_norm ?? rec.yNorm);
    const rawWidthNorm = Number(rec.width_norm ?? rec.widthNorm ?? 0.28);
    const rawHeightNorm = Number(rec.height_norm ?? rec.heightNorm ?? 0.3);
    if (
      !isValidNormalizedUnit(xNorm) ||
      !isValidNormalizedUnit(yNorm) ||
      !Number.isFinite(rawWidthNorm) ||
      !Number.isFinite(rawHeightNorm) ||
      rawWidthNorm <= 0 ||
      rawWidthNorm > 1 ||
      rawHeightNorm <= 0 ||
      rawHeightNorm > 1
    ) {
      continue;
    }
    const widthNorm = Math.min(rawWidthNorm, 1 - xNorm);
    const heightNorm = Math.min(rawHeightNorm, 1 - yNorm);
    if (widthNorm <= 0 || heightNorm <= 0) continue;

    const displayId = resolveDisplayId(rec.display_id ?? rec.displayId, defaultDisplayId, validDisplayIds);
    if (!displayId) continue;
    const kind = rec.kind;
    if (
      kind !== 'hardware_board' &&
      kind !== 'geometry_prism' &&
      kind !== 'blueprint_aircraft' &&
      kind !== 'flowchart_nodes' &&
      kind !== 'custom_model'
    ) {
      continue;
    }
    const parts = kind === 'custom_model' ? parse3DParts(rec.parts) : [];

    const calloutsRaw = Array.isArray(rec.callouts) ? rec.callouts.slice(0, 8) : [];
    const callouts = calloutsRaw
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => {
        const cx = Number(c.x_norm ?? c.xNorm ?? 0.5);
        const cy = Number(c.y_norm ?? c.yNorm ?? 0.5);
        const targetX = Number(c.target_x_norm ?? c.targetXNorm);
        const targetY = Number(c.target_y_norm ?? c.targetYNorm);
        return {
          label: sanitizeLabel(c.label, 40) || 'Part',
          xNorm: isValidNormalizedUnit(cx) ? cx : 0.5,
          yNorm: isValidNormalizedUnit(cy) ? cy : 0.5,
          ...(isValidNormalizedUnit(targetX) && isValidNormalizedUnit(targetY)
            ? { targetXNorm: targetX, targetYNorm: targetY }
            : {}),
        };
      });
    if (
      kind === 'custom_model' &&
      (parts.length < 4 ||
        callouts.filter((callout) => callout.targetXNorm !== undefined && callout.targetYNorm !== undefined).length < 2)
    ) {
      continue;
    }

    out.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : `diagram-${i}`,
      displayId,
      xNorm,
      yNorm,
      widthNorm,
      heightNorm,
      title: sanitizeLabel(rec.title, 60) || '3D Reference',
      kind,
      callouts,
      ...(kind === 'custom_model' ? { parts } : {}),
    });
  }
  return out;
}

function parseVectorDiagrams(
  raw: unknown,
  defaultDisplayId: string,
  validDisplayIds: Set<string>,
): VectorDiagramSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: VectorDiagramSpec[] = [];

  for (let i = 0; i < Math.min(raw.length, 3); i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const xNorm = Number(rec.x_norm ?? rec.xNorm);
    const yNorm = Number(rec.y_norm ?? rec.yNorm);
    const rawWidthNorm = Number(rec.width_norm ?? rec.widthNorm);
    const rawHeightNorm = Number(rec.height_norm ?? rec.heightNorm);
    if (
      !isValidNormalizedUnit(xNorm) ||
      !isValidNormalizedUnit(yNorm) ||
      !Number.isFinite(rawWidthNorm) ||
      !Number.isFinite(rawHeightNorm) ||
      rawWidthNorm < 0.18 ||
      rawHeightNorm < 0.16
    ) {
      continue;
    }

    const displayId = resolveDisplayId(rec.display_id ?? rec.displayId, defaultDisplayId, validDisplayIds);
    if (!displayId) continue;

    const widthNorm = Math.min(rawWidthNorm, 0.78, 1 - xNorm);
    const heightNorm = Math.min(rawHeightNorm, 0.62, 1 - yNorm);
    if (widthNorm < 0.18 || heightNorm < 0.16) continue;

    const rawNodes = Array.isArray(rec.nodes) ? rec.nodes.slice(0, 8) : [];
    const nodes: VectorDiagramNode[] = [];
    const nodeIndexMap = new Map<number, number>();
    rawNodes.forEach((rawNode, rawIndex) => {
      if (!rawNode || typeof rawNode !== 'object') return;
      const node = rawNode as Record<string, unknown>;
      const rawX = Number(node.x_norm ?? node.xNorm);
      const rawY = Number(node.y_norm ?? node.yNorm);
      const rawNodeWidth = Number(node.width_norm ?? node.widthNorm ?? 0.2);
      const rawNodeHeight = Number(node.height_norm ?? node.heightNorm ?? 0.14);
      if (
        !isValidNormalizedUnit(rawX) ||
        !isValidNormalizedUnit(rawY) ||
        !Number.isFinite(rawNodeWidth) ||
        !Number.isFinite(rawNodeHeight) ||
        rawNodeWidth < 0.06 ||
        rawNodeWidth > 0.6 ||
        rawNodeHeight < 0.06 ||
        rawNodeHeight > 0.5
      ) {
        return;
      }

      const width = rawNodeWidth;
      const height = rawNodeHeight;
      const shape =
        node.shape === 'ellipse' || node.shape === 'diamond'
          ? node.shape
          : 'box';
      nodes.push({
        label: sanitizeLabel(node.label, 48) || `Step ${nodes.length + 1}`,
        xNorm: Math.min(0.96 - width / 2, Math.max(0.04 + width / 2, rawX)),
        yNorm: Math.min(0.96 - height / 2, Math.max(0.04 + height / 2, rawY)),
        widthNorm: width,
        heightNorm: height,
        shape,
        color: asAccentColor(node.color),
      });
      nodeIndexMap.set(rawIndex, nodes.length - 1);
    });

    if (nodes.length < 2) continue;
    const rawEdges = Array.isArray(rec.edges) ? rec.edges.slice(0, 12) : [];
    const edges: VectorDiagramEdge[] = [];
    for (const rawEdge of rawEdges) {
      if (!rawEdge || typeof rawEdge !== 'object') continue;
      const edge = rawEdge as Record<string, unknown>;
      const rawFrom = Number(edge.from_node ?? edge.fromNode ?? edge.from);
      const rawTo = Number(edge.to_node ?? edge.toNode ?? edge.to);
      if (!Number.isInteger(rawFrom) || !Number.isInteger(rawTo)) continue;
      const fromNode = nodeIndexMap.get(rawFrom);
      const toNode = nodeIndexMap.get(rawTo);
      if (fromNode === undefined || toNode === undefined || fromNode === toNode) continue;
      edges.push({
        fromNode,
        toNode,
        label: sanitizeLabel(edge.label, 32) || undefined,
        arrow: edge.arrow !== false,
        color: asAccentColor(edge.color),
      });
    }
    if (edges.length === 0) continue;

    out.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id.slice(0, 80) : `vector-diagram-${i}`,
      displayId,
      xNorm,
      yNorm,
      widthNorm,
      heightNorm,
      title: sanitizeLabel(rec.title, 60) || 'Diagram',
      nodes,
      edges,
    });
  }

  return out;
}

function fallbackDiagramLabels(answer: string, requestText: string): string[] {
  let content = answer.trim();
  const colonIndex = content.indexOf(':');
  if (colonIndex >= 0 && colonIndex < 120) {
    content = content.slice(colonIndex + 1);
  } else {
    content = content.replace(
      /^(?:here(?:'s| is)\s+(?:a\s+)?(?:technical\s+)?(?:flow\s?chart|diagram)\s+(?:showing|of)\s+)/i,
      '',
    );
  }

  const labels = content
    .replace(/(?:->|→|\bthen\b|\bnext\b|\bfinally\b|\band\b)/gi, ',')
    .split(/[;,!?\.]/)
    .map((label) => sanitizeLabel(label.replace(/^(?:and|then|also)\s+/i, ''), 48))
    .filter(Boolean)
    .slice(0, 5);
  if (labels.length >= 2) return labels;

  const summary = sanitizeLabel(content || answer, 40);
  if (!summary) return [];
  return explicitlyRequestsVectorFlowchart(requestText) || /\bflow\s?chart\b/i.test(answer)
    ? ['Start', summary, 'Result']
    : ['Overview', summary];
}

function explicitlyRequestsVectorFlowchart(requestText: string): boolean {
  if (/\b(?:3d|3[- ]d|three[- ]d|three[- ]dimensional)\b/i.test(requestText)) return false;
  return (
    /\b(?:custom\s+)?vector\s+(?:flow\s?chart|diagram)\b/i.test(requestText) ||
    /\b(?:create|make|draw|generate|build|show)\b.{0,40}\bflow\s?chart\b/i.test(requestText)
  );
}

function explicitlyRequests3DModel(requestText: string): boolean {
  const mentions3D = /\b(?:3d|3[- ]d|three[- ]d|three[- ]dimensional)\b/i.test(requestText);
  const mentionsVisualAction = /\b(?:make|create|generate|build|show|see|render|draw|turn|convert|give|want|need)\b/i.test(
    requestText,
  );
  const mentionsModel = /\b(?:model|object|diagram|view|visual|graphic|version|render)\b/i.test(requestText);
  return (
    (mentions3D && (mentionsVisualAction || mentionsModel)) ||
    /\bmodel\s+(?:this|it|that)\b/i.test(requestText) ||
    /\b(?:make|create|generate|build|show|render|draw|give me)\b.{0,32}\b(?:model|object)\b/i.test(requestText)
  );
}

function fallback3DDiagram(requestText: string, answer: string, displayId: string): Diagram3DSpec | undefined {
  const subject = `${requestText} ${answer}`.toLowerCase();
  let kind: Diagram3DSpec['kind'];
  let title: string;
  let callouts: Diagram3DSpec['callouts'];

  if (/\b(?:vector\s+(?:flow\s?chart|diagram)|flow\s?chart)\b/i.test(requestText)) {
    kind = 'flowchart_nodes';
    title = '3D Process Diagram';
    const positions = [
      { xNorm: 0.18, yNorm: 0.2, targetXNorm: 0.28, targetYNorm: 0.45 },
      { xNorm: 0.82, yNorm: 0.5, targetXNorm: 0.5, targetYNorm: 0.5 },
      { xNorm: 0.2, yNorm: 0.78, targetXNorm: 0.72, targetYNorm: 0.55 },
    ];
    callouts = fallbackDiagramLabels(answer, requestText)
      .slice(0, positions.length)
      .map((label, index) => ({ label, ...positions[index] }));
  } else if (/\b(?:aircraft|airplane|fighter|jet|mig[- ]?\d+)\b/.test(subject)) {
    kind = 'blueprint_aircraft';
    title = 'Aircraft 3D Model';
    callouts = [
      { label: 'Wing', xNorm: 0.18, yNorm: 0.25, targetXNorm: 0.55, targetYNorm: 0.45 },
      { label: 'Engine', xNorm: 0.82, yNorm: 0.72, targetXNorm: 0.78, targetYNorm: 0.52 },
    ];
  } else if (/\b(?:circuit board|motherboard|raspberry\s*pi|pcb)\b/.test(subject)) {
    kind = 'hardware_board';
    title = 'Circuit Board 3D Model';
    callouts = [
      { label: 'Processor', xNorm: 0.2, yNorm: 0.28, targetXNorm: 0.48, targetYNorm: 0.5 },
      { label: 'GPIO pins', xNorm: 0.8, yNorm: 0.72, targetXNorm: 0.52, targetYNorm: 0.7 },
    ];
  } else if (/\b(?:prism|pyramid)\b/.test(subject)) {
    kind = 'geometry_prism';
    title = '3D Geometry Model';
    callouts = [
      { label: 'Apex', xNorm: 0.76, yNorm: 0.25, targetXNorm: 0.5, targetYNorm: 0.28 },
      { label: 'Base', xNorm: 0.22, yNorm: 0.75, targetXNorm: 0.5, targetYNorm: 0.75 },
    ];
  } else {
    return undefined;
  }

  return {
    id: 'doom-explicit-3d-fallback',
    displayId,
    xNorm: 0.56,
    yNorm: 0.2,
    widthNorm: 0.38,
    heightNorm: 0.52,
    title,
    kind,
    callouts,
  };
}

function ensureRequestedGraphics(
  annotations: SpatialAnnotationBundle,
  answer: string,
  requestText: string,
  displayId: string,
): string {
  const explicitVectorRequest = explicitlyRequestsVectorFlowchart(requestText);
  if (explicitVectorRequest) {
    annotations.diagrams = [];
  }
  if (explicitVectorRequest && annotations.vectorDiagrams.length > 0) return answer;

  const explicit3DRequest = !explicitVectorRequest && explicitlyRequests3DModel(requestText);
  if (explicit3DRequest) {
    annotations.vectorDiagrams = [];
    if (annotations.diagrams.length > 0) return answer;
    const fallback = fallback3DDiagram(requestText, answer, displayId);
    if (fallback) {
      annotations.diagrams.push(fallback);
      return answer;
    }
    return 'I could not create a reliable 3D model from the available context.';
  }

  if (annotations.vectorDiagrams.length > 0) return answer;

  const claimsFlowchart = /\bflow\s?chart\b/i.test(answer);
  const hasAnyGraphics =
    annotations.points.length > 0 ||
    annotations.arrows.length > 0 ||
    annotations.boxes.length > 0 ||
    annotations.drawings.length > 0 ||
    annotations.stickyNotes.length > 0 ||
    annotations.diagrams.length > 0;
  const needsFallback =
    explicitVectorRequest ||
    claimsFlowchart ||
    (/\b(?:explain|how does|how do|show me how|walk me through|break down)\b/i.test(requestText) && !hasAnyGraphics);
  if (!needsFallback) return answer;

  const labels = fallbackDiagramLabels(answer, requestText);
  if (labels.length < 2) return answer;

  const nodeSpacing = 1 / (labels.length + 1);
  const nodeWidth = Math.min(0.22, 0.8 / labels.length);
  annotations.vectorDiagrams.push({
    id: 'doom-explanation-fallback',
    displayId,
    xNorm: 0.06,
    yNorm: 0.22,
    widthNorm: 0.62,
    heightNorm: 0.42,
    title: explicitVectorRequest ? 'Flowchart' : 'How it works',
    nodes: labels.map((label, index) => ({
      label,
      xNorm: nodeSpacing * (index + 1),
      yNorm: 0.5,
      widthNorm: nodeWidth,
      heightNorm: 0.22,
      shape: 'box',
      color: 'blue',
    })),
    edges: labels.slice(1).map((_, index) => ({
      fromNode: index,
      toNode: index + 1,
      arrow: true,
      color: 'blue',
    })),
  });
  return answer;
}

function parseAgentProposal(raw: unknown): AgentTaskProposal | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const title = sanitizeLabel(rec.title, 70);
  const summary = sanitizeLabel(rec.summary, 240);
  const queryOrSpec = sanitizeLabel(rec.query_or_spec ?? rec.queryOrSpec, 400);
  if (!title || !queryOrSpec) return undefined;

  const rawKind = rec.kind;
  const kind: AgentActionKind =
    rawKind === 'web_research' ||
    rawKind === 'write_markdown_report' ||
    rawKind === 'write_csv_table' ||
    rawKind === 'workspace_bundle'
      ? rawKind
      : 'write_markdown_report';

  const rawFilename = sanitizeLabel(rec.target_filename ?? rec.targetFilename, 80) || 'doom-agent-output.md';
  const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '-');
  const steps = Array.isArray(rec.steps)
    ? rec.steps.filter((s): s is string => typeof s === 'string').map((s) => sanitizeLabel(s, 100)).filter(Boolean)
    : ['Gather requested information', `Write output file ${safeFilename} in agent workspace`];

  return {
    id: `agent-${Date.now().toString(36)}`,
    title,
    summary: summary || title,
    kind,
    queryOrSpec,
    targetFilename: safeFilename,
    steps,
    estimatedImpact: sanitizeLabel(rec.estimated_impact ?? rec.estimatedImpact, 120) || `Creates ${safeFilename} inside agent workspace`,
  };
}

/**
 * Parses legacy inline tag format `[POINT:x,y:label:screenN]` strictly.
 * Malformed tags are preserved as plain text.
 */
export function parseLegacyPointTags(
  rawText: string,
  defaultDisplayId: string,
  validDisplayIds: Set<string>,
): { cleanText: string; points: SpatialPoint[] } {
  const points: SpatialPoint[] = [];
  const tagRegex = /\[POINT:([^\]]+)\]/g;

  const cleanText = rawText.replace(tagRegex, (fullMatch, body: string) => {
    const parts = body.split(':');
    if (parts.length < 2) return fullMatch;
    const coords = parts[0].split(',').map((s) => Number(s.trim()));
    if (coords.length !== 2 || !isValidNormalizedUnit(coords[0]) || !isValidNormalizedUnit(coords[1])) {
      return fullMatch;
    }
    const label = sanitizeLabel(parts[1], 64);
    const rawDisplay = parts[2]?.trim();
    const displayId = rawDisplay
      ? resolveDisplayId(rawDisplay, defaultDisplayId, validDisplayIds)
      : defaultDisplayId;
    if (!displayId) return fullMatch;
    points.push({
      displayId,
      xNorm: coords[0],
      yNorm: coords[1],
      label: label || 'Target',
    });
    return '';
  });

  return {
    cleanText: cleanText.replace(/\s{2,}/g, ' ').trim(),
    points,
  };
}

function tryExtractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fencedMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;

  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

export class ResponseParser {
  static parse(
    rawOutput: string,
    defaultDisplayId: string,
    validDisplayIds: string[] = [],
    requestText = '',
  ): AssistantStructuredResponse {
    const validSet = new Set(validDisplayIds);
    if (validSet.size === 0 && defaultDisplayId) {
      validSet.add(defaultDisplayId);
    }

    const jsonObj = tryExtractJsonObject(rawOutput);
    if (jsonObj && typeof jsonObj.answer === 'string') {
      const annotations = emptyAnnotations();
      const annSource =
        jsonObj.annotations && typeof jsonObj.annotations === 'object'
          ? (jsonObj.annotations as Record<string, unknown>)
          : jsonObj;

      annotations.points = parsePoints(annSource.points ?? jsonObj.points, defaultDisplayId, validSet);
      annotations.arrows = parseArrows(annSource.arrows, defaultDisplayId, validSet);
      annotations.boxes = parseBoxes(annSource.boxes, defaultDisplayId, validSet);
      annotations.drawings = parseDrawings(annSource.drawings, defaultDisplayId, validSet);
      annotations.stickyNotes = parseStickyNotes(annSource.sticky_notes ?? annSource.stickyNotes, defaultDisplayId, validSet);
      annotations.diagrams = parseDiagrams(annSource.diagrams, defaultDisplayId, validSet);
      annotations.vectorDiagrams = parseVectorDiagrams(
        annSource.vector_diagrams ?? annSource.vectorDiagrams,
        defaultDisplayId,
        validSet,
      );

      const agentProposal = parseAgentProposal(jsonObj.agent_proposal ?? jsonObj.agentProposal);
      const mode: 'companion' | 'agent' =
        jsonObj.mode === 'agent' || Boolean(agentProposal) ? 'agent' : 'companion';

      // Also parse any legacy tags if model mixed them into answer
      const legacy = parseLegacyPointTags(jsonObj.answer, defaultDisplayId, validSet);
      annotations.points.push(...legacy.points);
      const answer = legacy.cleanText || jsonObj.answer.trim();
      const finalAnswer = ensureRequestedGraphics(annotations, answer, requestText, defaultDisplayId);

      return {
        answer: finalAnswer,
        mode,
        annotations,
        agentProposal,
      };
    }

    const legacy = parseLegacyPointTags(rawOutput, defaultDisplayId, validSet);
    const annotations = emptyAnnotations();
    annotations.points = legacy.points;
      const answer = ensureRequestedGraphics(annotations, legacy.cleanText, requestText, defaultDisplayId);

    return {
        answer,
      mode: 'companion',
      annotations,
    };
  }
}
