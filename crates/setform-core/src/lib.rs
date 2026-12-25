pub mod history;
pub mod ir;
pub mod migrate;
pub mod prng;

pub use history::HistoryRing;
pub use ir::{
    AspectRatio, BackdropPreset, BevelProfile, CameraConfig, CyberFluid3dParams, EchoRenderStyle,
    EffectKind, EnvPreset, LiquidMeltParams, MaterialSlotOverride, RippleEchoParams, SceneIr,
    StageConfig, Standard3dParams, TextAlignment, TypeConfig, VanishShape, DEFAULT_SEED,
    SCHEMA_VERSION,
};
pub use migrate::{migrate_anitxt_json, migrate_scene_json, MigrationReport};
pub use prng::{format_seed_hex, parse_seed_hex, ChaCha8};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chacha8_is_deterministic_for_identical_seed() {
        let mut a = ChaCha8::from_seed(DEFAULT_SEED);
        let mut b = ChaCha8::from_seed(DEFAULT_SEED);
        let seq_a: Vec<u32> = (0..32).map(|_| a.next_u32()).collect();
        let seq_b: Vec<u32> = (0..32).map(|_| b.next_u32()).collect();
        assert_eq!(seq_a, seq_b);
        assert_eq!(format_seed_hex(DEFAULT_SEED), "0x5E7F0F1A");
        assert_eq!(parse_seed_hex("0x5E7F0F1A"), Some(DEFAULT_SEED));
    }

    #[test]
    fn undo_redo_ring_enforces_capacity_and_truncates_branch() {
        let mut ring = HistoryRing::new(0, 3);
        ring.push(1);
        ring.push(2);
        ring.push(3);
        assert_eq!(ring.len(), 3);
        assert_eq!(*ring.current(), 3);
        assert_eq!(ring.undo(), Some(&2));
        ring.push(99);
        assert!(!ring.can_redo());
        assert_eq!(ring.undo(), Some(&2));
        assert_eq!(ring.redo(), Some(&99));
    }

    #[test]
    fn migrates_minimal_broken_anitxt_json_with_repairs() {
        let report =
            migrate_anitxt_json(r#"{ "text": "HELLO", "font": "droid_sans", "seed": "not-a-seed" }"#)
                .unwrap();
        assert_eq!(report.source_format, "anitxt.json");
        assert_eq!(report.scene.schema_version, SCHEMA_VERSION);
        assert_eq!(report.scene.r#type.text, "HELLO");
        assert_eq!(report.scene.r#type.font_slug, "droid-sans");
        assert_eq!(report.scene.seed, DEFAULT_SEED);
        assert!(report.repairs.iter().any(|r| r.contains("droid_sans")));
        assert!(report.repairs.iter().any(|r| r.contains("seed")));
        assert!(report.repairs.iter().any(|r| r.contains("effectParams")));
    }

    #[test]
    fn migrates_liquid_metal_chrome_partial_effect_params() {
        let raw = r#"{
            "text": "CHROME\nLAB",
            "fontSlug": "droid",
            "preset": "liquid-metal-chrome",
            "effectParams": { "depth": 0.5 }
        }"#;
        let report = migrate_anitxt_json(raw).unwrap();
        assert_eq!(report.scene.effect, EffectKind::Standard3d);
        assert_eq!(report.scene.r#type.font_slug, "droid-sans");
        assert!((report.scene.standard3d.extrusion_depth - 18.0).abs() < 1e-5);
        assert!((report.scene.standard3d.metalness - 1.0).abs() < 1e-6);
        assert!((report.scene.standard3d.roughness - 0.08).abs() < 1e-6);
        assert!(report.repairs.iter().any(|r| r.contains("liquid-metal-chrome")));
        assert!(report.repairs.iter().any(|r| r.contains("flat legacy shape")));
    }

    #[test]
    fn canonical_v2_round_trips_all_engines_and_camera_losslessly() {
        let mut scene = SceneIr::default();
        scene.effect = EffectKind::LiquidMelt;
        scene.preset_id = Some("molten-copper".to_string());
        scene.r#type.alignment = TextAlignment::Right;
        scene.standard3d.bevel_profile = BevelProfile::Stepped;
        scene.standard3d.cap_override = Some(MaterialSlotOverride {
            color: Some("#121216".to_string()),
            metalness: Some(0.1),
            roughness: Some(0.62),
            emissive: None,
        });
        scene.liquid_melt.rot_x = -0.25;
        scene.ripple_echo.vanish_shape = VanishShape::Point;
        scene.stage.backdrop = BackdropPreset::ChromaGreen;
        scene.stage.aspect_ratio = AspectRatio::Ultrawide21x9;
        scene.stage.env_preset = EnvPreset::ChromeCyclorama;
        scene.stage.camera = CameraConfig {
            azimuth: 0.9,
            elevation: -0.35,
            distance: 6.2,
            fov_deg: 54.0,
            target_x: 0.75,
            target_y: -0.4,
        };

        let json = serde_json::to_string(&scene).unwrap();
        let report = migrate_scene_json(&json).unwrap();
        assert_eq!(report.source_format, "setform.json");
        assert!(report.repairs.is_empty());
        assert_eq!(report.scene, scene);
    }

    #[test]
    fn upgrades_v1_ts_setform_json_without_dropping_fields() {
        let raw = r##"{
            "schemaVersion": 1,
            "seed": 1585385242,
            "effect": "ripple-echo",
            "type": { "text": "ECHO", "fontSlug": "ibm-plex-sans", "fontSize": 110, "lineHeight": 1.0, "tracking": 0.08, "alignment": "left" },
            "rippleEcho": { "palette": "mono", "colors": ["#CAA14E","#8F7434","#E3C078","#2B2418"], "speed": 32, "density": 56, "wave": 4, "lineWidth": 28, "vanishShape": "point", "capColor": "#F2F0EA", "anchorY": 0.3, "vanishY": 0.8, "convergence": 1.9 },
            "stage": { "backdrop": "void-black", "aspectRatio": "21:9", "showCropMarks": false, "exposureEv": 0.25, "rimColor": "#B8D4FF", "rimIntensity": 2.2, "keyAngleDeg": 32, "fillRatio": 0.35, "tiltX": -4, "tiltY": 6, "durationSec": 6, "fps": 30 }
        }"##;
        let report = migrate_scene_json(raw).unwrap();
        assert_eq!(report.source_format, "setform.json");
        assert_eq!(report.scene.schema_version, SCHEMA_VERSION);
        assert_eq!(report.scene.effect, EffectKind::RippleEcho);
        assert_eq!(report.scene.r#type.alignment, TextAlignment::Left);
        assert_eq!(report.scene.ripple_echo.vanish_shape, VanishShape::Point);
        assert_eq!(report.scene.stage.backdrop, BackdropPreset::VoidBlack);
        assert_eq!(report.scene.stage.aspect_ratio, AspectRatio::Ultrawide21x9);
        assert_eq!(report.scene.stage.fps, 30);
    }

    #[test]
    fn rejects_non_object_json() {
        assert!(migrate_anitxt_json("[]").is_err());
        assert!(migrate_anitxt_json("{broken").is_err());
    }
}
