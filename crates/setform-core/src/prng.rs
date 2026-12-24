//! Deterministic ChaCha8 PRNG with zero external dependencies.

const SIGMA: [u32; 4] = [0x6170_7865, 0x3320_646e, 0x7962_2d32, 0x6b20_6574];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChaCha8 {
    state: [u32; 16],
    buffer: [u32; 16],
    index: usize,
}

impl ChaCha8 {
    pub fn from_seed(seed: u64) -> Self {
        let lo = seed as u32;
        let hi = (seed >> 32) as u32;
        let key = [lo, hi, lo ^ 0x9e37_79b9, hi ^ 0x85eb_ca6b, lo.rotate_left(7), hi.rotate_right(11), !lo, !hi];
        let state = [
            SIGMA[0], SIGMA[1], SIGMA[2], SIGMA[3],
            key[0], key[1], key[2], key[3],
            key[4], key[5], key[6], key[7],
            0, 0, 0, 0,
        ];
        Self {
            state,
            buffer: [0; 16],
            index: 16,
        }
    }

    #[inline]
    fn quarter_round(x: &mut [u32; 16], a: usize, b: usize, c: usize, d: usize) {
        x[a] = x[a].wrapping_add(x[b]);
        x[d] ^= x[a];
        x[d] = x[d].rotate_left(16);

        x[c] = x[c].wrapping_add(x[d]);
        x[b] ^= x[c];
        x[b] = x[b].rotate_left(12);

        x[a] = x[a].wrapping_add(x[b]);
        x[d] ^= x[a];
        x[d] = x[d].rotate_left(8);

        x[c] = x[c].wrapping_add(x[d]);
        x[b] ^= x[c];
        x[b] = x[b].rotate_left(7);
    }

    fn refill(&mut self) {
        let mut x = self.state;
        // 8 rounds = 4 double-rounds.
        for _ in 0..4 {
            Self::quarter_round(&mut x, 0, 4, 8, 12);
            Self::quarter_round(&mut x, 1, 5, 9, 13);
            Self::quarter_round(&mut x, 2, 6, 10, 14);
            Self::quarter_round(&mut x, 3, 7, 11, 15);

            Self::quarter_round(&mut x, 0, 5, 10, 15);
            Self::quarter_round(&mut x, 1, 6, 11, 12);
            Self::quarter_round(&mut x, 2, 7, 8, 13);
            Self::quarter_round(&mut x, 3, 4, 9, 14);
        }
        for i in 0..16 {
            self.buffer[i] = x[i].wrapping_add(self.state[i]);
        }
        self.state[12] = self.state[12].wrapping_add(1);
        if self.state[12] == 0 {
            self.state[13] = self.state[13].wrapping_add(1);
        }
        self.index = 0;
    }

    pub fn next_u32(&mut self) -> u32 {
        if self.index >= 16 {
            self.refill();
        }
        let val = self.buffer[self.index];
        self.index += 1;
        val
    }

    pub fn next_f32(&mut self) -> f32 {
        (self.next_u32() >> 8) as f32 / (1u32 << 24) as f32
    }
}

pub fn format_seed_hex(seed: u64) -> String {
    format!("0x{seed:08X}")
}

pub fn parse_seed_hex(raw: &str) -> Option<u64> {
    let trimmed = raw.trim();
    let hex = trimmed.strip_prefix("0x").or_else(|| trimmed.strip_prefix("0X")).unwrap_or(trimmed);
    if hex.is_empty() {
        return None;
    }
    u64::from_str_radix(hex, 16).ok()
}
