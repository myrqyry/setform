use rustybuzz::{Face as BuzzFace, UnicodeBuffer};
use serde::{Deserialize, Serialize};
use ttf_parser::{Face as TtfFace, GlyphId, OutlineBuilder};

pub const MAX_FONT_BYTES: usize = 32 * 1024 * 1024;

/// Embedded default display typeface (Inter Display Black, OFL-1.1, Latin + Greek subset)
/// so 3D extrusion always renders real typographic letterforms on frame 0 without requiring
/// a manual font upload.
pub const DEFAULT_FONT_BYTES: &[u8] = include_bytes!("../assets/InterDisplay-Black.otf");

/// Validate incoming font bytes (`E-32`) via magic-byte inspection and full `ttf-parser` +
/// `rustybuzz` parse checks before committing them to runtime state.
/// Explicitly rejects WOFF/WOFF2 containers and truncated/corrupt payloads so invalid uploads
/// never suppress procedural fallback geometry. Returns the parsed glyph count on success.
pub fn validate_font_bytes(bytes: &[u8]) -> Result<u16, String> {
    if bytes.len() < 12 {
        return Err("Font buffer is too small (< 12 bytes)".to_string());
    }
    if bytes.len() > MAX_FONT_BYTES {
        return Err(format!(
            "Font buffer exceeds {} MB limit",
            MAX_FONT_BYTES / (1024 * 1024)
        ));
    }

    let format = match &bytes[0..4] {
        b"wOFF" => {
            return Err(
                "WOFF1 (.woff) containers are not supported for 3D extrusion — please upload an uncompressed .ttf or .otf file"
                    .to_string(),
            );
        }
        b"wOF2" => {
            return Err(
                "WOFF2 (.woff2) containers are not supported for 3D extrusion — please upload an uncompressed .ttf or .otf file"
                    .to_string(),
            );
        }
        [0x00, 0x01, 0x00, 0x00] | b"true" => "ttf",
        b"OTTO" | b"typ1" => "otf",
        b"ttcf" => "ttc",
        other => {
            return Err(format!(
                "Unsupported font header magic bytes ({:02X} {:02X} {:02X} {:02X}) — expected .ttf or .otf",
                other[0], other[1], other[2], other[3]
            ));
        }
    };

    let face = TtfFace::parse(bytes, 0)
        .map_err(|err| format!("Invalid {format} font data: {err}"))?;
    let glyph_count = face.number_of_glyphs();
    if glyph_count == 0 {
        return Err("Font contains zero glyphs".to_string());
    }
    if face.units_per_em() == 0 {
        return Err("Font has invalid unitsPerEm (0)".to_string());
    }
    if BuzzFace::from_slice(bytes, 0).is_none() {
        return Err("Font failed shaping table initialization".to_string());
    }

    Ok(glyph_count)
}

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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum BevelProfile {
    #[serde(rename = "sharp")]
    Sharp,
    #[default]
    #[serde(rename = "chamfer")]
    Chamfer,
    #[serde(rename = "round")]
    Round,
    #[serde(rename = "stepped")]
    Stepped,
    #[serde(rename = "cove")]
    Cove,
    #[serde(rename = "pillow")]
    Pillow,
}

impl BevelProfile {
    pub fn from_str_lossy(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "sharp" => Self::Sharp,
            "chamfer" => Self::Chamfer,
            "round" => Self::Round,
            "stepped" => Self::Stepped,
            "cove" => Self::Cove,
            "pillow" => Self::Pillow,
            _ => Self::Chamfer,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct BevelConfig {
    pub depth: f32,
    pub bevel_size: f32,
    pub bevel_segments: u32,
    pub bevel_profile: BevelProfile,
}

impl Default for BevelConfig {
    fn default() -> Self {
        Self {
            depth: 0.35,
            bevel_size: 0.04,
            bevel_segments: 4,
            bevel_profile: BevelProfile::Chamfer,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExtrudedMeshStats {
    pub glyph_count: usize,
    pub command_count: usize,
    pub estimated_vertices: usize,
    pub estimated_triangles: usize,
}

pub const REGION_FRONT_CAP: f32 = 0.0;
pub const REGION_BEVEL: f32 = 1.0;
pub const REGION_SIDE_WALL: f32 = 2.0;
pub const REGION_BACK_CAP: f32 = 3.0;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct MeshVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    pub uv: [f32; 2],
    /// `x = region_id` (`0=front_cap, 1=bevel, 2=side_wall, 3=back_cap`),
    /// `y = glyph_idx_norm`, `z = line_idx_norm`, `w = depth_t [0..1]`.
    pub meta: [f32; 4],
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
    let effective_font = font_bytes
        .filter(|b| validate_font_bytes(b).is_ok())
        .or(Some(DEFAULT_FONT_BYTES));
    let buzz_face = effective_font.and_then(|bytes| BuzzFace::from_slice(bytes, 0));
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

fn contour_bbox(pts: &[[f32; 2]]) -> ([f32; 2], [f32; 2]) {
    let mut min = [f32::INFINITY, f32::INFINITY];
    let mut max = [f32::NEG_INFINITY, f32::NEG_INFINITY];
    for p in pts {
        min[0] = min[0].min(p[0]);
        min[1] = min[1].min(p[1]);
        max[0] = max[0].max(p[0]);
        max[1] = max[1].max(p[1]);
    }
    (min, max)
}

fn point_in_polygon(pt: [f32; 2], poly: &[[f32; 2]], bbox: ([f32; 2], [f32; 2])) -> bool {
    let (min, max) = bbox;
    if pt[0] < min[0] || pt[0] > max[0] || pt[1] < min[1] || pt[1] > max[1] {
        return false;
    }
    let mut inside = false;
    let n = poly.len();
    let mut j = n - 1;
    for i in 0..n {
        let pi = poly[i];
        let pj = poly[j];
        let intersects = ((pi[1] > pt[1]) != (pj[1] > pt[1]))
            && (pt[0] < (pj[0] - pi[0]) * (pt[1] - pi[1]) / (pj[1] - pi[1]) + pi[0]);
        if intersects {
            inside = !inside;
        }
        j = i;
    }
    inside
}

fn contour_contained_in(inner: &[[f32; 2]], outer: &[[f32; 2]], outer_bbox: ([f32; 2], [f32; 2])) -> bool {
    if inner.len() < 3 || outer.len() < 3 {
        return false;
    }
    let n = inner.len();
    let samples = [
        inner[0],
        [
            (inner[n / 3][0] + inner[(n / 3 + 1) % n][0]) * 0.5,
            (inner[n / 3][1] + inner[(n / 3 + 1) % n][1]) * 0.5,
        ],
        inner[(2 * n) / 3],
    ];
    let mut hits = 0usize;
    for s in samples {
        if point_in_polygon(s, outer, outer_bbox) {
            hits += 1;
        }
    }
    hits >= 2
}

#[derive(Debug, Clone, PartialEq)]
pub struct ContourIsland {
    pub outer: Vec<[f32; 2]>,
    pub holes: Vec<Vec<[f32; 2]>>,
}

/// Sanitize contours, resolve nesting depth via point-in-polygon containment, normalize winding
/// (outers -> CCW `signed_area > 0`, holes -> CW `signed_area < 0`), and attach every hole to its
/// immediate smallest enclosing outer contour.
pub fn build_contour_islands(contours: Vec<Vec<[f32; 2]>>) -> Vec<ContourIsland> {
    struct Entry {
        pts: Vec<[f32; 2]>,
        abs_area: f32,
        bbox: ([f32; 2], [f32; 2]),
    }

    let mut entries: Vec<Entry> = Vec::with_capacity(contours.len());
    for raw in contours {
        let mut clean: Vec<[f32; 2]> = Vec::with_capacity(raw.len());
        for p in raw {
            if !p[0].is_finite() || !p[1].is_finite() {
                continue;
            }
            if let Some(&prev) = clean.last() {
                if (p[0] - prev[0]).abs() < 1e-5 && (p[1] - prev[1]).abs() < 1e-5 {
                    continue;
                }
            }
            clean.push(p);
        }
        while clean.len() >= 2 {
            let first = clean[0];
            if let Some(&last) = clean.last() {
                if (first[0] - last[0]).abs() < 1e-5 && (first[1] - last[1]).abs() < 1e-5 {
                    clean.pop();
                    continue;
                }
            }
            break;
        }
        if clean.len() < 3 {
            continue;
        }
        let abs_area = signed_area(&clean).abs();
        if abs_area < 1e-7 {
            continue;
        }
        let bbox = contour_bbox(&clean);
        entries.push(Entry { pts: clean, abs_area, bbox });
    }

    entries.sort_by(|a, b| b.abs_area.total_cmp(&a.abs_area));

    let count = entries.len();
    let mut depths = vec![0usize; count];
    let mut parent: Vec<Option<usize>> = vec![None; count];

    for i in 0..count {
        let mut enclosing_count = 0usize;
        let mut smallest_parent: Option<usize> = None;
        for j in 0..i {
            if contour_contained_in(&entries[i].pts, &entries[j].pts, entries[j].bbox) {
                enclosing_count += 1;
                smallest_parent = Some(j);
            }
        }
        depths[i] = enclosing_count;
        parent[i] = smallest_parent;
    }

    let mut outer_map: Vec<Option<usize>> = vec![None; count];
    let mut islands: Vec<ContourIsland> = Vec::new();

    for i in 0..count {
        if depths[i] % 2 == 0 {
            let mut pts = entries[i].pts.clone();
            if signed_area(&pts) < 0.0 {
                pts.reverse();
            }
            outer_map[i] = Some(islands.len());
            islands.push(ContourIsland { outer: pts, holes: Vec::new() });
        }
    }

    for i in 0..count {
        if depths[i] % 2 == 1 {
            let mut hole = entries[i].pts.clone();
            if signed_area(&hole) > 0.0 {
                hole.reverse();
            }
            if let Some(p_idx) = parent[i] {
                if let Some(island_idx) = outer_map[p_idx] {
                    islands[island_idx].holes.push(hole);
                }
            }
        }
    }

    islands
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
                    if let Some(&last) = current.last() {
                        if (first[0] - last[0]).abs() < 1e-4 && (first[1] - last[1]).abs() < 1e-4 {
                            current.pop();
                        }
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

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BevelSample {
    /// Horizontal inset from the un-beveled contour (`0.0` = full outer wall, `bevel_size` = cap edge).
    pub inset: f32,
    /// Depth recessed from the cap plane (`0.0` = cap plane at `±half_z`, `bevel_depth` = wall shoulder).
    pub z_drop: f32,
    /// Outward radial normal component in the XY plane (`>= 0`).
    pub n_xy: f32,
    /// Outward Z normal component (`>= 0` on front bevel, mirrored on back bevel).
    pub n_z: f32,
    /// When true, bevel strips use split flat normals per facet instead of smooth vertex normals.
    pub hard_edge: bool,
}

/// Evaluate cross-section bevel ring samples from front cap edge (`sample[0]`) to side wall shoulder (`sample.last()`).
/// Returns an empty vector when the bevel is `Sharp` or effectively zero.
pub fn sample_bevel_profile(
    profile: BevelProfile,
    segments: u32,
    bevel_size: f32,
    half_z: f32,
) -> Vec<BevelSample> {
    if profile == BevelProfile::Sharp || bevel_size <= 1e-4 || half_z <= 0.015 {
        return Vec::new();
    }

    let size = bevel_size.min(half_z * 0.72);
    let depth = size.min(half_z * 0.72);

    match profile {
        BevelProfile::Sharp => Vec::new(),
        BevelProfile::Chamfer => {
            let inv = 1.0 / (size * size + depth * depth).sqrt().max(1e-6);
            let n_xy = depth * inv;
            let n_z = size * inv;
            vec![
                BevelSample { inset: size, z_drop: 0.0, n_xy, n_z, hard_edge: true },
                BevelSample { inset: 0.0, z_drop: depth, n_xy, n_z, hard_edge: true },
            ]
        }
        BevelProfile::Round => {
            let segs = segments.clamp(2, 12);
            let mut out = Vec::with_capacity(segs as usize + 1);
            for i in 0..=segs {
                let a = (i as f32 / segs as f32) * std::f32::consts::FRAC_PI_2;
                let (sa, ca) = a.sin_cos();
                let inset = size * (1.0 - sa);
                let z_drop = depth * (1.0 - ca);
                let nx = depth * sa;
                let nz = size * ca;
                let inv = 1.0 / (nx * nx + nz * nz).sqrt().max(1e-6);
                out.push(BevelSample {
                    inset,
                    z_drop,
                    n_xy: nx * inv,
                    n_z: nz * inv,
                    hard_edge: false,
                });
            }
            out
        }
        BevelProfile::Cove => {
            let segs = segments.clamp(2, 12);
            let mut out = Vec::with_capacity(segs as usize + 1);
            for i in 0..=segs {
                let a = (i as f32 / segs as f32) * std::f32::consts::FRAC_PI_2;
                let (sa, ca) = a.sin_cos();
                let inset = size * ca;
                let z_drop = depth * sa;
                let nx = depth * ca;
                let nz = size * sa;
                let inv = 1.0 / (nx * nx + nz * nz).sqrt().max(1e-6);
                out.push(BevelSample {
                    inset,
                    z_drop,
                    n_xy: nx * inv,
                    n_z: nz * inv,
                    hard_edge: false,
                });
            }
            out
        }
        BevelProfile::Pillow => {
            let segs = segments.clamp(2, 12);
            let mut pts: Vec<(f32, f32)> = Vec::with_capacity(segs as usize + 1);
            for i in 0..=segs {
                let t = i as f32 / segs as f32;
                // Broad gently crowned face that turns swiftly into the wall shoulder
                let inset = size * (1.0 - t.powf(0.62));
                let z_drop = depth * t.powf(1.85);
                pts.push((inset, z_drop));
            }
            let mut out = Vec::with_capacity(pts.len());
            for i in 0..pts.len() {
                let prev = pts[i.saturating_sub(1)];
                let next = pts[(i + 1).min(pts.len() - 1)];
                // Outward radial increases as inset decreases: d_out = prev.inset - next.inset
                let d_out = prev.0 - next.0;
                let d_z_down = next.1 - prev.1;
                // Tangent in (outward, +z) is (d_out, -d_z_down); outward normal is (d_z_down, d_out)
                let inv = 1.0 / (d_z_down * d_z_down + d_out * d_out).sqrt().max(1e-6);
                out.push(BevelSample {
                    inset: pts[i].0,
                    z_drop: pts[i].1,
                    n_xy: (d_z_down * inv).max(0.0),
                    n_z: (d_out * inv).max(0.0),
                    hard_edge: false,
                });
            }
            out
        }
        BevelProfile::Stepped => {
            let steps = segments.clamp(2, 6);
            let mut out = Vec::with_capacity((steps * 2 + 1) as usize);
            out.push(BevelSample { inset: size, z_drop: 0.0, n_xy: 0.0, n_z: 1.0, hard_edge: true });
            for s in 1..=steps {
                let t_prev = (s - 1) as f32 / steps as f32;
                let t = s as f32 / steps as f32;
                let z_drop = depth * t;
                // Vertical riser drop
                out.push(BevelSample {
                    inset: size * (1.0 - t_prev),
                    z_drop,
                    n_xy: 1.0,
                    n_z: 0.0,
                    hard_edge: true,
                });
                // Horizontal tread outward
                out.push(BevelSample {
                    inset: size * (1.0 - t),
                    z_drop,
                    n_xy: 0.0,
                    n_z: 1.0,
                    hard_edge: true,
                });
            }
            out
        }
    }
}

/// Compute miter-clamped outward 2D vertex offsets (`bisector * miter_scale`) for a contour ring.
/// Because outer rings are CCW (`area > 0`) and holes are CW (`area < 0`), the right-hand edge
/// normal `[dy, -dx]` always points *outward* from solid material (out of outer, into hole).
fn compute_ring_miter_offsets(ring: &[[f32; 2]]) -> Vec<([f32; 2], [f32; 2])> {
    let n = ring.len();
    let mut edge_normals = vec![[0.0f32, 0.0f32]; n];
    for i in 0..n {
        let a = ring[i];
        let b = ring[(i + 1) % n];
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        let len = (dx * dx + dy * dy).sqrt().max(1e-6);
        edge_normals[i] = [dy / len, -dx / len];
    }

    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let n_prev = edge_normals[(i + n - 1) % n];
        let n_next = edge_normals[i];
        let bx = n_prev[0] + n_next[0];
        let by = n_prev[1] + n_next[1];
        let blen = (bx * bx + by * by).sqrt();
        if blen < 1e-4 {
            out.push((n_next, n_next));
        } else {
            let unit = [bx / blen, by / blen];
            let denom = (unit[0] * n_next[0] + unit[1] * n_next[1]).max(0.45);
            let miter = (1.0 / denom).min(2.0);
            out.push(([unit[0] * miter, unit[1] * miter], unit));
        }
    }
    out
}

fn offset_ring_inward(ring: &[[f32; 2]], miters: &[([f32; 2], [f32; 2])], inset: f32) -> Vec<[f32; 2]> {
    ring.iter()
        .zip(miters.iter())
        .map(|(p, (m, _))| [p[0] - m[0] * inset, p[1] - m[1] * inset])
        .collect()
}

fn ring_arc_lengths(ring: &[[f32; 2]]) -> Vec<f32> {
    let n = ring.len();
    let mut acc = Vec::with_capacity(n + 1);
    let mut total = 0.0f32;
    acc.push(0.0);
    for i in 0..n {
        let a = ring[i];
        let b = ring[(i + 1) % n];
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        total += (dx * dx + dy * dy).sqrt();
        acc.push(total);
    }
    acc
}

fn cross3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn sub3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn normalize3(v: [f32; 3], fallback: [f32; 3]) -> [f32; 3] {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if l < 1e-6 {
        fallback
    } else {
        [v[0] / l, v[1] / l, v[2] / l]
    }
}

fn inset_is_safe(orig_outer: &[[f32; 2]], orig_holes: &[Vec<[f32; 2]>], outer_miters: &[([f32; 2], [f32; 2])], hole_miters: &[Vec<([f32; 2], [f32; 2])>], max_inset: f32) -> bool {
    let orig_outer_area = signed_area(orig_outer);
    if orig_outer_area <= 1e-7 {
        return false;
    }
    let test_outer = offset_ring_inward(orig_outer, outer_miters, max_inset);
    let test_outer_area = signed_area(&test_outer);
    if test_outer_area <= orig_outer_area * 0.14 {
        return false;
    }
    let outer_bbox = contour_bbox(&test_outer);
    let mut holes_area_sum = 0.0f32;
    for (h, hm) in orig_holes.iter().zip(hole_miters.iter()) {
        let orig_h_area = signed_area(h);
        let test_h = offset_ring_inward(h, hm, max_inset);
        let test_h_area = signed_area(&test_h);
        // Hole must remain CW (`< 0`) and stay inside the inset outer bbox
        if test_h_area >= -1e-7 || (orig_h_area < 0.0 && test_h_area.abs() > orig_outer_area * 0.92) {
            return false;
        }
        let (hmin, hmax) = contour_bbox(&test_h);
        if hmin[0] <= outer_bbox.0[0]
            || hmax[0] >= outer_bbox.1[0]
            || hmin[1] <= outer_bbox.0[1]
            || hmax[1] >= outer_bbox.1[1]
        {
            return false;
        }
        holes_area_sum += test_h_area.abs();
    }
    if holes_area_sum >= test_outer_area * 0.92 {
        return false;
    }
    true
}

fn push_extruded_polygon(
    mesh: &mut ExtrudedMesh,
    outer: &[[f32; 2]],
    holes: &[Vec<[f32; 2]>],
    ox: f32,
    oy: f32,
    bevel: BevelConfig,
    glyph_norm: f32,
    line_norm: f32,
) {
    let depth = bevel.depth.max(0.02);
    let half_z = depth * 0.5;

    let outer_miters = compute_ring_miter_offsets(outer);
    let hole_miters: Vec<Vec<([f32; 2], [f32; 2])>> =
        holes.iter().map(|h| compute_ring_miter_offsets(h)).collect();

    // Scale down bevel inset gracefully on ultra-thin strokes to prevent cap self-intersection.
    let mut eff_bevel_size = bevel.bevel_size.max(0.0);
    let mut profile = bevel.bevel_profile;
    if profile != BevelProfile::Sharp && eff_bevel_size > 1e-4 {
        let max_try = eff_bevel_size.min(half_z * 0.72);
        if inset_is_safe(outer, holes, &outer_miters, &hole_miters, max_try) {
            eff_bevel_size = max_try;
        } else if inset_is_safe(outer, holes, &outer_miters, &hole_miters, max_try * 0.5) {
            eff_bevel_size = max_try * 0.5;
        } else if inset_is_safe(outer, holes, &outer_miters, &hole_miters, max_try * 0.25) {
            eff_bevel_size = max_try * 0.25;
        } else {
            profile = BevelProfile::Sharp;
            eff_bevel_size = 0.0;
        }
    }

    let samples = sample_bevel_profile(profile, bevel.bevel_segments, eff_bevel_size, half_z);
    let cap_inset = samples.first().map(|s| s.inset).unwrap_or(0.0);
    let shoulder_z_drop = samples.last().map(|s| s.z_drop).unwrap_or(0.0);

    // Build inset rings for front & back caps
    let cap_outer = if cap_inset > 1e-5 {
        offset_ring_inward(outer, &outer_miters, cap_inset)
    } else {
        outer.to_vec()
    };
    let cap_holes: Vec<Vec<[f32; 2]>> = holes
        .iter()
        .zip(hole_miters.iter())
        .map(|(h, hm)| {
            if cap_inset > 1e-5 {
                offset_ring_inward(h, hm, cap_inset)
            } else {
                h.clone()
            }
        })
        .collect();

    let (bbox_min, bbox_max) = contour_bbox(outer);
    let span_x = (bbox_max[0] - bbox_min[0]).max(1e-4);
    let span_y = (bbox_max[1] - bbox_min[1]).max(1e-4);

    let mut coords: Vec<f64> = Vec::new();
    let mut hole_indices: Vec<usize> = Vec::new();
    for p in &cap_outer {
        coords.push((p[0] + ox) as f64);
        coords.push((p[1] + oy) as f64);
    }
    for hole in &cap_holes {
        if hole.len() < 3 {
            continue;
        }
        hole_indices.push(coords.len() / 2);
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

    // Front face (+Z) — region 0
    let front_base = mesh.vertices.len() as u32;
    let mut i = 0;
    while i < coords.len() {
        let px = coords[i] as f32;
        let py = coords[i + 1] as f32;
        let u = ((px - ox - bbox_min[0]) / span_x).clamp(0.0, 1.0);
        let v = ((py - oy - bbox_min[1]) / span_y).clamp(0.0, 1.0);
        mesh.vertices.push(MeshVertex {
            position: [px, py, half_z],
            normal: [0.0, 0.0, 1.0],
            uv: [u, v],
            meta: [REGION_FRONT_CAP, glyph_norm, line_norm, 0.0],
        });
        i += 2;
    }
    for idx in &tri_indices {
        mesh.indices.push(front_base + *idx as u32);
    }

    // Back face (-Z, reversed winding) — region 3
    let back_base = mesh.vertices.len() as u32;
    i = 0;
    while i < coords.len() {
        let px = coords[i] as f32;
        let py = coords[i + 1] as f32;
        let u = ((px - ox - bbox_min[0]) / span_x).clamp(0.0, 1.0);
        let v = ((py - oy - bbox_min[1]) / span_y).clamp(0.0, 1.0);
        mesh.vertices.push(MeshVertex {
            position: [px, py, -half_z],
            normal: [0.0, 0.0, -1.0],
            uv: [u, v],
            meta: [REGION_BACK_CAP, glyph_norm, line_norm, 1.0],
        });
        i += 2;
    }
    for tri in tri_indices.chunks_exact(3) {
        mesh.indices.push(back_base + tri[0] as u32);
        mesh.indices.push(back_base + tri[2] as u32);
        mesh.indices.push(back_base + tri[1] as u32);
    }

    // Collect all rings + their precomputed miter tables for bevels and side walls
    let mut ring_pairs: Vec<(&[[f32; 2]], &[([f32; 2], [f32; 2])])> = Vec::with_capacity(1 + holes.len());
    ring_pairs.push((outer, &outer_miters));
    for (h, hm) in holes.iter().zip(hole_miters.iter()) {
        if h.len() >= 3 {
            ring_pairs.push((h.as_slice(), hm.as_slice()));
        }
    }

    let z_front_shoulder = half_z - shoulder_z_drop;
    let z_back_shoulder = -half_z + shoulder_z_drop;
    let front_shoulder_t = (shoulder_z_drop / depth).clamp(0.0, 0.5);
    let back_shoulder_t = (1.0 - front_shoulder_t).clamp(0.5, 1.0);

    for (ring, miters) in ring_pairs {
        let n = ring.len();
        let arcs = ring_arc_lengths(ring);
        let total_arc = arcs.last().copied().unwrap_or(1.0).max(1e-4);

        // Front & Back Bevel Strips (region 1)
        if samples.len() >= 2 {
            let hard_edge = samples[0].hard_edge;
            for side_sign in [1.0f32, -1.0f32] {
                for r in 0..(samples.len() - 1) {
                    let s0 = samples[r];
                    let s1 = samples[r + 1];
                    let z0 = side_sign * (half_z - s0.z_drop);
                    let z1 = side_sign * (half_z - s1.z_drop);
                    let t0 = ((half_z - z0) / depth).clamp(0.0, 1.0);
                    let t1 = ((half_z - z1) / depth).clamp(0.0, 1.0);

                    for k in 0..n {
                        let k_next = (k + 1) % n;
                        let pa = ring[k];
                        let pb = ring[k_next];
                        let (ma, na_xy) = miters[k];
                        let (mb, nb_xy) = miters[k_next];

                        let p00 = [pa[0] - ma[0] * s0.inset + ox, pa[1] - ma[1] * s0.inset + oy, z0];
                        let p10 = [pb[0] - mb[0] * s0.inset + ox, pb[1] - mb[1] * s0.inset + oy, z0];
                        let p11 = [pb[0] - mb[0] * s1.inset + ox, pb[1] - mb[1] * s1.inset + oy, z1];
                        let p01 = [pa[0] - ma[0] * s1.inset + ox, pa[1] - ma[1] * s1.inset + oy, z1];

                        let u0 = arcs[k] / total_arc;
                        let u1 = arcs[k + 1] / total_arc;

                        let (n00, n10, n11, n01) = if hard_edge {
                            let edge_a = sub3(p10, p00);
                            let edge_b = sub3(p01, p00);
                            // On front (+1), p00->p10 is CCW edge and p00->p01 goes toward wall (-Z);
                            // cross(p01 - p00, p10 - p00) points outward. On back (-1), flip sign.
                            let raw = if side_sign > 0.0 {
                                cross3(edge_b, edge_a)
                            } else {
                                cross3(edge_a, edge_b)
                            };
                            let fallback = normalize3(
                                [na_xy[0] * s0.n_xy, na_xy[1] * s0.n_xy, side_sign * s0.n_z],
                                [0.0, 0.0, side_sign],
                            );
                            let fnrm = normalize3(raw, fallback);
                            (fnrm, fnrm, fnrm, fnrm)
                        } else {
                            let a0 = normalize3(
                                [na_xy[0] * s0.n_xy, na_xy[1] * s0.n_xy, side_sign * s0.n_z],
                                [0.0, 0.0, side_sign],
                            );
                            let b0 = normalize3(
                                [nb_xy[0] * s0.n_xy, nb_xy[1] * s0.n_xy, side_sign * s0.n_z],
                                [0.0, 0.0, side_sign],
                            );
                            let b1 = normalize3(
                                [nb_xy[0] * s1.n_xy, nb_xy[1] * s1.n_xy, side_sign * s1.n_z],
                                [0.0, 0.0, side_sign],
                            );
                            let a1 = normalize3(
                                [na_xy[0] * s1.n_xy, na_xy[1] * s1.n_xy, side_sign * s1.n_z],
                                [0.0, 0.0, side_sign],
                            );
                            (a0, b0, b1, a1)
                        };

                        let base = mesh.vertices.len() as u32;
                        mesh.vertices.push(MeshVertex {
                            position: p00,
                            normal: n00,
                            uv: [u0, t0],
                            meta: [REGION_BEVEL, glyph_norm, line_norm, t0],
                        });
                        mesh.vertices.push(MeshVertex {
                            position: p10,
                            normal: n10,
                            uv: [u1, t0],
                            meta: [REGION_BEVEL, glyph_norm, line_norm, t0],
                        });
                        mesh.vertices.push(MeshVertex {
                            position: p11,
                            normal: n11,
                            uv: [u1, t1],
                            meta: [REGION_BEVEL, glyph_norm, line_norm, t1],
                        });
                        mesh.vertices.push(MeshVertex {
                            position: p01,
                            normal: n01,
                            uv: [u0, t1],
                            meta: [REGION_BEVEL, glyph_norm, line_norm, t1],
                        });

                        if side_sign > 0.0 {
                            mesh.indices.extend_from_slice(&[
                                base,
                                base + 3,
                                base + 2,
                                base,
                                base + 2,
                                base + 1,
                            ]);
                        } else {
                            mesh.indices.extend_from_slice(&[
                                base,
                                base + 1,
                                base + 2,
                                base,
                                base + 2,
                                base + 3,
                            ]);
                        }
                    }
                }
            }
        }

        // Straight Side Wall (region 2) between z_front_shoulder and z_back_shoulder
        if z_front_shoulder - z_back_shoulder > 1e-5 {
            for k in 0..n {
                let a = ring[k];
                let b = ring[(k + 1) % n];
                let dx = b[0] - a[0];
                let dy = b[1] - a[1];
                let len = (dx * dx + dy * dy).sqrt().max(1e-6);
                let norm = [dy / len, -dx / len, 0.0];
                let u0 = arcs[k] / total_arc;
                let u1 = arcs[k + 1] / total_arc;

                let base = mesh.vertices.len() as u32;
                mesh.vertices.push(MeshVertex {
                    position: [a[0] + ox, a[1] + oy, z_front_shoulder],
                    normal: norm,
                    uv: [u0, front_shoulder_t],
                    meta: [REGION_SIDE_WALL, glyph_norm, line_norm, front_shoulder_t],
                });
                mesh.vertices.push(MeshVertex {
                    position: [b[0] + ox, b[1] + oy, z_front_shoulder],
                    normal: norm,
                    uv: [u1, front_shoulder_t],
                    meta: [REGION_SIDE_WALL, glyph_norm, line_norm, front_shoulder_t],
                });
                mesh.vertices.push(MeshVertex {
                    position: [b[0] + ox, b[1] + oy, z_back_shoulder],
                    normal: norm,
                    uv: [u1, back_shoulder_t],
                    meta: [REGION_SIDE_WALL, glyph_norm, line_norm, back_shoulder_t],
                });
                mesh.vertices.push(MeshVertex {
                    position: [a[0] + ox, a[1] + oy, z_back_shoulder],
                    normal: norm,
                    uv: [u0, back_shoulder_t],
                    meta: [REGION_SIDE_WALL, glyph_norm, line_norm, back_shoulder_t],
                });
                mesh.indices.extend_from_slice(&[
                    base,
                    base + 3,
                    base + 2,
                    base,
                    base + 2,
                    base + 1,
                ]);
            }
        }
    }
}

fn push_chamfered_box(
    mesh: &mut ExtrudedMesh,
    x0: f32,
    y0: f32,
    x1: f32,
    y1: f32,
    bevel: BevelConfig,
    glyph_norm: f32,
    line_norm: f32,
) {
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
    push_extruded_polygon(mesh, &outer, &[], 0.0, 0.0, bevel, glyph_norm, line_norm);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum TextAlignment {
    #[serde(rename = "left")]
    Left,
    #[default]
    #[serde(rename = "center")]
    Center,
    #[serde(rename = "right")]
    Right,
}

impl TextAlignment {
    pub fn from_str_lossy(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "left" => Self::Left,
            "right" => Self::Right,
            _ => Self::Center,
        }
    }
}

/// Build a centered, triangulated 3D extruded mesh from multi-line UTF-8 text (`Center` aligned).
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
    extrude_multiline_aligned(
        text,
        font_bytes,
        font_size,
        line_height,
        tracking,
        TextAlignment::Center,
        bevel,
    )
}

/// Build a triangulated 3D extruded mesh from multi-line UTF-8 text with explicit line alignment (`E-70`).
pub fn extrude_multiline_aligned(
    text: &str,
    font_bytes: Option<&[u8]>,
    font_size: f32,
    line_height: f32,
    tracking: f32,
    alignment: TextAlignment,
    bevel: BevelConfig,
) -> ExtrudedMesh {
    let norm_size = 1.0f32;
    let valid_font = font_bytes
        .filter(|b| validate_font_bytes(b).is_ok())
        .or(Some(DEFAULT_FONT_BYTES));
    let layout = shape_multiline(text, valid_font, norm_size, line_height, tracking);
    let mut mesh = ExtrudedMesh::default();
    let has_font = valid_font.is_some();

    let total_w = layout.total_width;
    let total_h = layout.total_height.max(1.0);
    let total_lines = layout.lines.len().max(1);
    let total_glyphs: usize = layout.lines.iter().map(|l| l.glyphs.len()).sum::<usize>().max(1);
    let mut glyph_ordinal = 0usize;

    for (line_idx, line) in layout.lines.iter().enumerate() {
        let mut cursor_x = match alignment {
            TextAlignment::Left => -total_w * 0.5,
            TextAlignment::Center => -line.width * 0.5,
            TextAlignment::Right => total_w * 0.5 - line.width,
        };
        let baseline_y = (total_h * 0.5 - norm_size * 0.5) - line.y_baseline;
        let line_norm = if total_lines > 1 {
            line_idx as f32 / (total_lines - 1) as f32
        } else {
            0.0
        };
        let line_chars: Vec<char> = line.text.chars().collect();

        for (i, g) in line.glyphs.iter().enumerate() {
            let glyph_norm = if total_glyphs > 1 {
                glyph_ordinal as f32 / (total_glyphs - 1) as f32
            } else {
                0.0
            };
            glyph_ordinal += 1;

            let mut extruded_glyph = false;
            if let Some(bytes) = valid_font {
                if let Some(outline) = extract_glyph_outline(bytes, g.glyph_id, norm_size) {
                    let contours = flatten_outline(&outline.commands, 5);
                    let islands = build_contour_islands(contours);
                    if !islands.is_empty() {
                        for island in &islands {
                            push_extruded_polygon(
                                &mut mesh,
                                &island.outer,
                                &island.holes,
                                cursor_x + g.x_offset,
                                baseline_y + g.y_offset,
                                bevel,
                                glyph_norm,
                                line_norm,
                            );
                        }
                        extruded_glyph = true;
                    }
                }
            }

            if !extruded_glyph && !has_font {
                let ch = line_chars.get(i).copied().unwrap_or(' ');
                if !ch.is_whitespace() {
                    let w = (g.x_advance * 0.78).max(0.22);
                    let h = 0.76 * norm_size;
                    let x0 = cursor_x + (g.x_advance - w) * 0.5;
                    let y0 = baseline_y - h * 0.25;
                    push_chamfered_box(&mut mesh, x0, y0, x0 + w, y0 + h, bevel, glyph_norm, line_norm);
                }
            }

            cursor_x += g.x_advance;
        }
    }

    // Center actual extruded glyph bounds vertically around Y=0 (and horizontally when centered)
    if !mesh.vertices.is_empty() {
        let mut min_y = f32::INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        for v in &mesh.vertices {
            min_y = min_y.min(v.position[1]);
            max_y = max_y.max(v.position[1]);
        }
        if min_y.is_finite() && max_y.is_finite() {
            let cy = (min_y + max_y) * 0.5;
            for v in &mut mesh.vertices {
                v.position[1] -= cy;
            }
        }
    }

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
    fn extrudes_multiline_fallback_mesh_with_valid_indices_normals_and_regions() {
        let mesh = extrude_multiline("SET\nFORM", None, 96.0, 1.08, 0.04, BevelConfig::default());
        assert!(!mesh.vertices.is_empty());
        assert!(!mesh.indices.is_empty());
        assert_eq!(mesh.indices.len() % 3, 0);

        let vcount = mesh.vertices.len() as u32;
        assert!(mesh.indices.iter().all(|&idx| idx < vcount));

        let mut min_y = f32::INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        let mut saw_front = false;
        let mut saw_bevel = false;
        let mut saw_side = false;
        let mut saw_back = false;

        for v in &mesh.vertices {
            assert!(v.position.iter().all(|c| c.is_finite()));
            assert!(v.normal.iter().all(|c| c.is_finite()));
            assert!(v.uv.iter().all(|c| c.is_finite()));
            assert!(v.meta.iter().all(|c| c.is_finite()));
            let nlen = (v.normal[0] * v.normal[0] + v.normal[1] * v.normal[1] + v.normal[2] * v.normal[2]).sqrt();
            assert!((nlen - 1.0).abs() < 0.05, "non-unit normal {:?}", v.normal);
            min_y = min_y.min(v.position[1]);
            max_y = max_y.max(v.position[1]);
            let region = v.meta[0] as u32;
            assert!(region <= 3, "unexpected region id {region}");
            saw_front |= region == 0;
            saw_bevel |= region == 1;
            saw_side |= region == 2;
            saw_back |= region == 3;
        }
        assert!(max_y - min_y > 1.2);
        assert!(saw_front && saw_bevel && saw_side && saw_back);
    }

    fn rect_ccw(x0: f32, y0: f32, x1: f32, y1: f32) -> Vec<[f32; 2]> {
        vec![[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    }

    fn rect_cw(x0: f32, y0: f32, x1: f32, y1: f32) -> Vec<[f32; 2]> {
        vec![[x0, y0], [x0, y1], [x1, y1], [x1, y0]]
    }

    fn assert_mesh_caps_face_outward(mesh: &ExtrudedMesh) {
        assert!(!mesh.vertices.is_empty());
        assert!(!mesh.indices.is_empty());
        assert_eq!(mesh.indices.len() % 3, 0);
        let mut saw_front = false;
        let mut saw_back = false;
        for tri in mesh.indices.chunks_exact(3) {
            let v0 = mesh.vertices[tri[0] as usize];
            let a = v0.position;
            let b = mesh.vertices[tri[1] as usize].position;
            let c = mesh.vertices[tri[2] as usize].position;
            let e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            let e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            let cross_z = e1[0] * e2[1] - e1[1] * e2[0];
            if (v0.meta[0] - REGION_FRONT_CAP).abs() < 0.1 {
                saw_front = true;
                assert!(cross_z > 0.0, "Front cap triangle must wind CCW (+Z), got {cross_z}");
            } else if (v0.meta[0] - REGION_BACK_CAP).abs() < 0.1 {
                saw_back = true;
                assert!(cross_z < 0.0, "Back cap triangle must wind CW (-Z), got {cross_z}");
            }
        }
        assert!(saw_front && saw_back);
    }

    #[test]
    fn normalizes_truetype_cw_outer_with_ccw_hole() {
        let islands = build_contour_islands(vec![
            rect_cw(0.0, 0.0, 1.0, 1.0),
            rect_ccw(0.25, 0.25, 0.75, 0.75),
        ]);
        assert_eq!(islands.len(), 1);
        assert!(signed_area(&islands[0].outer) > 0.0);
        assert_eq!(islands[0].holes.len(), 1);
        assert!(signed_area(&islands[0].holes[0]) < 0.0);

        let mut mesh = ExtrudedMesh::default();
        push_extruded_polygon(&mut mesh, &islands[0].outer, &islands[0].holes, 0.0, 0.0, BevelConfig::default(), 0.0, 0.0);
        assert_mesh_caps_face_outward(&mesh);
    }

    #[test]
    fn normalizes_otf_ccw_outer_with_cw_hole() {
        let islands = build_contour_islands(vec![
            rect_ccw(0.0, 0.0, 1.0, 1.0),
            rect_cw(0.2, 0.2, 0.8, 0.8),
        ]);
        assert_eq!(islands.len(), 1);
        assert!(signed_area(&islands[0].outer) > 0.0);
        assert_eq!(islands[0].holes.len(), 1);
        assert!(signed_area(&islands[0].holes[0]) < 0.0);

        let mut mesh = ExtrudedMesh::default();
        push_extruded_polygon(&mut mesh, &islands[0].outer, &islands[0].holes, 0.0, 0.0, BevelConfig::default(), 0.0, 0.0);
        assert_mesh_caps_face_outward(&mesh);
    }

    #[test]
    fn attaches_holes_to_distinct_outers_in_multi_outer_glyph() {
        let slash = rect_cw(0.45, 0.0, 0.55, 1.0);
        let top_outer = rect_cw(0.0, 0.6, 0.35, 0.95);
        let top_hole = rect_ccw(0.1, 0.7, 0.25, 0.85);
        let bot_outer = rect_cw(0.65, 0.05, 1.0, 0.4);
        let bot_hole = rect_ccw(0.75, 0.15, 0.9, 0.3);

        let islands = build_contour_islands(vec![slash, top_outer, top_hole, bot_outer, bot_hole]);
        assert_eq!(islands.len(), 3);
        let hole_counts: Vec<usize> = islands.iter().map(|i| i.holes.len()).collect();
        assert_eq!(hole_counts.iter().filter(|&&c| c == 1).count(), 2);
        assert_eq!(hole_counts.iter().filter(|&&c| c == 0).count(), 1);
    }

    #[test]
    fn handles_nested_island_inside_hole() {
        let outer = rect_cw(0.0, 0.0, 2.0, 2.0);
        let hole = rect_ccw(0.2, 0.2, 1.8, 1.8);
        let inner_island = rect_cw(0.6, 0.6, 1.4, 1.4);

        let islands = build_contour_islands(vec![outer, hole, inner_island]);
        assert_eq!(islands.len(), 2);
        assert_eq!(islands[0].holes.len(), 1);
        assert_eq!(islands[1].holes.len(), 0);

        let mut mesh = ExtrudedMesh::default();
        for island in &islands {
            push_extruded_polygon(&mut mesh, &island.outer, &island.holes, 0.0, 0.0, BevelConfig::default(), 0.0, 0.0);
        }
        assert_mesh_caps_face_outward(&mesh);
    }

    #[test]
    fn bevel_profiles_scale_triangles_monotonically_with_unit_normals() {
        let sharp = extrude_multiline(
            "AVMWOB8",
            None,
            96.0,
            1.0,
            0.04,
            BevelConfig { depth: 0.45, bevel_size: 0.06, bevel_segments: 4, bevel_profile: BevelProfile::Sharp },
        );
        let round_2 = extrude_multiline(
            "AVMWOB8",
            None,
            96.0,
            1.0,
            0.04,
            BevelConfig { depth: 0.45, bevel_size: 0.06, bevel_segments: 2, bevel_profile: BevelProfile::Round },
        );
        let round_8 = extrude_multiline(
            "AVMWOB8",
            None,
            96.0,
            1.0,
            0.04,
            BevelConfig { depth: 0.45, bevel_size: 0.06, bevel_segments: 8, bevel_profile: BevelProfile::Round },
        );
        assert!(round_2.indices.len() > sharp.indices.len());
        assert!(round_8.indices.len() > round_2.indices.len());

        for profile in [
            BevelProfile::Sharp,
            BevelProfile::Chamfer,
            BevelProfile::Round,
            BevelProfile::Stepped,
            BevelProfile::Cove,
            BevelProfile::Pillow,
        ] {
            let m = extrude_multiline(
                "AVMWOB8",
                None,
                96.0,
                1.0,
                0.04,
                BevelConfig { depth: 0.45, bevel_size: 0.06, bevel_segments: 5, bevel_profile: profile },
            );
            assert_mesh_caps_face_outward(&m);
            for v in &m.vertices {
                assert!(v.position.iter().all(|c| c.is_finite()));
                assert!(v.normal.iter().all(|c| c.is_finite()));
                let nlen = (v.normal[0] * v.normal[0] + v.normal[1] * v.normal[1] + v.normal[2] * v.normal[2]).sqrt();
                assert!((nlen - 1.0).abs() < 0.05, "profile {:?} non-unit normal {:?}", profile, v.normal);
            }
        }
    }

    #[test]
    fn validates_font_magic_bytes_and_rejects_woff_or_corrupt_buffers() {
        assert!(validate_font_bytes(&[0u8; 4]).unwrap_err().contains("too small"));
        assert!(validate_font_bytes(b"wOFF\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00").unwrap_err().contains("WOFF"));
        assert!(validate_font_bytes(b"wOF2\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00").unwrap_err().contains("WOFF2"));
        assert!(validate_font_bytes(b"NOTAFONT12345678").unwrap_err().contains("Unsupported font header"));
        assert!(validate_font_bytes(b"\x00\x01\x00\x00corrupt_sfnt_tables").unwrap_err().contains("Invalid ttf font data"));

        // Invalid font bytes must still fall back to procedural geometry instead of blanking out
        let mesh = extrude_multiline("HI", Some(b"wOF2\x00\x01\x00\x00\x00\x00\x00\x00"), 96.0, 1.0, 0.04, BevelConfig::default());
        assert!(!mesh.vertices.is_empty());
        assert!(!mesh.indices.is_empty());
    }

    #[test]
    fn alignment_shifts_short_lines_left_center_right_within_block() {
        let bevel = BevelConfig::default();
        let line_x_bounds = |mesh: &ExtrudedMesh, line_norm_target: f32| -> (f32, f32) {
            let mut min_x = f32::INFINITY;
            let mut max_x = f32::NEG_INFINITY;
            for v in &mesh.vertices {
                if (v.meta[2] - line_norm_target).abs() < 0.05 {
                    min_x = min_x.min(v.position[0]);
                    max_x = max_x.max(v.position[0]);
                }
            }
            (min_x, max_x)
        };

        let left = extrude_multiline_aligned("A\nMMMM", None, 96.0, 1.0, 0.04, TextAlignment::Left, bevel);
        let center = extrude_multiline_aligned("A\nMMMM", None, 96.0, 1.0, 0.04, TextAlignment::Center, bevel);
        let right = extrude_multiline_aligned("A\nMMMM", None, 96.0, 1.0, 0.04, TextAlignment::Right, bevel);

        let (l_top_min, l_top_max) = line_x_bounds(&left, 0.0);
        let (l_bot_min, _) = line_x_bounds(&left, 1.0);
        assert!((l_top_min - l_bot_min).abs() < 0.05, "left-aligned lines should share left edge");

        let (c_top_min, c_top_max) = line_x_bounds(&center, 0.0);
        assert!((c_top_min + c_top_max).abs() < 0.05, "center-aligned line should be symmetric around x=0");

        let (r_top_min, r_top_max) = line_x_bounds(&right, 0.0);
        let (_, r_bot_max) = line_x_bounds(&right, 1.0);
        assert!((r_top_max - r_bot_max).abs() < 0.05, "right-aligned lines should share right edge");
        assert!(l_top_max < c_top_max && c_top_min < r_top_min);
    }
}
