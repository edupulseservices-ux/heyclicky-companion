import { describe, expect, it } from 'vitest';
import { ResponseParser, parseLegacyPointTags } from '../electron/core/response-parser';

describe('ResponseParser', () => {
  it('parses structured annotations including custom vector diagrams and an agent proposal', () => {
    const raw = JSON.stringify({
      answer: 'Click the highlighted button and follow the arrow.',
      mode: 'agent',
      annotations: {
        points: [{ display_id: 'DISPLAY-1', x_norm: 0.82, y_norm: 0.18, label: 'Settings', color: 'orange' }],
        arrows: [{ display_id: 'DISPLAY-1', from_x_norm: 0.2, from_y_norm: 0.7, to_x_norm: 0.7, to_y_norm: 0.3, label: 'drag' }],
        boxes: [{ display_id: 'DISPLAY-1', x_norm: 0.3, y_norm: 0.4, width_norm: 0.2, height_norm: 0.15, style: 'dashed' }],
        drawings: [{ kind: 'circle', display_id: 'DISPLAY-1', cx_norm: 0.5, cy_norm: 0.5, r_norm: 0.1, color: 'red' }],
        sticky_notes: [{ display_id: 'DISPLAY-1', x_norm: 0.4, y_norm: 0.2, text: 'Unplug first' }],
        diagrams: [{ display_id: 'DISPLAY-1', x_norm: 0.5, y_norm: 0.3, title: 'Board', kind: 'hardware_board', callouts: [{ label: 'CSI', x_norm: 0.5, y_norm: 0.5 }] }],
        vector_diagrams: [{
          display_id: 'DISPLAY-1',
          x_norm: 0.08,
          y_norm: 0.22,
          width_norm: 0.44,
          height_norm: 0.36,
          title: 'Process',
          nodes: [
            { label: 'Input', x_norm: 0.18, y_norm: 0.5, width_norm: 0.24, height_norm: 0.2, shape: 'box' },
            { label: 'Transform', x_norm: 0.5, y_norm: 0.5, width_norm: 0.24, height_norm: 0.2, shape: 'diamond' },
            { label: 'Result', x_norm: 0.82, y_norm: 0.5, width_norm: 0.24, height_norm: 0.2, shape: 'ellipse' },
          ],
          edges: [
            { from_node: 0, to_node: 1, label: 'change', arrow: true },
            { from_node: 1, to_node: 2, label: 'output', arrow: false },
            { from_node: 7, to_node: 1 },
          ],
        }],
      },
      agent_proposal: {
        title: 'Research creators',
        summary: 'Gather 10 AI creators as CSV',
        kind: 'write_csv_table',
        query_or_spec: 'top 10 ai creators',
        target_filename: 'creators.csv',
        steps: ['Search public lists', 'Write creators.csv'],
      },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1']);
    expect(parsed.answer).toBe('Click the highlighted button and follow the arrow.');
    expect(parsed.mode).toBe('agent');
    expect(parsed.annotations.points).toHaveLength(1);
    expect(parsed.annotations.arrows).toHaveLength(1);
    expect(parsed.annotations.boxes).toHaveLength(1);
    expect(parsed.annotations.drawings).toHaveLength(1);
    expect(parsed.annotations.stickyNotes).toHaveLength(1);
    expect(parsed.annotations.diagrams).toHaveLength(1);
    expect(parsed.annotations.vectorDiagrams).toHaveLength(1);
    expect(parsed.annotations.vectorDiagrams[0].nodes).toHaveLength(3);
    expect(parsed.annotations.vectorDiagrams[0].edges).toHaveLength(2);
    expect(parsed.annotations.vectorDiagrams[0].edges[1].arrow).toBe(false);
    expect(parsed.agentProposal?.targetFilename).toBe('creators.csv');
  });

  it('preserves multiline worked solutions in sticky notes beyond the short-label limit', () => {
    const working = [
      'Solve: 2x + 3 = 7',
      '2x = 4',
      'x = 2',
      ...Array.from({ length: 9 }, (_, index) => `Check ${index + 1}: 2(2) + 3 = 7`),
    ].join('\n');
    const parsed = ResponseParser.parse(JSON.stringify({
      answer: 'The solution is x = 2.',
      annotations: {
        sticky_notes: [{ display_id: 'DISPLAY-1', x_norm: 0.65, y_norm: 0.12, text: working }],
      },
    }), 'DISPLAY-1', ['DISPLAY-1']);

    expect(parsed.annotations.stickyNotes[0].text).toBe(working);
    expect(parsed.annotations.stickyNotes[0].text.length).toBeGreaterThan(140);
  });

  it('rejects malformed custom diagrams instead of rendering unbounded geometry', () => {
    const raw = JSON.stringify({
      answer: 'Here is the process.',
      annotations: {
        vector_diagrams: [{
          x_norm: 0.9,
          y_norm: 0.9,
          width_norm: 0.5,
          height_norm: 0.5,
          nodes: [
            { label: 'A', x_norm: 0.5, y_norm: 0.5 },
            { label: 'B', x_norm: 0.8, y_norm: 0.8 },
          ],
          edges: [{ from_node: 0, to_node: 1 }],
        }],
      },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1']);
    expect(parsed.annotations.vectorDiagrams).toHaveLength(0);
  });

  it('does not turn unsupported 3D diagram kinds into a hardware-board diagram', () => {
    const raw = JSON.stringify({
      answer: 'Here is the diagram.',
      annotations: {
        diagrams: [{
          display_id: 'DISPLAY-1',
          x_norm: 0.4,
          y_norm: 0.3,
          title: 'Unsupported',
          kind: 'arbitrary_generated_3d_model',
        }],
      },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1']);
    expect(parsed.annotations.diagrams).toHaveLength(0);
  });

  it('parses bounded custom 3D models and their part callout targets', () => {
    const raw = JSON.stringify({
      answer: 'This cutaway shows the engine parts.',
      annotations: {
        diagrams: [{
          display_id: 'DISPLAY-1',
          x_norm: 0.56,
          y_norm: 0.18,
          width_norm: 0.6,
          height_norm: 0.52,
          title: 'Jet engine cutaway',
          kind: 'custom_model',
          parts: [
            {
              shape: 'cylinder',
              x: 0,
              y: 0,
              z: 0,
              width: 1.8,
              height: 0.42,
              depth: 0.42,
              rotation_z: 1.57,
              color: 'blue',
            },
            {
              shape: 'torus',
              x: 0.35,
              y: 0,
              z: 0,
              width: 0.6,
              height: 0.6,
              depth: 0.6,
              color: 'orange',
            },
            { shape: 'sphere', x: -0.3, y: 0, z: 0, width: 0.3, height: 0.3, depth: 0.3 },
            { shape: 'cone', x: 0.8, y: 0, z: 0, width: 0.35, height: 0.35, depth: 0.35 },
            {
              shape: 'box',
              x: 100,
              y: 0,
              z: 0,
              width: 1,
              height: 1,
              depth: 1,
            },
          ],
          callouts: [{
            label: 'Compressor',
            x_norm: 0.16,
            y_norm: 0.42,
            target_x_norm: 0.44,
            target_y_norm: 0.5,
          }, {
            label: 'Turbine',
            x_norm: 0.84,
            y_norm: 0.58,
            target_x_norm: 0.68,
            target_y_norm: 0.5,
          }],
        }],
      },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1']);
    expect(parsed.annotations.diagrams).toHaveLength(1);
    expect(parsed.annotations.diagrams[0]).toMatchObject({
      kind: 'custom_model',
      callouts: [
        { label: 'Compressor', targetXNorm: 0.44, targetYNorm: 0.5 },
        { label: 'Turbine', targetXNorm: 0.68, targetYNorm: 0.5 },
      ],
    });
    expect(parsed.annotations.diagrams[0].parts?.slice(0, 2)).toMatchObject([
      { shape: 'cylinder', rotationZ: 1.57 },
      { shape: 'torus' },
    ]);
    expect(parsed.annotations.diagrams[0].widthNorm).toBeCloseTo(0.44);
  });

  it('keeps explicit vector flowcharts vector-only and adds a fallback when the model omits one', () => {
    const raw = JSON.stringify({
      answer: 'This flowchart shows the engine cycle: air enters the compressor, fuel burns in the combustor, and hot exhaust spins the turbine.',
      annotations: {
        diagrams: [{
          display_id: 'DISPLAY-1',
          x_norm: 0.55,
          y_norm: 0.2,
          width_norm: 0.35,
          height_norm: 0.4,
          title: 'Aircraft',
          kind: 'blueprint_aircraft',
        }],
        vector_diagrams: [],
      },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1'], 'Create a custom vector flowchart.');
    expect(parsed.annotations.diagrams).toHaveLength(0);
    expect(parsed.annotations.vectorDiagrams).toHaveLength(1);
    expect(parsed.annotations.vectorDiagrams[0].nodes.map((node) => node.label)).toEqual([
      'air enters the compressor',
      'fuel burns in the combustor',
      'hot exhaust spins the turbine',
    ]);
  });

  it('uses a 3D flow diagram when the request combines 3D and vector wording', () => {
    const raw = JSON.stringify({
      answer: 'Air enters the compressor, fuel burns in the combustor, then exhaust spins the turbine.',
      annotations: { diagrams: [], vector_diagrams: [] },
    });

    const parsed = ResponseParser.parse(
      raw,
      'DISPLAY-1',
      ['DISPLAY-1'],
      'Create a 3D vector diagram to explain how a jet engine works.',
    );

    expect(parsed.annotations.vectorDiagrams).toHaveLength(0);
    expect(parsed.annotations.diagrams).toMatchObject([
      {
        kind: 'flowchart_nodes',
        title: '3D Process Diagram',
        callouts: [
          { label: 'Air enters the compressor' },
          { label: 'fuel burns in the combustor' },
          { label: 'exhaust spins the turbine' },
        ],
      },
    ]);
  });

  it('provides a 3D aircraft model for an explicit request when the model omits one', () => {
    const raw = JSON.stringify({
      answer: 'This is an aircraft.',
      annotations: { diagrams: [], vector_diagrams: [] },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1'], 'Make this a 3D model.');
    expect(parsed.annotations.vectorDiagrams).toHaveLength(0);
    expect(parsed.annotations.diagrams).toMatchObject([
      {
        kind: 'blueprint_aircraft',
        title: 'Aircraft 3D Model',
        callouts: [{ label: 'Wing' }, { label: 'Engine' }],
      },
    ]);
  });

  it('does not claim an unsupported 3D model was generated', () => {
    const raw = JSON.stringify({
      answer: 'Here is a 3D model of the blender.',
      annotations: { diagrams: [], vector_diagrams: [] },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1'], 'Create a 3D model of a blender.');
    expect(parsed.annotations.diagrams).toHaveLength(0);
    expect(parsed.answer).toBe('I could not create a reliable 3D model from the available context.');
  });

  it('rejects custom 3D models without enough valid parts', () => {
    const raw = JSON.stringify({
      answer: 'Here is the model.',
      annotations: {
        diagrams: [{
          x_norm: 0.2,
          y_norm: 0.2,
          kind: 'custom_model',
          parts: [
            { shape: 'sphere', x: 0, y: 0, z: 0, width: 0.01, height: 1, depth: 1 },
            { shape: 'unknown', x: 0, y: 0, z: 0, width: 1, height: 1, depth: 1 },
          ],
        }],
      },
    });

    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1']);
    expect(parsed.annotations.diagrams).toHaveLength(0);
  });

  it('drops out-of-range or NaN points in JSON safely', () => {
    const raw = JSON.stringify({
      answer: 'Here you go.',
      annotations: {
        points: [
          { display_id: 'DISPLAY-1', x_norm: 1.4, y_norm: 0.2, label: 'Bad1' },
          { display_id: 'DISPLAY-1', x_norm: 'NaN', y_norm: 0.2, label: 'Bad2' },
          { display_id: 'DISPLAY-1', x_norm: 0.4, y_norm: 0.6, label: 'Good' },
        ],
      },
    });
    const parsed = ResponseParser.parse(raw, 'DISPLAY-1', ['DISPLAY-1']);
    expect(parsed.annotations.points).toHaveLength(1);
    expect(parsed.annotations.points[0].label).toBe('Good');
  });

  it('parses valid legacy [POINT:x,y:label:screenN] tags and leaves malformed ones as plain text', () => {
    const validIds = new Set(['DISPLAY-1', 'DISPLAY-2']);
    const text = 'Look here [POINT:0.25,0.75:Export:screen2] and ignore [POINT:99,-1:Broken] or [POINT:bad].';
    const res = parseLegacyPointTags(text, 'DISPLAY-1', validIds);
    expect(res.points).toHaveLength(1);
    expect(res.points[0].displayId).toBe('DISPLAY-2');
    expect(res.points[0].label).toBe('Export');
    expect(res.cleanText).toContain('[POINT:99,-1:Broken]');
    expect(res.cleanText).toContain('[POINT:bad]');
  });
});
