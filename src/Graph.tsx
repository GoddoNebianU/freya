import { forceCollide, forceX, forceY, forceZ } from 'd3-force-3d';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D, {
  type ForceGraphMethods,
  type LinkObject,
  type NodeObject,
} from 'react-force-graph-3d';
import SpriteText from 'three-spritetext';
import type { PerspectiveCamera } from 'three';
import type { Entry } from './api';
import type { ColorScheme } from './colors';
import { graphBackground, graphText } from './theme';

type Node = { id: number; title: string; tags: string[] };
type Link = { source: number; target: number; color: string; curvature: number; curveRotation: number };
type GNode = NodeObject<Node>;
type GLink = LinkObject<Node, Link>;
// react-force-graph 的 TS 类型只声明了 cameraPosition 的 setter 形式
type CameraPose = { x: number; y: number; z: number; lookAt: { x: number; y: number; z: number } };

export default function Graph({
  entries,
  colors,
  dark,
  onEdit,
}: {
  entries: Entry[];
  colors: ColorScheme;
  dark: boolean;
  onEdit: (entry: Entry) => void;
}) {
  const graphRef = useRef<ForceGraphMethods<GNode, GLink> | undefined>(undefined);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const data = useMemo(() => {
    const nodes: Node[] = entries.map(({ id, title, tags }) => ({ id, title, tags }));
    const links: Link[] = [];
    for (let i = 0; i < entries.length - 1; i++) {
      const source = entries[i]!;
      for (let j = i + 1; j < entries.length; j++) {
        const target = entries[j]!;
        const shared = source.tags.filter((tag) => target.tags.includes(tag));
        shared.forEach((tag, index) => {
          links.push({
            source: source.id,
            target: target.id,
            color: colors.tagColor(tag),
            curvature: shared.length > 1 ? 0.16 : 0,
            curveRotation: (index * Math.PI * 2) / shared.length,
          });
        });
      }
    }
    return { nodes, links };
  }, [entries, colors]);

  const needsFit = useRef(true);
  // 用户自己动过视角后，就不再自动取景，避免把视角抢回去
  const userMoved = useRef(false);
  const fitAt = useRef(0);

  useEffect(() => {
    needsFit.current = true;
    userMoved.current = false;
  }, [data]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;

    graph.d3Force('charge')?.strength(-280);
    graph.d3Force('link')?.distance(70);
    graph.d3Force('collision', forceCollide(12));
    graph.d3Force('gravity-x', forceX(0).strength(0.05));
    graph.d3Force('gravity-y', forceY(0).strength(0.05));
    graph.d3Force('gravity-z', forceZ(0).strength(0.05));
  }, [size.width, size.height]);

  const fitCamera = useCallback(() => {
    const graph = graphRef.current;
    if (!graph) return;
    if (data.nodes.length < 2) {
      graph.cameraPosition({ x: 0, y: 0, z: 160 }, { x: 0, y: 0, z: 0 }, 600);
      return;
    }
    const bbox = graph.getGraphBbox();
    const center = {
      x: (bbox.x[0] + bbox.x[1]) / 2,
      y: (bbox.y[0] + bbox.y[1]) / 2,
      z: (bbox.z[0] + bbox.z[1]) / 2,
    };
    const camera = graph.camera() as PerspectiveCamera;
    const tanY = Math.tan((camera.fov * Math.PI) / 360);
    const tanX = tanY * camera.aspect;
    const halfWidth = (bbox.x[1] - bbox.x[0]) / 2 + 36;
    const halfHeight = (bbox.y[1] - bbox.y[0]) / 2 + 12;
    const halfDepth = (bbox.z[1] - bbox.z[0]) / 2;
    const distance = Math.max(halfHeight / tanY, halfWidth / tanX) + halfDepth;
    const spread = distance * 1.06;
    graph.cameraPosition({ x: center.x, y: center.y, z: center.z + spread }, center, 600);
  }, [data.nodes.length]);

  const handleEngineStop = useCallback(() => {
    if (!needsFit.current) return;
    needsFit.current = false;
    if (userMoved.current) return;
    fitAt.current = performance.now();
    fitCamera();
  }, [fitCamera]);

  const markUserMoved = useCallback(() => {
    userMoved.current = true;
    const graph = graphRef.current;
    // 自动取景动画（600ms）还没结束就上手了：立刻停在当前位置，别和手指抢
    if (!graph || performance.now() - fitAt.current > 700) return;
    fitAt.current = 0;
    const pose = (graph as unknown as { cameraPosition: () => CameraPose }).cameraPosition();
    graph.cameraPosition({ x: pose.x, y: pose.y, z: pose.z }, pose.lookAt, 0);
  }, []);

  const nodeObject = useCallback(
    (node: GNode) => {
      const text = node.tags.length
        ? `${node.title}\n${node.tags.map((tag) => `#${tag}`).join('  ')}`
        : node.title;
      const sprite = new SpriteText(text, 6.5, graphText(dark));
      sprite.fontFace = 'ui-sans-serif, system-ui, "PingFang SC", "Noto Sans SC", sans-serif';
      sprite.fontSize = 72;
      sprite.fontWeight = '600';
      sprite.backgroundColor = colors.entryBackground(node.tags);
      sprite.borderColor = colors.entryColor(node.tags);
      sprite.borderWidth = 1;
      sprite.borderRadius = 1.5;
      sprite.padding = [2, 1];
      return sprite;
    },
    [colors, dark],
  );

  const handleNodeClick = useCallback(
    (node: GNode) => {
      const entry = entries.find((e) => e.id === node.id);
      if (entry) onEdit(entry);
    },
    [entries, onEdit],
  );

  return (
    <div
      ref={wrapRef}
      className="h-full w-full cursor-grab active:cursor-grabbing"
      onPointerDown={markUserMoved}
      onWheel={markUserMoved}
    >
      {size.width > 0 && (
        <ForceGraph3D<Node, Link>
          ref={graphRef}
          width={size.width}
          height={size.height}
          graphData={data}
          warmupTicks={30}
          cooldownTicks={120}
          backgroundColor={graphBackground(dark)}
          showNavInfo={false}
          nodeThreeObject={nodeObject}
          linkColor="color"
          linkCurvature="curvature"
          linkCurveRotation="curveRotation"
          linkOpacity={dark ? 0.5 : 0.65}
          linkWidth={1}
          enableNodeDrag={false}
          onNodeClick={handleNodeClick}
          onEngineStop={handleEngineStop}
        />
      )}
    </div>
  );
}
