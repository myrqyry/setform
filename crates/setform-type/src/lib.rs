use rustybuzz::{Face as BuzzFace, UnicodeBuffer};
use serde::{Deserialize, Serialize};
use ttf_parser::{Face as TtfFace, GlyphId, OutlineBuilder};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Point2 {
    pub x: f32,
    pub y: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum PathCmd {
    MoveTo(Point2),
    LineTo(Point2),
    QuadTo { ctrl: Point2, to: Point2 },
    CurveTo { ctrl1: Point2, ctrl2: Point2, to: Point2 },
    Close,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct GlyphOutline {
    pub glyph_id: u16,
    pub commands: Vec<PathCmd>,
    pub advance: f32,
}

struct OutlineCollector {
    commands: Vec<PathCmd>,
    scale: f32,
}

impl OutlineBuilder for OutlineCollector {
    fn move_to(&mut self, x: f32, y: f32) {
        self.commands.push(PathCmd::MoveTo(Point2 { x: x * self.scale, y: y * self.scale }));
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.commands.push(PathCmd::LineTo(Point2 { x: x * self.scale, y: y * self.scale }));
    }
    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        self.commands.push(PathCmd::QuadTo {
            ctrl: Point2 { x: x1 * self.scale, y: y1 * self.scale },
            to: Point2 { x: x * self.scale, y: y * self.scale },
        });
    }
    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        self.commands.push(PathCmd::CurveTo {
            ctrl1: Point2 { x: x1 * self.scale, y: y1 * self.scale },
            ctrl2: Point2 { x: x2 * self.scale, y: y2 * self.scale },
            to: Point2 { x: x * self.scale, y: y * self.scale },
        });
    }
    fn close(&mut self) {
        self.commands.push(PathCmd::Close);
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ShapedGlyph {
    pub glyph_id: u16,
    pub cluster: u32,
    pub x_advance: f32,
    pub y_advance: f32,
    pub x_offset: f32,
    pub y_offset: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ShapedLine {
    pub line_index: usize,
    pub text: String,
    pub width: f32,
    pub y_baseline: f32,
    pub glyphs: Vec<ShapedGlyph>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ShapedLayout {
    pub lines: Vec<ShapedLine>,
    pub total_width: f32,
    pub total_height: f32,
    pub font_size: f32,
    pub line_height: f32,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct BevelConfig {
    pub depth: f32,
    pub bevel_size: f32,
    pub bevel_segments: u32,
}

impl Default for BevelConfig {
    fn default() -> Self {
        Self { depth: 0.35, bevel_size: 0.04, bevel_segments: 4 }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExtrudedMeshStats {
    pub glyph_count: usize,
    pub command_count: usize,
    pub estimated_vertices: usize,
    pub estimated_triangles: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct MeshVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ExtrudedMesh {
    pub vertices: Vec<MeshVertex>,
    pub indices: Vec<u32>,
}

/// Shape multi-line UTF-8 text with fallback metrics when no font bytes are supplied.
pub fn shape_multiline(
    text: &str,
    font_bytes: Option<&[u8]>,
    font_size: f32,
    line_height: f32,
    tracking: f32,
) -> ShapedLayout {
    let size = font_size.max(1.0);
    let lh = line_height.max(0.5);
    let step_y = size * lh;
    let buzz_face = font_bytes.and_then(|bytes| BuzzFace::from_slice(bytes, 0));
    let mut lines = Vec::new();
    let mut total_width: f32 = 0.0;

    for (idx, line_text) in text.split('\n').enumerate() {
        let mut glyphs = Vec::new();
        let mut cursor_x: f32 = 0.0;

        if let Some(ref face) = buzz_face {
            let upem = face.units_per_em().max(1) as f32;
            let scale = size / upem;
            let mut buffer = UnicodeBuffer::new();
            buffer.push_str(line_text);
            buffer.guess_segment_properties();
            let output = rustybuzz::shape(face, &[], buffer);

            let infos = output.glyph_infos();
            let positions = output.glyph_positions();
            for (i, (info, pos)) in infos.iter().zip(positions.iter()).enumerate() {
                let extra = if i + 1 < infos.len() { tracking * size } else { 0.0 };
                let x_adv = pos.x_advance as f32 * scale + extra;
                let y_adv = pos.y_advance as f32 * scale;
                glyphs.push(ShapedGlyph {
                    glyph_id: info.glyph_id as u16,
                    cluster: info.cluster,
                    x_advance: x_adv,
                    y_advance: y_adv,
                    x_offset: pos.x_offset as f32 * scale,
                    y_offset: pos.y_offset as f32 * scale,
                });
                cursor_x += x_adv;
            }
        } else {
            let chars: Vec<char> = line_text.chars().collect();
            for (i, ch) in chars.iter().enumerate() {
                let base_adv = if ch.is_whitespace() { 0.28 * size } else { 0.56 * size };
                let extra = if i + 1 < chars.len() { tracking * size } else { 0.0 };
                let x_adv = base_adv + extra;
                glyphs.push(ShapedGlyph {
                    glyph_id: *ch as u16,
                    cluster: i as u32,
                    x_advance: x_adv,
                    y_advance: 0.0,
                    x_offset: 0.0,
                    y_offset: 0.0,
                });
                cursor_x += x_adv;
            }
        }

        total_width = total_width.max(cursor_x);
        lines.push(ShapedLine {
            line_index: idx,
            text: line_text.to_string(),
            width: cursor_x,
            y_baseline: idx as f32 * step_y,
            glyphs,
        });
    }

    let total_height = if lines.is_empty() { 0.0 } else { (lines.len() as f32 - 1.0) * step_y + size };
    ShapedLayout { lines, total_width, total_height, font_size: size, line_height: lh }
}

/// Extract normalized outline commands for a single glyph ID using `ttf-parser`.
pub fn extract_glyph_outline(font_bytes: &[u8], glyph_id: u16, font_size: f32) -> Option<GlyphOutline> {
    let face = TtfFace::parse(font_bytes, 0).ok()?;
    let gid = GlyphId(glyph_id);
    let upem = face.units_per_em().max(1) as f32;
    let scale = font_size.max(1.0) / upem;

    let mut collector = OutlineCollector { commands: Vec::new(), scale };
    face.outline_glyph(gid, &mut collector)?;
    let advance = face.glyph_hor_advance(gid).unwrap_or(0) as f32 * scale;
    Some(GlyphOutline { glyph_id, commands: collector.commands, advance })
}

/// Estimate extruded mesh complexity for bevel scaffolding.
pub fn estimate_extrusion(outlines: &[GlyphOutline], bevel: BevelConfig) -> ExtrudedMeshStats {
    let glyph_count = outlines.len();
    let command_count: usize = outlines.iter().map(|o| o.commands.len()).sum();
    let ring_count = (bevel.bevel_segments.max(1) * 2 + 2) as usize;
    ExtrudedMeshStats {
        glyph_count,
        command_count,
        estimated_vertices: command_count * ring_count,
        estimated_triangles: command_count * ring_count.saturating_sub(1) * 2,
    }
}

fn signed_area(pts: &[[f32; 2]]) -> f32 {
    let mut sum = 0.0;
    for i in 0..pts.len() {
        let a = pts[i];
        let b = pts[(i + 1) % pts.len()];
        sum += a[0] * b[1] - b[0] * a[1];
    }
    sum * 0.5
}

fn flatten_outline(commands: &[PathCmd], curve_steps: usize) -> Vec<Vec<[f32; 2]>> {
    let mut contours: Vec<Vec<[f32; 2]>> = Vec::new();
    let mut current: Vec<[f32; 2]> = Vec::new();
    let mut pen = [0.0f32, 0.0f32];
    let steps = curve_steps.max(2);

    for cmd in commands {
        match cmd {
            PathCmd::MoveTo(p) => {
                if current.len() >= 3 {
                    contours.push(std::mem::take(&mut current));
                } else {
                    current.clear();
                }
                pen = [p.x, p.y];
                current.push(pen);
            }
            PathCmd::LineTo(p) => {
                let next = [p.x, p.y];
                if (next[0] - pen[0]).abs() > 1e-4 || (next[1] - pen[1]).abs() > 1e-4 {
                    current.push(next);
                }
                pen = next;
            }
            PathCmd::QuadTo { ctrl, to } => {
                let p0 = pen;
                let p1 = [ctrl.x, ctrl.y];
                let p2 = [to.x, to.y];
                for s in 1..=steps {
                    let t = s as f32 / steps as f32;
                    let mt = 1.0 - t;
                    let x = mt * mt * p0[0] + 2.0 * mt * t * p1[0] + t * t * p2[0];
                    let y = mt * mt * p0[1] + 2.0 * mt * t * p1[1] + t * t * p2[1];
                    current.push([x, y]);
                }
                pen = p2;
            }
            PathCmd::CurveTo { ctrl1, ctrl2, to } => {
                let p0 = pen;
                let p1 = [ctrl1.x, ctrl1.y];
                let p2 = [ctrl2.x, ctrl2.y];
                let p3 = [to.x, to.y];
                for s in 1..=steps {
                    let t = s as f32 / steps as f32;
                    let mt = 1.0 - t;
                    let x = mt * mt * mt * p0[0]
                        + 3.0 * mt * mt * t * p1[0]
                        + 3.0 * mt * t * t * p2[0]
                        + t * t * t * p3[0];
                    let y = mt * mt * mt * p0[1]
                        + 3.0 * mt * mt * t * p1[1]
                        + 3.0 * mt * t * t * p2[1]
                        + t * t * t * p3[1];
                    current.push([x, y]);
                }
                pen = p3;
            }
            PathCmd::Close => {
                if current.len() >= 3 {
                    let first = current[0];
                    let last = *current.last().unwrap();
                    if (first[0] - last[0]).abs() < 1e-4 && (first[1] - last[1]).abs() < 1e-4 {
                        current.pop();
                    }
                    if current.len() >= 3 {
                        contours.push(std::mem::take(&mut current));
                    }
                }
                current.clear();
            }
        }
    }
    if current.len() >= 3 {
        contours.push(current);
    }
    contours
}

fn push_extruded_polygon(
    mesh: &mut ExtrudedMesh,
    outer: &[[f32; 2]],
    holes: &[Vec<[f32; 2]>],
    ox: f32,
    oy: f32,
    bevel: BevelConfig,
) {
    let half_z = bevel.depth.max(0.02) * 0.5;
    let bevel_inset = bevel.bevel_size.max(0.0) * 0.35;

    let mut coords: Vec<f64> = Vec::new();
    let mut hole_indices: Vec<usize> = Vec::new();
    let mut all_rings: Vec<&[[f32; 2]]> = Vec::with_capacity(1 + holes.len());
    all_rings.push(outer);
    for p in outer {
        coords.push((p[0] + ox) as f64);
        coords.push((p[1] + oy) as f64);
    }
    for hole in holes {
        if hole.len() < 3 {
            continue;
        }
        hole_indices.push(coords.len() / 2);
        all_rings.push(hole.as_slice());
        for p in hole {
            coords.push((p[0] + ox) as f64);
            coords.push((p[1] + oy) as f64);
        }
    }

    let Ok(tri_indices) = earcutr::earcut(&coords, &hole_indices, 2) else {
        return;
    };
    if tri_indices.is_empty() {
        return;
    }

    // Front face (+Z)
    let front_base = mesh.vertices.len() as u32;
    let mut i = 0;
    while i < coords.len() {
        mesh.vertices.push(MeshVertex {
            position: [coords[i] as f32, coords[i + 1] as f32, half_z],
            normal: [0.0, 0.0, 1.0],
        });
        i += 2;
    }
    for idx in &tri_indices {
        mesh.indices.push(front_base + *idx as u32);
    }

    // Back face (-Z, reversed winding)
    let back_base = mesh.vertices.len() as u32;
    i = 0;
    while i < coords.len() {
        mesh.vertices.push(MeshVertex {
            position: [coords[i] as f32, coords[i + 1] as f32, -half_z],
            normal: [0.0, 0.0, -1.0],
        });
        i += 2;
    }
    for tri in tri_indices.chunks_exact(3) {
        mesh.indices.push(back_base + tri[0] as u32);
        mesh.indices.push(back_base + tri[2] as u32);
        mesh.indices.push(back_base + tri[1] as u32);
    }

    // Side walls with optional bevel-tilted edge normal
    for ring in all_rings {
        let n = ring.len();
        for k in 0..n {
            let a = ring[k];
            let b = ring[(k + 1) % n];
            let dx = b[0] - a[0];
            let dy = b[1] - a[1];
            let len = (dx * dx + dy * dy).sqrt().max(1e-6);
            let nx = dy / len;
            let ny = -dx / len;
            let nz = if bevel_inset > 0.0 { (bevel_inset / half_z).clamp(0.0, 0.35) } else { 0.0 };
            let nlen = (nx * nx + ny * ny + nz * nz).sqrt().max(1e-6);
            let norm = [nx / nlen, ny / nlen, nz / nlen];

            let base = mesh.vertices.len() as u32;
            mesh.vertices.push(MeshVertex { position: [a[0] + ox, a[1] + oy, half_z], normal: norm });
            mesh.vertices.push(MeshVertex { position: [b[0] + ox, b[1] + oy, half_z], normal: norm });
            mesh.vertices.push(MeshVertex { position: [b[0] + ox, b[1] + oy, -half_z], normal: [norm[0], norm[1], -norm[2]] });
            mesh.vertices.push(MeshVertex { position: [a[0] + ox, a[1] + oy, -half_z], normal: [norm[0], norm[1], -norm[2]] });
            mesh.indices.extend_from_slice(&[base, base + 2, base + 1, base, base + 3, base + 2]);
        }
    }
}

fn push_chamfered_box(mesh: &mut ExtrudedMesh, x0: f32, y0: f32, x1: f32, y1: f32, bevel: BevelConfig) {
    let ch = ((x1 - x0).min(y1 - y0) * 0.14).min(bevel.bevel_size.max(0.01) * 1.4);
    let outer = [
        [x0 + ch, y0],
        [x1 - ch, y0],
        [x1, y0 + ch],
        [x1, y1 - ch],
        [x1 - ch, y1],
        [x0 + ch, y1],
        [x0, y1 - ch],
        [x0, y0 + ch],
    ];
    push_extruded_polygon(mesh, &outer, &[], 0.0, 0.0, bevel);
}

/// Build a centered, triangulated 3D extruded mesh from multi-line UTF-8 text.
/// Uses `ttf-parser` + `rustybuzz` + `earcutr` when `font_bytes` is supplied, and falls back
/// to crisp procedural chamfered specimen geometry when no font is loaded yet.
pub fn extrude_multiline(
    text: &str,
    font_bytes: Option<&[u8]>,
    font_size: f32,
    line_height: f32,
    tracking: f32,
    bevel: BevelConfig,
) -> ExtrudedMesh {
    let norm_size = 1.0f32;
    let layout = shape_multiline(text, font_bytes, norm_size, line_height, tracking);
    let mut mesh = ExtrudedMesh::default();
    let has_font = font_bytes.is_some();

    let total_h = layout.total_height.max(1.0);
    for line in &layout.lines {
        let mut cursor_x = -line.width * 0.5;
        let baseline_y = (total_h * 0.5 - norm_size * 0.5) - line.y_baseline;

        for (i, g) in line.glyphs.iter().enumerate() {
            let mut extruded_glyph = false;
            if let Some(bytes) = font_bytes {
                if let Some(outline) = extract_glyph_outline(bytes, g.glyph_id, norm_size) {
                    let contours = flatten_outline(&outline.commands, 5);
                    let mut outers: Vec<Vec<[f32; 2]>> = Vec::new();
                    let mut holes: Vec<Vec<[f32; 2]>> = Vec::new();
                    for c in contours {
                        if signed_area(&c) >= 0.0 {
                            outers.push(c);
                        } else {
                            holes.push(c);
                        }
                    }
                    if !outers.is_empty() {
                        for (oi, outer) in outers.iter().enumerate() {
                            let attached = if oi == 0 { holes.as_slice() } else { &[] };
                            push_extruded_polygon(
                                &mut mesh,
                                outer,
                                attached,
                                cursor_x + g.x_offset,
                                baseline_y + g.y_offset,
                                bevel,
                            );
                        }
                        extruded_glyph = true;
                    }
                }
            }

            if !extruded_glyph && !has_font {
                let ch = line.text.chars().nth(i).unwrap_or(' ');
                if !ch.is_whitespace() {
                    let w = (g.x_advance * 0.78).max(0.22);
                    let h = 0.76 * norm_size;
                    let x0 = cursor_x + (g.x_advance - w) * 0.5;
                    let y0 = baseline_y - h * 0.25;
                    push_chamfered_box(&mut mesh, x0, y0, x0 + w, y0 + h, bevel);
                }
            }

            cursor_x += g.x_advance;
        }
    }

    // Scale lightly if caller requested a custom relative font_size
    let scale = (font_size / 96.0).clamp(0.4, 2.0);
    if (scale - 1.0).abs() > 1e-3 {
        for v in &mut mesh.vertices {
            v.position[0] *= scale;
            v.position[1] *= scale;
        }
    }

    mesh
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shapes_multiline_utf8_fallback() {
        let layout = shape_multiline("SET\nFORM\nλ", None, 48.0, 1.2, 0.05);
        assert_eq!(layout.lines.len(), 3);
        assert_eq!(layout.lines[0].glyphs.len(), 3);
        assert_eq!(layout.lines[1].glyphs.len(), 4);
        assert_eq!(layout.lines[2].glyphs.len(), 1);
        assert!(layout.total_width > 0.0);
        assert!(layout.total_height > 48.0);
    }

    #[test]
    fn estimates_extrusion_from_outlines() {
        let outline = GlyphOutline {
            glyph_id: 1,
            commands: vec![
                PathCmd::MoveTo(Point2 { x: 0.0, y: 0.0 }),
                PathCmd::LineTo(Point2 { x: 1.0, y: 0.0 }),
                PathCmd::LineTo(Point2 { x: 1.0, y: 1.0 }),
                PathCmd::Close,
            ],
            advance: 1.0,
        };
        let stats = estimate_extrusion(&[outline], BevelConfig::default());
        assert_eq!(stats.glyph_count, 1);
        assert_eq!(stats.command_count, 4);
        assert!(stats.estimated_vertices > 0);
        assert!(stats.estimated_triangles > 0);
    }

    #[test]
    fn extrudes_multiline_fallback_mesh_with_valid_indices_and_normals() {
        let mesh = extrude_multiline("SET\nFORM", None, 96.0, 1.08, 0.04, BevelConfig::default());
        assert!(!mesh.vertices.is_empty());
        assert!(!mesh.indices.is_empty());
        assert_eq!(mesh.indices.len() % 3, 0);

        let vcount = mesh.vertices.len() as u32;
        assert!(mesh.indices.iter().all(|&idx| idx < vcount));

        let mut min_y = f32::INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        for v in &mesh.vertices {
            assert!(v.position.iter().all(|c| c.is_finite()));
            assert!(v.normal.iter().all(|c| c.is_finite()));
            let nlen = (v.normal[0] * v.normal[0] + v.normal[1] * v.normal[1] + v.normal[2] * v.normal[2]).sqrt();
            assert!((nlen - 1.0).abs() < 0.05);
            min_y = min_y.min(v.position[1]);
            max_y = max_y.max(v.position[1]);
        }
        // Two lines must span more than a single line height
        assert!(max_y - min_y > 1.2);
    }
}
