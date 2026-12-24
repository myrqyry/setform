pub mod history;
pub mod ir;
pub mod migrate;
pub mod prng;

pub use history::HistoryRing;
pub use ir::{
    AspectRatio, BackdropPreset, CyberFluid3dParams, EffectKind, EffectParams, SceneIr,
    StageConfig, Standard3dParams, TypeConfig, DEFAULT_SEED,
};
pub use migrate::{migrate_anitxt_json, MigrationReport};
pub use prng::{format_seed_hex, parse_seed_hex, ChaCha8};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chacha8_is_deterministic_for_identical_seed() {
        let mut a = ChaCha8::from_seed(0x5E7F_0A11);
        let mut b = ChaCha8::from_seed(0x5E7F_0A11);
        let seq_a: Vec<u32> = (0..32).map(|_| a.next_u32()).collect();
        let seq_b: Vec<u32> = (0..32).map(|_| b.next_u32()).collect();
        assert_eq!(seq_a, seq_b);
        assert_eq!(format_seed_hex(0x5E7F_0A11), "0x5E7F0A11");
        assert_eq!(parse_seed_hex("0x5E7F0A11"), Some(0x5E7F_0A11));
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
        let report = migrate_anitxt_json(r#"{ "text": "HELLO", "font": "droid_sans", "seed": "not-a-seed" }"#).unwrap();
        assert_eq!(report.source_format, "anitxt.json");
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
            "effectParams": { "depth": 0.9 }
        }"#;
        let report = migrate_anitxt_json(raw).unwrap();
        assert_eq!(report.scene.effect, EffectKind::Standard3d);
        assert_eq!(report.scene.r#type.font_slug, "droid-sans");
        assert!((report.scene.effect_params.standard.depth - 0.9).abs() < 1e-6);
        assert!((report.scene.effect_params.standard.metalness - 1.0).abs() < 1e-6);
        assert!((report.scene.effect_params.standard.roughness - 0.08).abs() < 1e-6);
        assert!(report.repairs.iter().any(|r| r.contains("liquid-metal-chrome")));
        assert!(report.repairs.iter().any(|r| r.contains("flat legacy shape")));
    }

    #[test]
    fn rejects_non_object_json() {
        assert!(migrate_anitxt_json("[]").is_err());
        assert!(migrate_anitxt_json("{broken").is_err());
    }
}
