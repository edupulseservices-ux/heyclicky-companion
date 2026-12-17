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
