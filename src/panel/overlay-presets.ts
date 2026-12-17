import { SpatialAnnotationBundle } from '../../shared/types';

export interface OverlayPreset {
  id: string;
  name: string;
  subtitle: string;
  build: (displayId: string) => { label: string; bundle: SpatialAnnotationBundle };
}

export const OVERLAY_PRESETS: OverlayPreset[] = [
  {
    id: 'fl-arrow',
    name: 'FL Studio Drag Arrow',
    subtitle: 'Glowing orange pointer + drag arrow + pill label',
    build: (displayId) => ({
      label: 'Drag the DL Breaker loop from the browser onto Track 1 in the Playlist.',
      bundle: {
        points: [
          { displayId, xNorm: 0.2, yNorm: 0.72, label: 'DL Breaker.wav', color: 'orange' },
          { displayId, xNorm: 0.72, yNorm: 0.31, label: 'drag to playlist', color: 'orange' },
        ],
        arrows: [
          {
            displayId,
            fromXNorm: 0.22,
            fromYNorm: 0.7,
            toXNorm: 0.7,
            toYNorm: 0.32,
            label: 'drag to Track 1',
            color: 'orange',
          },
        ],
        boxes: [],
        drawings: [],
        stickyNotes: [],
        diagrams: [],
        vectorDiagrams: [],
      },
    }),
  },
  {
    id: 'spatial-anatomy',
    name: 'Spatial Callout Pointers',
    subtitle: 'Multi-target red triangle pointers with pill labels',
    build: (displayId) => ({
      label: 'Pointing to the deltoid and pectoralis regions on your active display.',
      bundle: {
        points: [
          { displayId, xNorm: 0.38, yNorm: 0.45, label: 'deltoid', color: 'red' },
          { displayId, xNorm: 0.54, yNorm: 0.54, label: 'pectoralis', color: 'red' },
        ],
        arrows: [],
        boxes: [],
        drawings: [],
        stickyNotes: [],
        diagrams: [],
        vectorDiagrams: [],
      },
    }),
  },
  {
    id: 'chalk-geometry',
    name: 'Chalk Drawing & Dashed Box',
    subtitle: 'Pythagorean chalk triangle + dashed highlight region',
    build: (displayId) => ({
      label: 'This highlighted section forms a 3-4-5 right triangle (4² + 3² = 5²).',
      bundle: {
        points: [{ displayId, xNorm: 0.56, yNorm: 0.36, label: 'hypotenuse C', color: 'red' }],
        arrows: [],
        boxes: [
          {
            displayId,
            xNorm: 0.34,
            yNorm: 0.55,
            widthNorm: 0.16,
            heightNorm: 0.18,
            label: 'area = 16',
            style: 'dashed',
            color: 'yellow',
          },
        ],
        drawings: [
          {
            kind: 'polygon',
            displayId,
            color: 'red',
            label: 'a² + b² = c²',
            points: [
              { xNorm: 0.36, yNorm: 0.52 },
              { xNorm: 0.54, yNorm: 0.52 },
              { xNorm: 0.54, yNorm: 0.33 },
            ],
          },
        ],
        stickyNotes: [],
        diagrams: [],
        vectorDiagrams: [],
      },
    }),
  },
  {
    id: 'vector-flowchart',
    name: 'Custom Vector Flowchart',
    subtitle: 'Labeled nodes connected by directional arrows',
    build: (displayId) => ({
      label: 'Sunlight powers the leaf, which produces glucose and oxygen.',
      bundle: {
        points: [],
        arrows: [],
        boxes: [],
        drawings: [],
        stickyNotes: [],
        diagrams: [],
        vectorDiagrams: [
          {
            id: 'photosynthesis-flow',
            displayId,
            xNorm: 0.06,
            yNorm: 0.25,
            widthNorm: 0.48,
            heightNorm: 0.38,
            title: 'Photosynthesis',
            nodes: [
              { label: 'Sunlight', xNorm: 0.16, yNorm: 0.5, widthNorm: 0.23, heightNorm: 0.22, shape: 'ellipse', color: 'yellow' },
              { label: 'Leaf', xNorm: 0.5, yNorm: 0.5, widthNorm: 0.23, heightNorm: 0.22, shape: 'box', color: 'green' },
              { label: 'Glucose + O2', xNorm: 0.84, yNorm: 0.5, widthNorm: 0.28, heightNorm: 0.22, shape: 'box', color: 'blue' },
            ],
            edges: [
              { fromNode: 0, toNode: 1, label: 'energy', arrow: true, color: 'yellow' },
              { fromNode: 1, toNode: 2, label: 'produces', arrow: true, color: 'green' },
            ],
          },
        ],
      },
    }),
  },
  {
    id: 'rpi-3d-sticky',
    name: '3D Hardware + Sticky Note',
    subtitle: 'Exploded 3D board & camera module + handwritten sticky note',
    build: (displayId) => ({
      label: 'Power off and unplug first, then seat the camera ribbon into the 20-pin CSI port.',
      bundle: {
        points: [{ displayId, xNorm: 0.65, yNorm: 0.58, label: '20-pin CSI', color: 'green' }],
        arrows: [],
        boxes: [],
        drawings: [],
        stickyNotes: [
          {
            id: 'note-demo-1',
            displayId,
            xNorm: 0.31,
            yNorm: 0.34,
            text: 'Power off\nUnplug first!',
            color: 'yellow',
          },
        ],
        diagrams: [
          {
            id: 'diag-rpi',
            displayId,
            xNorm: 0.52,
            yNorm: 0.28,
            widthNorm: 0.28,
            heightNorm: 0.34,
            title: 'Camera Ribbon Assembly',
            kind: 'hardware_board',
            callouts: [
              { label: 'Camera', xNorm: 0.64, yNorm: 0.25 },
              { label: 'GPIO / 20-pin', xNorm: 0.38, yNorm: 0.72 },
            ],
          },
        ],
        vectorDiagrams: [],
      },
    }),
  },
  {
    id: 'aircraft-blueprint',
    name: '3D Blueprint Schematic',
    subtitle: 'Interactive wireframe 3D model overlay',
    build: (displayId) => ({
      label: 'Showing 3D aerodynamic wireframe reference over your workspace.',
      bundle: {
        points: [],
        arrows: [],
        boxes: [],
        drawings: [],
        stickyNotes: [],
        diagrams: [
          {
            id: 'diag-plane',
            displayId,
            xNorm: 0.55,
            yNorm: 0.24,
            widthNorm: 0.32,
            heightNorm: 0.36,
            title: 'Airframe Wireframe',
            kind: 'blueprint_aircraft',
            callouts: [
              { label: 'Main Wing', xNorm: 0.52, yNorm: 0.42 },
              { label: 'Empennage', xNorm: 0.22, yNorm: 0.56 },
            ],
          },
        ],
        vectorDiagrams: [],
      },
    }),
  },
];
