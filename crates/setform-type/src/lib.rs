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
        self.commands.push(PathCmd::MoveTo(Point2 {
            x: x * self.scale,
            y: y * self.scale,
        }));
    }

    fn line_to(&mut self, x: f32, y: f32) {
        self.commands.push(PathCmd::LineTo(Point2 {
            x: x * self.scale,
            y: y * self.scale,
        }));
    }

    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        self.commands.push(PathCmd::QuadTo {
            ctrl: Point2 {
                x: x1 * self.scale,
                y: y1 * self.scale,
            },
            to: Point2 {
                x: x * self.scale,
                y: y * self.scale,
            },
        });
    }

    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        self.commands.push(PathCmd::CurveTo {
            ctrl1: Point2 {
                x: x1 * self.scale,
                y: y1 * self.scale,
            },
            ctrl2: Point2 {
                x: x2 * self.scale,
                y: y2 * self.scale,
            },
            to: Point2 {
                x: x * self.scale,
                y: y * self.scale,
            },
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
        Self {
            depth: 0.35,
            bevel_size: 0.04,
            bevel_segments: 4,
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

    let total_height = if lines.is_empty() {
        0.0
    } else {
        (lines.len() as f32 - 1.0) * step_y + size
    };

    ShapedLayout {
        lines,
        total_width,
        total_height,
        font_size: size,
        line_height: lh,
    }
}

/// Extract normalized outline commands for a single glyph ID using `ttf-parser`.
pub fn extract_glyph_outline(font_bytes: &[u8], glyph_id: u16, font_size: f32) -> Option<GlyphOutline> {
    let face = TtfFace::parse(font_bytes, 0).ok()?;
    let gid = GlyphId(glyph_id);
    let upem = face.units_per_em().max(1) as f32;
    let scale = font_size.max(1.0) / upem;

    let mut collector = OutlineCollector {
        commands: Vec::new(),
        scale,
    };
    face.outline_glyph(gid, &mut collector)?;
    let advance = face.glyph_hor_advance(gid).unwrap_or(0) as f32 * scale;

    Some(GlyphOutline {
        glyph_id,
        commands: collector.commands,
        advance,
    })
}

/// Estimate extruded mesh complexity for bevel scaffolding.
pub fn estimate_extrusion(outlines: &[GlyphOutline], bevel: BevelConfig) -> ExtrudedMeshStats {
    let glyph_count = outlines.len();
    let command_count: usize = outlines.iter().map(|o| o.commands.len()).sum();
    let ring_count = (bevel.bevel_segments.max(1) * 2 + 2) as usize;
    let estimated_vertices = command_count * ring_count;
    let estimated_triangles = command_count * ring_count.saturating_sub(1) * 2;

    ExtrudedMeshStats {
        glyph_count,
        command_count,
        estimated_vertices,
        estimated_triangles,
    }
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
}
